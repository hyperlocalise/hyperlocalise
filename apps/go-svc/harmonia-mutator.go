package main

import (
	"context"
	"errors"
	"math"
	"net/http"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/harmoniagateway"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/encoding/protojson"
)

type harmoniaMutator struct {
	pool       dictionaryPool
	membership organizationMembershipLookup
}

// Push commits each intent separately. A transport failure can leave a committed
// prefix; the client can resend the entire queue, including rejected edits.
func (m harmoniaMutator) Push(ctx context.Context, identity harmoniagateway.Identity, client *pb.ClientInfo, push *pb.Push) (*pb.PushResult, error) {
	clientID := client.GetClientId()
	if !validSyncID(clientID) || identity.UserID == "" {
		return nil, errors.New("missing sync client identity")
	}
	out := &pb.PushResult{}
	for _, mutation := range push.GetMutations() {
		result := &pb.MutationResult{MutationId: mutation.GetMutationId(), Counter: mutation.GetCounter()}
		if !validSyncID(result.MutationId) || result.Counter == 0 || result.Counter > math.MaxInt64 {
			rejectMutation(result, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT, "Invalid mutation id or counter")
		} else if err := pgx.BeginFunc(ctx, m.pool, func(tx pgx.Tx) error {
			return m.applyOnce(ctx, tx, identity, clientID, mutation, result)
		}); err != nil {
			return nil, err
		}
		out.Results = append(out.Results, result)
	}
	return out, nil
}

func validSyncID(id string) bool {
	return strings.TrimSpace(id) != "" && len(id) <= editorCatMaxOperationIDLength && !strings.ContainsRune(id, 0)
}

func rejectMutation(result *pb.MutationResult, reason pb.RejectReason, detail string) {
	result.Outcome = &pb.MutationResult_Rejected{Rejected: &pb.Rejected{Reason: reason, Message: detail}}
}

// The client row serializes HTTP and websocket retries. The outcome, counter,
// editor writes, revisions and activity all commit in this same transaction.
func (m harmoniaMutator) applyOnce(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, clientID string, mutation *pb.Mutation, result *pb.MutationResult) error {
	user := identity.UserID
	_, err := tx.Exec(ctx, `insert into sync_clients(user_id,client_id) values ($1,$2) on conflict do nothing`, user, clientID)
	if err != nil {
		return err
	}
	var last uint64
	if err = tx.QueryRow(ctx, `select last_counter from sync_clients where user_id=$1 and client_id=$2 for update`, user, clientID).Scan(&last); err != nil {
		return err
	}
	var receipt string
	err = tx.QueryRow(ctx, `select result from sync_mutation_results where user_id=$1 and client_id=$2 and mutation_id=$3`, user, clientID, mutation.MutationId).Scan(&receipt)
	if err == nil {
		if err = protojson.Unmarshal([]byte(receipt), result); err != nil {
			return err
		}
		// Never replay another editor's text after access has been revoked.
		if current := result.GetRejected().GetCurrent().GetTranslation(); current != nil {
			_, err = m.target(ctx, tx, identity, current.KeyId, current.Locale, true, false)
			if errors.Is(err, harmoniagateway.ErrPermissionDenied) || errors.Is(err, harmoniagateway.ErrNotFound) {
				result.GetRejected().Current = nil
				result.GetRejected().ChangedByName = ""
				return nil
			}
			return err
		}
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if mutation.Counter != last+1 {
		rejectMutation(result, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT, "Unexpected mutation counter")
		return nil
	}
	// Editor methods use nested pgx transactions (savepoints). Roll back even
	// late validation failures before recording a permanent rejection.
	err = pgx.BeginFunc(ctx, tx, func(edit pgx.Tx) error {
		version, e := m.edit(ctx, edit, identity, mutation)
		if e == nil {
			result.Outcome = &pb.MutationResult_Applied{Applied: &pb.Applied{Version: version}}
		}
		return e
	})
	if err != nil {
		if err = rejectEditorError(result, err); err != nil {
			return err
		}
	}
	data, err := protojson.Marshal(result)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `insert into sync_mutation_results(user_id,client_id,counter,mutation_id,result) values($1,$2,$3,$4,$5)`, user, clientID, mutation.Counter, mutation.MutationId, string(data))
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `update sync_clients set last_counter=$3 where user_id=$1 and client_id=$2`, user, clientID, mutation.Counter)
	return err
}

type staleTranslation struct {
	current *pb.Record
	// changedBy names the person who wrote current, or is empty.
	changedBy string
}

func (*staleTranslation) Error() string { return "Translation changed" }

// translationAuthorName names the person behind a translation's newest revision. It is empty when
// an agent, a job or an import wrote it, or the person has set no name.
func translationAuthorName(ctx context.Context, tx pgx.Tx, keyID, locale string) (string, error) {
	var first, last *string
	err := tx.QueryRow(ctx, `
        select u.first_name, u.last_name
        from project_translations t
        join project_translation_revisions r on r.translation_id = t.id
        left join users u on u.id = r.actor_user_id
        where t.translation_key_id = $1 and t.target_locale = $2
        order by r.created_at desc, r.id desc
        limit 1`, keyID, locale).Scan(&first, &last)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return harmoniaPersonName(first, last), err
}

