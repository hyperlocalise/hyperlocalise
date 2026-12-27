package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
	"gopkg.in/yaml.v3"
)

type fakeResourceStore struct {
	fakeTMSStore
	projects     []project
	project      project
	queries      []queryRecord
	query        queryRecord
	total        int
	err          error
	queryFilters queryFilters
	projectID    string
	queryID      string
}

func (s *fakeResourceStore) listProjects(context.Context, principal, int, int) ([]project, int, error) {
	return s.projects, s.total, s.err
}

func (s *fakeResourceStore) getProject(_ context.Context, _ principal, id string) (project, error) {
	s.projectID = id
	return s.project, s.err
}

func (s *fakeResourceStore) listQueries(_ context.Context, _ principal, filters queryFilters) ([]queryRecord, int, error) {
	s.queryFilters = filters
	return s.queries, s.total, s.err
}

func (s *fakeResourceStore) getQuery(_ context.Context, _ principal, id string) (queryRecord, error) {
	s.queryID = id
	return s.query, s.err
}

func resourcePrincipal(scopes ...string) principal {
	return principal{
		TokenID:        "token-1",
		UserID:         "00000000-0000-0000-0000-000000000001",
		OrganizationID: "00000000-0000-0000-0000-000000000002",
		Permissions:    scopes,
		Entitlements:   entitlements{Queries: true},
	}
}

func requestResource(t *testing.T, p principal, store resourceStore, target string) *httptest.ResponseRecorder {
	t.Helper()
	h := newHandler(authFunc(func(context.Context, string) (principal, error) { return p, nil }), store)
	r := httptest.NewRequest(http.MethodGet, target, nil)
	r.Header.Set("X-Api-Key", "hl_test")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestProjectRoutes(t *testing.T) {
	store := &fakeResourceStore{projects: []project{{ID: "project-1", TargetLocales: []string{}}}, total: 1}
	w := requestResource(t, resourcePrincipal("projects:read"), store, "/v1/projects?limit=10&offset=2")
	require.Equal(t, http.StatusOK, w.Code)
	require.JSONEq(t, `{"projects":[{"id":"project-1","name":"","identifier":"","description":"","source":"","externalProviderKind":null,"externalProjectId":null,"sourceLocale":null,"targetLocales":[],"externalProjectUrl":null,"active":false,"pretranslation":null,"localeCodeMapping":null,"createdAt":"0001-01-01T00:00:00Z","updatedAt":"0001-01-01T00:00:00Z"}],"pagination":{"offset":2,"limit":10,"total":1}}`, w.Body.String())

	w = requestResource(t, resourcePrincipal("files:read"), store, "/v1/projects")
	require.Equal(t, http.StatusForbidden, w.Code)
	require.Contains(t, w.Body.String(), "projects:read")

	store.err = errResourceNotFound
	w = requestResource(t, resourcePrincipal("projects:read"), store, "/v1/projects/other-team")
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Contains(t, w.Body.String(), "project_not_found")
}

func TestQueryRoutes(t *testing.T) {
	store := &fakeResourceStore{queries: []queryRecord{{ID: "query-1"}}, total: 1}
	w := requestResource(t, resourcePrincipal("queries:read"), store, "/v1/queries?status=open&priority=P1&assignee=me&sort=priority&sortDir=desc")
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "open", store.queryFilters.Status)
	require.Equal(t, "P1", store.queryFilters.Priority)
	require.Equal(t, "me", store.queryFilters.Assignee)
	require.Equal(t, "priority", store.queryFilters.Sort)
	require.Equal(t, "desc", store.queryFilters.SortDir)

	p := resourcePrincipal("queries:read")
	p.Entitlements.Queries = false
	w = requestResource(t, p, store, "/v1/queries")
	require.Equal(t, http.StatusForbidden, w.Code)
	require.Contains(t, w.Body.String(), "feature_unavailable")

	p.Entitlements.QueriesUnknown = true
	w = requestResource(t, p, store, "/v1/queries")
	require.Equal(t, http.StatusServiceUnavailable, w.Code)
	require.Contains(t, w.Body.String(), "service_unavailable")

	w = requestResource(t, resourcePrincipal("queries:read"), store, "/v1/queries?assignee=not-a-uuid")
	require.Equal(t, http.StatusBadRequest, w.Code)

	store.err = errors.New("database unavailable")
	w = requestResource(t, resourcePrincipal("queries:read"), store, "/v1/queries/HL-123")
	require.Equal(t, http.StatusServiceUnavailable, w.Code)
	require.NotContains(t, w.Body.String(), "database unavailable")
}

