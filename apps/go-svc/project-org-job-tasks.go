package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// Tasks for several people and teams (docs/adr/2026-12-05-task-audiences-design.md): a manager
// changes who a task is for, a person claims a task given to a group they are in and may give it
// back, and a vendor team's manager hands a task of the team to a person in it.
//
// The web app keeps the same rules in src/lib/projects/jobs/task-audience.ts and team-task.ts.
// Giving an `auto` task to someone stays in the web app (autoAssignTask), which its workflows
// share; go-svc asks for it through the job action bridge (callJobWorkflow in project-workflow.go).

const (
	maxTaskAudienceEntries = 50
	maxTaskAudienceRoles   = 5
	maxClaimWithinHours    = 24 * 30
)

// accessibleJobSQL is the jobs (aliased j) a member may work on through their projects:
// $1 organization id, $2 whether they see every project, $3 their user id. The web app's
// buildAccessibleJobsWhere.
func accessibleJobSQL() string {
	return overviewJobsVisibleSQL()
}

// activeJobWorkerSQL matches a workspace membership (aliased om) that is active and whose role
// works on jobs: who may own a task on a file outside the project's team (job-owner.ts).
const activeJobWorkerSQL = `om.role::text in ` + taskaudience.JobWorkerRolesSQL + `
            and coalesce(om.workos_membership_id, '') <> ''
            and om.workos_membership_id <> 'replacing'
            and om.workos_membership_id not like 'replacing:%'`

var taskAudienceRoles = map[string]bool{
	"admin": true, "localization_manager": true, "developer": true, "reviewer": true, "translator": true,
}

var taskAutoStrategies = map[string]bool{"least_busy": true, "round_robin": true, "first": true}

type taskJobResponse struct {
	ID          string  `json:"id"`
	OwnerUserID *string `json:"ownerUserId"`
}

func taskJobEnvelope(id string, ownerUserID *string) map[string]any {
	return map[string]any{"job": taskJobResponse{ID: id, OwnerUserID: ownerUserID}}
}

// publishJobActivity records a job event from a person, with the payload the web app sends:
// the job, its kind and project, and the given extra fields.
func (api *projectAPI) publishJobActivity(ctx context.Context, actor projectActor, eventType, jobID, kind string, projectID *string, extra map[string]any) {
	payload := map[string]any{"jobId": jobID, "kind": kind}
	if projectID != nil && *projectID != "" {
		payload["projectId"] = *projectID
	}
	maps.Copy(payload, extra)
	actorKind, credentialID := actor.activityActor()
	api.publishActivity(ctx, activityLogEventInput{
		ActorCredentialID: credentialID,
		ActorKind:         actorKind,
		ActorUserID:       actor.userID,
		EventType:         eventType,
		OrganizationID:    actor.organizationID,
		Payload:           payload,
		TargetID:          jobID,
		TargetKind:        "job",
	})
}

func (api *projectAPI) beginJobTx(ctx context.Context) (pgx.Tx, error) {
	if api.pool == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "projects_unavailable", "Projects are unavailable")
	}
	return api.pool.Begin(ctx)
}