func rejectEditorError(result *pb.MutationResult, err error) error {
	var cat *editorCatError
	var conflict *staleTranslation
	switch {
	case errors.As(err, &conflict):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_CONFLICT, err.Error())
		result.GetRejected().Current = conflict.current
		result.GetRejected().ChangedByName = conflict.changedBy
	case errors.Is(err, harmoniagateway.ErrPermissionDenied):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_PERMISSION_DENIED, "Insufficient permissions")
	case errors.Is(err, harmoniagateway.ErrNotFound):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_NOT_FOUND, "String or comment deleted")
	case errors.As(err, &cat) && cat.status < 500:
		reason := pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT
		switch cat.code {
		case "cat_segment_locked":
			reason = pb.RejectReason_REJECT_REASON_LOCKED
		case "forbidden", "protected_branch", "cat_translation_approved":
			reason = pb.RejectReason_REJECT_REASON_PERMISSION_DENIED
		case "cat_segment_not_found", "translation_key_not_found", "cat_comment_not_found":
			reason = pb.RejectReason_REJECT_REASON_NOT_FOUND
		case "invalid_transition":
			reason = pb.RejectReason_REJECT_REASON_INVALID_TRANSITION
		}
		rejectMutation(result, reason, cat.message)
	default:
		return err
	}
	return nil
}

// Subscription ids are connection-local and absent from the HTTP server's
// state. Derive the scope from the stored key and check live access on replay.
//
// A group save locks all of its keys in id order, so it takes only a shared lock here: two people
// saving the same group from different copies would otherwise wait for each other.
func (m harmoniaMutator) target(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, key, locale string, taskEdit, group bool) (harmoniaAccess, error) {
	scope := &pb.Scope{Locale: locale}
	err := tx.QueryRow(ctx, `select organization_id::text,project_id,branch_name,coalesce(repository_source_file_id::text,'')
        from project_translation_keys where id=$1`, key).Scan(&scope.OrganizationId, &scope.ProjectId, &scope.Branch, &scope.FileId)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return harmoniaAccess{}, err
	}
	auth := harmoniaAuthorizer{pool: tx, membership: m.membership}
	access, err := auth.access(ctx, identity, scope, taskEdit)
	if err != nil {
		return harmoniaAccess{}, err
	}
	if access.actor.userID != identity.UserID || (!taskEdit && access.actor.taskScope != nil) || !access.actor.canEditLocale(locale) {
		return harmoniaAccess{}, harmoniagateway.ErrPermissionDenied
	}
	// Live membership may involve a network call. Lock only after it returns,
	// and verify that the key still belongs to the authorized file and branch.
	lock := "for no key update"
	if group {
		lock = "for key share"
	}
	var locked string
	err = tx.QueryRow(ctx, `select k.id::text from project_translation_keys k
        where `+harmoniaScopeKeysSQL+` and k.id=$5 `+lock,
		scope.OrganizationId, scope.ProjectId, scope.FileId, scope.Branch, key).Scan(&locked)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	return access, err
}

