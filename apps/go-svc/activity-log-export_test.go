package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/activityexport"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type silentOperations struct{}

func (silentOperations) Publish(context.Context, string, string) error { return nil }

func activityLogExportTestAPI(t *testing.T, role string) (*activityLogAPI, *testenv.Scope) {
	t.Helper()
	api, scope := activityLogTestAPI(t, role)
	var err error
	api.objects, err = objectstore.NewRegistry("files", map[string]objectstore.Store{"files": signingObjectStore{Store: memory.New()}})
	require.NoError(t, err)
	api.operations = silentOperations{}
	api.exportAllowed = func(context.Context, string) (bool, error) { return true, nil }
	return api, scope
}

func activityLogExportRequest(api *activityLogAPI, scope *testenv.Scope, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(method, scope.OrgPath("/activity-logs/exports"+path), strings.NewReader(body))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func activityLogExportDays(from, to float64) string {
	return `{"from":"` + daysAgo(from).Format(time.RFC3339) + `","to":"` + daysAgo(to).Format(time.RFC3339) + `"}`
}

func TestActivityLogExportOfAYear(t *testing.T) {
	api, scope := activityLogExportTestAPI(t, "admin")
	for _, age := range []float64{1, 200, 364, 366} {
		mustActivityEvent(t, scope, "user", "project_created", "project", scope.ProjectID, nil, daysAgo(age), &scope.UserID)
	}
	rec := activityLogExportRequest(api, scope, http.MethodPost, "", activityLogExportDays(365, 0.5))
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	var started struct {
		Export activityLogExportView `json:"export"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &started))
	require.Equal(t, "queued", started.Export.Status)
	require.Equal(t, "Ada Lovelace", started.Export.CreatedByName)
	require.Nil(t, started.Export.Filename)

	rec = activityLogExportRequest(api, scope, http.MethodPost, "", activityLogExportDays(2, 1))
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), `"activity_log_export_running"`)
	rec = activityLogExportRequest(api, scope, http.MethodGet, "/"+started.Export.ID+"/download", "")
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), `"activity_log_export_not_ready"`)

	connect := func(ctx context.Context) (*pgxpool.Pool, error) {
		return pgxpool.NewWithConfig(ctx, scope.Pool.Config())
	}
	worker := &operations.Worker{Pool: scope.Pool, Handlers: map[string]operations.Handler{
		activityexport.Type: activityexport.Handler(scope.Pool, connect, api.objects),
	}}
	outcome, err := worker.Work(t.Context(), started.Export.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)

	rec = activityLogExportRequest(api, scope, http.MethodGet, "", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "activity-log-exports/", "where we keep the file is ours")
	var list struct {
		Available bool                    `json:"available"`
		Exports   []activityLogExportView `json:"exports"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
	require.True(t, list.Available)
	require.Len(t, list.Exports, 1)
	require.Equal(t, 3, *list.Exports[0].Rows)
	require.NotNil(t, list.Exports[0].ExpiresAt)

	rec = activityLogExportRequest(api, scope, http.MethodGet, "/"+started.Export.ID+"/download", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), *list.Exports[0].Filename)

	api.exportAllowed = func(context.Context, string) (bool, error) { return false, nil }
	rec = activityLogExportRequest(api, scope, http.MethodGet, "/"+started.Export.ID+"/download", "")
	require.Equal(t, http.StatusOK, rec.Code, "a file made on Enterprise can be downloaded after a change of plan")
}

func TestActivityLogExportIsForAdminsOnEnterprise(t *testing.T) {
	for _, role := range []string{"localization_manager", "developer", "reviewer", "translator", "member"} {
		api, scope := activityLogExportTestAPI(t, role)
		for method, path := range map[string]string{http.MethodPost: "", http.MethodGet: ""} {
			rec := activityLogExportRequest(api, scope, method, path, activityLogExportDays(2, 1))
			require.Equal(t, http.StatusForbidden, rec.Code, role)
			require.Contains(t, rec.Body.String(), `"activity_logs_export_forbidden"`)
		}
	}
	api, scope := activityLogExportTestAPI(t, "admin")
	for _, test := range []struct {
		name    string
		allowed func(context.Context, string) (bool, error)
		status  int
	}{
		{"another plan", func(context.Context, string) (bool, error) { return false, nil }, http.StatusPaymentRequired},
		{"plan unreadable", func(context.Context, string) (bool, error) { return false, errors.New("down") }, http.StatusServiceUnavailable},
		{"no plans", nil, http.StatusPaymentRequired},
	} {
		api.exportAllowed = test.allowed
		rec := activityLogExportRequest(api, scope, http.MethodPost, "", activityLogExportDays(2, 1))
		require.Equal(t, test.status, rec.Code, test.name)
	}
}

func TestActivityLogExportHoldsWhatThePlanShows(t *testing.T) {
	api, scope := activityLogExportTestAPI(t, "admin")
	api.history = useActivityLogPlan(&activityLogPlan{days: 90})
	rec := activityLogExportRequest(api, scope, http.MethodPost, "", activityLogExportDays(365, 100))
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), `"activity_log_export_too_old"`)

	rec = activityLogExportRequest(api, scope, http.MethodPost, "", activityLogExportDays(365, 1))
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	exports, err := activityexport.List(t.Context(), scope.Pool, scope.OrganizationID)
	require.NoError(t, err)
	require.WithinDuration(t, daysAgo(90), exports[0].Range.From, time.Minute)
}

func TestActivityLogExportInvalidRange(t *testing.T) {
	api, scope := activityLogExportTestAPI(t, "admin")
	for _, body := range []string{"", "{}", `{"from":"2026-01-01","to":"2026-02-01"}`, activityLogExportDays(1, 2)} {
		rec := activityLogExportRequest(api, scope, http.MethodPost, "", body)
		require.Equal(t, http.StatusBadRequest, rec.Code, body)
	}
}