// orgJobHandOutHandler: a vendor team's manager hands a task of the team to a person in the team
// whose role works on jobs, or back to the team (ownerUserId null). Open to vendors.
func (api *projectAPI) orgJobHandOutHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body map[string]json.RawMessage
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, invalidHandOutPayload()
	}
	rawOwner, present := body["ownerUserId"]
	if !present {
		return nil, 0, invalidHandOutPayload()
	}
	var ownerUserID *string
	if err := json.Unmarshal(rawOwner, &ownerUserID); err != nil || (ownerUserID != nil && !isUUID36(*ownerUserID)) {
		return nil, 0, invalidHandOutPayload()
	}

	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var projectID, currentOwner, teamID *string
	err = tx.QueryRow(ctx, `
        select j.project_id, j.owner_user_id::text,
            (select mte.team_id::text from job_audience_entries mte
                where `+taskaudience.ManagedTeamEntrySQL(1, 2)+`
                order by mte.position limit 1)
        from jobs j
        where j.id = $3 and `+managedTeamTaskSQL(1, 2)+`
        for update of j`,
		actor.organizationID, actor.userID, jobID,
	).Scan(&projectID, &currentOwner, &teamID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && teamID == nil) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("lock team task: %w", err)
	}
	if sameOptionalString(currentOwner, ownerUserID) {
		return taskJobEnvelope(jobID, currentOwner), http.StatusOK, nil
	}

	if ownerUserID != nil {
		var assignable bool
		if err := tx.QueryRow(ctx, `
            select exists (
                select 1 from team_memberships tm
                join organization_memberships om on om.user_id = tm.user_id and om.organization_id = $1
                where tm.team_id = $2 and tm.user_id = $3 and `+activeJobWorkerSQL+`
            )`, actor.organizationID, *teamID, *ownerUserID).Scan(&assignable); err != nil {
			return nil, 0, fmt.Errorf("check team task owner: %w", err)
		}
		if !assignable {
			return nil, 0, projectFailure(http.StatusBadRequest, "assignee_not_assignable",
				"A team job can only be handed to a person in the team who works on jobs")
		}
		// Nor to someone left out of it, or who did an earlier step it asks a different reviewer for.
		var excluded bool
		if err := tx.QueryRow(ctx, `select `+taskaudience.ExcludedOwnerSQLFor("$2::uuid")+` from jobs j where j.id = $1`,
			jobID, *ownerUserID).Scan(&excluded); err != nil {
			return nil, 0, fmt.Errorf("check team task exclusions: %w", err)
		}
		if excluded {
			return nil, 0, projectFailure(http.StatusBadRequest, "assignee_same_as_previous_review",
				"This person is left out of the job, or has another step of the same work. Choose someone else.")
		}
	}

	before, err := readJobAssignee(ctx, tx, jobID)
	if err != nil {
		return nil, 0, err
	}
	updated, err := updateJobsTracked(ctx, tx, actor.userID, `
            owner_user_id = $3::uuid,
            assignee_type = case when $3::uuid is null then null else 'user'::job_assignee_type end,
            updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, jobID, actor.organizationID, ownerUserID)
	if err != nil {
		return nil, 0, err
	}
	if len(updated) == 0 {
		return nil, 0, projectJobNotFound()
	}
	if err := recordJobAssigneeChange(ctx, tx, actor, jobID, before); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit team task hand-out: %w", err)
	}
	api.publishJobActivity(ctx, actor, "job_updated", jobID, "proofread", projectID,
		map[string]any{"changedFields": []string{"owner"}})
	return taskJobEnvelope(updated[0].ID, updated[0].OwnerUserID), http.StatusOK, nil
}

func invalidHandOutPayload() error {
	return projectFailure(http.StatusBadRequest, "invalid_job_update", "Invalid hand-out payload")
}

// orgJobClaimHandler: a person takes an unclaimed task given to a group they are in. One update
// checks the task is still unclaimed and the person still eligible, so of two people claiming at
// once one wins and the other gets task_already_claimed. Open to vendors.
func (api *projectAPI) orgJobClaimHandler(r *http.Request, actor projectActor) (any, int, error) {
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

	before, err := readJobAssignee(ctx, tx, jobID)
	if err != nil {
		return nil, 0, err
	}
	claimed, err := updateJobsTracked(ctx, tx, actor.userID,
		`owner_user_id = $2::uuid, assignee_type = 'user', updated_at = now()`,
		`j.id = $3 and `+availableTaskSQL(1, 2), actor.organizationID, actor.userID, jobID)
	if err != nil {
		return nil, 0, err
	}
	if len(claimed) == 0 {
		return nil, 0, explainUnavailableTask(ctx, tx, actor, jobID)
	}
	if _, err := tx.Exec(ctx, taskaudience.AcceptTaskSQL, jobID, actor.userID); err != nil {
		return nil, 0, fmt.Errorf("accept claimed task: %w", err)
	}
	taskStep, err := jobTaskStep(ctx, tx, jobID)
	if err != nil {
		return nil, 0, err
	}
	if err := recordJobAssigneeChange(ctx, tx, actor, jobID, before); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit task claim: %w", err)
	}
	job := claimed[0]
	api.publishJobActivity(ctx, actor, "job_claimed", job.ID, job.Kind, job.ProjectID, taskStepExtra(taskStep))
	return taskJobEnvelope(job.ID, job.OwnerUserID), http.StatusOK, nil
}

// explainUnavailableTask says why a claim found no row. The claim update checked eligibility;
// what is left is whether the task exists, can be claimed, and is still unclaimed.
func explainUnavailableTask(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) error {
	var owner *string
	var claimable bool
	err := tx.QueryRow(ctx, `
        select j.owner_user_id::text, (`+taskaudience.TaskSQL()+` and j.assignment_mode = 'claim')
        from jobs j
        where j.id = $1 and j.organization_id = $2
        limit 1`, jobID, actor.organizationID).Scan(&owner, &claimable)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return projectJobNotFound()
	case err != nil:
		return fmt.Errorf("explain unavailable task: %w", err)
	case !claimable:
		return projectFailure(http.StatusConflict, "job_action_unavailable", "This job cannot be claimed")
	case owner != nil:
		return projectFailure(http.StatusConflict, "task_already_claimed", "Someone else claimed this job")
	default:
		return projectFailure(http.StatusForbidden, "not_in_task_audience", "You are not one of the people this job was given to")
	}
}

func jobTaskStep(ctx context.Context, tx pgx.Tx, jobID string) (*string, error) {
	var taskStep *string
	if err := tx.QueryRow(ctx, `select `+taskStepSQL+` from jobs j where j.id = $1`, jobID).Scan(&taskStep); err != nil {
		return nil, fmt.Errorf("read task step: %w", err)
	}
	return taskStep, nil
}

// orgJobReleaseHandler: the owner gives a task with an audience back to it. A claim task goes
// back to be claimed, and everyone eligible is told again (job_available, from the owner change);
// an auto task is given to someone else in its audience, leaving out everyone who gave it back.
// Open to vendors.
func (api *projectAPI) orgJobReleaseHandler(r *http.Request, actor projectActor) (any, int, error) {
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

	released, err := updateJobsTracked(ctx, tx, actor.userID,
		`owner_user_id = null, assignee_type = null, updated_at = now()`,
		`j.id = $3 and j.organization_id = $1 and j.owner_user_id = $2::uuid
            and j.assignment_mode in ('claim', 'auto') and `+taskaudience.TaskSQL(),
		actor.organizationID, actor.userID, jobID)
	if err != nil {
		return nil, 0, err
	}
	if len(released) == 0 {
		var owner *string
		err := tx.QueryRow(ctx, `select j.owner_user_id::text from jobs j where j.id = $1 and j.organization_id = $2`,
			jobID, actor.organizationID).Scan(&owner)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, fmt.Errorf("explain task release: %w", err)
		}
		if owner != nil && *owner == actor.userID {
			return nil, 0, projectFailure(http.StatusConflict, "job_action_unavailable", "This job cannot be released")
		}
		return nil, 0, projectJobNotFound()
	}
	if _, err := tx.Exec(ctx, taskaudience.ForgetAnswerSQL, jobID, actor.userID); err != nil {
		return nil, 0, fmt.Errorf("forget task answer: %w", err)
	}
	var assignmentMode string
	var taskStep *string
	if err := tx.QueryRow(ctx, `select j.assignment_mode::text, `+taskStepSQL+` from jobs j where j.id = $1`, jobID).
		Scan(&assignmentMode, &taskStep); err != nil {
		return nil, 0, fmt.Errorf("read released task: %w", err)
	}
	if err := recordJobAssigneeChange(ctx, tx, actor, jobID, &jobAssignee{Kind: "user", UserID: actor.userID}); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit task release: %w", err)
	}

	job := released[0]
	var nextOwner *string
	if assignmentMode == "auto" {
		nextOwner = api.autoAssignTask(ctx, actor, job.ID, true)
	}
	api.publishJobActivity(ctx, actor, "job_released", job.ID, job.Kind, job.ProjectID, taskStepExtra(taskStep))
	return taskJobEnvelope(job.ID, nextOwner), http.StatusOK, nil
}

// autoAssignTask asks the web app to give an open `auto` task nobody owns to one person in its
// audience (autoAssignTask in auto-assign-task.ts), leaving out everyone who gave it back when
// leaveOutReleasers is set. It returns who now owns it, or nil. The change before it is already
// committed, so a failure here is logged, not returned. A task given back is given out again by
// the web app's job change pump (reassignReleasedTask), which hears the owner change; a task
// whose audience changed waits until it is next given out.
func (api *projectAPI) autoAssignTask(ctx context.Context, actor projectActor, jobID string, leaveOutReleasers bool) *string {
	result, _, err := callJobWorkflow(ctx, actor, "task_auto_assign", map[string]any{
		"jobId":             jobID,
		"leaveOutReleasers": leaveOutReleasers,
	})
	if err != nil {
		slog.WarnContext(ctx, "task_auto_assign_failed",
			"organization_id", actor.organizationID,
			"job_id", jobID,
			"error", err,
		)
		return nil
	}
	body, _ := result.(map[string]any)
	if owner, ok := body["ownerUserId"].(string); ok && owner != "" {
		return &owner
	}
	return nil
}

type taskAudienceEntryBody struct {
	Kind   string    `json:"kind"`
	UserID string    `json:"userId"`
	TeamID string    `json:"teamId"`
	Roles  *[]string `json:"roles"`
}

type taskAudienceBody struct {
	Mode             string                  `json:"mode"`
	Strategy         *string                 `json:"strategy"`
	Assignees        []taskAudienceEntryBody `json:"assignees"`
	ClaimWithinHours *json.Number            `json:"claimWithinHours"`
}

type taskAudienceEntry struct {
	Kind  string
	ID    string
	Roles []string
}

func (e taskAudienceEntry) key() string { return e.Kind + ":" + e.ID }

func invalidTaskAudience(message string) error {
	return projectFailure(http.StatusBadRequest, "invalid_task_audience", message)
}

// parse checks the body as the web app's updateTaskAudienceBodySchema does and returns the
// entries without duplicates: a person or team named twice keeps its first place and its last
// roles.
func (b taskAudienceBody) parse() ([]taskAudienceEntry, *int, error) {
	invalid := invalidTaskAudience("Invalid job audience payload")
	if b.Mode != "direct" && b.Mode != "claim" && b.Mode != "auto" {
		return nil, nil, invalid
	}
	if b.Strategy != nil && !taskAutoStrategies[*b.Strategy] {
		return nil, nil, invalid
	}
	if len(b.Assignees) > maxTaskAudienceEntries || (b.Mode != "direct" && len(b.Assignees) == 0) {
		return nil, nil, invalid
	}
	var claimWithin *int
	if b.ClaimWithinHours != nil {
		hours, err := b.ClaimWithinHours.Int64()
		if err != nil || hours < 1 || hours > maxClaimWithinHours {
			return nil, nil, invalid
		}
		value := int(hours)
		claimWithin = &value
	}
	order := []string{}
	byKey := map[string]taskAudienceEntry{}
	for _, raw := range b.Assignees {
		entry := taskAudienceEntry{Kind: raw.Kind}
		switch raw.Kind {
		case "user":
			entry.ID = raw.UserID
		case "team":
			entry.ID = raw.TeamID
		default:
			return nil, nil, invalid
		}
		if !isUUID36(entry.ID) {
			return nil, nil, invalid
		}
		if raw.Roles != nil {
			if len(*raw.Roles) > maxTaskAudienceRoles {
				return nil, nil, invalid
			}
			for _, role := range *raw.Roles {
				if !taskAudienceRoles[role] {
					return nil, nil, invalid
				}
				if !slices.Contains(entry.Roles, role) {
					entry.Roles = append(entry.Roles, role)
				}
			}
		}
		if _, seen := byKey[entry.key()]; !seen {
			order = append(order, entry.key())
		}
		byKey[entry.key()] = entry
	}
	entries := make([]taskAudienceEntry, 0, len(order))
	for _, key := range order {
		entries = append(entries, byKey[key])
	}
	return entries, claimWithin, nil
}

// validateTaskAudienceMembers checks every person is a member of the workspace and every team
// one of its teams (validateTaskAudience in task-audience.ts).
func validateTaskAudienceMembers(ctx context.Context, tx pgx.Tx, organizationID string, entries []taskAudienceEntry) error {
	var userIDs, teamIDs []string
	for _, entry := range entries {
		if entry.Kind == "user" {
			userIDs = append(userIDs, entry.ID)
		} else {
			teamIDs = append(teamIDs, entry.ID)
		}
	}
	if len(userIDs) > 0 {
		var count int
		if err := tx.QueryRow(ctx, `select count(*) from organization_memberships
            where organization_id = $1 and user_id = any($2::uuid[])`, organizationID, userIDs).Scan(&count); err != nil {
			return fmt.Errorf("check task audience members: %w", err)
		}
		if count != len(userIDs) {
			return invalidTaskAudience("Every person must be a member of the workspace")
		}
	}
	if len(teamIDs) > 0 {
		var count int
		if err := tx.QueryRow(ctx, `select count(*) from teams
            where organization_id = $1 and id = any($2::uuid[])`, organizationID, teamIDs).Scan(&count); err != nil {
			return fmt.Errorf("check task audience teams: %w", err)
		}
		if count != len(teamIDs) {
			return invalidTaskAudience("Every team must be a team of the workspace")
		}
	}
	return nil
}

// replaceTaskAudience writes a task's audience, replacing any it had, in the caller's transaction.
// A new audience is a new offer, so it goes to people who declined the last one too.
func replaceTaskAudience(ctx context.Context, tx pgx.Tx, organizationID, jobID string, entries []taskAudienceEntry) error {
	if _, err := tx.Exec(ctx, `delete from job_audience_entries where job_id = $1`, jobID); err != nil {
		return fmt.Errorf("clear task audience: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from job_task_answers where job_id = $1 and answer = 'declined'`, jobID); err != nil {
		return fmt.Errorf("clear task answers: %w", err)
	}
	for position, entry := range entries {
		var userID, teamID *string
		if entry.Kind == "user" {
			userID = &entry.ID
		} else {
			teamID = &entry.ID
		}
		var roles []string
		if len(entry.Roles) > 0 {
			roles = entry.Roles
		}
		if _, err := tx.Exec(ctx, `insert into job_audience_entries
                (organization_id, position, job_id, kind, user_id, team_id, roles)
            values ($1, $2, $3, $4::job_audience_entry_kind, $5::uuid, $6::uuid, $7::organization_membership_role[])`,
			organizationID, position, jobID, entry.Kind, userID, teamID, roles); err != nil {
			return fmt.Errorf("write task audience: %w", err)
		}
	}
	return nil
}

