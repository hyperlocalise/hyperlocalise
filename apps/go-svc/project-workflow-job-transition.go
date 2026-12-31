package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"reflect"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Only the server-side workflow executor uses this route. Existing browser/Iris lifecycle
// routes retain their contracts. Never accept a caller-supplied role or user identity here.
func (api *projectAPI) registerWorkflowJobTransition(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/workflows/job-transition", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		r.Body = http.MaxBytesReader(w, r.Body, workspaceBodyLimit)
		var input workflowJobTransition
		if err := decodeSingleJSON(r.Body, &input); err != nil {
			writeProjectError(w, r, "decode_workflow_transition", projectFailure(400, "invalid_payload", "Invalid job transition"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), projectRequestTimeout)
		defer cancel()
		result, err := api.transitionWorkflowJob(ctx, input)
		if err != nil {
			writeProjectError(w, r, "workflow_transition", err)
			return
		}
		projectJSON(ctx, w, http.StatusOK, map[string]any{"job": result})
	})
}

type workflowJobTransition struct {
	OrganizationID    string          `json:"organizationId"`
	RunID             string          `json:"runId"`
	NodeID            string          `json:"nodeId"`
	JobID             string          `json:"jobId"`
	ExpectedVersion   *int            `json:"expectedVersion"`
	ExpectedStatus    string          `json:"expectedStatus"`
	Transition        string          `json:"transition"`
	OwnerWorkosUserID *string         `json:"ownerWorkosUserId"`
	Title             *string         `json:"title"`
	DueAt             *time.Time      `json:"dueAt"`
	Outputs           json.RawMessage `json:"outputs"`
	Errors            json.RawMessage `json:"errors"`
	// The executor redacts known workflow/credential secrets before calling this route.
	AuditNote string `json:"auditNote"`
}