func (m harmoniaMutator) edit(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, mutation *pb.Mutation) (int64, error) {
	invalid := editorCatFailure(400, "invalid_project_payload", "Invalid mutation")
	var key, locale, commentID string
	switch intent := mutation.Intent.(type) {
	case *pb.Mutation_SaveTranslation:
		key, locale = intent.SaveTranslation.GetKeyId(), intent.SaveTranslation.GetLocale()
		if !validSaveText(intent.SaveTranslation) {
			return 0, invalid
		}
	case *pb.Mutation_SetTranslationStatus:
		key, locale = intent.SetTranslationStatus.GetKeyId(), intent.SetTranslationStatus.GetLocale()
	case *pb.Mutation_AddComment:
		c := intent.AddComment
		key, locale, commentID = c.GetKeyId(), c.GetLocale(), c.GetCommentId()
		if uuid.Validate(commentID) != nil || strings.ContainsRune(c.GetText(), 0) || c.GetIssueType() != "" ||
			(c.GetType() != pb.CommentType_COMMENT_TYPE_COMMENT && c.GetType() != pb.CommentType_COMMENT_TYPE_UNSPECIFIED) {
			return 0, invalid
		}
	case *pb.Mutation_ResolveComment:
		commentID = intent.ResolveComment.GetCommentId()
		if uuid.Validate(commentID) != nil {
			return 0, invalid
		}
		err := tx.QueryRow(ctx, `select translation_key_id::text,target_locale from project_translation_comments where id=$1 and type='comment'`, commentID).Scan(&key, &locale)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, harmoniagateway.ErrNotFound
		}
		if err != nil {
			return 0, err
		}
	default:
		return 0, invalid
	}
	if uuid.Validate(key) != nil || !validSyncID(locale) || locale != trimEditorCat(locale) || mutation.BaseVersion < 0 {
		return 0, invalid
	}
	key = canonicalEditorCatID(key)
	access, err := m.target(ctx, tx, identity, key, locale, mutation.GetSaveTranslation() != nil || mutation.GetAddComment() != nil, mutation.GetSaveTranslation().GetGroup() != nil)
	if err != nil {
		return 0, err
	}
	actor, project, path := access.actor, access.project, access.sourcePath
	actor.mutationID = mutation.MutationId
	api := editorCatAPI{pool: tx}
	r := new(http.Request).WithContext(ctx)
	switch intent := mutation.Intent.(type) {
	case *pb.Mutation_SaveTranslation:
		_, _, err = api.applyTranslation(r, actor, project, harmoniaSaveInput(intent.SaveTranslation, path, key, mutation.BaseVersion))
		var cat *editorCatError
		if errors.As(err, &cat) && cat.code == "stale_base" {
			conflict := &staleTranslation{}
			err = scanHarmoniaRecords(ctx, tx, harmoniafeed.KindTranslation,
				`select `+harmoniaTranslationColumns+` from project_translations t
                where t.translation_key_id=$1 and t.target_locale=$2`, []any{key, locale},
				func(record *pb.Record, _ int64) error {
					conflict.current = record
					return nil
				})
			if err == nil {
				conflict.changedBy, err = translationAuthorName(ctx, tx, key, locale)
			}
			if err == nil {
				return 0, conflict
			}
		}
	case *pb.Mutation_SetTranslationStatus:
		var status string
		switch intent.SetTranslationStatus.Status {
		case pb.TranslationStatus_TRANSLATION_STATUS_NEEDS_REVIEW:
			status = "needs_review"
		case pb.TranslationStatus_TRANSLATION_STATUS_APPROVED:
			status = "approved"
		case pb.TranslationStatus_TRANSLATION_STATUS_REJECTED:
			status = "rejected"
		default:
			return 0, editorCatFailure(400, "invalid_transition", "Unsupported translation status")
		}
		_, _, err = api.applyStatus(r, actor, project, editorCatStatusInput{SourcePath: path, TargetLocale: locale, ExternalStringID: key, Status: status})
	case *pb.Mutation_AddComment:
		c := intent.AddComment
		_, _, err = api.applyComment(r, actor, project, editorCatCommentInput{SourcePath: path, TargetLocale: locale, ExternalStringID: key, Text: c.Text, ParentCommentID: &c.ParentId, MentionedUserIDs: c.MentionedUserIds, commentID: commentID})
	case *pb.Mutation_ResolveComment:
		if !actor.canEdit() {
			return 0, harmoniagateway.ErrPermissionDenied
		}
		_, _, err = api.setCommentThreadResolved(r, actor, project, commentID, intent.ResolveComment.Resolved)
	}
	if err != nil {
		return 0, err
	}
	var version int64
	if commentID != "" {
		err = tx.QueryRow(ctx, `select version from project_translation_comments where id=$1`, commentID).Scan(&version)
	} else {
		err = tx.QueryRow(ctx, `select version from project_translations where translation_key_id=$1 and target_locale=$2`, key, locale).Scan(&version)
		// A group save skips locked copies, and the one it was made from can be among them.
		if errors.Is(err, pgx.ErrNoRows) && mutation.GetSaveTranslation().GetGroup() != nil {
			return 0, nil
		}
	}
	return version, err
}

// harmoniaSaveInput is the REST save this intent stands for. A group save writes copies the
// person did not each see, so like REST it goes over whatever they hold.
func harmoniaSaveInput(save *pb.SaveTranslation, path, key string, baseVersion int64) editorCatTranslationInput {
	input := editorCatTranslationInput{
		SourcePath: path, TargetLocale: save.GetLocale(), ExternalStringID: key,
		Text: save.GetText(), Approve: &save.Approve,
	}
	if group := save.GetGroup(); group != nil {
		input.Group = &editorCatSaveGroupScope{
			SourcePath: group.GetSourcePath(), SourcePaths: group.GetSourcePaths(), OccurrenceIDs: group.GetOccurrenceIds(),
		}
	} else {
		input.BaseVersion = &baseVersion
	}
	if qa := save.GetQa(); qa != nil {
		input.QA = &editorCatQaReport{Overridden: qa.GetOverridden()}
		for _, failure := range qa.GetFailed() {
			input.QA.Failed = append(input.QA.Failed, revisionQaFailure{
				ID: failure.GetId(), Status: failure.GetStatus(), Category: failure.GetCategory(),
			})
		}
	}
	return input
}

// validSaveText refuses a save with text Postgres would fail on. That error would be retried for
// ever, and hold up every later edit.
func validSaveText(save *pb.SaveTranslation) bool {
	texts := append([]string{save.GetText(), save.GetGroup().GetSourcePath()}, save.GetGroup().GetSourcePaths()...)
	for _, failure := range save.GetQa().GetFailed() {
		texts = append(texts, failure.GetId(), failure.GetCategory())
	}
	return !slices.ContainsFunc(texts, func(text string) bool { return strings.ContainsRune(text, 0) })
}
