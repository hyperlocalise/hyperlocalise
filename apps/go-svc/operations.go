package main

import (
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
)

// registerOperations adds the routes that follow a slow action. See internal/operations.
func (api *projectAPI) registerOperations(mux *http.ServeMux, verifier SessionVerifier) {
	operation := orgRoutePrefix + "/operations/{operationId}"
	registerAuthenticated(mux, verifier, "GET "+operation, api.handle(api.operationHandler))
	registerAuthenticated(mux, verifier, "POST "+operation+"/cancel", api.handle(api.cancelOperationHandler))
}

// operationHandler answers how an operation is doing. Anyone who can open its project may ask.
func (api *projectAPI) operationHandler(r *http.Request, actor projectActor) (any, int, error) {
	operation, err := api.readableOperation(r, actor)
	if err != nil {
		return nil, 0, err
	}
	return operationResponse(operation), http.StatusOK, nil
}

// cancelOperationHandler needs what starting the operation needed.
func (api *projectAPI) cancelOperationHandler(r *http.Request, actor projectActor) (any, int, error) {
	operation, err := api.readableOperation(r, actor)
	if err != nil {
		return nil, 0, err
	}
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	if _, err := api.requireProjectManagement(r.Context(), actor, operation.ProjectID); err != nil {
		return nil, 0, err
	}
	operation, err = operations.Cancel(r.Context(), api.pool, actor.organizationID, operation.ID)
	if err != nil {
		return nil, 0, operationFailure(err)
	}
	return operationResponse(operation), http.StatusOK, nil
}

func (api *projectAPI) readableOperation(r *http.Request, actor projectActor) (operations.Operation, error) {
	operation, err := operations.Get(r.Context(), api.pool, actor.organizationID, r.PathValue("operationId"))
	if err != nil {
		return operations.Operation{}, operationFailure(err)
	}
	err = api.requireReadableNativeProject(r.Context(), actor, operation.ProjectID)
	if failure, ok := errors.AsType[*projectError](err); ok && failure.status == http.StatusNotFound {
		return operations.Operation{}, operationFailure(operations.ErrNotFound)
	}
	return operation, err
}

func operationResponse(operation operations.Operation) projectResponseHeaders {
	return projectResponseHeaders{
		headers: operations.PollHeaders(operation), body: map[string]any{"operation": operation},
	}
}

// operationStarted answers a request that started an operation, or that failed to with err.
func operationStarted(r *http.Request, operation operations.Operation, replayed bool, err error) (any, int, error) {
	if err != nil {
		return nil, 0, operationFailure(err)
	}
	headers := operations.AcceptedHeaders(operation, "/v1/orgs/"+r.PathValue("organizationSlug")+"/operations/"+operation.ID)
	if replayed {
		headers["Idempotent-Replayed"] = "true"
	}
	return projectResponseHeaders{headers: headers, body: map[string]any{"operation": operation}}, http.StatusAccepted, nil
}

func operationFailure(err error) error {
	switch {
	case errors.Is(err, operations.ErrNotFound):
		return projectFailure(http.StatusNotFound, "operation_not_found", "Operation not found")
	case errors.Is(err, operations.ErrKeyReused):
		return projectFailure(http.StatusUnprocessableEntity, "idempotency_key_reused", "Idempotency-Key was already used with a different request")
	default:
		return err
	}
}

// branchOperationRequest is what a branch change needs, whether it runs as an operation or in the
// request. asked reports whether the client wants an operation in place of a slow answer. Only then
// does an Idempotency-Key count, because a repeated request is answered with an operation.
func branchOperationRequest(r *http.Request, actor projectActor, projectID string) (request branchops.Request, asked bool, err error) {
	asked = operations.Asked(r)
	key := ""
	if asked {
		if key, err = idempotencyKey(r); err != nil {
			return branchops.Request{}, false, err
		}
	}
	return branchops.Request{
		OrganizationID: actor.organizationID, ProjectID: projectID, IdempotencyKey: key,
		Actor: branchops.Actor{UserID: actor.userID, CredentialID: actor.credentialID, CredentialKind: actor.credentialKind},
	}, asked, nil
}

// idempotencyKey reads the request's Idempotency-Key, which may be left out.
func idempotencyKey(r *http.Request) (string, error) {
	key := r.Header.Get("Idempotency-Key")
	if key != "" && !operations.ValidIdempotencyKey(key) {
		return "", projectFailure(http.StatusBadRequest, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 printable ASCII characters")
	}
	return key, nil
}
