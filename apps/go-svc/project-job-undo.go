package main

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/translationundo"
	"github.com/jackc/pgx/v5"
)

// orgJobUndoTranslationsHandler puts back the translations that a native job saved, in all its
// languages or in targetLocale. It always answers with an operation, whatever the job's size: the
// work is too long for a request, and a client without `Prefer: respond-async` has no earlier
// answer to expect.
func (api *projectAPI) orgJobUndoTranslationsHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	var body struct {
		TargetLocale string `json:"targetLocale"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	key, err := idempotencyKey(r)
	if err != nil {
		return nil, 0, err
	}
	scope := orgJobScope(actor, jobID, false)
	var projectID *string
	var external bool
	err = api.pool.QueryRow(r.Context(), `
		select j.project_id, exists (select 1 from external_job_details x where x.job_id = j.id)
		from jobs j where `+scope.where, scope.args...).Scan(&projectID, &external)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("load job to undo: %w", err)
	}
	if external || projectID == nil {
		return nil, 0, jobActionUnavailable()
	}
	if _, err := api.requireProjectManagement(r.Context(), actor, *projectID); err != nil {
		return nil, 0, err
	}
	operation, replayed, err := translationundo.Start(r.Context(), api.pool, api.operations, translationundo.Request{
		OrganizationID: actor.organizationID, ProjectID: *projectID, IdempotencyKey: key,
		Actor:    translationundo.Actor{UserID: actor.userID, CredentialID: actor.credentialID, CredentialKind: actor.credentialKind},
		UndoneID: "job:" + jobID, TargetLocale: strings.TrimSpace(body.TargetLocale),
	})
	if failure, ok := errors.AsType[*operations.Failure](err); ok {
		return nil, 0, projectFailure(http.StatusConflict, failure.Code, failure.Message)
	}
	return operationStarted(r, operation, replayed, err)
}
