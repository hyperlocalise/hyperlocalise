package contenteditor

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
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
	var resolvedAt, editedAt *time.Time
	var mentionedRaw []byte
	var target CommentTarget
	var wasResolved bool
	err := synctag.InTx(r.Context(), api.Pool, actor.syncTags(), func(tx pgx.Tx) error {
		// Read on its own first, so that resolving a resolved thread again tells nobody.
		if err := tx.QueryRow(r.Context(), `
            select resolved_at is not null, coalesce(translation_key_id::text, ''), coalesce(repository_source_file_id::text, '')
            from project_translation_comments
            where id=$1 and organization_id=$2 and project_id=$3
            for update`, commentID, actor.OrganizationID, project.ID,
		).Scan(&wasResolved, &target.KeyID, &target.FileID); err != nil {
			return err
		}
		return tx.QueryRow(r.Context(), `
            update project_translation_comments
            set resolved_at = case when $4 then now() else null end,
                resolved_by_user_id = case when $4 then $5::uuid else null end,
                updated_at = now()
            where id=$1 and organization_id=$2 and project_id=$3 and type='comment' and parent_id is null
            returning id, type, status, text, created_at, target_locale, author_user_id::text, resolved_at, mentioned_user_ids, edited_at`,
			commentID, actor.OrganizationID, project.ID, resolved, actor.UserID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale, &authorUserID, &resolvedAt, &mentionedRaw, &editedAt)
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
	comment.EditedAt = formatOptionalTime(editedAt)
	actor.SetCommentRights(&comment, locale)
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
	if resolved && !wasResolved {
		api.notifyStringComment(r, stringCommentNotification{
			organizationID: actor.OrganizationID,
			projectID:      project.ID,
			actorUserID:    actor.UserID,
			commentID:      commentID,
			threadRootID:   commentID,
			target:         target,
			targetLocale:   locale,
			text:           comment.Text,
			resolved:       true,
		})
	}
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
	mentionedGroups  MentionedGroups
	// resolved is set when the thread was resolved, and commentID is then its first comment.
	resolved bool
	// onlyMentioned is set when a comment changed: only whoever it mentions now, and did not before,
	// is told.
	onlyMentioned bool
}

func formatOptionalTime(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := FormatGlossaryTime(*value)
	return &formatted
}

// notifyStringComment tells people about a new string comment: whoever it mentions by name or in a group, everyone who
// follows the thread, and the person who works on the string (its translator, or else the owner of an open
// task on it). A resolved thread is news to its followers only. Best effort: a failure is logged and never fails
// the comment.
func (api *Editor) notifyStringComment(r *http.Request, input stringCommentNotification) {
	if err := api.fanOutStringComment(r.Context(), input); err != nil {
		slog.WarnContext(r.Context(), "string_comment_notification_failed",
			"comment_id", input.commentID, "error", err.Error())
	}
}

func (api *Editor) fanOutStringComment(ctx context.Context, input stringCommentNotification) error {
	keyName, fileID, sourcePath, err := commentTargetFile(ctx, api.Pool, input.target)
	if err != nil {
		return err
	}
	if input.sourcePath == "" {
		input.sourcePath = sourcePath
	}
	if input.target.KeyID == "" {
		keyName = FilenameFromSourcePath(input.sourcePath)
	}
	tasks, err := openTaskOwners(ctx, api.Pool, input, fileID)
	if err != nil {
		return err
	}
	told := map[string]bool{input.actorUserID: true}
	reach := func(candidates []string) ([]stringCommentRecipient, error) {
		recipients := []stringCommentRecipient{}
		for _, userID := range candidates {
			if userID == "" || told[userID] {
				continue
			}
			taskID, ok, err := reachStringCommentReader(ctx, api.Pool, input, tasks, userID)
			if err != nil {
				return nil, err
			}
			if ok {
				told[userID] = true
				recipients = append(recipients, stringCommentRecipient{userID: userID, taskID: taskID})
			}
		}
		return recipients, nil
	}

	mentioned, err := reach(input.mentionedUserIDs)
	if err != nil {
		return err
	}
	groupMembers, err := input.mentionedGroups.Members(ctx, api.Pool, input.organizationID, input.projectID)
	if err != nil {
		return err
	}
	for _, userID := range groupMembers {
		if !told[userID] {
			told[userID] = true
			mentioned = append(mentioned, stringCommentRecipient{userID: userID})
		}
	}
	if input.mentionedGroups.Everyone {
		// Whoever has the string now is part of everyone, also from a vendor team.
		owners := make([]string, 0, len(tasks))
		for _, task := range tasks {
			owners = append(owners, task.ownerUserID)
		}
		working, err := reach(owners)
		if err != nil {
			return err
		}
		mentioned = append(mentioned, working...)
	}
	translator, err := stringTranslator(ctx, api.Pool, input)
	if err != nil {
		return err
	}
	var others []stringCommentRecipient
	if input.onlyMentioned {
		// Everyone else heard of the comment when it was written.
	} else if input.resolved || input.threadRootID != input.commentID {
		participants, err := stringCommentThreadParticipants(ctx, api.Pool, input.threadRootID)
		if err != nil {
			return err
		}
		followers, left, err := threadChoices(ctx, api.Pool, input.threadRootID)
		if err != nil {
			return err
		}
		workers := []string{translator}
		for _, task := range tasks {
			workers = append(workers, task.ownerUserID)
		}
		workers, err = toldAboutStringComment(ctx, api.Pool, input.threadRootID, workers)
		if err != nil {
			return err
		}
		candidates := slices.Concat(participants, followers, workers)
		candidates = slices.DeleteFunc(candidates, func(userID string) bool { return slices.Contains(left, userID) })
		others, err = reach(candidates)
		if err != nil {
			return err
		}
	} else {
		others, err = reach([]string{translator})
		if err != nil {
			return err
		}
		// Without a translator to tell, whoever has the string now. One person is enough.
		for _, task := range tasks {
			if len(mentioned)+len(others) > 0 {
				break
			}
			others, err = reach([]string{task.ownerUserID})
			if err != nil {
				return err
			}
		}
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
	insert := func(recipient stringCommentRecipient, notifType string) error {
		// A notification has one subject: the comment, or the task its reader opens the string from.
		var commentID, taskID *string
		if recipient.taskID != "" {
			taskID = &recipient.taskID
		} else {
			commentID = &input.commentID
		}
		var id string
		err := api.Pool.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, translation_comment_id, job_id,
                type, dedupe_key, payload
            ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
            on conflict (recipient_user_id, dedupe_key) do update set
                actor_user_id = excluded.actor_user_id, read_at = null, emailed_at = null, slacked_at = null, created_at = now()
            -- A thread can be resolved, opened again and resolved once more. A comment is news once.
            where excluded.type = '`+threadResolvedNotification+`'
            returning id::text`,
			input.organizationID, input.projectID, recipient.userID, input.actorUserID, commentID, taskID,
			notifType, stringNotificationDedupeKey(notifType, input.commentID, recipient.userID), string(payloadJSON),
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
	news := "comment"
	if input.resolved {
		news = threadResolvedNotification
	}
	for _, recipient := range others {
		if err := insert(recipient, news); err != nil {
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

// threadResolvedNotification is the type of the notification that a thread its reader follows was
// resolved. Keep it in the web app's IssueNotificationType.
const threadResolvedNotification = "comment_resolved"

// stringNotificationDedupeKey is the dedupe key of a notification about a string comment, a sent
// back string's reason included.
func stringNotificationDedupeKey(notifType, commentID, recipientUserID string) string {
	return "string_" + notifType + ":" + commentID + ":" + recipientUserID
}

// stringCommentRecipient is someone to tell about a string comment. taskID is the task they open the
// string from, for someone who cannot open the project.
type stringCommentRecipient struct {
	userID, taskID string
}

// openStringTask is an open task that covers the string or file of a comment.
type openStringTask struct {
	ownerUserID, id string
	// onFile is set for a task on a file, which its owner can open without the project.
	onFile bool
}

func openTaskOwners(ctx context.Context, db DB, input stringCommentNotification, fileID string) ([]openStringTask, error) {
	rows, err := db.Query(ctx, taskaudience.OpenTaskOwnersSQL(),
		input.organizationID, input.projectID, input.targetLocale, input.target.KeyID, fileID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (openStringTask, error) {
		var task openStringTask
		err := row.Scan(&task.ownerUserID, &task.id, &task.onFile)
		return task, err
	})
}

// reachStringCommentReader says whether a person can read the comment, by the rule a string sent back
// follows: they work on the project, or they have an open task on the string, as someone in a vendor
// team does. The task's id is returned only for the second.
func reachStringCommentReader(ctx context.Context, db DB, input stringCommentNotification, tasks []openStringTask, userID string) (string, bool, error) {
	opensProject, err := UserHasIssueProjectAccess(ctx, db, input.organizationID, input.projectID, userID)
	if err != nil || opensProject {
		return "", opensProject, err
	}
	for _, task := range tasks {
		if task.ownerUserID != userID || !task.onFile {
			continue
		}
		member, err := isActiveMember(ctx, db, input.organizationID, userID)
		return task.id, member, err
	}
	return "", false, nil
}

// stringTranslator is who wrote the string's current text in the comment's language, or "".
func stringTranslator(ctx context.Context, db DB, input stringCommentNotification) (string, error) {
	if input.target.KeyID == "" {
		return "", nil
	}
	var translationID, translator string
	err := db.QueryRow(ctx, `
        select id::text from project_translations
        where organization_id = $1 and translation_key_id = $2 and target_locale = $3`,
		input.organizationID, input.target.KeyID, input.targetLocale).Scan(&translationID)
	if err == nil {
		err = db.QueryRow(ctx, sentBackRecipientSQL, translationID, input.organizationID).Scan(&translator)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return translator, err
}

// firstCommentDedupeKeys are the dedupe keys of the notifications that tell someone about a thread's
// first comment because the string is theirs, or was sent back to them.
func firstCommentDedupeKeys(rootID, userID string) []string {
	return []string{stringNotificationDedupeKey("comment", rootID, userID), stringNotificationDedupeKey("sent_back", rootID, userID)}
}

// toldAboutStringComment keeps the people who were told about the thread's first comment because the
// string is theirs, or who got the string back with it. They hear how the thread goes on.
func toldAboutStringComment(ctx context.Context, db DB, rootID string, userIDs []string) ([]string, error) {
	keys := make([]string, 0, 2*len(userIDs))
	for _, userID := range userIDs {
		if userID != "" {
			keys = append(keys, firstCommentDedupeKeys(rootID, userID)...)
		}
	}
	if len(keys) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select distinct recipient_user_id::text from issue_notifications
        where recipient_user_id = any(array_remove($1::text[], '')::uuid[]) and dedupe_key = any($2::text[])`,
		userIDs, keys)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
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
