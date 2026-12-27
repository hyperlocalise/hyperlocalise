package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/stretchr/testify/require"
)

func TestBranchMergeAsAnOperation(t *testing.T) {
	scopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, authz.RoleLocalizationManager)
	send := func(store *fakeResourceStore, prefer, key string) *httptest.ResponseRecorder {
		auth := authFunc(func(context.Context, string) (principal, error) { return resourcePrincipal(scopes...), nil })
		r := httptest.NewRequest(http.MethodPost, "/v1/projects/project-1/branches/release/merge", strings.NewReader(`{"strategy":"use_branch"}`))
		r.Header.Set("X-Api-Key", "hl_test")
		r.Header.Set("Content-Type", "application/json")
		if prefer != "" {
			r.Header.Set("Prefer", prefer)
		}
		if key != "" {
			r.Header.Set("Idempotency-Key", key)
		}
		w := httptest.NewRecorder()
		newHandler(auth, store).ServeHTTP(w, r)
		return w
	}
	started := func() *fakeResourceStore {
		store := &fakeResourceStore{}
		store.operation = operations.Operation{ID: "op", Type: branchops.TypeMerge, Status: operations.StatusQueued, CreatedAt: time.Now()}
		return store
	}

	store := started()
	w := send(store, "respond-async", "key-1")
	require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
	require.Equal(t, "/v1/operations/op", w.Header().Get("Location"))
	require.Equal(t, "1", w.Header().Get("Retry-After"))
	require.Empty(t, w.Header().Get("Idempotent-Replayed"))
	require.Contains(t, w.Body.String(), `"operation":{"id":"op","type":"branch.merge","status":"queued"`)
	require.Equal(t, "key-1", store.operationKey)
	require.Equal(t, "use_branch", store.branchMerge.Strategy)

	store = started()
	store.replayed = true
	require.Equal(t, "true", send(store, "respond-async", "key-1").Header().Get("Idempotent-Replayed"))

	w = send(started(), "", "")
	require.Equal(t, http.StatusOK, w.Code, "a client that does not ask gets the answer it always got")
	require.Contains(t, w.Body.String(), `"branch":`)

	store = started()
	store.operationErr = errNoOperations
	require.Equal(t, http.StatusOK, send(store, "respond-async", "").Code)
	require.Equal(t, http.StatusOK, send(store, "respond-async", "key-1").Code)
	require.Equal(t, "key-1", store.operationKey, "the merge in the request is done once too")
	store.earlier = &store.operation
	w = send(store, "respond-async", "key-1")
	require.Equal(t, http.StatusAccepted, w.Code)
	require.Equal(t, "true", w.Header().Get("Idempotent-Replayed"))
	store.earlier, store.branchErr = nil, operations.ErrKeyReused
	require.Equal(t, http.StatusUnprocessableEntity, send(store, "respond-async", "key-1").Code)

	for err, want := range map[error]string{
		operations.ErrKeyReused:                        "422 idempotency_key_reused",
		&nativeproject.Error{Code: "branch_not_found"}: "404 branch_not_found",
		errors.New("database unavailable"):             "503 service_unavailable",
	} {
		store = started()
		store.operationErr = err
		w = send(store, "respond-async", "")
		status, code, _ := strings.Cut(want, " ")
		require.Contains(t, http.StatusText(w.Code)+" "+w.Body.String(), code)
		require.Equal(t, status, w.Result().Status[:3])
	}
	require.Equal(t, http.StatusBadRequest, send(started(), "respond-async", "ключ").Code)
}

func TestOperationRoutes(t *testing.T) {
	read := authz.EffectivePermissions([]string{"files:read"}, authz.RoleMember)
	write := authz.EffectivePermissions([]string{"files:read", "files:write"}, authz.RoleLocalizationManager)
	ended := time.Now()

	store := &fakeResourceStore{}
	store.operation = operations.Operation{ID: "op", Status: operations.StatusRunning, CreatedAt: time.Now().Add(-20 * time.Second)}
	w := sendResource(t, resourcePrincipal(read...), store, http.MethodGet, "/v1/operations/op", "")
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	require.Equal(t, "4", w.Header().Get("Retry-After"))
	require.Equal(t, "op", store.operationID)

	store.operation = operations.Operation{
		ID: "op", Status: operations.StatusFailed, CompletedAt: &ended,
		Failure: &operations.Failure{Code: "branch_busy", Message: "Busy.", Retryable: true},
	}
	w = sendResource(t, resourcePrincipal(read...), store, http.MethodGet, "/v1/operations/op", "")
	require.Empty(t, w.Header().Get("Retry-After"))
	require.Contains(t, w.Body.String(), `"error":{"code":"branch_busy","message":"Busy.","retryable":true}`)

	require.Equal(t, http.StatusOK, sendResource(t, resourcePrincipal(write...), store, http.MethodPost, "/v1/operations/op/cancel", "").Code)
	require.Equal(t, http.StatusForbidden, sendResource(t, resourcePrincipal(read...), store, http.MethodPost, "/v1/operations/op/cancel", "").Code)

	store.operationErr = errProjectNotFound
	w = sendResource(t, resourcePrincipal(read...), store, http.MethodGet, "/v1/operations/op", "")
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Contains(t, w.Body.String(), "operation_not_found", "a hidden project is not revealed")
}

type sentOperations []string

func (s *sentOperations) Publish(_ context.Context, _, id string) error {
	*s = append(*s, id)
	return nil
}

func TestOperationStore(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	merge := branchMerge{Strategy: "use_branch"}
	_, err := f.store.listProjectBranches(ctx, f.actor, f.project)
	require.NoError(t, err)
	_, err = nativeproject.CreateBranch(ctx, f.pool, nativeproject.CreateBranchInput{
		OrganizationID: f.actor.OrganizationID, ProjectID: f.project, Name: "release", CreatedByUserID: f.actor.UserID,
	})
	require.NoError(t, err)

	_, _, err = f.store.startBranchMerge(ctx, f.actor, f.project, "release", merge, "")
	require.ErrorIs(t, err, errNoOperations)

	sent := &sentOperations{}
	f.store.operations = sent
	first, replayed, err := f.store.startBranchMerge(ctx, f.actor, f.project, "release", merge, "key")
	require.NoError(t, err)
	require.False(t, replayed)
	again, replayed, err := f.store.startBranchMerge(ctx, f.actor, f.project, "release", merge, "key")
	require.NoError(t, err)
	require.True(t, replayed)
	require.Equal(t, first.ID, again.ID)
	require.Equal(t, sentOperations{first.ID}, *sent)
	_, _, err = f.store.startBranchMerge(ctx, f.actor, f.project, "release", branchMerge{Strategy: "use_base"}, "key")
	require.ErrorIs(t, err, operations.ErrKeyReused)

	read, err := f.store.getOperation(ctx, f.actor, first.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusQueued, read.Status)
	stranger := f.actor
	stranger.OrganizationID = "11111111-1111-4111-8111-111111111111"
	_, err = f.store.getOperation(ctx, stranger, first.ID)
	require.ErrorIs(t, err, operations.ErrNotFound)

	cancelled, err := f.store.cancelOperation(ctx, f.actor, first.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusCancelled, cancelled.Status)
}
