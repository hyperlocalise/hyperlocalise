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
	// reviewer and can still open the project. Empty when nobody was.
	NotifiedUserIDs []string `json:"notifiedUserIds"`
}

func errEditorCatSendBackUntranslated() error {
	return editorCatFailure(409, "cat_send_back_untranslated", "Only a translated string can be sent back")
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
	if !actor.canEditLocale(locale) || !actor.canApproveLocale(locale) {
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
	statusResult, _, err := api.applyStatus(r, actor, project, editorCatStatusInput{
		SourcePath:       sourcePath,
		TargetLocale:     targetLocale,
		ExternalStringID: externalStringID,
		Status:           editorCatSendBackStatus,
		BaseVersion:      body.BaseVersion,
		sendBack:         true,
	})
	if err != nil {
		return nil, 0, err
	}
	translation, ok := editorCatResultField[editorCatTranslation](statusResult, "translation")
	if !ok || translation.ExternalTranslationID == nil {
		return nil, 0, errors.New("send back: status result has no translation")
	}
	commentResult, _, err := api.applyComment(r, actor, project, editorCatCommentInput{
		SourcePath:       sourcePath,
		TargetLocale:     targetLocale,
		ExternalStringID: externalStringID,
		Text:             body.Reason,
	})
	if err != nil {
		return nil, 0, err
	}
	comment, ok := editorCatResultField[editorCatComment](commentResult, "comment")
	if !ok {
		return nil, 0, errors.New("send back: comment result has no comment")
	}
	notified, err := api.notifySentBack(r.Context(), sentBackNotification{
		organizationID: actor.organizationID,
		projectID:      project.ID,
		actorUserID:    actor.userID,
		translationID:  *translation.ExternalTranslationID,
		commentID:      comment.ExternalCommentID,
		sourcePath:     sourcePath,
		targetLocale:   targetLocale,
		reason:         trimEditorCat(body.Reason),
	})
	if err != nil {
		// The string is already back with its translator and the reason is on it; only the inbox
		// entry is missing.
		slog.WarnContext(r.Context(), "string_sent_back_notification_failed",
			"comment_id", comment.ExternalCommentID, "error", err.Error())
	}
	noteRequest(r, "target_locale", targetLocale, "sent_back_notified", len(notified))
	return editorCatSendBackResult{
		Translation:     translation,
		Comment:         comment,
		NotifiedUserIDs: notified,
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
}

// sentBackRecipientSQL finds who wrote the translation's current text: the newest revision that
// changed the text, among those a person made. Status changes (an approval, this send back) keep
// the text and so are passed over.
const sentBackRecipientSQL = `
        select actor_user_id::text
        from (
            select actor_kind, actor_user_id, created_at, id,
                text is distinct from lag(text) over (order by created_at, id) as changed_text
            from project_translation_revisions
            where translation_id = $1 and organization_id = $2
        ) revisions
        where changed_text and actor_kind = 'user' and actor_user_id is not null
        order by created_at desc, id desc
        limit 1`

// notifySentBack tells the string's last human translator that it came back, and returns who was
// told.
func (api *editorCatAPI) notifySentBack(ctx context.Context, input sentBackNotification) ([]string, error) {
	var translator string
	err := api.pool.QueryRow(ctx, sentBackRecipientSQL, input.translationID, input.organizationID).Scan(&translator)
	if errors.Is(err, pgx.ErrNoRows) {
		return []string{}, nil
	}
	if err != nil {
		return []string{}, err
	}
	recipients, err := resolveAccessibleRecipients(ctx, api.pool, input.organizationID, input.projectID, input.actorUserID, []string{translator})
	if err != nil || len(recipients) == 0 {
		return []string{}, err
	}
	var keyID, keyName string
	if err := api.pool.QueryRow(ctx, `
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
	notified := make([]string, 0, len(recipients))
	notificationIDs := make([]string, 0, len(recipients))
	for _, recipient := range recipients {
		var id string
		err := api.pool.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, translation_comment_id,
                type, dedupe_key, payload
            ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
            on conflict (recipient_user_id, dedupe_key) do nothing
            returning id::text`,
			input.organizationID, input.projectID, recipient, input.actorUserID, input.commentID,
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
	startImmediateNotificationEmails(ctx, api.pool, input.organizationID, input.actorUserID, notificationIDs)
	return notified, nil
}

func sentBackDedupeKey(commentID, recipient string) string {
	return "string_" + editorCatSendBackNotification + ":" + commentID + ":" + recipient
}

// sentBackNotificationPayload has the fields a string comment notification has, so the inbox opens
// the string, plus the status the string went to.
func sentBackNotificationPayload(input sentBackNotification, keyID, keyName string) map[string]any {
	return map[string]any{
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
}
