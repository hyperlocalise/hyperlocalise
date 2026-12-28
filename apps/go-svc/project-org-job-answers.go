package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// Accept or decline a task for people (docs/adr/2026-12-24-accept-decline-tasks-design.md). The
// answer is kept in job_task_answers. Accepting tells the managers the work is taken on; it is not
// needed to start. Declining takes the task off its owner, or off the Available list of someone who
// could have claimed it, and tells the people who can give it to someone else when nobody is left.

const (
	maxDeclineReasonLength = 500
	jobDeclinedNotice      = "job_declined"
	// maxDeclineManagers is how many localization managers hear, as MAX_UNCLAIMED_MANAGER_RECIPIENTS
	// in the web app's job-notifications.ts.
	maxDeclineManagers = 50
)

// taskDecline is one person who declined a task, for its page.
type taskDecline struct {
	UserID     string  `json:"userId"`
	Name       string  `json:"name"`
	Reason     *string `json:"reason"`
	DeclinedAt string  `json:"declinedAt"`
}

// loadTaskDeclines lists who declined a task, latest first, for someone who reaches the job through
// its project. Whoever sees it only because it was given or offered to them gets none: who else
// was asked is not theirs to read.
func loadTaskDeclines(ctx context.Context, db dictionaryDB, actor projectActor, jobID string) ([]taskDecline, error) {
	if actor.isVendor() {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select u.id::text, coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email),
            jta.reason, jta.answered_at
        from jobs j
        join job_task_answers jta on jta.job_id = j.id and jta.answer = 'declined'
        join users u on u.id = jta.user_id
        where j.id = $4 and `+overviewJobsVisibleSQL()+`
        order by jta.answered_at desc, u.id`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID)
	if err != nil {
		return nil, fmt.Errorf("list task declines: %w", err)
	}
	declines, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (taskDecline, error) {
		var decline taskDecline
		var at time.Time
		err := row.Scan(&decline.UserID, &decline.Name, &decline.Reason, &at)
		decline.DeclinedAt = formatPublicJobTime(at)
		return decline, err
	})
	if err != nil {
		return nil, fmt.Errorf("list task declines: %w", err)
	}
	return declines, nil
}

// orgJobAcceptHandler: the owner of an open or waiting task for people says they will do it. Safe to
// repeat. Open to vendors.
func (api *projectAPI) orgJobAcceptHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var kind string
	var projectID, taskStep *string
	err = tx.QueryRow(ctx, `
        select j.kind::text, j.project_id, `+taskStepSQL+`
        from jobs j
        where j.id = $3 and j.organization_id = $1 and j.owner_user_id = $2::uuid and `+taskaudience.TaskSQL()+`
        for update of j`, actor.organizationID, actor.userID, jobID).Scan(&kind, &projectID, &taskStep)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, explainUnanswerableTask(ctx, tx, actor, jobID)
	}
	if err != nil {
		return nil, 0, fmt.Errorf("lock accepted task: %w", err)
	}
	tag, err := tx.Exec(ctx, taskaudience.AcceptTaskSQL, jobID, actor.userID)
	if err != nil {
		return nil, 0, fmt.Errorf("accept task: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit task acceptance: %w", err)
	}
	if tag.RowsAffected() > 0 {
		api.publishJobActivity(ctx, actor, "job_accepted", jobID, kind, projectID, taskStepExtra(taskStep))
	}
	return taskJobEnvelope(jobID, &actor.userID), http.StatusOK, nil
}

// orgJobDeclineHandler: someone says no to a task given to them, or to one they could claim. An
// owned task loses its owner: a direct one then waits for a manager, a claim one goes back to the
// rest of its audience, and an auto one is given to someone else in it. Open to vendors.
func (api *projectAPI) orgJobDeclineHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	reason, err := readDeclineReason(r)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Theirs, or theirs to claim. The lock keeps a claim or a new owner from landing in between.
	var task declinedTask
	var owned bool
	err = tx.QueryRow(ctx, `
        select j.id, j.kind::text, j.project_id, `+taskStepSQL+`, j.assignment_mode::text,
            j.input_payload->'metadata'->>'title', j.input_payload->'targetLocales', j.due_at,
            coalesce(j.owner_user_id = $2::uuid, false)
        from jobs j
        where j.id = $3 and j.organization_id = $1
            and ((j.owner_user_id = $2::uuid and `+taskaudience.TaskSQL()+`) or `+availableTaskSQL(1, 2)+`)
        for update of j`, actor.organizationID, actor.userID, jobID,
	).Scan(&task.id, &task.kind, &task.projectID, &task.step, &task.assignmentMode, &task.title, &task.locales, &task.dueAt, &owned)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, explainUnanswerableTask(ctx, tx, actor, jobID)
	}
	if err != nil {
		return nil, 0, fmt.Errorf("lock declined task: %w", err)
	}
	if owned {
		if _, err := updateJobsTracked(ctx, tx, actor.userID,
			`owner_user_id = null, assignee_type = null, updated_at = now()`,
			`j.id = $1 and j.organization_id = $2`, jobID, actor.organizationID); err != nil {
			return nil, 0, err
		}
		if err := recordJobAssigneeChange(ctx, tx, actor, jobID, &jobAssignee{Kind: "user", UserID: actor.userID}); err != nil {
			return nil, 0, err
		}
	}
	if _, err := tx.Exec(ctx, `
        insert into job_task_answers (job_id, user_id, organization_id, answer, reason)
        values ($1, $2::uuid, $3::uuid, 'declined', $4)
        on conflict (job_id, user_id) do update
            set answer = 'declined', reason = excluded.reason, answered_at = now()`,
		jobID, actor.userID, actor.organizationID, reason); err != nil {
		return nil, 0, fmt.Errorf("decline task: %w", err)
	}
	notificationIDs, err := notifyTaskDeclined(ctx, tx, actor, task, reason)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit task decline: %w", err)
	}

	var nextOwner *string
	if owned && task.assignmentMode == "auto" {
		nextOwner = api.autoAssignTask(ctx, actor, jobID, true)
	}
	api.publishJobActivity(ctx, actor, "job_declined", jobID, task.kind, task.projectID, taskStepExtra(task.step))
	startImmediateNotificationEmails(ctx, api.pool, actor.organizationID, actor.userID, notificationIDs)
	return taskJobEnvelope(jobID, nextOwner), http.StatusOK, nil
}

// readDeclineReason reads the optional reason. The body may be left out.
func readDeclineReason(r *http.Request) (*string, error) {
	if r.Body == nil || r.ContentLength == 0 {
		return nil, nil
	}
	var body struct {
		Reason *string `json:"reason"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, err
	}
	if body.Reason == nil {
		return nil, nil
	}
	reason := strings.TrimSpace(*body.Reason)
	if reason == "" {
		return nil, nil
	}
	if utf16Length(reason) > maxDeclineReasonLength {
		return nil, projectFailure(http.StatusBadRequest, "invalid_decline_reason", "The reason can have at most 500 characters")
	}
	return &reason, nil
}

