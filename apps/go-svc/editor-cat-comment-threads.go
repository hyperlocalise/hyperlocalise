package main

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

// String comments in the content editor form one-level threads: a root comment and replies that
// point at it. People can be mentioned, and root comments can be resolved and reopened. Mentions
// and replies notify people in the Inbox (issue_notifications with translation_comment_id).

const editorCatMaxMentions = 20

func normalizeEditorCatMentionIDs(raw []string) []string {
	seen := map[string]bool{}
	ids := make([]string, 0, len(raw))
	for _, value := range raw {
		id := trimEditorCat(value)
		if uuid.Validate(id) != nil || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
		if len(ids) == editorCatMaxMentions {
			break
		}
	}
	return ids
}

func decodeEditorCatMentionIDs(raw []byte) []string {
	ids := []string{}
	if len(raw) == 0 {
		return ids
	}
	if err := json.Unmarshal(raw, &ids); err != nil {
		return []string{}
	}
	return ids
}

func threadRootID(parentID *string, commentID string) string {
	if parentID != nil {
		return *parentID
	}
	return commentID
}

// requireCommentThreadRoot checks that a reply's parent is a root comment on the same string and
// language. It returns nil for a new root comment.
func (api *editorCatAPI) requireCommentThreadRoot(ctx context.Context, actor editorCatActor, project editorCatProject, keyID, targetLocale string, parentCommentID *string) (*string, error) {
	if parentCommentID == nil || trimEditorCat(*parentCommentID) == "" {
		return nil, nil
	}
	parentID, err := parseEditorCatUUID(*parentCommentID)
	if err != nil {
		return nil, err
	}
	var parentOfParent *string
	var commentType string
	err = api.pool.QueryRow(ctx, `
        select parent_id::text, type
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3 and translation_key_id=$4 and target_locale=$5`,
		parentID, actor.organizationID, project.ID, keyID, targetLocale,
	).Scan(&parentOfParent, &commentType)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, editorCatFailure(404, "cat_comment_not_found", "Comment not found")
	}
	if err != nil {
		return nil, err
	}
	if parentOfParent != nil || commentType != "comment" {
		return nil, editorCatFailure(400, "invalid_comment_parent", "Reply to the first comment in the thread")
	}
	return &parentID, nil
}

func (api *editorCatAPI) reopenComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	commentID, err := parseEditorCatUUID(r.PathValue("commentId"))
	if err != nil {
		return nil, 0, err
	}
	return api.setCommentThreadResolved(r, actor, project, commentID, false)
}

// requireCommentThreadResolver refuses to resolve or reopen a thread for anyone canResolveComment
// does not allow, such as another translator.
func (api *editorCatAPI) requireCommentThreadResolver(ctx context.Context, actor editorCatActor, project editorCatProject, commentID string) error {
	var authorUserID *string
	var locale string
	err := api.pool.QueryRow(ctx, `
        select author_user_id::text, target_locale
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3 and type='comment' and parent_id is null`,
		commentID, actor.organizationID, project.ID,
	).Scan(&authorUserID, &locale)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotCommentThreadRoot()
	}
	if err != nil {
		return err
	}
	if actor.canResolveComment("comment", authorUserID, nil, locale) {
		return nil
	}
	return editorCatFailure(403, "forbidden", "Only the person who started this thread or a reviewer can resolve or reopen it")
}

func errNotCommentThreadRoot() error {
	return editorCatFailure(400, "invalid_comment_thread", "Only the first comment in a thread can be resolved")
}

