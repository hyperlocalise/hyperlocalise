package main

import (
	"context"
	"net/http"
	"os"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// The web app's server reads a TMS job through these when it opens the job's
// files and starts agent runs. It checks access first; browsers use the /jobs routes.

type tmsJobPayload struct {
	OrganizationID string `json:"organizationId"`
	ActorUserID    string `json:"actorUserId"`
	JobID          string `json:"jobId"`
}

type tmsJobAction func(ctx context.Context, api *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID) (any, error)

var tmsJobActions = map[string]tmsJobAction{
	"detail": func(ctx context.Context, api *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID) (any, error) {
		job, err := api.getLiveJobDetail(ctx, operator, conn, id.liveProjectID, id.externalJobID, tmsStringFailure)
		return map[string]any{"job": job}, err
	},
	"files": func(ctx context.Context, _ *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID) (any, error) {
		files, err := listLiveJobFiles(ctx, operator, conn, id.liveProjectID, id.externalJobID, tmsStringFailure)
		return map[string]any{"files": files}, err
	},
}

func (api *projectAPI) registerInternalTMSJobs(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/tms/jobs/{action}", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		r.Body = http.MaxBytesReader(w, r.Body, tmsTranslationsBodyLimit)
		result, err := api.runTMSJobAction(r)
		if err != nil {
			writeProjectError(w, r, "tms_jobs", err)
			return
		}
		projectJSON(r.Context(), w, http.StatusOK, result)
	})
}

func (api *projectAPI) runTMSJobAction(r *http.Request) (any, error) {
	action, ok := tmsJobActions[r.PathValue("action")]
	if !ok {
		return nil, projectFailure(http.StatusNotFound, "not_found", "Not found")
	}
	var payload tmsJobPayload
	if err := decodeProjectBody(r, &payload); err != nil {
		return nil, err
	}
	if payload.OrganizationID == "" {
		return nil, invalidProjectPayload()
	}
	id, ok := parseLiveJobID(payload.JobID)
	if !ok {
		return nil, projectFailure(http.StatusBadRequest, "invalid_encoded_job_id", "Job id is not a provider job id.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), tmsLiveRequestTimeout)
	defer cancel()
	actor := projectActor{userID: payload.ActorUserID, organizationID: payload.OrganizationID}
	operator, conn, err := api.liveJobOperator(ctx, actor, &id.liveProjectID)
	if err != nil {
		return nil, err
	}
	return action(ctx, api, operator, conn, id)
}
