package harmoniaservice

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/encoding/protojson"
)

// Mutator applies pushed edits with the editor's rules, once each.
type Mutator struct {
	Pool       contenteditor.Pool
	Membership publicauth.MembershipLookup
	// Notify, when set, is told the project of each edit that committed, so every node's feed
	// reads it at once instead of at its next poll.
	Notify func(ctx context.Context, projectID string)
	Logger *slog.Logger
}

// mutationRun is what one mutation did besides its result: facts for its log line, and the work
// that waits for the commit.
type mutationRun struct {
	projectID      string
	code           string // the editor's error code for a rejection
	currentVersion int64  // the stored version a stale save lost to
	replayed       bool
	afterCommit    []func(ctx context.Context, db contenteditor.DB)
}

// Push commits each intent separately. A transport failure can leave a committed
// prefix; the client can resend the entire queue, including rejected edits.
func (m Mutator) Push(ctx context.Context, identity harmoniagateway.Identity, client *pb.ClientInfo, push *pb.Push) (*pb.PushResult, error) {
	clientID := client.GetClientId()
	if !validSyncID(clientID) || identity.UserID == "" {
		return nil, errors.New("missing sync client identity")
	}
	out := &pb.PushResult{}
	for _, mutation := range push.GetMutations() {
		result := &pb.MutationResult{MutationId: mutation.GetMutationId(), Counter: mutation.GetCounter()}
		if !validSyncID(result.MutationId) || result.Counter == 0 || result.Counter > math.MaxInt64 {
			rejectMutation(result, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT, "Invalid mutation id or counter")
			m.logger().InfoContext(ctx, "harmonia_mutation_rejected", "reason", "invalid_argument", "code", "invalid_id_or_counter")
		} else if err := m.applyMutation(ctx, identity, clientID, mutation, result); err != nil {
			return nil, err
		}
		out.Results = append(out.Results, result)
	}
	return out, nil
}

// applyMutation commits one mutation with its receipt, logs the outcome, then does what waits for
// the commit. The log line has ids, versions and codes, never the text or a rejection's message.
func (m Mutator) applyMutation(ctx context.Context, identity harmoniagateway.Identity, clientID string, mutation *pb.Mutation, result *pb.MutationResult) error {
	started := time.Now()
	ctx, _ = servicelog.NewChildLine(ctx)
	servicelog.Identify(ctx, "mutation_id", mutation.GetMutationId(), "user_id", identity.UserID, "client_id", clientID)
	run := &mutationRun{}
	err := pgx.BeginFunc(ctx, m.Pool, func(tx pgx.Tx) error {
		*run = mutationRun{}
		return m.applyOnce(ctx, tx, identity, clientID, mutation, result, run)
	})
	attrs := []any{
		"kind", mutationKind(mutation), "counter", mutation.GetCounter(), "base_version", mutation.GetBaseVersion(),
		"duration_ms", time.Since(started).Milliseconds(),
	}
	if err != nil {
		// The client keeps the mutation and sends it again; its receipt makes that safe.
		attrs = append(append(attrs, "error", err), servicelog.ErrorAttrs(err)...)
		m.logger().WarnContext(ctx, "harmonia_mutation_failed", attrs...)
		return err
	}
	attrs = append(attrs, "replayed", run.replayed)
	if rejected := result.GetRejected(); rejected != nil {
		attrs = append(attrs, "reason", strings.ToLower(strings.TrimPrefix(rejected.GetReason().String(), "REJECT_REASON_")))
		if run.code != "" {
			attrs = append(attrs, "code", run.code)
		}
		if run.currentVersion != 0 {
			attrs = append(attrs, "current_version", run.currentVersion)
		}
		m.logger().InfoContext(ctx, "harmonia_mutation_rejected", attrs...)
		return nil
	}
	m.logger().InfoContext(ctx, "harmonia_mutation_applied", append(attrs, "version", result.GetApplied().GetVersion())...)
	if run.replayed {
		return nil
	}
	if m.Notify != nil {
		m.Notify(ctx, run.projectID)
	}
	for _, work := range run.afterCommit {
		work(ctx, m.Pool)
	}
	return nil
}

func (m Mutator) logger() *slog.Logger {
	if m.Logger != nil {
		return m.Logger
	}
	return slog.Default()
}

func mutationKind(mutation *pb.Mutation) string {
	switch mutation.GetIntent().(type) {
	case *pb.Mutation_SaveTranslation:
		return "save_translation"
	case *pb.Mutation_SetTranslationStatus:
		return "set_translation_status"
	case *pb.Mutation_AddComment:
		return "add_comment"
	case *pb.Mutation_ResolveComment:
		return "resolve_comment"
	default:
		return "unknown"
	}
}

