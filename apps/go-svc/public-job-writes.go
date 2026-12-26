package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/reporting"
	"github.com/jackc/pgx/v5"
)

// Public job writes for personal access tokens and registered agents, acting as the credential's
// owner: claim, complete and release a task for people, and analyse a task again. They used to be
// the web app's Hono routes under /api/v1/jobs, which now send callers here; the paths, bodies,
// status codes and error codes are theirs. The work is the browser's (project-org-job-tasks.go
// and project-job-lifecycle.go), so a script and a person get the same rules.

type publicJobWritesAPI struct {
	auth     *publicAPIAuth
	projects *projectAPI
}

func (api *publicJobWritesAPI) register(mux *http.ServeMux) {
	for pattern, handler := range map[string]func(*http.Request, projectActor) (any, int, error){
		"POST /v1/jobs/{jobId}/claim":    api.claim,
		"POST /v1/jobs/{jobId}/complete": api.complete,
		"POST /v1/jobs/{jobId}/release":  api.release,
		"POST /v1/jobs/{jobId}/analysis": api.restartAnalysis,
	} {
		protected := api.auth.middleware(api.auth.requirePermission("jobs:write", api.handle(handler)))
		mux.Handle(pattern, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			ctx, cancel := context.WithTimeout(r.Context(), publicJobsRequestTimeout)
			defer cancel()
			protected.ServeHTTP(w, r.WithContext(ctx))
		}))
	}
}

// publicActor is the credential's owner as the project routes see them. A vendor's tasks are
// reached through the browser only, as before.
func publicActor(principal publicAPIPrincipal) projectActor {
	kind := "api_key"
	if principal.Kind == publicauth.KindAgent {
		kind = "agent"
	}
	return projectActor{
		userID: principal.UserID, organizationID: principal.OrganizationID, role: principal.Role,
		credentialID: principal.CredentialID, credentialKind: kind,
	}
}

func (api *publicJobWritesAPI) handle(fn func(*http.Request, projectActor) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := publicAPIPrincipalFrom(r.Context())
		if !ok {
			api.auth.writeError(w, r, "auth", publicAPIAuthenticationRequired())
			return
		}
		if api.projects == nil || api.projects.pool == nil {
			api.auth.writeError(w, r, "store", publicJobsUnavailable())
			return
		}
		actor := publicActor(principal)
		// The web app's isJobMutationAllowed: the role must still work on jobs.
		if !actor.canWriteJobs() {
			writePublicJobWriteError(w, r, "role", publicJobWriteForbidden(""))
			return
		}
		body, status, err := fn(r, actor)
		if err != nil {
			writePublicJobWriteError(w, r, "write", err)
			return
		}
		writePublicJobJSONStatus(w, status, body)
	})
}

func publicJobWriteForbidden(code string) error {
	if code == "" {
		code = "forbidden"
	}
	return &projectError{status: http.StatusForbidden, code: code}
}

