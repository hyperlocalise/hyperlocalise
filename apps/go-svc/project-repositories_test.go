package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProjectRepositoriesForwardToTheWebApp(t *testing.T) {
	developer := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	translator := projectActor{userID: "user_1", organizationID: "org_1", role: "translator"}
	caller := func(extra map[string]any) map[string]any {
		payload := map[string]any{"organizationId": "org_1", "userId": "user_1", "projectId": "proj_1"}
		for key, value := range extra {
			payload[key] = value
		}
		return payload
	}

	calls, err := projectFileCall(t, (*projectAPI).projectRepositoriesHandler, http.MethodGet, "/", "", translator)
	require.NoError(t, err)
	require.Len(t, *calls, 1)
	require.Equal(t, "repositories_get", (*calls)[0]["action"])
	require.Equal(t, caller(nil), (*calls)[0]["payload"])

	body := `{"repositories":[{"provider":"github","fullName":"acme/web","label":null,"pathHint":"web/**"}],"userId":"someone_else"}`
	calls, err = projectFileCall(t, (*projectAPI).updateProjectRepositoriesHandler, http.MethodPut, "/", body, developer)
	require.NoError(t, err)
	require.Len(t, *calls, 1)
	require.Equal(t, "repositories_save", (*calls)[0]["action"])
	require.Equal(t, caller(map[string]any{"repositories": []any{
		map[string]any{"provider": "github", "fullName": "acme/web", "label": nil, "pathHint": "web/**"},
	}}), (*calls)[0]["payload"])
}

func TestChangingProjectRepositoriesNeedsProjectRightsAndAList(t *testing.T) {
	translator := projectActor{userID: "user_1", organizationID: "org_1", role: "translator"}
	calls, err := projectFileCall(t, (*projectAPI).updateProjectRepositoriesHandler, http.MethodPut, "/", `{"repositories":[]}`, translator)
	requireForbidden(t, err)
	require.Empty(t, *calls)

	admin := projectActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	calls, err = projectFileCall(t, (*projectAPI).updateProjectRepositoriesHandler, http.MethodPut, "/", `{}`, admin)
	require.Error(t, err)
	require.Empty(t, *calls)
}
