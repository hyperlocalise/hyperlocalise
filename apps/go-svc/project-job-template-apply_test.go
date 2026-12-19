package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type jobTemplateApplyFixture struct {
	scope      *testenv.Scope
	api        *projectAPI
	templateID string
}

func newJobTemplateApplyFixture(t *testing.T, role string) jobTemplateApplyFixture {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
	return jobTemplateApplyFixture{
		scope:      scope,
		api:        &projectAPI{pool: scope.Pool, membership: scope.Membership(role)},
		templateID: uuid.NewString(),
	}
}

func (f jobTemplateApplyFixture) apply(query string, body any, headers map[string]string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	f.api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: f.scope.WorkOSUserID}})
	encoded, err := json.Marshal(body)
	if err != nil {
		panic(err)
	}
	req := httptest.NewRequest(http.MethodPost, f.scope.OrgPath("/job-templates/"+f.templateID+"/apply")+query, bytes.NewReader(encoded))
	req.Header.Set("Content-Type", "application/json")
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestApplyJobTemplate(t *testing.T) {
	application := map[string]any{"template": map[string]any{"id": "t", "revision": 1}, "chains": []any{}, "jobCount": 0}

	t.Run("asks the web app to apply it as the member, with the key, and answers 201", func(t *testing.T) {
		f := newJobTemplateApplyFixture(t, "admin")
		calls := captureJobActions(t, map[string]any{jobTemplateApplyAction: map[string]any{"application": application, "replayed": false}})
		body := map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []string{"file_1"}}

		rec := f.apply("", body, map[string]string{"Idempotency-Key": " key-1 "})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.Empty(t, rec.Header().Get(jobTemplateReplayedHeader))
		require.JSONEq(t, `{"application":{"template":{"id":"t","revision":1},"chains":[],"jobCount":0}}`, rec.Body.String())

		got := calls.all()
		require.Len(t, got, 1)
		require.Equal(t, jobTemplateApplyAction, got[0]["action"])
		payload := jobActionPayload(t, got[0])
		require.Equal(t, f.scope.OrganizationID, payload["organizationId"])
		require.Equal(t, f.scope.UserID, payload["userId"])
		require.Equal(t, f.templateID, payload["templateId"])
		require.Equal(t, "key-1", payload["idempotencyKey"])
		require.Equal(t, false, payload["dryRun"])
		require.Equal(t, map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []any{"file_1"}}, payload["body"])
	})

	t.Run("answers 200 for a preview and for a replayed key", func(t *testing.T) {
		f := newJobTemplateApplyFixture(t, "admin")
		calls := captureJobActions(t, map[string]any{jobTemplateApplyAction: map[string]any{"application": application, "replayed": false}})
		body := map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []string{"file_1"}}

		rec := f.apply("?dryRun=true", body, nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		payload := jobActionPayload(t, calls.all()[0])
		require.Equal(t, true, payload["dryRun"])
		require.NotContains(t, payload, "idempotencyKey")

		captureJobActions(t, map[string]any{jobTemplateApplyAction: map[string]any{"application": application, "replayed": true}})
		rec = f.apply("", body, map[string]string{"Idempotency-Key": "key-1"})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, "true", rec.Header().Get(jobTemplateReplayedHeader))
	})

	t.Run("passes on the web app's refusal with its details", func(t *testing.T) {
		f := newJobTemplateApplyFixture(t, "admin")
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error": "job_template_revision_conflict", "message": "Changed.", "details": map[string]any{"revision": 3},
			})
		}))
		t.Cleanup(server.Close)
		t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
		t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
		t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")

		rec := f.apply("", map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []string{"file_1"}}, nil)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"error":"job_template_revision_conflict","message":"Changed.","details":{"revision":3}}`, rec.Body.String())
	})

	t.Run("refuses before asking the web app", func(t *testing.T) {
		f := newJobTemplateApplyFixture(t, "admin")
		calls := captureJobActions(t, nil)
		body := map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []string{"file_1"}}

		bad := f
		bad.templateID = "not-a-uuid"
		requireJobError(t, bad.apply("", body, nil), http.StatusBadRequest, "invalid_job_template_id")
		requireJobError(t, f.apply("", body, map[string]string{"Idempotency-Key": "  "}), http.StatusBadRequest, "invalid_idempotency_key")
		requireJobError(t, f.apply("", map[string]any{"sourceFileIds": []string{"file_1"}}, nil), http.StatusBadRequest, jobTemplateInvalidPayload)
		requireJobError(t, f.apply("", []string{"x"}, nil), http.StatusBadRequest, jobTemplateInvalidPayload)
		requireJobError(t, f.apply("", map[string]any{"projectId": "project_missing", "sourceFileIds": []string{"file_1"}}, nil), http.StatusNotFound, "project_not_found")
		requireJobError(t, f.apply("", map[string]any{"projectId": "ext:crowdin:1", "sourceFileIds": []string{"file_1"}}, nil), http.StatusNotFound, "project_not_found")
		require.Empty(t, calls.all())
	})

	t.Run("refuses a member who cannot create jobs", func(t *testing.T) {
		f := newJobTemplateApplyFixture(t, "member")
		calls := captureJobActions(t, nil)
		rec := f.apply("", map[string]any{"projectId": f.scope.ProjectID, "sourceFileIds": []string{"file_1"}}, nil)
		requireJobError(t, rec, http.StatusForbidden, "forbidden")
		require.Empty(t, calls.all())
	})
}
