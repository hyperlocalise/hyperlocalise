package main

import (
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/translationundo"
	"github.com/stretchr/testify/require"
)

func TestUndoJobTranslations(t *testing.T) {
	f := newTaskFixture(t, "admin")
	f.jobs.operations = noOperationQueue{}
	const jobID = "job_undo"
	_, err := f.scope.Pool.Exec(t.Context(), `insert into jobs (id, organization_id, project_id, kind, status, input_payload)
		values ($1, $2, $3, 'translation', 'succeeded', '{}')`, jobID+f.scope.ProjectID, f.scope.OrganizationID, f.scope.ProjectID)
	require.NoError(t, err)
	path := f.scope.OrgPath("/jobs/" + jobID + f.scope.ProjectID + "/undo-translations")

	nothing := asyncRequest(t, f.jobs, f.scope, path, "", map[string]any{})
	require.Equal(t, http.StatusConflict, nothing.Code, nothing.Body.String())
	require.Contains(t, nothing.Body.String(), translationundo.CodeNothingToUndo)

	translationID := mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "needs_review")
	_, err = f.scope.Pool.Exec(t.Context(), `
		insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id,
			target_locale, text, status, provenance, origin, actor_kind, operation_id)
		select organization_id, project_id, id, translation_key_id, target_locale, text, status, provenance, origin, 'agent', $2
		from project_translations where id = $1`, translationID, "job:"+jobID+f.scope.ProjectID)
	require.NoError(t, err)

	require.Equal(t, http.StatusBadRequest, asyncRequest(t, f.jobs, f.scope, path, "é", map[string]any{}).Code)
	missing := asyncRequest(t, f.jobs, f.scope, f.scope.OrgPath("/jobs/job_missing/undo-translations"), "", map[string]any{})
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())

	// An operation even for a client that did not ask for one, because it is always too slow to wait for.
	accepted := projectMutationRequest(f.jobs, f.scope, http.MethodPost, path, map[string]any{"targetLocale": "fr"})
	require.Equal(t, http.StatusAccepted, accepted.Code, accepted.Body.String())
	location := accepted.Header().Get("Location")
	worker := operations.Worker{Pool: f.scope.Pool, Handlers: map[string]operations.Handler{
		translationundo.Type: translationundo.Handler(f.scope.Pool),
	}}
	outcome, err := worker.Work(t.Context(), location[len(f.scope.OrgPath("/operations/")):])
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)
	done := projectMutationRequest(f.jobs, f.scope, http.MethodGet, location, nil)
	require.Contains(t, done.Body.String(), `"restoredCount":1`)
}

func TestUndoJobTranslationsNeedsAManager(t *testing.T) {
	for _, role := range []string{"translator", "reviewer", "member"} {
		_, _, err := (&projectAPI{}).orgJobUndoTranslationsHandler(orgJobRequest("job-1", ""), projectActor{role: role})
		requireForbidden(t, err)
	}
}
