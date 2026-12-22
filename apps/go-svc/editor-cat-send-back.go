package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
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
// The reason is required: an issue_notifications row must reference exactly one subject (an
// issue, a QA run, a task or a string comment), and the reason's comment is that subject.

const (
	editorCatSendBackStatus = "rejected"
	// editorCatSendBackNotification is the issue_notifications type the translator receives.
	editorCatSendBackNotification = "sent_back"
	// editorCatSendBackReasonMaxBytes matches the limit on any string comment.
	editorCatSendBackReasonMaxBytes = 16384
	// sentBackOutcomeField is the key of applyStatus's result that carries a send back's outcome.
	sentBackOutcomeField = "sentBack"
	// sentBackReopenedStatus is the status a task for people is in while its owner works on it,
	// and the one markJobDone moves it out of.
	sentBackReopenedStatus = "waiting_for_review"
	// sentBackDoneStatus is the status markJobDone gives a finished task.
	sentBackDoneStatus = "succeeded"
	// sentBackJobReopenedEvent is the activity log event of a task a send back reopened.
	sentBackJobReopenedEvent = "job_reopened"
	// maxSentBackTaskCandidates bounds the tasks read for one send back.
	maxSentBackTaskCandidates = 100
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
	// ReopenedJobID is the translator's done task that holds the string and was opened again so
	// they can fix it, or null when none was.
	ReopenedJobID *string `json:"reopenedJobId"`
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
	sentBack, ok := editorCatResultField[sentBackOutcome](statusResult, sentBackOutcomeField)
	if !ok {
		return nil, 0, errors.New("send back: status result has no send back outcome")
	}
	var reopenedJobID *string
	if sentBack.reopened != nil {
		reopenedJobID = &sentBack.reopened.ID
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
		recipients:     sentBack.recipients,
		reopenedJobID:  reopenedJobID,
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

// notifySentBack tells the string's last human translator, found by returnSentBackString, that it
// came back, and returns who was told.
func (api *editorCatAPI) notifySentBack(ctx context.Context, input sentBackNotification) ([]string, error) {
	recipients := input.recipients
	if len(recipients) == 0 {
		return []string{}, nil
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

// sentBackOutcome is what a send back did in its transaction: who it goes back to and the task it
// reopened for them.
type sentBackOutcome struct {
	// recipients is the string's last human translator when they are not the reviewer and can
	// still open the project, or nobody.
	recipients []string
	reopened   *sentBackTaskCandidate
}

// sentBackTaskCandidate is a task of the translator that holds the sent-back string in its
// language, as pickSentBackTask sees it.
type sentBackTaskCandidate struct {
	ID           string
	Kind         string
	Status       string
	TaskStep     *string
	OwnerUserID  *string
	AssigneeType *string
	External     bool
	CompletedAt  *time.Time
}

// forPeopleOwnedBy reports whether the task is a translate, post-edit or proofread task that the
// person holds: not an AI or agent job, and not a provider's.
func (c sentBackTaskCandidate) forPeopleOwnedBy(userID string) bool {
	return c.TaskStep != nil && *c.TaskStep != "" &&
		(c.AssigneeType == nil || *c.AssigneeType != "agent") &&
		!c.External &&
		c.OwnerUserID != nil && *c.OwnerUserID == userID
}

// pickSentBackTask chooses the task a send back reopens for the translator: among their tasks for
// people that hold the string in its language, the one marked done most recently (the latest
// completed_at, then the highest id). It picks none when one of those tasks is still open, as the
// translator can already fix the string there, and never reopens a cancelled or failed task, an
// agent's, a provider's, or someone else's.
func pickSentBackTask(candidates []sentBackTaskCandidate, translator string) (sentBackTaskCandidate, bool) {
	var picked sentBackTaskCandidate
	found := false
	for _, candidate := range candidates {
		if !candidate.forPeopleOwnedBy(translator) {
			continue
		}
		if candidate.Status == sentBackReopenedStatus {
			return sentBackTaskCandidate{}, false
		}
		if candidate.Status != sentBackDoneStatus {
			continue
		}
		if !found || finishedLater(candidate, picked) {
			picked = candidate
			found = true
		}
	}
	return picked, found
}

// finishedLater reports whether task a was marked done after task b. A task with no completion
// time counts as the oldest; equal times fall to the higher id, so the choice is stable.
func finishedLater(a, b sentBackTaskCandidate) bool {
	switch {
	case a.CompletedAt == nil && b.CompletedAt == nil:
		return a.ID > b.ID
	case a.CompletedAt == nil:
		return false
	case b.CompletedAt == nil:
		return true
	case !a.CompletedAt.Equal(*b.CompletedAt):
		return a.CompletedAt.After(*b.CompletedAt)
	default:
		return a.ID > b.ID
	}
}

// sentBackTaskCandidatesSQL lists the tasks owned by the user ($3) in the project ($2) and
// organization ($1) that name the language ($4) and hold the string ($5), whatever their status:
// a task on chosen strings holds the strings it lists, a task on a file every string of its file,
// as for taskaudience.OwnedTaskKeysSQL. pickSentBackTask decides which, if any, to reopen.
func sentBackTaskCandidatesSQL() string {
	return fmt.Sprintf(`with owned_task as (
            select j.id from jobs j
            where j.organization_id = $1 and j.project_id = $2 and j.owner_user_id = $3::uuid
                and exists (
                    select 1 from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb)) tl(locale)
                    where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim($4::text), '_', '-')))
        ), holding_task as (
            select jk.job_id as id
            from translation_job_keys jk
            join owned_task on owned_task.id = jk.job_id
            where jk.translation_key_id = $5::uuid
            union
            select j.id
            from owned_task
            join jobs j on j.id = owned_task.id
            %[1]s
            join project_translation_keys wk on wk.repository_source_file_id = sf.id
            where wk.id = $5::uuid
                and coalesce(j.input_payload->>'sourceFileId', '') <> ''
        )
        select j.id, j.kind::text, j.status::text, %[2]s, j.owner_user_id::text, j.assignee_type::text,
            exists (select 1 from external_job_details x where x.job_id = j.id), j.completed_at
        from jobs j
        join holding_task on holding_task.id = j.id
        order by j.completed_at desc nulls last, j.id desc
        limit %[3]d`, taskFileJoinSQL, taskStepSQL, maxSentBackTaskCandidates)
}

// returnSentBackString runs in the send back's transaction, after the translation was rejected.
// It finds who the string goes back to, its last human translator when they are not the reviewer
// and can still open the project, and reopens their done task that holds the string
// (pickSentBackTask): the task goes back to waiting_for_review with its owner kept, and loses the
// completion markJobDone gave it. The change is recorded in job_change_events, so the job lists
// and the job change pump see it.
func returnSentBackString(ctx context.Context, tx pgx.Tx, actor editorCatActor, projectID, translationID, keyID, locale string) (sentBackOutcome, error) {
	outcome := sentBackOutcome{recipients: []string{}}
	var translator string
	err := tx.QueryRow(ctx, sentBackRecipientSQL, translationID, actor.organizationID).Scan(&translator)
	if errors.Is(err, pgx.ErrNoRows) {
		return outcome, nil
	}
	if err != nil {
		return outcome, fmt.Errorf("read sent back translator: %w", err)
	}
	recipients, err := resolveAccessibleRecipients(ctx, tx, actor.organizationID, projectID, actor.userID, []string{translator})
	if err != nil {
		return outcome, fmt.Errorf("check sent back translator: %w", err)
	}
	if len(recipients) == 0 {
		return outcome, nil
	}
	outcome.recipients = recipients
	if !isUUID36(canonicalEditorCatID(keyID)) {
		return outcome, nil
	}
	rows, err := tx.Query(ctx, sentBackTaskCandidatesSQL(), actor.organizationID, projectID, translator, locale, canonicalEditorCatID(keyID))
	if err != nil {
		return outcome, fmt.Errorf("read sent back tasks: %w", err)
	}
	candidates, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (sentBackTaskCandidate, error) {
		var c sentBackTaskCandidate
		err := row.Scan(&c.ID, &c.Kind, &c.Status, &c.TaskStep, &c.OwnerUserID, &c.AssigneeType, &c.External, &c.CompletedAt)
		return c, err
	})
	if err != nil {
		return outcome, fmt.Errorf("read sent back tasks: %w", err)
	}
	task, ok := pickSentBackTask(candidates, translator)
	if !ok {
		return outcome, nil
	}
	// Undo what markJobDone set. The status is checked again under the row lock: a task changed
	// since the read is left alone.
	reopened, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'waiting_for_review', outcome_payload = null, last_error = null,
            completed_at = null, updated_at = now()`,
		`j.id = $1 and j.organization_id = $2 and j.status = 'succeeded' and j.owner_user_id = $3::uuid`,
		task.ID, actor.organizationID, translator)
	if err != nil {
		return outcome, fmt.Errorf("reopen sent back task: %w", err)
	}
	if len(reopened) == 1 {
		task.Status = sentBackReopenedStatus
		task.CompletedAt = nil
		outcome.reopened = &task
	}
	return outcome, nil
}

// recordSentBackTaskReopened records a task a send back reopened, after the transaction
// committed: the activity log event, and Reports, which counts the task as open again. Neither
// fails the send back.
func (api *editorCatAPI) recordSentBackTaskReopened(ctx context.Context, actor editorCatActor, projectID, keyID, targetLocale string, task sentBackTaskCandidate) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobFollowUpTimeout)
	defer cancel()
	if err := nativejob.CaptureStatus(ctx, api.pool, actor.organizationID, task.ID, sentBackReopenedStatus); err != nil {
		slog.WarnContext(ctx, "reporting_job_status_capture_failed",
			"organization_id", actor.organizationID, "job_id", task.ID, "error", err)
	}
	encoded, err := json.Marshal(sentBackTaskReopenedPayload(projectID, keyID, targetLocale, task))
	if err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", sentBackJobReopenedEvent)
		return
	}
	if _, err := api.pool.Exec(ctx, `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        ) values ($1,'user',$2,$3,'job',$4,$5::jsonb)`,
		actor.organizationID, actor.userID, sentBackJobReopenedEvent, task.ID, encoded,
	); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", sentBackJobReopenedEvent)
	}
}

// sentBackTaskReopenedPayload is the job_reopened activity payload: the job fields every job event
// carries, and the string whose send back reopened it.
func sentBackTaskReopenedPayload(projectID, keyID, targetLocale string, task sentBackTaskCandidate) map[string]any {
	payload := map[string]any{
		"jobId":            task.ID,
		"kind":             task.Kind,
		"projectId":        projectID,
		"status":           sentBackReopenedStatus,
		"externalStringId": keyID,
		"targetLocale":     targetLocale,
	}
	for key, value := range taskStepExtra(task.TaskStep) {
		payload[key] = value
	}
	return payload
}
