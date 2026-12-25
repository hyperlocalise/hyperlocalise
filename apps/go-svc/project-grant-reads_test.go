package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/stretchr/testify/require"
)

// The editor reads its settings and the project's QA rules before each save, so everyone the
// project is shared with needs both.
func TestSharedProjectAnswersTheEditor(t *testing.T) {
	for _, tc := range []struct {
		name, workspaceRole, grantRole string
		locales                        []string
		status                         int
	}{
		{"viewer", "developer", "viewer", []string{}, http.StatusOK},
		{"translator of one language", "translator", "translator", []string{"fr-FR"}, http.StatusOK},
		{"manager of one language", "developer", "manager", []string{"fr-FR"}, http.StatusOK},
		{"manager", "developer", "manager", []string{}, http.StatusOK},
		{"not shared", "developer", "", nil, http.StatusNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, scope := sharedProjectAPI(t, tc.workspaceRole, tc.grantRole, tc.locales)
			project := scope.OrgPath("/projects/" + scope.ProjectID)

			rec := projectMutationRequest(api, scope, http.MethodGet, project+"/content-editor-behavior", nil)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			if tc.status == http.StatusOK {
				var body struct {
					Behavior map[string]any `json:"contentEditorBehavior"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
				require.Equal(t, false, body.Behavior["canManage"], rec.Body.String())
			}

			qa := &qaReportAPI{pool: scope.Pool, membership: scope.Membership(tc.workspaceRole)}
			for _, path := range []string{"/qa-reports", "/qa-reports/latest-findings?locale=fr-FR"} {
				rec := qaReportRequest(qa, scope, http.MethodGet, project+path, "")
				require.Equal(t, tc.status, rec.Code, "%s: %s", path, rec.Body.String())
			}
			// Reading the rules does not let a share change the project's QA.
			rec = qaReportRequest(qa, scope, http.MethodPost, project+"/qa-reports", `{}`)
			require.NotContains(t, []int{http.StatusOK, http.StatusCreated, http.StatusAccepted}, rec.Code, rec.Body.String())
		})
	}
}

// The activity log drops events that the shared contract doesn't know.
func TestActivityEventsAreInTheSharedContract(t *testing.T) {
	for _, eventType := range implementedActivityEventTypes {
		require.True(t, activitylog.IsImplementedEventType(eventType), eventType)
	}
}
