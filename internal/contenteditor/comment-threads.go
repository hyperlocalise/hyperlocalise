package contenteditor

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

const MaxMentions = 20

func NormalizeMentionIDs(raw []string) []string {
	seen := map[string]bool{}
	ids := make([]string, 0, len(raw))
	for _, value := range raw {
		id := Trim(value)
		if uuid.Validate(id) != nil || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
		if len(ids) == MaxMentions {
			break
		}
	}
	return ids
}

func DecodeMentionIDs(raw []byte) []string {
	ids := []string{}
	if len(raw) == 0 {
		return ids
	}
	if err := json.Unmarshal(raw, &ids); err != nil {
		return []string{}
	}
	return ids
}

func ThreadRootID(parentID *string, commentID string) string {
	if parentID != nil {
		return *parentID
	}
	return commentID
}

// requireCommentThreadRoot checks that a reply's parent is a root comment on the same string or
// file and in the same language. It returns nil for a new root comment.
func (api *Editor) requireCommentThreadRoot(ctx context.Context, actor Actor, project Project, target CommentTarget, targetLocale string, parentCommentID *string) (*string, error) {
	if parentCommentID == nil || Trim(*parentCommentID) == "" {
		return nil, nil
	}
	parentID, err := ParseUUID(*parentCommentID)
	if err != nil {
		return nil, err
	}
	var parentOfParent *string
	var commentType string
	err = api.Pool.QueryRow(ctx, `
        select parent_id::text, type
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3 and target_locale=$5
            and coalesce(translation_key_id, repository_source_file_id) = $4`,
		parentID, actor.OrganizationID, project.ID, target.SegmentID(), targetLocale,
	).Scan(&parentOfParent, &commentType)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, Failure(404, "cat_comment_not_found", "Comment not found")
	}
	if err != nil {
		return nil, err
	}
	if parentOfParent != nil || commentType != "comment" {
		return nil, Failure(400, "invalid_comment_parent", "Reply to the first comment in the thread")
	}
	return &parentID, nil
}

// requireCommentThreadResolver refuses to resolve or reopen a thread for anyone CanResolveComment
// does not allow, such as another translator.
func (api *Editor) requireCommentThreadResolver(ctx context.Context, actor Actor, project Project, commentID string) error {
	var authorUserID *string
	var locale string
	err := api.Pool.QueryRow(ctx, `
        select author_user_id::text, target_locale
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3 and type='comment' and parent_id is null`,
		commentID, actor.OrganizationID, project.ID,
	).Scan(&authorUserID, &locale)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotCommentThreadRoot()
	}
	if err != nil {
		return err
	}
	if actor.CanResolveComment("comment", authorUserID, nil, locale) {
		return nil
	}
	return Failure(403, "forbidden", "Only the person who started this thread or a reviewer can resolve or reopen it")
}

func errNotCommentThreadRoot() error {
	return Failure(400, "invalid_comment_thread", "Only the first comment in a thread can be resolved")
}

