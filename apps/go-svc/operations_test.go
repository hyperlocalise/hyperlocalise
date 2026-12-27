package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type noOperationQueue struct{}

func (noOperationQueue) Publish(context.Context, string, string) error { return nil }

// recordingOperations is an operations queue that keeps the IDs it got.
type recordingOperations struct{ ids []string }

func (q *recordingOperations) Publish(_ context.Context, _, operationID string) error {
	q.ids = append(q.ids, operationID)
	return nil
}

// asyncRequest asks for an operation in place of a slow answer.
func asyncRequest(tb testing.TB, api *projectAPI, scope *testenv.Scope, path, key string, body any) *httptest.ResponseRecorder {
	tb.Helper()
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	encoded, err := json.Marshal(body)
	require.NoError(tb, err)
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(string(encoded)))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Prefer", "respond-async")
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func workOperation(tb testing.TB, pool *pgxpool.Pool, location string) {
	tb.Helper()
	worker := operations.Worker{Pool: pool, Handlers: branchops.Handlers(pool, nil)}
	outcome, err := worker.Work(tb.Context(), location[strings.LastIndex(location, "/")+1:])
	require.NoError(tb, err)
	require.Equal(tb, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)
}

func TestBranchOperations(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), operations: noOperationQueue{}}
	branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
	create := map[string]any{"name": "release"}

	accepted := asyncRequest(t, api, scope, branches, "key", create)
	require.Equal(t, http.StatusAccepted, accepted.Code, accepted.Body.String())
	require.Equal(t, "1", accepted.Header().Get("Retry-After"))
	require.Equal(t, "respond-async", accepted.Header().Get("Preference-Applied"))
	location := accepted.Header().Get("Location")
	require.True(t, strings.HasPrefix(location, scope.OrgPath("/operations/")), location)

	repeated := asyncRequest(t, api, scope, branches, "key", create)
	require.Equal(t, http.StatusAccepted, repeated.Code)
	require.Equal(t, location, repeated.Header().Get("Location"))
	require.Equal(t, "true", repeated.Header().Get("Idempotent-Replayed"))
	reused := asyncRequest(t, api, scope, branches, "key", map[string]any{"name": "other"})
	require.Equal(t, http.StatusUnprocessableEntity, reused.Code)
	require.Contains(t, reused.Body.String(), "idempotency_key_reused")
	require.Equal(t, http.StatusBadRequest, asyncRequest(t, api, scope, branches, "é", create).Code)

	queued := projectMutationRequest(api, scope, http.MethodGet, location, nil)
	require.Equal(t, http.StatusOK, queued.Code, queued.Body.String())
	require.Contains(t, queued.Body.String(), `"status":"queued"`)
	require.NotEmpty(t, queued.Header().Get("Retry-After"))

	workOperation(t, scope.Pool, location)
	done := projectMutationRequest(api, scope, http.MethodGet, location, nil)
	require.Contains(t, done.Body.String(), `"name":"release"`)
	require.Contains(t, done.Body.String(), `"status":"succeeded"`)
	require.Empty(t, done.Header().Get("Retry-After"))

	// What cannot work is refused at once, as without an operation.
	taken := asyncRequest(t, api, scope, branches, "", create)
	require.Equal(t, http.StatusConflict, taken.Code)
	require.Contains(t, taken.Body.String(), "branch_name_taken")

	sync := map[string]any{"strategy": "use_base"}
	require.Equal(t, http.StatusNotFound, asyncRequest(t, api, scope, branches+"/missing/sync", "", sync).Code)
	syncing := asyncRequest(t, api, scope, branches+"/release/sync", "", sync)
	require.Equal(t, http.StatusAccepted, syncing.Code, syncing.Body.String())
	workOperation(t, scope.Pool, syncing.Header().Get("Location"))
	require.Contains(t, projectMutationRequest(api, scope, http.MethodGet, syncing.Header().Get("Location"), nil).Body.String(), `"name":"release"`)
	inRequest := projectMutationRequest(api, scope, http.MethodPost, branches+"/release/sync", sync)
	require.Equal(t, http.StatusOK, inRequest.Code, inRequest.Body.String())
	require.Contains(t, inRequest.Body.String(), `"keyCount"`)

	merging := asyncRequest(t, api, scope, branches+"/release/merge", "", map[string]any{"strategy": "use_branch"})
	require.Equal(t, http.StatusAccepted, merging.Code, merging.Body.String())
	cancelled := projectMutationRequest(api, scope, http.MethodPost, merging.Header().Get("Location")+"/cancel", nil)
	require.Equal(t, http.StatusOK, cancelled.Code, cancelled.Body.String())
	require.Contains(t, cancelled.Body.String(), `"status":"cancelled"`)

	// Installed clients do not send Prefer, and a service without a queue cannot start operations.
	require.Equal(t, http.StatusCreated, projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": "old"}).Code)
	api.operations = nil
	require.Equal(t, http.StatusCreated, asyncRequest(t, api, scope, branches, "", map[string]any{"name": "no-queue"}).Code)
	// A repeated request still gets the first one's answer.
	keyed := map[string]any{"name": "keyed"}
	require.Equal(t, http.StatusCreated, asyncRequest(t, api, scope, branches, "keyed", keyed).Code)
	again := asyncRequest(t, api, scope, branches, "keyed", keyed)
	require.Equal(t, http.StatusAccepted, again.Code, again.Body.String())
	require.Equal(t, "true", again.Header().Get("Idempotent-Replayed"))
	require.Contains(t, again.Body.String(), `"status":"succeeded"`)
	require.Contains(t, again.Body.String(), `"name":"keyed"`)
	require.Equal(t, http.StatusUnprocessableEntity, asyncRequest(t, api, scope, branches, "keyed", map[string]any{"name": "x"}).Code)

	require.Equal(t, http.StatusOK, asyncRequest(t, api, scope, branches+"/keyed/sync", "sync", sync).Code)
	again = asyncRequest(t, api, scope, branches+"/keyed/sync", "sync", sync)
	require.Equal(t, http.StatusAccepted, again.Code, again.Body.String())
	require.Contains(t, again.Body.String(), `"type":"branch.sync"`)

	onto := map[string]any{"strategy": "use_branch"}
	require.Equal(t, http.StatusOK, asyncRequest(t, api, scope, branches+"/keyed/merge", "merge", onto).Code)
	again = asyncRequest(t, api, scope, branches+"/keyed/merge", "merge", onto)
	require.Equal(t, http.StatusAccepted, again.Code, again.Body.String())
	require.Contains(t, again.Body.String(), `"name":"main"`)
}

