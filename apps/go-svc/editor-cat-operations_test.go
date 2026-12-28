package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func mustOperationJob(t *testing.T, scope *testenv.Scope) (jobID, path string) {
	t.Helper()
	jobID = "job_" + uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into jobs (id, organization_id, project_id, kind, status, input_payload)
        values ($1, $2, $3, 'translation', 'succeeded', '{}')`, jobID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	return jobID, editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape("job:"+jobID))
}

// mustJobTranslation writes a translation the way a job does, over what was there before.
func mustJobTranslation(t *testing.T, scope *testenv.Scope, jobID, keyID, text string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        with saved as (
            insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
            values ($1, $2, $3, 'fr', $4, 'needs_review')
            on conflict (translation_key_id, target_locale) do update set text = excluded.text returning id
        )
        insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, source_job_id, operation_id, actor_kind)
        select $1, $2, saved.id, $3, 'fr', $4, 'needs_review', 'translation_job', $5, 'job:' || $5, 'agent' from saved`,
		scope.OrganizationID, scope.ProjectID, keyID, text, jobID)
	require.NoError(t, err)
}

func TestEditorCatUndoJob(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, fileID, "first", "First")
	edited := mustEditorCatKey(t, scope, fileID, "edited", "Edited")
	jobID, path := mustOperationJob(t, scope)
	mustJobTranslation(t, scope, jobID, first, "Premier")
	mustJobTranslation(t, scope, jobID, edited, "Edité")
	editorCatSave(t, api, scope, edited, "Modifié")

	operation := func() string {
		rec := editorCatRequestScope(api, scope, http.MethodGet, path, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	require.JSONEq(t, `{"operationId":"job:`+jobID+`","translationCount":2,"undoableCount":1,"tooLarge":false}`, operation())

	rec := editorCatRequestScope(api, scope, http.MethodPost, path+"/undo", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var undo struct {
		RestoredCount       int                      `json:"restoredCount"`
		SkippedChangedCount int                      `json:"skippedChangedCount"`
		SkippedStrings      []editorCatSkippedString `json:"skippedStrings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &undo))
	require.Equal(t, []int{1, 1}, []int{undo.RestoredCount, undo.SkippedChangedCount})
	require.Equal(t, []editorCatSkippedString{
		{ExternalStringID: edited, Key: "edited", SourceText: "Edited", TargetLocale: "fr", Reason: "changed"},
	}, undo.SkippedStrings)
	require.JSONEq(t, `{"operationId":"job:`+jobID+`","translationCount":2,"undoableCount":0,"tooLarge":false}`, operation())

	events := func() (payloads []string) {
		rows, err := scope.Pool.Query(t.Context(), `select payload::text from job_events where job_id=$1 and type=$2 and actor_user_id=$3`,
			jobID, jobUndoneEvent, scope.UserID)
		require.NoError(t, err)
		defer rows.Close()
		for rows.Next() {
			var payload string
			require.NoError(t, rows.Scan(&payload))
			payloads = append(payloads, payload)
		}
		require.NoError(t, rows.Err())
		return payloads
	}
	require.Len(t, events(), 1)
	require.JSONEq(t, `{"restoredCount":1,"skippedCount":1}`, events()[0])

	// Nothing is left to put back, so the history gets no second row.
	rec = editorCatRequestScope(api, scope, http.MethodPost, path+"/undo", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, events(), 1)
}

func TestEditorCatUndoNamesLockedStrings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	jobID, path := mustOperationJob(t, scope)
	mustJobTranslation(t, scope, jobID, keyID, "Bonjour")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, path+"/undo", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"reason":"locked"`)
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from job_events where job_id=$1`, jobID).Scan(&count))
	require.Zero(t, count, "an undo that changed nothing is not part of the history")
}

// HL-2643: the job page can show Undo for a job that a retry started again, or whose last step still
// saves. That job would write its translations again after the undo.
func TestEditorCatUndoRefusesAJobAtWork(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	jobID, path := mustOperationJob(t, scope)
	mustJobTranslation(t, scope, jobID, keyID, "Bonjour")
	refused := func() {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, path+"/undo", "")
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"job_active"`)
		var text string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1`, keyID).Scan(&text))
		require.Equal(t, "Bonjour", text)
	}
	setStatus := func(status string) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), `update jobs set status=$2 where id=$1`, jobID, status)
		require.NoError(t, err)
	}
	for _, status := range []string{"queued", "running"} {
		setStatus(status)
		refused()
	}

	setStatus("cancelled")
	saving, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	_, err = saving.Exec(t.Context(), `select pg_advisory_xact_lock(hashtextextended($1, 0))`, "file_translation_finish:"+jobID)
	require.NoError(t, err)
	refused()
	require.NoError(t, saving.Rollback(t.Context()))

	rec := editorCatRequestScope(api, scope, http.MethodPost, path+"/undo", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"restoredCount":1`)
}

func TestEditorCatOperationIsForManagers(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	jobID, path := mustOperationJob(t, scope)

	rec := editorCatRequestScope(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusNotFound, rec.Code, "a job that wrote nothing has no operation")
	mustJobTranslation(t, scope, jobID, keyID, "Bonjour")

	// An operation of another workspace is not found.
	otherAPI, other := editorCatTestAPI(t, "admin")
	rec = editorCatRequestScope(otherAPI, other, http.MethodGet, editorCatPathFor(other, "/files/detail/cat/operations/"+url.PathEscape("job:"+jobID)), "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	reviewerAPI, reviewer := editorCatTestAPI(t, "reviewer")
	rec = editorCatRequestScope(reviewerAPI, reviewer, http.MethodGet, editorCatPathFor(reviewer, "/files/detail/cat/operations/"+url.PathEscape("job:"+jobID)), "")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}