// SetCommentThreadResolved resolves or reopens a root string comment's thread.
func (api *Editor) SetCommentThreadResolved(r *http.Request, actor Actor, project Project, commentID string, resolved bool) (any, int, error) {
	if err := api.requireCommentThreadResolver(r.Context(), actor, project, commentID); err != nil {
		return nil, 0, err
	}
	var comment Comment
	var created time.Time
	var locale string
	var authorUserID *string
	var resolvedAt *time.Time
	var mentionedRaw []byte
	err := synctag.InTx(r.Context(), api.Pool, actor.syncTags(), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_comments
            set resolved_at = case when $4 then now() else null end,
                resolved_by_user_id = case when $4 then $5::uuid else null end,
                updated_at = now()
            where id=$1 and organization_id=$2 and project_id=$3 and type='comment' and parent_id is null
            returning id, type, status, text, created_at, target_locale, author_user_id::text, resolved_at, mentioned_user_ids`,
			commentID, actor.OrganizationID, project.ID, resolved, actor.UserID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale, &authorUserID, &resolvedAt, &mentionedRaw)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, errNotCommentThreadRoot()
	}
	if err != nil {
		return nil, 0, err
	}
	createdAt := FormatGlossaryTime(created)
	comment.CreatedAt = &createdAt
	comment.Locale = &locale
	comment.AuthorUserID = authorUserID
	comment.CanResolve = true
	comment.MentionedUserIDs = DecodeMentionIDs(mentionedRaw)
	if resolvedAt != nil {
		formatted := FormatGlossaryTime(*resolvedAt)
		comment.ResolvedAt = &formatted
		var first, last *string
		_ = api.Pool.QueryRow(r.Context(), `select first_name, last_name from users where id=$1`, actor.UserID).Scan(&first, &last)
		comment.ResolvedBy = FormatAuthor(first, last, nil)
	}
	var first, last, email *string
	if authorUserID != nil {
		_ = api.Pool.QueryRow(r.Context(), `select first_name, last_name, email from users where id=$1`, *authorUserID).Scan(&first, &last, &email)
	}
	if actor.TaskScope != nil {
		email = nil
	}
	comment.Author = FormatAuthor(first, last, email)
	return map[string]any{"comment": comment}, 200, nil
}

type stringCommentNotification struct {
	organizationID   string
	projectID        string
	actorUserID      string
	commentID        string
	threadRootID     string
	target           CommentTarget
	sourcePath       string
	targetLocale     string
	text             string
	mentionedUserIDs []string
}

// notifyStringComment tells mentioned people, and everyone already in the thread, about a new
// string comment. Best effort: a failure is logged and never fails the comment.
func (api *Editor) notifyStringComment(r *http.Request, input stringCommentNotification) {
	if err := api.fanOutStringComment(r.Context(), input); err != nil {
		slog.WarnContext(r.Context(), "string_comment_notification_failed",
			"comment_id", input.commentID, "error", err.Error())
	}
}

func (api *Editor) fanOutStringComment(ctx context.Context, input stringCommentNotification) error {
	keyName := FilenameFromSourcePath(input.sourcePath)
	if input.target.KeyID != "" {
		if err := api.Pool.QueryRow(ctx, `select key from project_translation_keys where id=$1`, input.target.KeyID).Scan(&keyName); err != nil {
			return err
		}
	}

	mentioned, err := ResolveAccessibleRecipients(ctx, api.Pool, input.organizationID, input.projectID, input.actorUserID, input.mentionedUserIDs)
	if err != nil {
		return err
	}

	participants := []string{}
	if input.threadRootID != input.commentID {
		participants, err = stringCommentThreadParticipants(ctx, api.Pool, input.threadRootID)
		if err != nil {
			return err
		}
	}
	mentionedSet := map[string]bool{}
	for _, id := range mentioned {
		mentionedSet[id] = true
	}
	others := make([]string, 0, len(participants))
	for _, id := range participants {
		if !mentionedSet[id] {
			others = append(others, id)
		}
	}
	others, err = ResolveAccessibleRecipients(ctx, api.Pool, input.organizationID, input.projectID, input.actorUserID, others)
	if err != nil {
		return err
	}

	payload := map[string]any{
		"issueTitle":       keyName,
		"projectId":        input.projectID,
		"commentId":        input.commentID,
		"commentExcerpt":   CommentExcerpt(input.text),
		"externalStringId": input.target.SegmentID(),
		"sourcePath":       input.sourcePath,
		"targetLocale":     input.targetLocale,
		"threadCommentId":  input.threadRootID,
	}
	if input.target.KeyID != "" {
		payload["translationKeyId"] = input.target.KeyID
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	notificationIDs := make([]string, 0, len(mentioned)+len(others))
	insert := func(recipient, notifType string) error {
		var id string
		err := api.Pool.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, translation_comment_id,
                type, dedupe_key, payload
            ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
            on conflict (recipient_user_id, dedupe_key) do nothing
            returning id::text`,
			input.organizationID, input.projectID, recipient, input.actorUserID, input.commentID,
			notifType, "string_"+notifType+":"+input.commentID+":"+recipient, string(payloadJSON),
		).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		notificationIDs = append(notificationIDs, id)
		return nil
	}
	for _, recipient := range mentioned {
		if err := insert(recipient, "mentioned"); err != nil {
			return err
		}
	}
	for _, recipient := range others {
		if err := insert(recipient, "comment"); err != nil {
			return err
		}
	}
	email := func(ctx context.Context, db DB) {
		StartImmediateNotificationEmails(ctx, db, input.organizationID, input.actorUserID, notificationIDs)
	}
	if api.AfterCommit != nil {
		api.AfterCommit(email)
	} else {
		email(ctx, api.Pool)
	}
	return nil
}

// stringCommentThreadParticipants is everyone who wrote in the thread or was mentioned in it.
func stringCommentThreadParticipants(ctx context.Context, db DB, rootID string) ([]string, error) {
	rows, err := db.Query(ctx, `
        select distinct participant
        from (
            select author_user_id::text as participant
            from project_translation_comments
            where (id = $1 or parent_id = $1) and author_user_id is not null
            union
            select jsonb_array_elements_text(mentioned_user_ids) as participant
            from project_translation_comments
            where id = $1 or parent_id = $1
        ) participants`, rootID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
