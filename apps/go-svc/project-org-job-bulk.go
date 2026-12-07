package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// Bulk actions from the jobs list: admins and localization managers update, cancel or delete many
// native jobs at once. Each job goes through the same rules as a single update, cancel or delete,
// and one that cannot take the action fails without stopping the rest. Cancelling records job
// events and Reports progress in the web app, so it goes through the job action bridge.
//
// Updating ports the owner and due date part of updateNativeJob (update-native-job.ts); the
// public API keeps its own port in apps/public-api/jobs-store.go. Keep them in step.

const (
	maxBulkJobIDs           = 100
	bulkJobIDMaxLength      = 128
	ownerWorkosUserIDMaxLen = 256
	// maxKeyJobStrings is the most strings one request adds to a key job (job.schema.ts).
	maxKeyJobStrings = 5_000
)

type bulkJobChanges struct {
	ownerSet          bool
	ownerWorkosUserID *string
	ownerTeamID       *string
	dueAtSet          bool
	dueAt             *time.Time
}

// changedFields names the fields an update sets, as jobUpdatedFields does: the owner is reported
// as "owner", so no user id reaches the activity log.
func (c bulkJobChanges) changedFields() []string {
	fields := []string{}
	if c.dueAtSet {
		fields = append(fields, "dueAt")
	}
	if c.ownerSet || c.ownerTeamID != nil {
		fields = append(fields, "owner")
	}
	return fields
}

type bulkJobRequest struct {
	action  string
	jobIDs  []string
	changes bulkJobChanges
	// cascade, with cancel, also cancels every unfinished job that comes after each one.
	cascade bool
}

type bulkJobResult struct {
	ID      string `json:"id"`
	Outcome string `json:"outcome"`
	Error   string `json:"error,omitempty"`
}

func invalidBulkJobAction() error {
	return projectFailure(http.StatusBadRequest, "invalid_bulk_job_action", "Invalid bulk job action payload")
}

