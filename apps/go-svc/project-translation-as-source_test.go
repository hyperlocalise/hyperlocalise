package main

import (
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestTranslationSourceReads(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
	projectID, hidden := scope.ProjectID, "project_hidden_"+scope.ProjectID
	path := func(name string) string {
		return scope.OrgPath("/projects/" + projectID + "/files/translation-source/" + name)
	}
	scope.MustProject(t, hidden, "Hidden")
	inTeam := func(projectID, teamID string) {
		_, err := scope.Pool.Exec(t.Context(), `update projects set team_id = $2 where id = $1`, projectID, teamID)
		require.NoError(t, err)
	}
	inTeam(projectID, scope.MustTeam(t, "mine", "Mine", "member"))
	inTeam(hidden, scope.MustTeam(t, "other", "Other", ""))

	answers := map[string]string{
		"translation_source_destinations":     `{"result":{"destinations":[]}}`,
		"translation_source_destination_file": `{"result":{"destinationFile":{"state":"empty"}}}`,
		"translation_source_sent":             `{"result":{"sends":[]}}`,
		"translation_source_received":         `{"result":{"received":[]}}`,
	}

	t.Run("names only projects the person can open", func(t *testing.T) {
		asked := answerWebActions(t, answers)
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("translator")}
		for _, name := range []string{"destinations", "sent", "received"} {
			rec := projectMutationRequest(api, scope, http.MethodGet, path(name), nil)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			payload := asked("translation_source_" + name)[0]
			require.Equal(t, []any{projectID}, payload["visibleProjectIds"])
			require.Equal(t, projectID, payload["projectId"])
		}
	})

	t.Run("passes on the file and the project to send it to", func(t *testing.T) {
		scope.SetRole(t, "admin")
		defer scope.SetRole(t, "translator")
		asked := answerWebActions(t, answers)
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
		rec := projectMutationRequest(api, scope, http.MethodGet, path("destination-file")+"?sourcePath=docs%2Fa.docx&destinationProjectId=project_b", nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"destinationFile":{"state":"empty"}}`, rec.Body.String())
		payload := asked("translation_source_destination_file")[0]
		require.Equal(t, "docs/a.docx", payload["sourcePath"])
		require.Equal(t, "project_b", payload["destinationProjectId"])
		require.Len(t, payload["visibleProjectIds"], 2)
	})

	t.Run("answers not found for a project the person can't open", func(t *testing.T) {
		asked := answerWebActions(t, answers)
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("translator")}
		rec := projectMutationRequest(api, scope, http.MethodGet,
			scope.OrgPath("/projects/"+hidden+"/files/translation-source/sent"), nil)
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
		require.Empty(t, asked("translation_source_sent"))
	})
}