type workflowJobTransitionResult struct {
	ID            string     `json:"id"`
	Kind          string     `json:"kind"`
	ProjectID     *string    `json:"projectId"`
	Status        string     `json:"status"`
	Version       int        `json:"version"`
	ChangedFields []string   `json:"changedFields"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	DueAt         *time.Time `json:"dueAt"`
}

func (api *projectAPI) transitionWorkflowJob(ctx context.Context, input workflowJobTransition) (workflowJobTransitionResult, error) {
	var result workflowJobTransitionResult
	if api.pool == nil {
		return result, projectFailure(503, "projects_unavailable", "Projects service unavailable")
	}
	if _, err := uuid.Parse(input.OrganizationID); err != nil {
		return result, projectFailure(400, "invalid_payload", "Invalid organization")
	}
	if _, err := uuid.Parse(input.RunID); err != nil {
		return result, projectFailure(400, "invalid_payload", "Invalid workflow run")
	}
	if input.JobID == "" || input.NodeID == "" || (input.ExpectedVersion != nil && *input.ExpectedVersion < 1) {
		return result, projectFailure(400, "invalid_payload", "Invalid job transition")
	}
	// Workflow actions already run as the workspace system. The service token alone is not
	// enough: prepare below requires an active, uncancelled run and its Update Job node.
	actor := projectActor{organizationID: input.OrganizationID, role: "admin", system: true}
	scope := jobScope{where: "j.organization_id = $1 and j.id = $2", args: []any{input.OrganizationID, input.JobID}}
	var before map[string]any
	scope.prepare = func(ctx context.Context, tx pgx.Tx, job actionJob) error {
		var allowed bool
		if err := tx.QueryRow(ctx, `select exists (
			select 1 from visual_workflow_runs r
			join visual_workflows w on w.id = r.visual_workflow_id and w.organization_id = r.organization_id
			join visual_workflow_node_runs n on n.run_id = r.id and n.organization_id = r.organization_id
			where r.id = $1 and r.organization_id = $2 and r.status = 'running'
			and r.cancel_requested_at is null and r.lease_expires_at > now()
			and n.node_id = $3 and n.node_type = 'action.update_job' and n.status = 'running'
			and (w.project_id is null or w.project_id = $4)
		)`, input.RunID, input.OrganizationID, input.NodeID, job.projectID()).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			return projectFailure(403, "permission_denied", "An active Update Job workflow step is required")
		}
		if input.ExpectedVersion != nil && *input.ExpectedVersion != job.Version {
			return projectFailure(409, "version_conflict", "The job changed since it was read")
		}
		if input.ExpectedStatus != "" && input.ExpectedStatus != job.Status {
			return projectFailure(409, "status_conflict", "The job status changed since it was read")
		}
		if job.External || job.ProjectID == nil {
			return projectFailure(409, "invalid_transition", "A workflow can only change the status of a native job in a project")
		}
		var err error
		before, err = workflowJobSnapshot(ctx, tx, input.JobID, input.OrganizationID)
		return err
	}
	scope.finish = func(ctx context.Context, tx pgx.Tx, job actionJob) error {
		if err := applyWorkflowJobMetadata(ctx, tx, actor, job, input); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `select id, kind::text, project_id, status::text, version, updated_at, due_at
			from jobs where id = $1 and organization_id = $2`, input.JobID, input.OrganizationID).
			Scan(&result.ID, &result.Kind, &result.ProjectID, &result.Status, &result.Version, &result.UpdatedAt, &result.DueAt); err != nil {
			return err
		}
		after, err := workflowJobSnapshot(ctx, tx, input.JobID, input.OrganizationID)
		if err != nil {
			return err
		}
		result.ChangedFields = []string{}
		for _, field := range []string{"status", "ownerUserId", "title", "dueAt", "outputs", "errors"} {
			if !reflect.DeepEqual(before[field], after[field]) {
				result.ChangedFields = append(result.ChangedFields, field)
			}
		}
		if note := strings.TrimSpace(input.AuditNote); note != "" {
			_, err = tx.Exec(ctx, `insert into job_audit_notes (organization_id, job_id, version, note)
				values ($1, $2, $3, left($4, 2000))`, input.OrganizationID, input.JobID, result.Version, note)
		}
		return err
	}
	var err error
	switch input.Transition {
	case "succeeded":
		// No overrides: must-fix findings, unanswered queries and untranslated strings gate
		// automation exactly as they gate a person. Reports and Master TM stay in markJobDone.
		err = api.markJobDone(ctx, actor, scope, markDoneOptions{})
	case "cancelled":
		_, err = api.cancelJob(ctx, actor, scope, false)
	case "failed":
		// Only chooses the path: each one locks the job and checks again who holds it.
		var agent bool
		err = api.pool.QueryRow(ctx, `select coalesce(assignee_type = 'agent', false) from jobs where id = $1 and organization_id = $2`,
			input.JobID, input.OrganizationID).Scan(&agent)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			err = projectJobNotFound()
		case err != nil:
			err = fmt.Errorf("read job assignee: %w", err)
		case agent:
			err = api.markJobFailed(ctx, actor, scope)
		default:
			err = api.markHumanTaskFailed(ctx, actor, scope)
		}
	default:
		err = projectFailure(409, "invalid_transition", "Use the dedicated lifecycle action for this transition")
	}
	return result, err
}

func workflowJobSnapshot(ctx context.Context, tx pgx.Tx, jobID, organizationID string) (map[string]any, error) {
	var raw []byte
	err := tx.QueryRow(ctx, `select jsonb_build_object('status', status, 'ownerUserId', owner_user_id,
		'title', input_payload->'metadata'->'title', 'dueAt', due_at,
		'outputs', outcome_payload, 'errors', last_error)
		from jobs where id = $1 and organization_id = $2`, jobID, organizationID).Scan(&raw)
	if err != nil {
		return nil, err
	}
	var value map[string]any
	err = json.Unmarshal(raw, &value)
	return value, err
}

// This runs before the lifecycle transaction commits, not as a second request: bad metadata
// rolls back the status and its history too. It never replaces the lifecycle's QA checks.
func applyWorkflowJobMetadata(ctx context.Context, tx pgx.Tx, actor projectActor, job actionJob, input workflowJobTransition) error {
	set := []string{}
	args := []any{job.ID, actor.organizationID}
	arg := func(value any) string {
		args = append(args, value)
		return fmt.Sprintf("$%d", len(args))
	}
	if input.Title != nil {
		set = append(set, "input_payload = jsonb_set(input_payload, '{metadata}', coalesce(input_payload->'metadata', '{}'::jsonb) || jsonb_build_object('title', "+arg(*input.Title)+"::text))")
	}
	if input.DueAt != nil {
		set = append(set, "due_at = "+arg(*input.DueAt)+"::timestamptz")
	}
	if input.OwnerWorkosUserID != nil {
		var assignmentMode string
		var fileTask bool
		if err := tx.QueryRow(ctx, `select assignment_mode::text, coalesce(input_payload->>'sourceFileId', '') <> ''
			from jobs where id = $1 and organization_id = $2`, job.ID, actor.organizationID).Scan(&assignmentMode, &fileTask); err != nil {
			return err
		}
		owner, err := assignableJobOwnerByWorkosID(ctx, tx, actor, job.ID, job.projectID(), *input.OwnerWorkosUserID, fileTask, assignmentMode, job.OwnerUserID)
		if err != nil {
			var failure jobUpdateFailure
			if errors.As(err, &failure) {
				return projectFailure(400, failure.code, "The task assignee is not assignable")
			}
			return err
		}
		set = append(set, "owner_user_id = "+arg(owner)+"::uuid", "assignee_type = 'user'")
	}
	if input.Outputs != nil {
		set = append(set, "outcome_payload = nullif("+arg(string(input.Outputs))+"::jsonb, 'null'::jsonb)")
	}
	if input.Errors != nil {
		var text *string
		if string(input.Errors) != "null" {
			value := string(input.Errors)
			_ = json.Unmarshal(input.Errors, &value)
			text = &value
		}
		set = append(set, "last_error = left("+arg(text)+"::text, 2000)")
	}
	if len(set) == 0 {
		return nil
	}
	set = append(set, "updated_at = now()")
	_, err := updateJobsTracked(ctx, tx, "", strings.Join(set, ", "), "j.id = $1 and j.organization_id = $2", args...)
	return err
}
