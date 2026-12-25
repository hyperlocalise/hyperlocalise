package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// irisDesktopRoutes lists every route the Iris desktop app calls, one "METHOD /path" a line, with
// {} for each path parameter. It is a copy of IRIS_GO_SVC_ROUTE_MANIFEST in hyperlocalise/iris
// (apps/desktop/renderer/lib/go-svc/go-svc-iris-route-manifest.ts), which a test there checks
// against the calls the app makes. Remove a line only when no installed copy of Iris calls it.
func irisDesktopRoutes(t *testing.T) []string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata", "iris-desktop-routes.txt"))
	require.NoError(t, err)
	return strings.Split(strings.TrimSpace(string(raw)), "\n")
}

// irisRoutesBehindWildcards are served by a handler that reads the fixed part of the path itself,
// so the router knows them only by a wildcard pattern.
var irisRoutesBehindWildcards = map[string]string{
	"DELETE /v1/orgs/{}/projects/{}/issue-sheet/columns/{}":      "DELETE /v1/orgs/{}/projects/{}/issue-sheet/{}/{}",
	"PATCH /v1/orgs/{}/projects/{}/issue-sheet/columns/{}":       "PATCH /v1/orgs/{}/projects/{}/issue-sheet/{}/{}",
	"DELETE /v1/orgs/{}/projects/{}/issue-sheet/{}/subscription": "DELETE /v1/orgs/{}/projects/{}/issue-sheet/{}/{}",
	"PATCH /v1/orgs/{}/projects/{}/issue-sheet/{}/values":        "PATCH /v1/orgs/{}/projects/{}/issue-sheet/{}/{}",
}

var routeParameter = regexp.MustCompile(`\{[^}]*\}`)

// irisRoutesMux has the routes of every API Iris uses. The handlers are never called.
func irisRoutesMux() *http.ServeMux {
	h := newHandler()
	h.activityLogs = &activityLogAPI{}
	h.apiKeys = &apiKeyAPI{}
	h.automations = &automationAPI{}
	h.billing = &billingAPI{}
	h.contentEditor = &editorCatAPI{}
	h.dictionaries = &dictionaryAPI{}
	h.glossaries = &glossaryAPI{}
	h.guidelineCheck = &guidelineCheckAPI{}
	h.guidelineDocuments = &guidelineDocumentAPI{}
	h.irisGeneration = &irisGenerationAPI{}
	h.issueSheets = &issueSheetAPI{}
	h.members = &memberAPI{}
	h.memories = &memoryAPI{}
	h.notifications = &notificationsAPI{}
	h.overview = &overviewAPI{}
	h.pipes = &pipesAPI{}
	h.projects = &projectAPI{}
	h.qaReports = &qaReportAPI{}
	h.reports = &reportingAPI{}
	h.sampleWorkspace = &sampleWorkspaceAPI{}
	h.sessionAccount = &sessionAccountAPI{}
	h.sessionOnboarding = &sessionOnboardingAPI{}
	h.sessionOrganizations = &sessionOrganizationsAPI{}
	h.settings = &settingsAPI{}
	h.teams = &teamAPI{}
	h.workspace = &workspaceAPI{}
	h.workspaceIntegrations = &workspaceIntegrationsAPI{}
	h.workspaceSettings = &workspaceSettingsAPI{}
	mux := http.NewServeMux()
	registerRoutes(mux, h, nil)
	return mux
}

// registeredRoute is the pattern the router picks for a listed route, written as the list writes it.
func registeredRoute(mux *http.ServeMux, route string) string {
	method, path, _ := strings.Cut(route, " ")
	_, pattern := mux.Handler(httptest.NewRequest(method, strings.ReplaceAll(path, "{}", "x"), nil))
	return routeParameter.ReplaceAllString(pattern, "{}")
}

func TestIrisDesktopGoSvcRoutesRegistered(t *testing.T) {
	t.Parallel()
	mux := irisRoutesMux()
	routes := irisDesktopRoutes(t)
	require.Greater(t, len(routes), 300)
	for _, route := range routes {
		want := route
		if wildcard, ok := irisRoutesBehindWildcards[route]; ok {
			want = wildcard
		}
		if got := registeredRoute(mux, route); got != want {
			t.Errorf("Iris calls %q, but go-svc serves %q", route, got)
		}
	}
}

// A route that is gone must not pass because a wildcard route now answers for it.
func TestRegisteredRouteShowsAWildcardMatch(t *testing.T) {
	t.Parallel()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/orgs/{organizationSlug}/issues/{issueId}", func(http.ResponseWriter, *http.Request) {})
	require.Equal(t, "GET /v1/orgs/{}/issues/{}", registeredRoute(mux, "GET /v1/orgs/{}/issues/search"))
	require.Empty(t, registeredRoute(mux, "POST /v1/orgs/{}/issues/{}"))
}
