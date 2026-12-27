package main

import (
	"context"
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
)

// errNoOperations means that the operations queue is not configured. The request is then answered
// when its work is done, as for a client that does not ask for an operation.
var errNoOperations = errors.New("operations are not configured")

// operation reads a slow action that an earlier request started. See internal/operations.
func (s apiServer) operation(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:read")
	if !ok {
		return
	}
	operation, err := s.store.getOperation(r.Context(), p, r.PathValue("operationId"))
	if err != nil {
		writeOperationError(w, err, "read operation")
		return
	}
	writeOperation(w, http.StatusOK, operations.PollHeaders(operation), operation)
}

func (s apiServer) operationCancel(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:write")
	if !ok {
		return
	}
	operation, err := s.store.cancelOperation(r.Context(), p, r.PathValue("operationId"))
	if err != nil {
		writeOperationError(w, err, "cancel operation")
		return
	}
	writeOperation(w, http.StatusOK, operations.PollHeaders(operation), operation)
}

func writeOperation(w http.ResponseWriter, status int, headers map[string]string, operation operations.Operation) {
	for name, value := range headers {
		w.Header().Set(name, value)
	}
	writeJSON(w, status, struct {
		Operation operations.Operation `json:"operation"`
	}{operation})
}

func writeOperationStarted(w http.ResponseWriter, operation operations.Operation, replayed bool) {
	if replayed {
		w.Header().Set("Idempotent-Replayed", "true")
	}
	writeOperation(w, http.StatusAccepted, operations.AcceptedHeaders(operation, "/v1/operations/"+operation.ID), operation)
}

func writeOperationError(w http.ResponseWriter, err error, action string) {
	if errors.Is(err, operations.ErrNotFound) || errors.Is(err, errResourceNotFound) {
		writeError(w, http.StatusNotFound, "operation_not_found", "Operation not found")
		return
	}
	writeStoreError(w, err, action)
}

// operationKey reads the request's Idempotency-Key, empty without the header.
func operationKey(w http.ResponseWriter, r *http.Request) (string, bool) {
	keys := r.Header.Values("Idempotency-Key")
	if len(keys) == 0 {
		return "", true
	}
	if len(keys) != 1 || !operations.ValidIdempotencyKey(keys[0]) {
		writeError(w, http.StatusBadRequest, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 printable ASCII characters")
		return "", false
	}
	return keys[0], true
}

func (s *postgresStore) startBranchMerge(ctx context.Context, actor principal, projectID, name string, merge branchMerge, idempotencyKey string) (operations.Operation, bool, error) {
	if s.operations == nil {
		return operations.Operation{}, false, errNoOperations
	}
	id, err := s.nativeBranchProject(ctx, actor, projectID)
	if err != nil {
		return operations.Operation{}, false, err
	}
	request, input := branchMergeRequest(actor, id, name, merge, idempotencyKey)
	return branchops.StartMerge(ctx, s.pool, s.operations, request, input)
}

func branchMergeRequest(actor principal, projectID, name string, merge branchMerge, idempotencyKey string) (branchops.Request, branchops.Merge) {
	return branchops.Request{
		OrganizationID: actor.OrganizationID, ProjectID: projectID, IdempotencyKey: idempotencyKey,
		Actor: branchops.Actor{UserID: actor.UserID, CredentialID: actor.TokenID, CredentialKind: "api_key"},
	}, branchops.Merge{
		SourceName: name, TargetName: merge.TargetName, Strategy: merge.Strategy,
		DeleteAfter: merge.DeleteAfter, PropagateRemovals: merge.PropagateRemovals,
	}
}

// writeBranchMergeError answers a merge that was refused or failed.
func writeBranchMergeError(w http.ResponseWriter, err error, action string) {
	if errors.Is(err, operations.ErrKeyReused) {
		writeError(w, http.StatusUnprocessableEntity, "idempotency_key_reused", "Idempotency-Key was already used with a different request")
		return
	}
	writeBranchStoreError(w, err, action)
}

// getOperation reads an operation of a project that the token's owner can open.
func (s *postgresStore) getOperation(ctx context.Context, actor principal, id string) (operations.Operation, error) {
	operation, err := operations.Get(ctx, s.pool, actor.OrganizationID, id)
	if err != nil {
		return operations.Operation{}, err
	}
	if _, err := loadProjectScope(ctx, s.pool, actor, operation.ProjectID); err != nil {
		return operations.Operation{}, err
	}
	return operation, nil
}

func (s *postgresStore) cancelOperation(ctx context.Context, actor principal, id string) (operations.Operation, error) {
	if _, err := s.getOperation(ctx, actor, id); err != nil {
		return operations.Operation{}, err
	}
	return operations.Cancel(ctx, s.pool, actor.OrganizationID, id)
}