// parseBulkJobRequest checks the body as bulkJobActionBodySchema does. Job ids are trimmed and
// kept once, in the order given.
func parseBulkJobRequest(r *http.Request) (bulkJobRequest, error) {
	var body struct {
		Action  string                     `json:"action"`
		JobIDs  []string                   `json:"jobIds"`
		Changes map[string]json.RawMessage `json:"changes"`
		Cascade bool                       `json:"cascade"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		var failure *projectError
		if errors.As(err, &failure) && failure.code == "payload_too_large" {
			return bulkJobRequest{}, err
		}
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	if body.Action != "update" && body.Action != "cancel" && body.Action != "delete" {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	if len(body.JobIDs) == 0 || len(body.JobIDs) > maxBulkJobIDs {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	if body.Cascade && body.Action != "cancel" {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	request := bulkJobRequest{action: body.Action, cascade: body.Cascade}
	for _, raw := range body.JobIDs {
		id := strings.TrimSpace(raw)
		if id == "" || utf16Length(id) > bulkJobIDMaxLength {
			return bulkJobRequest{}, invalidBulkJobAction()
		}
		if !slices.Contains(request.jobIDs, id) {
			request.jobIDs = append(request.jobIDs, id)
		}
	}
	if body.Action != "update" {
		return request, nil
	}
	if body.Changes == nil {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	changes := &request.changes
	if raw, ok := body.Changes["ownerWorkosUserId"]; ok {
		changes.ownerSet = true
		if err := json.Unmarshal(raw, &changes.ownerWorkosUserID); err != nil {
			return bulkJobRequest{}, invalidBulkJobAction()
		}
		if changes.ownerWorkosUserID != nil {
			trimmed := strings.TrimSpace(*changes.ownerWorkosUserID)
			if trimmed == "" || utf16Length(trimmed) > ownerWorkosUserIDMaxLen {
				return bulkJobRequest{}, invalidBulkJobAction()
			}
			changes.ownerWorkosUserID = &trimmed
		}
	}
	if raw, ok := body.Changes["ownerTeamId"]; ok {
		var teamID string
		if err := json.Unmarshal(raw, &teamID); err != nil || !isUUID36(teamID) {
			return bulkJobRequest{}, invalidBulkJobAction()
		}
		changes.ownerTeamID = &teamID
	}
	if raw, ok := body.Changes["dueAt"]; ok {
		changes.dueAtSet = true
		var dueAt *string
		if err := json.Unmarshal(raw, &dueAt); err != nil {
			return bulkJobRequest{}, invalidBulkJobAction()
		}
		if dueAt != nil {
			parsed, err := time.Parse(time.RFC3339Nano, *dueAt)
			if err != nil {
				return bulkJobRequest{}, invalidBulkJobAction()
			}
			changes.dueAt = &parsed
		}
	}
	if !changes.ownerSet && changes.ownerTeamID == nil && !changes.dueAtSet {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	// A task goes to a person or to a vendor team, not both.
	if changes.ownerSet && changes.ownerTeamID != nil {
		return bulkJobRequest{}, invalidBulkJobAction()
	}
	return request, nil
}

// orgJobsBulkHandler runs one action on many jobs from the jobs list.
func (api *projectAPI) orgJobsBulkHandler(r *http.Request, actor projectActor) (any, int, error) {
	request, err := parseBulkJobRequest(r)
	if err != nil {
		return nil, 0, err
	}
	if !authz.HasCapability(actor.role, "integrations:write") || !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	if api.pool == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "projects_unavailable", "Projects are unavailable")
	}
	ctx := r.Context()
	var results []bulkJobResult
	switch request.action {
	case "update":
		results, err = api.bulkUpdateJobs(ctx, actor, request.jobIDs, request.changes)
	case "cancel":
		results, err = api.bulkCancelJobs(ctx, actor, request.jobIDs, request.cascade)
	case "delete":
		results, err = api.bulkDeleteJobs(ctx, actor, request.jobIDs)
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobs": results}, http.StatusOK, nil
}

// jobUpdateFailure is an expected reason one job could not be updated.
type jobUpdateFailure struct{ code string }

func (e jobUpdateFailure) Error() string { return e.code }

func (api *projectAPI) bulkUpdateJobs(ctx context.Context, actor projectActor, jobIDs []string, changes bulkJobChanges) ([]bulkJobResult, error) {
	results := make([]bulkJobResult, 0, len(jobIDs))
	fields := changes.changedFields()
	for _, jobID := range jobIDs {
		updated, err := api.updateNativeJob(ctx, actor, jobID, changes)
		var failure jobUpdateFailure
		if errors.As(err, &failure) {
			results = append(results, bulkJobResult{ID: jobID, Outcome: "failed", Error: failure.code})
			continue
		}
		if err != nil {
			return nil, err
		}
		api.publishJobActivity(ctx, actor, "job_updated", updated.ID, updated.Kind, updated.ProjectID,
			map[string]any{"changedFields": fields})
		results = append(results, bulkJobResult{ID: jobID, Outcome: "updated"})
	}
	return results, nil
}

// updateNativeJob changes a native job's owner, vendor team or due date in its own transaction.
func (api *projectAPI) updateNativeJob(ctx context.Context, actor projectActor, jobID string, changes bulkJobChanges) (trackedJobRow, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return trackedJobRow{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var projectID, currentOwner *string
	var kind, assignmentMode string
	var fileTask, external bool
	err = tx.QueryRow(ctx, `
        select j.project_id, j.kind::text, j.owner_user_id::text, j.assignment_mode::text,
            e.job_id is not null,
            (j.kind = 'proofread' and coalesce(j.input_payload->>'sourceFileId', '') <> ''
                and (j.status = 'waiting_for_review' or (j.status = 'queued' and j.after_job_id is not null)))
        from jobs j
        left join external_job_details e on e.job_id = j.id
        where j.id = $4 and `+accessibleJobSQL()+`
        for update of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID,
	).Scan(&projectID, &kind, &currentOwner, &assignmentMode, &external, &fileTask)
	if errors.Is(err, pgx.ErrNoRows) {
		return trackedJobRow{}, jobUpdateFailure{"job_not_found"}
	}
	if err != nil {
		return trackedJobRow{}, fmt.Errorf("lock job for update: %w", err)
	}
	if external {
		return trackedJobRow{}, jobUpdateFailure{"provider_job_not_updatable"}
	}
	if projectID == nil {
		return trackedJobRow{}, jobUpdateFailure{"project_required"}
	}

	set := []string{"updated_at = now()"}
	args := []any{jobID, actor.organizationID}
	arg := func(value any) string {
		args = append(args, value)
		return fmt.Sprintf("$%d", len(args))
	}
	if changes.dueAtSet {
		set = append(set, "due_at = "+arg(changes.dueAt)+"::timestamptz")
	}

	var teamAudience *string
	switch {
	case changes.ownerTeamID != nil:
		vendorTeam := false
		if fileTask {
			if err := tx.QueryRow(ctx, `select exists (select 1 from teams t
                where t.id = $2 and t.organization_id = $1 and `+assignableVendorTeamSQL+`)`,
				actor.organizationID, *changes.ownerTeamID).Scan(&vendorTeam); err != nil {
				return trackedJobRow{}, fmt.Errorf("check vendor team: %w", err)
			}
		}
		if !vendorTeam {
			return trackedJobRow{}, jobUpdateFailure{"team_not_assignable"}
		}
		// The team becomes the task's audience, first to claim it, with no one on it yet.
		teamAudience = changes.ownerTeamID
		set = append(set, "owner_user_id = null", "assignee_type = null",
			"assignment_mode = 'claim'", "auto_strategy = null")
	case changes.ownerSet && changes.ownerWorkosUserID == nil:
		set = append(set, "owner_user_id = null", "assignee_type = null")
		// Taken off its owner, a task given out automatically waits for its audience to claim it.
		if assignmentMode == "auto" {
			set = append(set, "assignment_mode = 'claim'")
		}
	case changes.ownerSet:
		ownerID, err := assignableJobOwnerByWorkosID(ctx, tx, actor, jobID, *projectID, *changes.ownerWorkosUserID,
			fileTask, assignmentMode, currentOwner)
		if err != nil {
			return trackedJobRow{}, err
		}
		set = append(set, "owner_user_id = "+arg(ownerID)+"::uuid", "assignee_type = 'user'")
	}

	updated, err := updateJobsTracked(ctx, tx, actor.userID, strings.Join(set, ", "),
		`j.id = $1 and j.organization_id = $2`, args...)
	if err != nil {
		return trackedJobRow{}, err
	}
	if len(updated) == 0 {
		return trackedJobRow{}, jobUpdateFailure{"job_not_found"}
	}
	if teamAudience != nil {
		if err := replaceTaskAudience(ctx, tx, actor.organizationID, jobID,
			[]taskAudienceEntry{{Kind: "team", ID: *teamAudience}}); err != nil {
			return trackedJobRow{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return trackedJobRow{}, fmt.Errorf("commit job update: %w", err)
	}
	return updated[0], nil
}

// assignableJobOwnerByWorkosID resolves who a job is given to and checks they may hold it: a
// workspace member; not a vendor unless the job is a task on a file; someone in the task's
// audience when it has one; and an active member who works on jobs for a task on a file, or
// someone who can open the project otherwise (job-owner.ts).
func assignableJobOwnerByWorkosID(ctx context.Context, tx pgx.Tx, actor projectActor, jobID, projectID, workosUserID string,
	fileTask bool, assignmentMode string, currentOwner *string,
) (string, error) {
	var ownerID string
	var vendor, activeWorker bool
	err := tx.QueryRow(ctx, `
        select u.id::text, `+publicauth.VendorTeamMemberSQLFor("u.id", "$1")+`,
            (`+activeJobWorkerSQL+`)
        from users u
        join organization_memberships om on om.user_id = u.id and om.organization_id = $1
        where u.workos_user_id = $2
        limit 1`, actor.organizationID, workosUserID).Scan(&ownerID, &vendor, &activeWorker)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", jobUpdateFailure{"owner_not_found"}
	}
	if err != nil {
		return "", fmt.Errorf("find job owner: %w", err)
	}
	if !fileTask && vendor {
		return "", jobUpdateFailure{"vendor_owner_not_allowed"}
	}
	if assignmentMode != "direct" && (currentOwner == nil || *currentOwner != ownerID) {
		var eligible bool
		if err := tx.QueryRow(ctx, `select exists (select 1 from jobs j where j.id = $1 and `+
			taskaudience.EligibleOwnerSQL(2)+`)`, jobID, ownerID).Scan(&eligible); err != nil {
			return "", fmt.Errorf("check task audience: %w", err)
		}
		if !eligible {
			return "", jobUpdateFailure{"assignee_not_in_task_audience"}
		}
	}
	if fileTask && activeWorker {
		return ownerID, nil
	}
	assignable, err := isAssignableProjectMember(ctx, tx, actor.organizationID, projectID, ownerID)
	if err != nil {
		return "", fmt.Errorf("check job owner access: %w", err)
	}
	if !assignable {
		return "", jobUpdateFailure{"assignee_not_assignable"}
	}
	return ownerID, nil
}

// accessibleJobIDs keeps the ids of jobs the member may work on.
func (api *projectAPI) accessibleJobIDs(ctx context.Context, actor projectActor, jobIDs []string) (map[string]bool, error) {
	rows, err := api.pool.Query(ctx, `select j.id from jobs j where j.id = any($4::text[]) and `+accessibleJobSQL(),
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("resolve accessible jobs: %w", err)
	}
	defer rows.Close()
	accessible := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan accessible job: %w", err)
		}
		accessible[id] = true
	}
	return accessible, rows.Err()
}

