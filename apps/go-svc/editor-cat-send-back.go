package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
)

// Send back: a reviewer returns a translated string to the person who translated it. The
// translation keeps its text and becomes rejected, the reviewer's reason is posted as a comment on
// the string, and the translator gets a sent_back notification about that comment.
//
// A translator may change only the strings of their open tasks (editor-cat-task-writes.go), so a
// string sent back after they marked its task done would be closed to them. The send back
// therefore reopens that task, in the transaction that rejects the translation: the translator's
// most recently finished task for people that holds the string in its language goes back to
// waiting_for_review, with its owner kept (pickSentBackTask). Later tasks of its chain are left as
// they are: a task that comes after it and is already open stays open, and marking the reopened
// task done again opens nothing twice, because openWaitingTasks opens only queued tasks.
//
// Someone in a vendor team, or outside the project's team, reaches the string only through an open
// task of theirs. Their done task reopens the same way, and their notification is about that task.
// They may also send a string back themselves, within their open task, when their role approves.
//
// The reason is required: an issue_notifications row must reference exactly one subject (an
// issue, a QA run, a task or a string comment), and the reason's comment is that subject.

const (
	editorCatSendBackStatus = "rejected"
	// editorCatSendBackNotification is the issue_notifications type the translator receives.
	editorCatSendBackNotification = "sent_back"
	// editorCatSendBackReasonMaxBytes matches the limit on any string comment.
	editorCatSendBackReasonMaxBytes = 16384
)

type editorCatSendBackInput struct {
	SourcePath   string `json:"sourcePath"`
	TargetLocale string `json:"targetLocale"`
	// Reason is posted as a comment on the string and quoted in the translator's notification.
	Reason string `json:"reason"`
	// BaseVersion is the version of the translation the reviewer saw. A change since then is
	// refused with stale_base, as on the status route.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
}

type editorCatSendBackResult struct {
	Translation editorCatTranslation `json:"translation"`
	Comment     editorCatComment     `json:"comment"`
	// NotifiedUserIDs is who was told: the string's last human translator, when it is not the
	// reviewer and can open the string, in the project or from an open task of theirs. Empty when
	// nobody was.
	NotifiedUserIDs []string `json:"notifiedUserIds"`
	// ReopenedJobID is the translator's done task that holds the string and was opened again so
	// they can fix it, or null when none was.
	ReopenedJobID *string `json:"reopenedJobId"`
}