// explainUnanswerableTask says why the person cannot answer the task: it is theirs but finished or
// not a task for people, or it is not theirs to answer.
func explainUnanswerableTask(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) error {
	var owned bool
	if err := tx.QueryRow(ctx, `select exists (select 1 from jobs j
            where j.id = $3 and j.organization_id = $1 and j.owner_user_id = $2::uuid)`,
		actor.organizationID, actor.userID, jobID).Scan(&owned); err != nil {
		return fmt.Errorf("explain task answer: %w", err)
	}
	if owned {
		return projectFailure(http.StatusConflict, "job_action_unavailable", "Only an open or waiting job for people can be accepted or declined")
	}
	return projectJobNotFound()
}

type declinedTask struct {
	id, kind, assignmentMode string
	projectID, step, title   *string
	locales                  []byte
	dueAt                    *time.Time
}

// notificationTitle is the job's title, or its kind and languages when it has none
// (jobNotificationTitle in the web app's job-notifications.ts).
func (task declinedTask) notificationTitle() string {
	if task.title != nil && strings.TrimSpace(*task.title) != "" {
		return strings.TrimSpace(*task.title)
	}
	kind := strings.ReplaceAll(task.kind, "_", " ")
	label := strings.ToUpper(kind[:1]) + kind[1:] + " job"
	if locales := jobPayloadLocales(task.locales); len(locales) > 0 {
		label += " · " + strings.Join(locales, ", ")
	}
	return label
}