func TestOpenAPIDocumentCoversImplementedResources(t *testing.T) {
	var document struct {
		OpenAPI string `yaml:"openapi"`
		Servers []struct {
			URL string `yaml:"url"`
		} `yaml:"servers"`
		Paths map[string]map[string]any `yaml:"paths"`
	}
	require.NoError(t, yaml.Unmarshal(openAPIDocument, &document))
	require.Equal(t, "3.1.0", document.OpenAPI)
	require.Len(t, document.Servers, 1)
	require.Equal(t, "https://public-api.hyperlocalise.com", document.Servers[0].URL)
	for _, path := range []string{
		"/health", "/outbound-ip", "/v1/me", "/v1/projects", "/v1/projects/{projectId}", "/v1/queries", "/v1/queries/{queryId}",
		"/v1/projects/{projectId}/locales", "/v1/projects/{projectId}/strings", "/v1/projects/{projectId}/strings/{stringId}",
		"/v1/projects/{projectId}/strings/{stringId}/translations", "/v1/projects/{projectId}/strings/{stringId}/translations/{locale}",
		"/v1/projects/{projectId}/translations", "/v1/projects/{projectId}/screenshots", "/v1/projects/{projectId}/screenshots/{screenshotId}",
		"/v1/glossaries", "/v1/glossaries/{glossaryId}", "/v1/glossaries/{glossaryId}/terms",
		"/v1/translation-memories", "/v1/translation-memories/{memoryId}", "/v1/translation-memories/{memoryId}/entries",
		"/v1/projects/{projectId}/bilingual-file", "/v1/jobs", "/v1/jobs/{jobId}",
		"/v1/translation-memories/{memoryId}/export", "/v1/glossaries/{glossaryId}/export",
		"/v1/jobs/{jobId}/strings", "/v1/jobs/{jobId}/locales",
		"/v1/project-templates", "/v1/project-templates/{templateId}",
		"/v1/custom-fields", "/v1/custom-fields/{fieldId}", "/v1/custom-fields/{fieldId}/options",
		"/v1/projects/{projectId}/custom-fields", "/v1/jobs/{jobId}/custom-fields",
		"/v1/webhook-endpoints", "/v1/webhook-endpoints/{endpointId}/deliveries",
		"/v1/reports/{report}", "/v1/jobs/{jobId}/report",
		"/ota/{hash}/manifest.json", "/ota/{hash}/content/{locale}/{exportPath}",
		"/v1/projects/{projectId}/ota-distributions",
		"/v1/projects/{projectId}/branches", "/v1/projects/{projectId}/branches/{branchName}",
		"/v1/projects/{projectId}/branches/{branchName}/merge-preview",
		"/v1/projects/{projectId}/translations/download",
		"/v1/projects/{projectId}/translations/builds/{buildId}",
		"/v1/projects/{projectId}/translations/builds/{buildId}/download",
		"/v1/projects/{projectId}/translations/imports/{importId}",
		"/v1/projects/{projectId}/qa/settings", "/v1/projects/{projectId}/qa/runs",
		"/v1/projects/{projectId}/qa/runs/{runId}", "/v1/projects/{projectId}/qa/findings",
	} {
		require.Contains(t, document.Paths, path)
		require.Contains(t, document.Paths[path], "get")
	}
	for path, method := range map[string]string{
		"/v1/projects/{projectId}/strings": "post",
		"/v1/files":                        "post",
		"/v1/projects/{projectId}/branches/{branchName}/merge":              "post",
		"/v1/projects/{projectId}/strings/{stringId}":                       "patch",
		"/v1/projects/{projectId}/strings/{stringId}/translations/{locale}": "put",
		"/v1/projects/{projectId}/bilingual-file":                           "post",
		"/v1/jobs/{jobId}": "patch",
		"/v1/projects/{projectId}/strings/bulk-update":                 "post",
		"/v1/projects/{projectId}/translations/approve":                "post",
		"/v1/projects/{projectId}/translations/send-to-review":         "post",
		"/v1/projects/{projectId}/screenshots":                         "post",
		"/v1/projects/{projectId}/previews":                            "post",
		"/v1/projects/{projectId}/previews/check":                      "post",
		"/v1/projects/{projectId}/screenshots/{screenshotId}/finalize": "post",
		"/v1/projects/{projectId}/screenshots/{screenshotId}/markers":  "post",
		"/v1/jobs/{jobId}/strings":                                     "delete",
		"/v1/jobs/{jobId}/locales":                                     "post",
		"/v1/jobs/{jobId}/locales/{locale}":                            "delete",
		"/v1/projects":                                                 "post",
		"/v1/project-templates":                                        "post",
		"/v1/project-templates/{templateId}":                           "patch",
		"/v1/custom-fields":                                            "post",
		"/v1/projects/{projectId}/custom-fields":                       "put",
		"/v1/jobs/{jobId}/custom-fields":                               "put",
		"/v1/projects/{projectId}/strings/search":                      "post",
		"/v1/jobs/bulk-update":                                         "post",
		"/v1/jobs/{jobId}/claim":                                       "post",
		"/v1/jobs/{jobId}/release":                                     "post",
		"/v1/webhook-endpoints":                                        "post",
		"/v1/webhook-endpoints/{endpointId}":                           "patch",
		"/v1/webhook-endpoints/{endpointId}/rotate-secret":             "post",
		"/ofrep/v1/evaluate/flags":                                     "post",
		"/ofrep/v1/evaluate/flags/{key}":                               "post",
		"/v1/projects/{projectId}/translations/builds":                 "post",
		"/v1/projects/{projectId}/translations/imports":                "post",
	} {
		require.Contains(t, document.Paths[path], method)
	}
	require.Contains(t, document.Paths["/v1/projects/{projectId}/strings/{stringId}"], "delete")
	require.Contains(t, document.Paths["/v1/projects/{projectId}/screenshots/{screenshotId}"], "delete")
	require.Contains(t, document.Paths["/v1/projects/{projectId}/screenshots/{screenshotId}/markers/{markerId}"], "delete")
	require.Contains(t, document.Paths["/v1/webhook-endpoints/{endpointId}"], "delete")
	require.Contains(t, document.Paths["/v1/projects/{projectId}/strings/{stringId}/translations/{locale}"], "delete")
	require.Contains(t, document.Paths["/v1/projects/{projectId}/source-files/{fileId}"], "delete")
	require.Contains(t, document.Paths["/v1/glossaries/{glossaryId}/terms"], "post")
	require.Contains(t, document.Paths["/v1/glossaries/{glossaryId}/terms/{termId}"], "delete")
	require.Contains(t, document.Paths["/v1/translation-memories/{memoryId}/entries"], "post")
	require.Contains(t, document.Paths["/v1/translation-memories/{memoryId}/entries/{entryId}"], "delete")

	w := httptest.NewRecorder()
	newHandler(authFunc(func(context.Context, string) (principal, error) { return principal{}, nil })).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/openapi.yaml", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "application/yaml", w.Header().Get("Content-Type"))
}
