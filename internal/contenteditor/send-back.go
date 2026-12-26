package contenteditor

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

const (
	// SentBackOutcomeField is the key of ApplyStatus's result that carries a send back's outcome.
	SentBackOutcomeField = "sentBack"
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

func errEditorCatSendBackUntranslated() error {
	return Failure(409, "cat_send_back_untranslated", "Only a translated string can be sent back")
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

// SentBackOutcome is what a send back did in its transaction: who it goes back to and the task it
// reopened for them.
type SentBackOutcome struct {
	// Recipients is the string's last human translator when they are not the reviewer and can
	// open the string, or nobody.
	Recipients []string
	Reopened   *SentBackTaskCandidate
	// TaskID is the open task the recipient opens the string from when their tasks are their only
	// way into the project, as for someone in a vendor team. Empty when they can open the project.
	TaskID string
}

// SentBackTaskCandidate is a task of the translator that holds the sent-back string in its
// language, as PickSentBackTask sees it.
type SentBackTaskCandidate struct {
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
func (c SentBackTaskCandidate) forPeopleOwnedBy(userID string) bool {
	return c.TaskStep != nil && *c.TaskStep != "" &&
		(c.AssigneeType == nil || *c.AssigneeType != "agent") &&
		!c.External &&
		c.OwnerUserID != nil && *c.OwnerUserID == userID
}

// PickSentBackTask chooses the task a send back reopens for the translator: among their tasks for
// people that hold the string in its language, the one marked done most recently (the latest
// completed_at, then the highest id). It picks none when one of those tasks is still open, as the
// translator can already fix the string there, and never reopens a cancelled or failed task, an
// agent's, a provider's, or someone else's.
func PickSentBackTask(candidates []SentBackTaskCandidate, translator string) (SentBackTaskCandidate, bool) {
	var picked SentBackTaskCandidate
	found := false
	for _, candidate := range candidates {
		if !candidate.forPeopleOwnedBy(translator) {
			continue
		}
		if candidate.Status == sentBackReopenedStatus {
			return SentBackTaskCandidate{}, false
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

// openSentBackTask returns the id of a task for people the translator holds open on the string, or
// "" when they have none.
func openSentBackTask(candidates []SentBackTaskCandidate, translator string) string {
	for _, candidate := range candidates {
		if candidate.forPeopleOwnedBy(translator) && candidate.Status == sentBackReopenedStatus {
			return candidate.ID
		}
	}
	return ""
}

// finishedLater reports whether task a was marked done after task b. A task with no completion
// time counts as the oldest; equal times fall to the higher id, so the choice is stable.
func finishedLater(a, b SentBackTaskCandidate) bool {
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
// as for taskaudience.OwnedTaskKeysSQL. PickSentBackTask decides which, if any, to reopen.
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
        limit %[3]d`, TaskFileJoinSQL, TaskStepSQL, maxSentBackTaskCandidates)
}

// returnSentBackString runs in the send back's transaction, after the translation was rejected.
// It finds who the string goes back to, its last human translator when they are not the reviewer,
// and reopens their done task that holds the string (PickSentBackTask): the task goes back to
// waiting_for_review with its owner kept, and loses the completion markJobDone gave it. The change
// is recorded in job_change_events, so the job lists and the job change pump see it.
//
// Someone who cannot open the project, in a vendor team or outside the project's team, reaches the
// string only through an open task of theirs. The string goes back to them when they hold such a
// task or the send back reopens one, and to nobody otherwise.
func returnSentBackString(ctx context.Context, tx pgx.Tx, actor Actor, projectID, translationID, keyID, locale string) (SentBackOutcome, error) {
	outcome := SentBackOutcome{Recipients: []string{}}
	var translator string
	err := tx.QueryRow(ctx, sentBackRecipientSQL, translationID, actor.OrganizationID).Scan(&translator)
	if errors.Is(err, pgx.ErrNoRows) {
		return outcome, nil
	}
	if err != nil {
		return outcome, fmt.Errorf("read sent back translator: %w", err)
	}
	if translator == actor.UserID {
		return outcome, nil
	}
	opensProject, err := UserHasIssueProjectAccess(ctx, tx, actor.OrganizationID, projectID, translator)
	if err != nil {
		return outcome, fmt.Errorf("check sent back translator: %w", err)
	}
	if opensProject {
		outcome.Recipients = []string{translator}
	} else {
		member, err := isActiveMember(ctx, tx, actor.OrganizationID, translator)
		if err != nil {
			return outcome, fmt.Errorf("check sent back translator: %w", err)
		}
		if !member {
			return outcome, nil
		}
	}
	if !IsUUID36(CanonicalID(keyID)) {
		return outcome, nil
	}
	candidates, err := readSentBackTaskCandidates(ctx, tx, actor.OrganizationID, projectID, translator, locale, CanonicalID(keyID))
	if err != nil {
		return outcome, err
	}
	if task, ok := PickSentBackTask(candidates, translator); ok {
		outcome.Reopened, err = reopenSentBackTask(ctx, tx, actor, translator, task)
		if err != nil {
			return outcome, err
		}
	}
	if opensProject {
		return outcome, nil
	}
	outcome.TaskID = openSentBackTask(candidates, translator)
	if outcome.Reopened != nil {
		outcome.TaskID = outcome.Reopened.ID
	}
	if outcome.TaskID != "" {
		outcome.Recipients = []string{translator}
	}
	return outcome, nil
}

// isActiveMember reports whether the person is still in the workspace.
func isActiveMember(ctx context.Context, db DB, organizationID, userID string) (bool, error) {
	var member bool
	err := db.QueryRow(ctx, `
        select exists(
            select 1 from organization_memberships m
            where m.organization_id = $1 and m.user_id = $2 and `+ActiveOrgMembershipSQL+`
        )`, organizationID, userID).Scan(&member)
	return member, err
}

func readSentBackTaskCandidates(ctx context.Context, tx pgx.Tx, organizationID, projectID, translator, locale, keyID string) ([]SentBackTaskCandidate, error) {
	rows, err := tx.Query(ctx, sentBackTaskCandidatesSQL(), organizationID, projectID, translator, locale, keyID)
	if err != nil {
		return nil, fmt.Errorf("read sent back tasks: %w", err)
	}
	candidates, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (SentBackTaskCandidate, error) {
		var c SentBackTaskCandidate
		err := row.Scan(&c.ID, &c.Kind, &c.Status, &c.TaskStep, &c.OwnerUserID, &c.AssigneeType, &c.External, &c.CompletedAt)
		return c, err
	})
	if err != nil {
		return nil, fmt.Errorf("read sent back tasks: %w", err)
	}
	return candidates, nil
}

// reopenSentBackTask undoes what markJobDone set. The status is checked again under the row lock:
// a task changed since the read is left alone, and nil is returned.
func reopenSentBackTask(ctx context.Context, tx pgx.Tx, actor Actor, translator string, task SentBackTaskCandidate) (*SentBackTaskCandidate, error) {
	reopened, err := jobwrite.UpdateTracked(ctx, tx, actor.UserID, `
            status = 'waiting_for_review', outcome_payload = null, last_error = null,
            completed_at = null, updated_at = now()`,
		`j.id = $1 and j.organization_id = $2 and j.status = 'succeeded' and j.owner_user_id = $3::uuid`,
		task.ID, actor.OrganizationID, translator)
	if err != nil {
		return nil, fmt.Errorf("reopen sent back task: %w", err)
	}
	if len(reopened) != 1 {
		return nil, nil
	}
	task.Status = sentBackReopenedStatus
	task.CompletedAt = nil
	return &task, nil
}

// recordSentBackTaskReopened records a task a send back reopened, after the transaction
// committed: the activity log event, and Reports, which counts the task as open again. Neither
// fails the send back.
func (api *Editor) recordSentBackTaskReopened(ctx context.Context, actor Actor, projectID, keyID, targetLocale string, task SentBackTaskCandidate) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), JobFollowUpTimeout)
	defer cancel()
	if err := nativejob.CaptureStatus(ctx, api.Pool, actor.OrganizationID, task.ID, sentBackReopenedStatus); err != nil {
		slog.WarnContext(ctx, "reporting_job_status_capture_failed",
			"organization_id", actor.OrganizationID, "job_id", task.ID, "error", err)
	}
	encoded, err := json.Marshal(SentBackTaskReopenedPayload(projectID, keyID, targetLocale, task))
	if err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", sentBackJobReopenedEvent)
		return
	}
	if _, err := api.Pool.Exec(ctx, `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        ) values ($1,'user',$2,$3,'job',$4,$5::jsonb)`,
		actor.OrganizationID, actor.UserID, sentBackJobReopenedEvent, task.ID, encoded,
	); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", sentBackJobReopenedEvent)
	}
}

// SentBackTaskReopenedPayload is the job_reopened activity payload: the job fields every job event
// carries, and the string whose send back reopened it.
func SentBackTaskReopenedPayload(projectID, keyID, targetLocale string, task SentBackTaskCandidate) map[string]any {
	payload := map[string]any{
		"jobId":            task.ID,
		"kind":             task.Kind,
		"projectId":        projectID,
		"status":           sentBackReopenedStatus,
		"externalStringId": keyID,
		"targetLocale":     targetLocale,
	}
	for key, value := range TaskStepExtra(task.TaskStep) {
		payload[key] = value
	}
	return payload
}