// notifyTaskDeclined tells the task's maker (or the author of the workflow that made it) and the
// workspace's localization managers that someone declined it, when that leaves nobody who could do
// it: it was given to that person alone, or everyone else who could claim it has declined too. While
// others are left they are told it is available instead, by the web app's job change pump. For an
// auto task the web app does both when it looks for the next person. It returns the new ids.
func notifyTaskDeclined(ctx context.Context, tx pgx.Tx, actor projectActor, task declinedTask, reason *string) ([]string, error) {
	if task.projectID == nil || task.assignmentMode == "auto" {
		return nil, nil
	}
	if task.assignmentMode == "claim" {
		var othersLeft bool
		if err := tx.QueryRow(ctx, `select exists (
                select 1 from jobs j
                join organization_memberships om on om.organization_id = j.organization_id
                where j.id = $1 and `+eligibleTaskOwnerSQLFor("om.user_id")+`
                    and not `+taskaudience.DeclinedSQLFor("om.user_id")+`)`, task.id).Scan(&othersLeft); err != nil {
			return nil, fmt.Errorf("check who is left for the task: %w", err)
		}
		if othersLeft {
			return nil, nil
		}
	}
	payload := map[string]any{
		"issueTitle":    task.notificationTitle(),
		"projectId":     *task.projectID,
		"jobKind":       task.kind,
		"dueAt":         formatOptionalPublicJobTime(task.dueAt),
		"targetLocales": jobPayloadLocales(task.locales),
	}
	if reason != nil {
		payload["declineReason"] = *reason
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("encode decline notice: %w", err)
	}
	rows, err := tx.Query(ctx, `
        with recipients as (
            (select m.user_id from organization_memberships m
                where m.organization_id = $1 and m.role = 'localization_manager'
                    and coalesce(m.workos_membership_id, '') <> ''
                    and not `+publicauth.VendorTeamMemberSQLFor("m.user_id", "m.organization_id")+`
                limit $6)
            union
            select m.user_id from jobs j
                join organization_memberships m on m.organization_id = j.organization_id
                    and m.user_id = coalesce(j.created_by_user_id, (
                        select vw.author_user_id from visual_workflows vw
                        where vw.organization_id = j.organization_id
                            and vw.id::text = j.input_payload->'metadata'->>'visualWorkflowId'))
                where j.id = $2 and coalesce(m.workos_membership_id, '') <> ''
        )
        insert into issue_notifications (
            organization_id, project_id, recipient_user_id, actor_user_id, job_id, type, dedupe_key, payload)
        select $1, $3, r.user_id, $4::uuid, $2, '`+jobDeclinedNotice+`', $5, $7::jsonb
        from recipients r where r.user_id <> $4::uuid
        returning id::text`,
		actor.organizationID, task.id, *task.projectID, actor.userID,
		jobDeclinedNotice+":"+task.id+":"+uuid.NewString(), maxDeclineManagers, string(payloadJSON))
	if err != nil {
		return nil, fmt.Errorf("notify task decline: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("notify task decline: %w", err)
	}
	return ids, nil
}
