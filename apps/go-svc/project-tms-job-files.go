package main

import (
	"context"
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// The web app's server uses these to open a TMS job's files, and to give agent runs
// the job's content and save their translations. It checks access first; browsers
// use the /jobs routes.

type tmsJobPayload struct {
	OrganizationID string `json:"organizationId"`
	ActorUserID    string `json:"actorUserId"`
	JobID          string `json:"jobId"`
	// Translations are what "save" writes to the TMS.
	Translations []tmscatalog.JobTranslation `json:"translations"`
}

type tmsJobAction func(ctx context.Context, api *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID, payload tmsJobPayload) (any, error)

var tmsJobActions = map[string]tmsJobAction{
	"detail": func(ctx context.Context, api *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID, _ tmsJobPayload) (any, error) {
		job, err := api.getLiveJobDetail(ctx, operator, conn, id.liveProjectID, id.externalJobID, tmsStringFailure)
		return map[string]any{"job": job}, err
	},
	"files": func(ctx context.Context, _ *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID, _ tmsJobPayload) (any, error) {
		files, err := listLiveJobFiles(ctx, operator, conn, id.liveProjectID, id.externalJobID, tmsStringFailure)
		return map[string]any{"files": files}, err
	},
	"content": func(ctx context.Context, _ *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID, _ tmsJobPayload) (any, error) {
		content, err := operator.JobContent(ctx, id.externalProjectID, id.externalJobID)
		if err != nil {
			return nil, tmsStringFailure(conn, err)
		}
		if content == nil {
			return nil, projectJobNotFound()
		}
		return map[string]any{"content": content}, nil
	},
	"save": func(ctx context.Context, _ *projectAPI, operator tmscatalog.JobOperator, conn tmsConnection, id liveJobID, payload tmsJobPayload) (any, error) {
		failures, err := tmscatalog.SaveJobTranslations(ctx, operator, id.externalProjectID, id.externalJobID, payload.Translations)
		if errors.Is(err, tmscatalog.ErrJobNotFound) {
			return nil, projectJobNotFound()
		}
		if err != nil {
			return nil, tmsStringFailure(conn, err)
		}
		return map[string]any{"failures": failures}, nil
	},
}

func (api *projectAPI) registerInternalTMSJobs(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/tms/jobs/{action}", internalTMSRoute("tms_jobs", api.runTMSJobAction))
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
	return action(ctx, api, operator, conn, id, payload)
}