func TestOperationAccess(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), operations: noOperationQueue{}}
	accepted := asyncRequest(t, api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), "", map[string]any{"name": "release"})
	location := accepted.Header().Get("Location")
	require.Equal(t, http.StatusNotFound, projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/operations/x"), nil).Code)

	stranger := testenv.Seed(t, testenv.Options{Role: "admin"})
	id := location[strings.LastIndex(location, "/")+1:]
	theirs := &projectAPI{pool: scope.Pool, membership: stranger.Membership("admin")}
	require.Equal(t, http.StatusNotFound, projectMutationRequest(theirs, stranger, http.MethodGet, stranger.OrgPath("/operations/"+id), nil).Code)

	moveTo := func(team string) {
		_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$1 where id=$2`, team, scope.ProjectID)
		require.NoError(t, err)
	}
	moveTo(scope.MustTeam(t, "my-team", "My team", "member"))
	scope.SetRole(t, "member")
	api.membership = scope.Membership("member")
	require.Equal(t, http.StatusOK, projectMutationRequest(api, scope, http.MethodGet, location, nil).Code)
	require.Equal(t, http.StatusForbidden, projectMutationRequest(api, scope, http.MethodPost, location+"/cancel", nil).Code)

	moveTo(scope.MustTeam(t, "other-team", "Other team", ""))
	hidden := projectMutationRequest(api, scope, http.MethodGet, location, nil)
	require.Equal(t, http.StatusNotFound, hidden.Code)
	require.Contains(t, hidden.Body.String(), "operation_not_found")
}

// The request that starts an operation takes the same time however large the project is, and the
// person polls while the copy runs. work-s/op is how long the copy itself took.
func BenchmarkDatabaseBranchCreateOperation(b *testing.B) {
	testenv.QuietLogs(b)
	for _, stringCount := range []int{10_000, 100_000} {
		b.Run(fmt.Sprintf("strings=%d", stringCount), func(b *testing.B) {
			_, scope := editorCatTestAPI(b, "admin")
			seedLargeProject(b, scope, stringCount)
			pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
			api := &projectAPI{pool: pool, membership: scope.Membership("admin"), operations: noOperationQueue{}}
			branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
			round := 0
			for b.Loop() {
				round++
				accepted := asyncRequest(b, api, scope, branches, "", map[string]any{"name": fmt.Sprintf("feature-%d", round)})
				require.Equal(b, http.StatusAccepted, accepted.Code, accepted.Body.String())
				if round == 1 {
					b.StopTimer()
					start := time.Now()
					workOperation(b, pool, accepted.Header().Get("Location"))
					b.ReportMetric(time.Since(start).Seconds(), "work-s/op")
					b.StartTimer()
				}
			}
		})
	}
}