// setCommentThreadResolved resolves or reopens a root string comment's thread.
func (api *editorCatAPI) setCommentThreadResolved(r *http.Request, actor editorCatActor, project editorCatProject, commentID string, resolved bool) (any, int, error) {
	if err := api.requireCommentThreadResolver(r.Context(), actor, project, commentID); err != nil {
		return nil, 0, err
	}
	var comment editorCatComment
	var created time.Time
	var locale string
	var authorUserID *string
	var resolvedAt *time.Time
	var mentionedRaw []byte
	err := synctag.InTx(r.Context(), api.pool, actor.syncTags(), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_comments
            set resolved_at = case when $4 then now() else null end,
                resolved_by_user_id = case when $4 then $5::uuid else null end,
                updated_at = now()
            where id=$1 and organization_id=$2 and project_id=$3 and type='comment' and parent_id is null
            returning id, type, status, text, created_at, target_locale, author_user_id::text, resolved_at, mentioned_user_ids`,
			commentID, actor.organizationID, project.ID, resolved, actor.userID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale, &authorUserID, &resolvedAt, &mentionedRaw)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, errNotCommentThreadRoot()
	}
	if err != nil {
		return nil, 0, err
	}
	createdAt := formatGlossaryTime(created)
	comment.CreatedAt = &createdAt
	comment.Locale = &locale
	comment.AuthorUserID = authorUserID
	comment.CanResolve = true
	comment.MentionedUserIDs = decodeEditorCatMentionIDs(mentionedRaw)
	if resolvedAt != nil {
		formatted := formatGlossaryTime(*resolvedAt)
		comment.ResolvedAt = &formatted
		var first, last *string
		_ = api.pool.QueryRow(r.Context(), `select first_name, last_name from users where id=$1`, actor.userID).Scan(&first, &last)
		comment.ResolvedBy = formatEditorCatAuthor(first, last, nil)
	}
	var first, last, email *string
	if authorUserID != nil {
		_ = api.pool.QueryRow(r.Context(), `select first_name, last_name, email from users where id=$1`, *authorUserID).Scan(&first, &last, &email)
	}
	if actor.taskScope != nil {
		email = nil
	}
	comment.Author = formatEditorCatAuthor(first, last, email)
	return map[string]any{"comment": comment}, 200, nil
}

type stringCommentNotification struct {
	organizationID   string
	projectID        string
	actorUserID      string
	commentID        string
	threadRootID     string
	translationKeyID string
	sourcePath       string
	targetLocale     string
	text             string
	mentionedUserIDs []string
}

// notifyStringComment tells mentioned people, and everyone already in the thread, about a new
// string comment. Best effort: a failure is logged and never fails the comment.
func (api *editorCatAPI) notifyStringComment(r *http.Request, input stringCommentNotification) {
	if err := api.fanOutStringComment(r.Context(), input); err != nil {
		slog.WarnContext(r.Context(), "string_comment_notification_failed",
			"comment_id", input.commentID, "error", err.Error())
	}
}

func (api *editorCatAPI) fanOutStringComment(ctx context.Context, input stringCommentNotification) error {
	var keyName string
	if err := api.pool.QueryRow(ctx, `select key from project_translation_keys where id=$1`, input.translationKeyID).Scan(&keyName); err != nil {
		return err
	}

	mentioned, err := resolveAccessibleRecipients(ctx, api.pool, input.organizationID, input.projectID, input.actorUserID, input.mentionedUserIDs)
	if err != nil {
		return err
	}

	participants := []string{}
	if input.threadRootID != input.commentID {
		participants, err = stringCommentThreadParticipants(ctx, api.pool, input.threadRootID)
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
	others, err = resolveAccessibleRecipients(ctx, api.pool, input.organizationID, input.projectID, input.actorUserID, others)
	if err != nil {
		return err
	}

	payload := map[string]any{
		"issueTitle":       keyName,
		"projectId":        input.projectID,
		"commentId":        input.commentID,
		"commentExcerpt":   commentExcerpt(input.text),
		"translationKeyId": input.translationKeyID,
		"externalStringId": input.translationKeyID,
		"sourcePath":       input.sourcePath,
		"targetLocale":     input.targetLocale,
		"threadCommentId":  input.threadRootID,
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	notificationIDs := make([]string, 0, len(mentioned)+len(others))
	insert := func(recipient, notifType string) error {
		var id string
		err := api.pool.QueryRow(ctx, `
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
	startImmediateNotificationEmails(ctx, api.pool, input.organizationID, input.actorUserID, notificationIDs)
	return nil
}

// stringCommentThreadParticipants is everyone who wrote in the thread or was mentioned in it.
func stringCommentThreadParticipants(ctx context.Context, db dictionaryDB, rootID string) ([]string, error) {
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
