package main

import (
	"net/http"
)

// Org-level native job lifecycle actions (`POST /v1/orgs/.../jobs/{jobId}/retry`, etc.), for the
// browser and Iris. Each runs in project-job-lifecycle.go and answers with the fresh job.

func (api *projectAPI) orgJobAction(r *http.Request, actor projectActor) (string, error) {
	if !actor.canWriteJobs() {
		return "", projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return "", projectJobNotFound()
	}
	return jobID, nil
}

// orgJobRetryHandler retries a job. `scope=remaining` retries only the languages that did not
// finish; without it the whole job runs again. The answer names the languages it retries.
func (api *projectAPI) orgJobRetryHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	remaining, err := parseRetryScope(r.URL.Query().Get("scope"))
	if err != nil {
		return nil, 0, err
	}
	locales, err := api.retryJob(r.Context(), actor, orgJobScope(actor, jobID, false), remaining)
	if err != nil {
		return nil, 0, err
	}
	job, err := api.loadJobDetail(r.Context(), actor, jobID, "j.organization_id = $1 and j.id = $2", actor.organizationID, jobID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"job": job, "retriedLocales": locales}, http.StatusOK, nil
}

func (api *projectAPI) orgJobMarkFailedHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	if err := api.markJobFailed(r.Context(), actor, orgJobScope(actor, jobID, false)); err != nil {
		return nil, 0, err
	}
	return api.orgJobDetailHandler(r, actor)
}

// orgJobCancelHandler cancels a job. `cascade=true` also cancels every unfinished job that comes
// after it, and the answer names them.
func (api *projectAPI) orgJobCancelHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	later, err := api.cancelJob(r.Context(), actor, orgJobScope(actor, jobID, false), r.URL.Query().Get("cascade") == "true")
	if err != nil {
		return nil, 0, err
	}
	job, err := api.loadJobDetail(r.Context(), actor, jobID, "j.organization_id = $1 and j.id = $2", actor.organizationID, jobID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"job": job, "cancelledLaterJobIds": later}, http.StatusOK, nil
}

// orgJobMarkDoneHandler marks a task done. It stops on open queries unless
// `acknowledgeOpenQueries=true`, and on untranslated strings of the task unless a reviewer or
// manager sends `completeWithUntranslated=true`. Open to vendors, who finish only an open task
// they own.
func (api *projectAPI) orgJobMarkDoneHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	if err := api.markJobDone(r.Context(), actor, orgJobScope(actor, jobID, true), markDoneOptions{
		acknowledgeOpenQueries:   query.Get("acknowledgeOpenQueries") == "true",
		completeWithUntranslated: query.Get("completeWithUntranslated") == "true",
	}); err != nil {
		return nil, 0, err
	}
	// Marking it done was the access check: a finished task is no longer its owner's to open.
	job, err := api.loadJobDetail(r.Context(), actor, jobID, "j.organization_id = $1 and j.id = $2", actor.organizationID, jobID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"job": job}, http.StatusOK, nil
}

// orgJobReopenHandler puts a task that was marked done back to open, for a manager or the job's
// creator. A step after it that already opened waits again, and the answer names it.
func (api *projectAPI) orgJobReopenHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	waiting, err := api.reopenJob(r.Context(), actor, orgJobScope(actor, jobID, false))
	if err != nil {
		return nil, 0, err
	}
	job, err := api.loadJobDetail(r.Context(), actor, jobID, "j.organization_id = $1 and j.id = $2", actor.organizationID, jobID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"job": job, "requeuedLaterJobIds": waiting}, http.StatusOK, nil
}