func validSyncID(id string) bool {
	return strings.TrimSpace(id) != "" && len(id) <= contenteditor.MaxOperationIDLength && !strings.ContainsRune(id, 0)
}

func rejectMutation(result *pb.MutationResult, reason pb.RejectReason, detail string) {
	result.Outcome = &pb.MutationResult_Rejected{Rejected: &pb.Rejected{Reason: reason, Message: detail}}
}

// The client row serializes HTTP and websocket retries. The outcome, counter,
// editor writes, revisions and activity all commit in this same transaction.
func (m Mutator) applyOnce(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, clientID string, mutation *pb.Mutation, result *pb.MutationResult, run *mutationRun) error {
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
		run.replayed = true
		if err = protojson.Unmarshal([]byte(receipt), result); err != nil {
			return err
		}
		// Never replay another editor's text after access has been revoked.
		if current := result.GetRejected().GetCurrent().GetTranslation(); current != nil {
			_, err = m.target(ctx, tx, identity, current.KeyId, current.Locale, true)
			if errors.Is(err, harmoniagateway.ErrPermissionDenied) || errors.Is(err, harmoniagateway.ErrNotFound) {
				result.GetRejected().Current = nil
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
		run.code = "unexpected_counter"
		return nil
	}
	// Editor methods use nested pgx transactions (savepoints). Roll back even
	// late validation failures before recording a permanent rejection.
	err = pgx.BeginFunc(ctx, tx, func(edit pgx.Tx) error {
		version, e := m.edit(ctx, edit, identity, mutation, run)
		if e == nil {
			result.Outcome = &pb.MutationResult_Applied{Applied: &pb.Applied{Version: version}}
		}
		return e
	})
	if err != nil {
		run.afterCommit = nil // rolled back
		run.noteRejection(err)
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

func (r *mutationRun) noteRejection(err error) {
	var cat *contenteditor.Error
	var conflict *staleTranslation
	if errors.As(err, &cat) {
		r.code = cat.Code
	}
	if errors.As(err, &conflict) {
		r.code = "stale_base"
		r.currentVersion = conflict.current.GetTranslation().GetVersion()
	}
}

type staleTranslation struct{ current *pb.Record }

func (*staleTranslation) Error() string { return "Translation changed" }

func rejectEditorError(result *pb.MutationResult, err error) error {
	var cat *contenteditor.Error
	var conflict *staleTranslation
	switch {
	case errors.As(err, &conflict):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_CONFLICT, err.Error())
		result.GetRejected().Current = conflict.current
	case errors.Is(err, harmoniagateway.ErrPermissionDenied):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_PERMISSION_DENIED, "Insufficient permissions")
	case errors.Is(err, harmoniagateway.ErrNotFound):
		rejectMutation(result, pb.RejectReason_REJECT_REASON_NOT_FOUND, "String or comment deleted")
	case errors.As(err, &cat) && cat.Status < 500:
		reason := pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT
		switch cat.Code {
		case "cat_segment_locked":
			reason = pb.RejectReason_REJECT_REASON_LOCKED
		case "forbidden", "protected_branch", "cat_translation_approved":
			reason = pb.RejectReason_REJECT_REASON_PERMISSION_DENIED
		case "cat_segment_not_found", "translation_key_not_found", "cat_comment_not_found":
			reason = pb.RejectReason_REJECT_REASON_NOT_FOUND
		case "invalid_transition":
			reason = pb.RejectReason_REJECT_REASON_INVALID_TRANSITION
		}
		rejectMutation(result, reason, cat.Message)
	default:
		return err
	}
	return nil
}

// Subscription ids are connection-local and absent from the HTTP server's
// state. Derive the scope from the stored key and check live access on replay.
func (m Mutator) target(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, key, locale string, taskEdit bool) (fileAccess, error) {
	scope := &pb.Scope{Locale: locale}
	err := tx.QueryRow(ctx, `select organization_id::text,project_id,branch_name,coalesce(repository_source_file_id::text,'')
        from project_translation_keys where id=$1`, key).Scan(&scope.OrganizationId, &scope.ProjectId, &scope.Branch, &scope.FileId)
	if errors.Is(err, pgx.ErrNoRows) {
		return fileAccess{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return fileAccess{}, err
	}
	servicelog.Identify(ctx, "organization_id", scope.GetOrganizationId(), "project_id", scope.GetProjectId(),
		"file_id", scope.GetFileId(), "translation_key_id", key, "locale", locale)
	auth := Authorizer{Pool: tx, Membership: m.Membership}
	access, err := auth.access(ctx, identity, scope, taskEdit)
	if err != nil {
		return fileAccess{}, err
	}
	if access.actor.UserID != identity.UserID || (!taskEdit && access.actor.TaskScope != nil) || !access.actor.CanEditLocale(locale) {
		return fileAccess{}, harmoniagateway.ErrPermissionDenied
	}
	// Live membership may involve a network call. Lock only after it returns,
	// and verify that the key still belongs to the authorized file and branch.
	var locked string
	err = tx.QueryRow(ctx, `select k.id::text from project_translation_keys k
        where `+scopeKeysSQL+` and k.id=$5 for no key update`,
		scope.OrganizationId, scope.ProjectId, scope.FileId, scope.Branch, key).Scan(&locked)
	if errors.Is(err, pgx.ErrNoRows) {
		return fileAccess{}, harmoniagateway.ErrNotFound
	}
	return access, err
}

func (m Mutator) edit(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, mutation *pb.Mutation, run *mutationRun) (int64, error) {
	invalid := contenteditor.Failure(400, "invalid_project_payload", "Invalid mutation")
	var key, locale, commentID string
	switch intent := mutation.Intent.(type) {
	case *pb.Mutation_SaveTranslation:
		key, locale = intent.SaveTranslation.GetKeyId(), intent.SaveTranslation.GetLocale()
		if strings.ContainsRune(intent.SaveTranslation.GetText(), 0) {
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
	if uuid.Validate(key) != nil || !validSyncID(locale) || locale != contenteditor.Trim(locale) || mutation.BaseVersion < 0 {
		return 0, invalid
	}
	key = contenteditor.CanonicalID(key)
	access, err := m.target(ctx, tx, identity, key, locale, mutation.GetSaveTranslation() != nil || mutation.GetAddComment() != nil)
	if err != nil {
		return 0, err
	}
	actor, project, path := access.actor, access.project, access.sourcePath
	actor.MutationID = mutation.MutationId
	run.projectID = project.ID
	api := contenteditor.Editor{Pool: tx, AfterCommit: func(work func(context.Context, contenteditor.DB)) {
		run.afterCommit = append(run.afterCommit, work)
	}}
	r := new(http.Request).WithContext(ctx)
	switch intent := mutation.Intent.(type) {
	case *pb.Mutation_SaveTranslation:
		_, _, err = api.ApplyTranslation(r, actor, project, contenteditor.TranslationInput{SourcePath: path, TargetLocale: locale, ExternalStringID: key, Text: intent.SaveTranslation.Text, BaseVersion: &mutation.BaseVersion})
		var cat *contenteditor.Error
		if errors.As(err, &cat) && cat.Code == "stale_base" {
			conflict := &staleTranslation{}
			err = scanHarmoniaRecords(ctx, tx, harmoniafeed.KindTranslation,
				`select `+translationColumns+` from project_translations t
                where t.translation_key_id=$1 and t.target_locale=$2`, []any{key, locale},
				func(record *pb.Record, _ int64) error {
					conflict.current = record
					return nil
				})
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
			return 0, contenteditor.Failure(400, "invalid_transition", "Unsupported translation status")
		}
		_, _, err = api.ApplyStatus(r, actor, project, contenteditor.StatusInput{SourcePath: path, TargetLocale: locale, ExternalStringID: key, Status: status})
	case *pb.Mutation_AddComment:
		c := intent.AddComment
		_, _, err = api.ApplyComment(r, actor, project, contenteditor.CommentInput{SourcePath: path, TargetLocale: locale, ExternalStringID: key, Text: c.Text, ParentCommentID: &c.ParentId, MentionedUserIDs: c.MentionedUserIds, CommentID: commentID})
	case *pb.Mutation_ResolveComment:
		if !actor.CanEdit() {
			return 0, harmoniagateway.ErrPermissionDenied
		}
		_, _, err = api.SetCommentThreadResolved(r, actor, project, commentID, intent.ResolveComment.Resolved)
	}
	if err != nil {
		return 0, err
	}
	var version int64
	if commentID != "" {
		err = tx.QueryRow(ctx, `select version from project_translation_comments where id=$1`, commentID).Scan(&version)
	} else {
		err = tx.QueryRow(ctx, `select version from project_translations where translation_key_id=$1 and target_locale=$2`, key, locale).Scan(&version)
	}
	return version, err
}
