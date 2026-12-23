package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func seedLinkedMemory(t *testing.T, scope *testenv.Scope, projectID, name string) (id string) {
	t.Helper()
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        with library as (insert into memories (organization_id, name) values ($1, $3) returning id)
        insert into project_memories (organization_id, project_id, memory_id)
        select $1, $2, id from library returning memory_id::text`, scope.OrganizationID, projectID, name).Scan(&id))
	return id
}

func seedLinkedTeamGlossary(t *testing.T, scope *testenv.Scope, projectID, name string) (id string) {
	t.Helper()
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        with library as (
            insert into glossaries (organization_id, name, source_locale, control_level)
            values ($1, $3, 'en-US', 'team') returning id)
        insert into project_glossaries (organization_id, project_id, glossary_id)
        select $1, $2, id from library returning glossary_id::text`, scope.OrganizationID, projectID, name).Scan(&id))
	return id
}

// A share opens the libraries of its own project, not those of every project in the workspace.
func TestProjectShareOpensOnlyItsOwnLibraries(t *testing.T) {
	_, scope := sharedProjectAPI(t, "translator", "viewer", []string{"fr-FR"})
	otherProjectID := "other_" + scope.ProjectID
	_, err := scope.Pool.Exec(t.Context(), `
        insert into projects (id, organization_id, name, team_id)
        select $1, organization_id, 'Not shared', team_id from projects where id = $2`, otherProjectID, scope.ProjectID)
	require.NoError(t, err)

	for _, library := range []struct {
		path, listKey string
		seed          func(*testing.T, *testenv.Scope, string, string) string
		get           func(path string) *httptest.ResponseRecorder
	}{
		{
			"/translation-memories", "memories", seedLinkedMemory,
			func(path string) *httptest.ResponseRecorder {
				api := &memoryAPI{pool: scope.Pool, membership: scope.Membership("translator")}
				return memoryRequest(api, scope, http.MethodGet, path, "")
			},
		},
		{
			"/glossaries", "glossaries", seedLinkedTeamGlossary,
			func(path string) *httptest.ResponseRecorder {
				api := &glossaryAPI{pool: scope.Pool, membership: scope.Membership("translator")}
				return glossaryRequest(api, scope, http.MethodGet, path, "")
			},
		},
	} {
		t.Run(library.listKey, func(t *testing.T) {
			shared := library.seed(t, scope, scope.ProjectID, "Shared library")
			hidden := library.seed(t, scope, otherProjectID, "Hidden library")

			rec := library.get(scope.OrgPath(library.path))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			var listed []struct {
				ID string `json:"id"`
			}
			require.NoError(t, json.Unmarshal(body[library.listKey], &listed))
			require.Len(t, listed, 1)
			require.Equal(t, shared, listed[0].ID)

			rec = library.get(scope.OrgPath(library.path + "/" + shared))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			rec = library.get(scope.OrgPath(library.path + "/" + hidden))
			require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
		})
	}
}
