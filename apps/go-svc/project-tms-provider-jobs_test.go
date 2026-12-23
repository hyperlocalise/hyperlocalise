package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/stretchr/testify/require"
)

func TestLiveLokaliseJobs(t *testing.T) {
	task := map[string]any{
		"task_id": 5, "title": "Review Finnish", "status": "in_progress", "task_type": "review",
		"created_at": "2026-12-10 04:04:58 (Etc/UTC)", "created_at_timestamp": 1796875498,
		"languages": []any{map[string]any{"language_iso": "fi", "progress": 50, "keys": []int{11}}},
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		var body any
		switch r.Method + " " + r.URL.Path {
		case "GET /projects/p.1":
			body = map[string]any{"project_id": "p.1", "name": "Marketing", "base_language_id": 640, "base_language_iso": "en"}
		case "GET /projects/p.1/languages":
			body = map[string]any{"languages": []any{map[string]any{"lang_id": 640, "lang_iso": "en"}, map[string]any{"lang_id": 1, "lang_iso": "fi"}}}
		case "GET /projects/p.1/tasks":
			tasks := []any{}
			if r.URL.Query().Get("filter_statuses") != "completed" {
				tasks = append(tasks, task)
			}
			body = map[string]any{"tasks": tasks}
		case "GET /projects/p.1/tasks/5":
			body = map[string]any{"task": task}
		case "GET /projects/p.1/comments":
			body = map[string]any{"comments": []any{map[string]any{
				"comment_id": 3, "key_id": 11, "comment": "ship it", "added_by": 9, "added_at_timestamp": 1796875498,
			}}}
		case "GET /projects/p.1/keys":
			body = map[string]any{"keys": []any{map[string]any{
				"key_id": 11, "translations": []any{map[string]any{"language_iso": "fi", "translation": "Hei", "is_reviewed": true}},
			}}}
		default:
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(body)
	}))
	t.Cleanup(server.Close)

	api, scope := projectTestAPI(t)
	mustOrgTMSCredentialFor(t, scope, "lokalise", "Lokalise")
	api.tms = &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "X-Api-Token", HeaderValue: "token"}},
		http:   server.Client(),
	}

	list := projectRequest(api, scope, scope.OrgPath("/projects/ext:lokalise:p.1/jobs"))
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	require.Contains(t, list.Body.String(), `"id":"ext:lokalise:p.1:5"`)
	require.Contains(t, list.Body.String(), `"status":"running"`)
	require.Contains(t, list.Body.String(), `"createdAt":"2026-12-10T04:04:58.000Z"`)

	comments := projectRequest(api, scope, scope.OrgPath("/jobs/ext:lokalise:p.1:5/comments"))
	require.Equal(t, http.StatusOK, comments.Code, comments.Body.String())
	require.Contains(t, comments.Body.String(), `"id":"lokalise:key-comment:3"`)

	readiness := projectRequest(api, scope, scope.OrgPath("/projects/ext:lokalise:p.1/locale-readiness?languageId=fi"))
	require.Equal(t, http.StatusOK, readiness.Code, readiness.Body.String())
	require.JSONEq(t, `{"localeReadiness":{"fi":{"translationProgress":100,"approvalProgress":100,
		"words":{"total":1,"translated":1,"approved":1},"phrases":{"total":1,"translated":1,"approved":1}}}}`, readiness.Body.String())

	renamed := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/jobs/ext:lokalise:p.1:5"), map[string]any{"title": "Renamed"})
	require.Equal(t, http.StatusBadRequest, renamed.Code, renamed.Body.String())
	require.Contains(t, renamed.Body.String(), "unsupported_job_field_update")
}

func TestLiveCrowdinJobDueDate(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "GET /projects/7":
			_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"id": 7, "name": "Marketing"}})
		case "PATCH /projects/7/tasks/10":
			raw, _ := io.ReadAll(r.Body)
			if strings.TrimSpace(string(raw)) != `[{"op":"replace","path":"/deadline","value":"2027-01-05T17:00:00.000Z"}]` {
				t.Errorf("patch = %s", raw)
			}
			task := liveCrowdinTask(10)
			task["deadline"] = "2027-01-05T17:00:00+00:00"
			_ = json.NewEncoder(w).Encode(map[string]any{"data": task})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)

	api, scope := projectTestAPI(t)
	mustOrgTMSCredential(t, scope)
	api.tms = &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}},
		http:   server.Client(),
	}
	path := scope.OrgPath("/jobs/ext:crowdin:7:10")

	moved := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"dueDate": "2027-01-05T17:00:00.000Z"})
	require.Equal(t, http.StatusOK, moved.Code, moved.Body.String())
	require.Contains(t, moved.Body.String(), `"externalDueDate":"2027-01-05T17:00:00.000Z"`)

	invalid := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"dueDate": "tomorrow"})
	require.Equal(t, http.StatusBadRequest, invalid.Code, invalid.Body.String())
	require.Contains(t, invalid.Body.String(), "invalid_job_update")
}

func TestCanEditLiveJob(t *testing.T) {
	translator := projectActor{role: "translator"}
	require.True(t, translator.canWriteJobs())
	require.True(t, translator.canEditLiveJob("crowdin"))
	require.False(t, translator.canEditLiveJob("smartling"), "a shared Smartling credential is for those who manage integrations")
	require.True(t, projectActor{role: "admin"}.canEditLiveJob("smartling"))
}
