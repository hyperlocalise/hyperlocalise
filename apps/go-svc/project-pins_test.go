package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func setProjectPin(t *testing.T, api *projectAPI, scope *testenv.Scope, projectID string, isPinned bool) {
	t.Helper()
	rec := projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/projects/"+projectID+"/pin"),
		map[string]any{"isPinned": isPinned})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func listedProjectPins(t *testing.T, api *projectAPI, scope *testenv.Scope) map[string]bool {
	t.Helper()
	rec := projectRequest(api, scope, scope.OrgPath("/projects"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Projects []struct {
			ID       string `json:"id"`
			IsPinned *bool  `json:"isPinned"`
		} `json:"projects"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	pins := map[string]bool{}
	for _, project := range body.Projects {
		require.NotNil(t, project.IsPinned)
		pins[project.ID] = *project.IsPinned
	}
	return pins
}

func TestProjectPins(t *testing.T) {
	t.Run("pins and unpins, also when asked twice", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		require.Equal(t, map[string]bool{scope.ProjectID: false}, listedProjectPins(t, api, scope))
		for _, isPinned := range []bool{true, true, false, false} {
			setProjectPin(t, api, scope, scope.ProjectID, isPinned)
			require.Equal(t, map[string]bool{scope.ProjectID: isPinned}, listedProjectPins(t, api, scope))
		}
	})

	t.Run("someone else's pin does not show, and stays when I unpin", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		otherID := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
			insert into users (id, workos_user_id, email) values ($1::uuid, $1::text, $1::text || '@example.com')`, otherID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
			insert into project_pins (user_id, organization_id, project_id) values ($1, $2, $3)`,
			otherID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)

		require.Equal(t, map[string]bool{scope.ProjectID: false}, listedProjectPins(t, api, scope))
		setProjectPin(t, api, scope, scope.ProjectID, false)
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select count(*) from project_pins where user_id = $1`, otherID).Scan(&count))
		require.Equal(t, 1, count)
	})

	t.Run("refuses a project of another workspace and a body without isPinned", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, other := projectTestAPI(t)
		hidden := projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/projects/"+other.ProjectID+"/pin"),
			map[string]any{"isPinned": true})
		require.Equal(t, http.StatusNotFound, hidden.Code, hidden.Body.String())
		empty := projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/projects/"+scope.ProjectID+"/pin"),
			map[string]any{})
		require.Equal(t, http.StatusBadRequest, empty.Code, empty.Body.String())
	})

	t.Run("deleting a project deletes its pins", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		setProjectPin(t, api, scope, scope.ProjectID, true)
		rec := confirmedProjectDeleteRequest(t, api, scope, scope.ProjectID)
		require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select count(*) from project_pins where project_id = $1`, scope.ProjectID).Scan(&count))
		require.Zero(t, count)
	})
}