// bulkCancelJobs cancels the jobs the member may work on through the web app, which records the
// cancel's events and Reports progress. A job out of reach fails as not found.
func (api *projectAPI) bulkCancelJobs(ctx context.Context, actor projectActor, jobIDs []string, cascade bool) ([]bulkJobResult, error) {
	accessible, err := api.accessibleJobIDs(ctx, actor, jobIDs)
	if err != nil {
		return nil, err
	}
	reachable := []string{}
	for _, id := range jobIDs {
		if accessible[id] {
			reachable = append(reachable, id)
		}
	}
	cancelled := map[string]bulkJobResult{}
	if len(reachable) > 0 {
		result, _, err := callJobWorkflow(ctx, actor, "jobs_bulk_cancel", map[string]any{"jobIds": reachable, "cascade": cascade})
		if err != nil {
			return nil, err
		}
		body, _ := result.(map[string]any)
		items, _ := body["jobs"].([]any)
		for _, item := range items {
			entry, _ := item.(map[string]any)
			id, _ := entry["id"].(string)
			outcome, _ := entry["outcome"].(string)
			code, _ := entry["error"].(string)
			if id != "" && outcome != "" {
				cancelled[id] = bulkJobResult{ID: id, Outcome: outcome, Error: code}
			}
		}
	}
	results := make([]bulkJobResult, 0, len(jobIDs))
	for _, id := range jobIDs {
		if result, ok := cancelled[id]; ok {
			results = append(results, result)
			continue
		}
		code := "job_not_found"
		if accessible[id] {
			code = "job_action_unavailable"
		}
		results = append(results, bulkJobResult{ID: id, Outcome: "failed", Error: code})
	}
	return results, nil
}