// taskAssignmentSummary is how a task is given out, as counts and role names for the activity
// log (taskAssignmentSummary in job-automation-events.ts).
func taskAssignmentSummary(mode string, entries []taskAudienceEntry) map[string]any {
	people, teams := 0, 0
	roles := []string{}
	for _, entry := range entries {
		if entry.Kind == "user" {
			people++
		} else {
			teams++
		}
		for _, role := range entry.Roles {
			if !slices.Contains(roles, role) {
				roles = append(roles, role)
			}
		}
	}
	slices.Sort(roles)
	return map[string]any{"mode": mode, "people": people, "teams": teams, "roles": roles}
}

// orgJobAudienceHandler: a manager changes who a task is for, its audience and how it is given
// out. `direct` takes the audience away, leaving the owner, if any, as the one person. Whoever
// owns the task keeps it; an open `auto` task with no owner is then given to someone.
func (api *projectAPI) orgJobAudienceHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body taskAudienceBody
	if err := decodeProjectBody(r, &body); err != nil {
		var failure *projectError
		if errors.As(err, &failure) && failure.code == "payload_too_large" {
			return nil, 0, err
		}
		return nil, 0, invalidTaskAudience("Invalid job audience payload")
	}
	entries, claimWithin, err := body.parse()
	if err != nil {
		return nil, 0, err
	}
	if body.Mode == "direct" {
		entries = nil
		claimWithin = nil
	}
	var strategy *string
	if body.Mode == "auto" {
		value := "least_busy"
		if body.Strategy != nil {
			value = *body.Strategy
		}
		strategy = &value
	}

	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if body.Mode != "direct" {
		if err := validateTaskAudienceMembers(ctx, tx, actor.organizationID, entries); err != nil {
			return nil, 0, err
		}
	}

	var projectID, owner, taskStep *string
	var kind string
	var canHaveAudience bool
	err = tx.QueryRow(ctx, `
        select j.project_id, j.kind::text, j.owner_user_id::text, `+taskaudience.TaskSQL()+`, `+taskStepSQL+`
        from jobs j
        where j.id = $4 and `+accessibleJobSQL()+`
        for update of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID,
	).Scan(&projectID, &kind, &owner, &canHaveAudience, &taskStep)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("lock audience task: %w", err)
	}
	if !canHaveAudience {
		return nil, 0, projectFailure(http.StatusConflict, "job_action_unavailable",
			"Only an open or waiting job for people can be given to several people")
	}

	before, err := readJobAssignee(ctx, tx, jobID)
	if err != nil {
		return nil, 0, err
	}
	// The owner stays: changing who a task is for does not take it off them.
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            assignment_mode = $3::job_assignment_mode,
            auto_strategy = $4::job_auto_assign_strategy,
            claim_within_hours = $5::integer,
            owner_team_id = null,
            updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, jobID, actor.organizationID, body.Mode, strategy, claimWithin); err != nil {
		return nil, 0, err
	}
	if err := replaceTaskAudience(ctx, tx, actor.organizationID, jobID, entries); err != nil {
		return nil, 0, err
	}
	if err := recordJobAssigneeChange(ctx, tx, actor, jobID, before); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit task audience: %w", err)
	}

	extra := map[string]any{
		"changedFields": []string{"audience"},
		"assignment":    taskAssignmentSummary(body.Mode, entries),
	}
	maps.Copy(extra, taskStepExtra(taskStep))
	api.publishJobActivity(ctx, actor, "job_updated", jobID, kind, projectID, extra)

	if body.Mode == "auto" && owner == nil {
		owner = api.autoAssignTask(ctx, actor, jobID, false)
	}
	return taskJobEnvelope(jobID, owner), http.StatusOK, nil
}