// validateEditorCatSendBack checks what the request alone decides, before anything is read.
func validateEditorCatSendBack(actor editorCatActor, externalStringID string, body editorCatSendBackInput) error {
	locale := trimEditorCat(body.TargetLocale)
	if trimEditorCat(externalStringID) == "" || trimEditorCat(body.SourcePath) == "" || locale == "" {
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.BaseVersion != nil && *body.BaseVersion < 0 {
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	reason := trimEditorCat(body.Reason)
	if reason == "" {
		return editorCatFailure(400, "send_back_reason_required", "Say why the string is sent back")
	}
	if len(reason) > editorCatSendBackReasonMaxBytes {
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(locale) || !actor.CanApproveLocale(locale) {
		return editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	return nil
}

// sendBackTranslation handles POST .../files/detail/cat/segments/{externalStringId}/send-back.
func (api *editorCatAPI) sendBackTranslation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatSendBackInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	externalStringID := trimEditorCat(r.PathValue("externalStringId"))
	if err := validateEditorCatSendBack(actor, externalStringID, body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	statusResult, _, err := api.ApplyStatus(r, actor, project, editorCatStatusInput{
		SourcePath:       sourcePath,
		TargetLocale:     targetLocale,
		ExternalStringID: externalStringID,
		Status:           editorCatSendBackStatus,
		BaseVersion:      body.BaseVersion,
		SendBack:         true,
	})
	if err != nil {
		return nil, 0, err
	}
	translation, ok := editorCatResultField[editorCatTranslation](statusResult, "translation")
	if !ok || translation.ExternalTranslationID == nil {
		return nil, 0, errors.New("send back: status result has no translation")
	}
	sentBack, ok := editorCatResultField[sentBackOutcome](statusResult, sentBackOutcomeField)
	if !ok {
		return nil, 0, errors.New("send back: status result has no send back outcome")
	}
	var reopenedJobID *string
	if sentBack.Reopened != nil {
		reopenedJobID = &sentBack.Reopened.ID
	}
	commentResult, _, err := api.ApplyComment(r, actor, project, editorCatCommentInput{
		SourcePath:       sourcePath,
		TargetLocale:     targetLocale,
		ExternalStringID: externalStringID,
		Text:             body.Reason,
		SentBack:         true,
	})
	if err != nil {
		return nil, 0, err
	}
	comment, ok := editorCatResultField[editorCatComment](commentResult, "comment")
	if !ok {
		return nil, 0, errors.New("send back: comment result has no comment")
	}
	notified, err := api.notifySentBack(r.Context(), sentBackNotification{
		organizationID: actor.OrganizationID,
		projectID:      project.ID,
		actorUserID:    actor.UserID,
		translationID:  *translation.ExternalTranslationID,
		commentID:      comment.ExternalCommentID,
		sourcePath:     sourcePath,
		targetLocale:   targetLocale,
		reason:         trimEditorCat(body.Reason),
		recipients:     sentBack.Recipients,
		reopenedJobID:  reopenedJobID,
		taskID:         sentBack.TaskID,
	})
	if err != nil {
		// The string is already back with its translator and the reason is on it; only the inbox
		// entry is missing.
		slog.WarnContext(r.Context(), "string_sent_back_notification_failed",
			"comment_id", comment.ExternalCommentID, "error", err.Error())
	}
	noteRequest(r, "target_locale", targetLocale, "sent_back_notified", len(notified),
		"sent_back_reopened_task", reopenedJobID != nil)
	return editorCatSendBackResult{
		Translation:     translation,
		Comment:         comment,
		NotifiedUserIDs: notified,
		ReopenedJobID:   reopenedJobID,
	}, 200, nil
}

// editorCatResultField reads one field of a handler's map result.
func editorCatResultField[T any](result any, key string) (T, bool) {
	var zero T
	fields, ok := result.(map[string]any)
	if !ok {
		return zero, false
	}
	value, ok := fields[key].(T)
	return value, ok
}

type sentBackNotification struct {
	organizationID string
	projectID      string
	actorUserID    string
	translationID  string
	commentID      string
	sourcePath     string
	targetLocale   string
	reason         string
	// recipients is who is told: the translator returnSentBackString found, or nobody.
	recipients []string
	// reopenedJobID is the task the send back reopened for them, if any.
	reopenedJobID *string
	// taskID is the task the recipient opens the string from when they cannot open the project.
	taskID string
}

// notifySentBack tells the string's last human translator, found by returnSentBackString, that it
// came back, and returns who was told. The notification is about the reason's comment. For someone
// who reaches the string only through their task it is about that task instead: they may read
// notifications about their tasks and no others (notificationAccessSQL).
func (api *editorCatAPI) notifySentBack(ctx context.Context, input sentBackNotification) ([]string, error) {
	recipients := input.recipients
	if len(recipients) == 0 {
		return []string{}, nil
	}
	var keyID, keyName string
	if err := api.Pool.QueryRow(ctx, `
        select k.id::text, k.key
        from project_translations t
        join project_translation_keys k on k.id = t.translation_key_id
        where t.id = $1 and t.organization_id = $2`,
		input.translationID, input.organizationID,
	).Scan(&keyID, &keyName); err != nil {
		return []string{}, err
	}
	payloadJSON, err := json.Marshal(sentBackNotificationPayload(input, keyID, keyName))
	if err != nil {
		return []string{}, err
	}
	var commentID, taskID *string
	if input.taskID != "" {
		taskID = &input.taskID
	} else {
		commentID = &input.commentID
	}
	notified := make([]string, 0, len(recipients))
	notificationIDs := make([]string, 0, len(recipients))
	for _, recipient := range recipients {
		var id string
		err := api.Pool.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, translation_comment_id, job_id,
                type, dedupe_key, payload
            ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
            on conflict (recipient_user_id, dedupe_key) do nothing
            returning id::text`,
			input.organizationID, input.projectID, recipient, input.actorUserID, commentID, taskID,
			editorCatSendBackNotification, sentBackDedupeKey(input.commentID, recipient), string(payloadJSON),
		).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return notified, err
		}
		notified = append(notified, recipient)
		notificationIDs = append(notificationIDs, id)
	}
	startImmediateNotificationEmails(ctx, api.Pool, input.organizationID, input.actorUserID, notificationIDs)
	return notified, nil
}

func sentBackDedupeKey(commentID, recipient string) string {
	return "string_" + editorCatSendBackNotification + ":" + commentID + ":" + recipient
}

// sentBackNotificationPayload has the fields a string comment notification has, so the inbox opens
// the string, plus the status the string went to and the task reopened for the reader, if any.
func sentBackNotificationPayload(input sentBackNotification, keyID, keyName string) map[string]any {
	payload := map[string]any{
		"issueTitle":       keyName,
		"projectId":        input.projectID,
		"commentId":        input.commentID,
		"commentExcerpt":   commentExcerpt(input.reason),
		"translationKeyId": keyID,
		"externalStringId": keyID,
		"sourcePath":       input.sourcePath,
		"targetLocale":     input.targetLocale,
		"threadCommentId":  input.commentID,
		"nextStatus":       editorCatSendBackStatus,
	}
	if input.reopenedJobID != nil {
		payload["reopenedJobId"] = *input.reopenedJobID
	}
	return payload
}