// bulkDeleteJobs deletes the native jobs the member may work on. A running job is left alone,
// so its workflow never writes to a job that is gone, and so is a provider mirror, which the next
// sync would bring back. A task waiting for a deleted job opens, as it would if the job were
// cancelled (deleteNativeJobs in delete-native-jobs.ts).
func (api *projectAPI) bulkDeleteJobs(ctx context.Context, actor projectActor, jobIDs []string) ([]bulkJobResult, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `select j.id from jobs j
        where j.id = any($4::text[]) and `+accessibleJobSQL()+`
          and j.status <> 'running'
          and not exists (select 1 from external_job_details e where e.job_id = j.id)
        for update of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("lock jobs for delete: %w", err)
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, fmt.Errorf("scan deletable job: %w", err)
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("lock jobs for delete: %w", err)
	}

	type deletedJob struct {
		id, kind  string
		projectID *string
	}
	deleted := []deletedJob{}
	if len(ids) > 0 {
		if _, err := updateJobsTracked(ctx, tx, "", `status = 'waiting_for_review', updated_at = now()`,
			`j.after_job_id = any($1::text[]) and not (j.id = any($1::text[]))
                and j.status = 'queued' and j.kind = 'proofread'`, ids); err != nil {
			return nil, err
		}
		rows, err := tx.Query(ctx, `delete from jobs where id = any($1::text[])
            returning id, kind::text, project_id`, ids)
		if err != nil {
			return nil, fmt.Errorf("delete jobs: %w", err)
		}
		for rows.Next() {
			var job deletedJob
			if err := rows.Scan(&job.id, &job.kind, &job.projectID); err != nil {
				rows.Close()
				return nil, fmt.Errorf("scan deleted job: %w", err)
			}
			deleted = append(deleted, job)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("delete jobs: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit job delete: %w", err)
	}

	deletedIDs := map[string]bool{}
	for _, job := range deleted {
		deletedIDs[job.id] = true
		api.publishJobActivity(ctx, actor, "job_deleted", job.id, job.kind, job.projectID, nil)
	}
	// Running jobs, provider mirrors and jobs out of reach stay, with one reason for all: naming
	// which would tell a caller about jobs they cannot see.
	results := make([]bulkJobResult, 0, len(jobIDs))
	for _, id := range jobIDs {
		if deletedIDs[id] {
			results = append(results, bulkJobResult{ID: id, Outcome: "deleted"})
		} else {
			results = append(results, bulkJobResult{ID: id, Outcome: "failed", Error: "job_action_unavailable"})
		}
	}
	return results, nil
}

// projectJobAddKeysHandler adds chosen strings to an open key job in a project. go-svc checks the
// member may work on the job; the web app adds the strings and restarts the job's analysis.
func (api *projectAPI) projectJobAddKeysHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, projectOK := jobProjectIDParam(r.PathValue("projectId"))
	jobID, jobOK := jobIDParam(r.PathValue("jobId"))
	if !projectOK || !jobOK {
		return nil, 0, projectJobNotFound()
	}
	var body struct {
		StringIDs []string `json:"stringIds"`
	}
	invalid := projectFailure(http.StatusBadRequest, "invalid_job_payload", "Invalid job payload")
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, invalid
	}
	if len(body.StringIDs) == 0 || len(body.StringIDs) > maxKeyJobStrings {
		return nil, 0, invalid
	}
	for _, id := range body.StringIDs {
		if !isUUID36(id) {
			return nil, 0, invalid
		}
	}
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	if api.pool == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "projects_unavailable", "Projects are unavailable")
	}
	ctx := r.Context()
	var found bool
	if err := api.pool.QueryRow(ctx, `select exists (select 1 from jobs j
        where j.id = $4 and j.project_id = $5 and `+accessibleJobSQL()+`)`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID, projectID).Scan(&found); err != nil {
		return nil, 0, fmt.Errorf("resolve key job: %w", err)
	}
	if !found {
		return nil, 0, projectJobNotFound()
	}
	return callJobWorkflow(ctx, actor, "key_job_add_strings", map[string]any{
		"projectId": projectID,
		"jobId":     jobID,
		"stringIds": body.StringIDs,
	})
}
