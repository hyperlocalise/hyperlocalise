package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestUpdateProjectSourceLocaleLockedOnceProjectHasContent(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	seedNativeProjectWithLocales(t, scope, scope.ProjectID, "en-US", []string{"fr-FR"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID)

	sourceLocaleLocked := func() bool {
		rec := projectMutationRequest(api, scope, http.MethodGet, path, nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Project struct {
				SourceLocaleLocked bool `json:"sourceLocaleLocked"`
			} `json:"project"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Project.SourceLocaleLocked
	}

	require.False(t, sourceLocaleLocked(), "an empty project keeps its source locale editable")
	empty := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"sourceLocale": "en-GB"})
	require.Equal(t, http.StatusOK, empty.Code, empty.Body.String())

	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, key, source_text, normalized_source_text
        ) values ($1, $2, $3, 'home.title', 'Hello', 'hello')`,
		uuid.NewString(), scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	require.True(t, sourceLocaleLocked())

	t.Run("changing the source locale is rejected", func(t *testing.T) {
		rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"sourceLocale": "de-DE"})
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"source_locale_locked"`)

		var stored string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select source_locale from projects where id=$1`, scope.ProjectID).Scan(&stored))
		require.Equal(t, "en-GB", stored)
	})

	t.Run("resending the saved source locale with new targets is allowed", func(t *testing.T) {
		rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
			"sourceLocale":  "en-gb",
			"targetLocales": []string{"fr-FR", "de-DE"},
		})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"sourceLocaleLocked":true`)
	})
}