// writePublicJobWriteError answers as the web app's response helpers do: an error code, and a
// message and details only when there are some.
func writePublicJobWriteError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *projectError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "public_job_write_failed", phase, err)
		failure = &projectError{status: http.StatusInternalServerError, code: "internal_error", message: "Internal server error"}
	} else {
		logRequestFailure(r, "public_job_write_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	body := map[string]any{"error": failure.code}
	if failure.message != "" {
		body["message"] = failure.message
	}
	if len(failure.details) > 0 {
		body["details"] = failure.details
	}
	writePublicJobJSONStatus(w, failure.status, body)
}

func writePublicJobJSONStatus(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func publicJobWriteID(r *http.Request) (string, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return "", projectJobNotFound()
	}
	return jobID, nil
}

// withCode keeps the status and details of a project error and answers with the web route's code
// and message instead.
func withCode(err error, from, code, message string) error {
	var failure *projectError
	if errors.As(err, &failure) && failure.code == from {
		return &projectError{status: failure.status, code: code, message: message, details: failure.details}
	}
	return err
}

// claim gives an unclaimed task to the credential's owner: {"job":{"id","claimed":true}}.
func (api *publicJobWritesAPI) claim(r *http.Request, actor projectActor) (any, int, error) {
	if _, err := publicJobWriteID(r); err != nil {
		return nil, 0, err
	}
	body, _, err := api.projects.orgJobClaimHandler(r, actor)
	if err != nil {
		return nil, 0, withCode(err, "not_in_task_audience", "not_in_task_audience",
			"You are not one of the people this task was given to")
	}
	job := taskJobOf(body)
	return map[string]any{"job": map[string]any{"id": job.ID, "claimed": true}}, http.StatusOK, nil
}

// release gives a task the credential's owner holds back to its audience. claimed says whether an
// `auto` task went straight to someone else.
func (api *publicJobWritesAPI) release(r *http.Request, actor projectActor) (any, int, error) {
	if _, err := publicJobWriteID(r); err != nil {
		return nil, 0, err
	}
	body, _, err := api.projects.orgJobReleaseHandler(r, actor)
	if err != nil {
		return nil, 0, err
	}
	job := taskJobOf(body)
	return map[string]any{"job": map[string]any{"id": job.ID, "claimed": job.OwnerUserID != nil}}, http.StatusOK, nil
}

func taskJobOf(body any) taskJobResponse {
	envelope, _ := body.(map[string]any)
	job, _ := envelope["job"].(taskJobResponse)
	return job
}

// complete marks an open task for people done, as Mark done in the app. API clients finish a task
// with open queries as they always have, and reviewers and managers with untranslated strings;
// open must-fix QA findings stop everyone, and untranslated strings stop the task's owner.
func (api *publicJobWritesAPI) complete(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := publicJobWriteID(r)
	if err != nil {
		return nil, 0, err
	}
	err = api.projects.markJobDone(r.Context(), actor, orgJobScope(actor, jobID, true), markDoneOptions{
		acknowledgeOpenQueries:              true,
		completeWithUntranslated:            false,
		completeWithUntranslatedWhenAllowed: true,
	})
	if err != nil {
		err = withCode(err, "not_task_assignee", "forbidden", "")
		err = withCode(err, "job_action_unavailable", "job_action_unavailable", "Only an open task for people can be completed")
		err = withCode(err, "qa_must_fix_findings", "qa_must_fix_findings", "Fix the open must-fix QA findings before completing this task")
		return nil, 0, err
	}
	return map[string]any{"job": map[string]any{"id": jobID, "status": "succeeded"}}, http.StatusOK, nil
}

// analysedTask is what restarting a task's analysis needs to know about the job.
type analysedTask struct {
	projectID              *string
	kind                   string
	assigneeType           *string
	external               bool
	detailType             *string
	repositorySourceFileID *string
	sourceLocale           *string
	targetLocales          []string
	workflowTaskStep       string
}

// reportStep is the Reports step a task for people is analysed as, or "" for any other job: an
// agent's job records its analysis as it runs, and a provider's job is analysed by the provider.
func (t analysedTask) reportStep() string {
	switch {
	case t.kind == "proofread":
		return "review"
	case t.kind == "translation" && t.workflowTaskStep == "translate":
		return "translation"
	}
	return ""
}

// restartAnalysis analyses a task for people again, as when it was created (the web app's
// restartTaskAnalysis). The result is read from GET /v1/jobs/{jobId}/analysis once it is done.
func (api *publicJobWritesAPI) restartAnalysis(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := publicJobWriteID(r)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	scope := orgJobScope(actor, jobID, false)
	var task analysedTask
	var locales []byte
	err = api.projects.pool.QueryRow(ctx, `
        select j.project_id, j.kind::text, j.assignee_type::text,
            exists (select 1 from external_job_details x where x.job_id = j.id),
            d.type::text, v.repository_source_file_id,
            j.input_payload->>'sourceLocale', j.input_payload->'targetLocales',
            coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '')
        from jobs j
        left join translation_job_details d on d.job_id = j.id
        left join repository_source_file_versions v on v.id = d.source_file_version_id
        where `+scope.where+`
        limit 1`, scope.args...).Scan(&task.projectID, &task.kind, &task.assigneeType, &task.external,
		&task.detailType, &task.repositorySourceFileID, &task.sourceLocale, &locales, &task.workflowTaskStep)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && task.projectID == nil) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("read task for analysis: %w", err)
	}
	task.targetLocales = jobPayloadLocales(locales)

	step := task.reportStep()
	isKeys := task.detailType != nil && *task.detailType == "keys"
	hasStrings := isKeys || task.repositorySourceFileID != nil
	if step == "" || task.sourceLocale == nil || *task.sourceLocale == "" || len(task.targetLocales) == 0 ||
		(task.assigneeType != nil && *task.assigneeType == "agent") || task.external || !hasStrings {
		return nil, 0, projectFailure(http.StatusConflict, "job_action_unavailable",
			"Only a task for people on a file or chosen strings can be analysed on request")
	}

	var status string
	var updatedAt time.Time
	err = api.projects.pool.QueryRow(ctx, `select status, updated_at from reporting_task_analyses
        where organization_id = $1 and job_id = $2 and step = $3`, actor.organizationID, jobID, step).Scan(&status, &updatedAt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, fmt.Errorf("read task analysis: %w", err)
	}
	if err == nil && status == "pending" && time.Since(updatedAt) <= reporting.TaskAnalysisStale {
		return nil, 0, projectFailure(http.StatusConflict, "analysis_in_progress", "This task's analysis is still running")
	}

	var fileID *string
	if !isKeys {
		fileID = task.repositorySourceFileID
	}
	if _, _, err := callJobWorkflow(ctx, actor, "task_analysis_start", map[string]any{
		"projectId": *task.projectID, "jobId": jobID, "step": step, "sourceLocale": *task.sourceLocale,
		"targetLocales": task.targetLocales, "repositorySourceFileId": fileID,
	}); err != nil {
		slog.WarnContext(ctx, "task_analysis_restart_failed", "organization_id", actor.organizationID, "job_id", jobID, "error", err)
		return nil, 0, err
	}
	return map[string]any{"analysis": map[string]any{"jobId": jobID, "step": step, "status": "pending"}},
		http.StatusAccepted, nil
}
