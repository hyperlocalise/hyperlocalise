package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestEditorCatActivityDetails(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatImportedFile(t, scope, "a.json", "content_sync")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	var versionID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        update repository_source_file_versions
        set string_changes = '{"added":4,"changed":2,"removed":1}', commit_sha = 'a8b582c', ingest_state = 'ingested'
        where repository_source_file_id = $1 returning id`, fileID).Scan(&versionID))

	for _, text := range []string{"Salut", "Bonjour"} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"externalStringId":"`+keyID+`","sourcePath":"a.json","targetLocale":"fr","text":"`+text+`"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	mustActivityEvent(t, scope, "agent", "file_uploaded", "file", uuid.NewString(),
		[]byte(`{"projectId":"`+scope.ProjectID+`","sourcePath":"a.json","versionId":"`+versionID+`"}`), time.Now().Add(-time.Hour), nil)

	list := func(query string) []editorCatActivityItem {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ActivityLogs []editorCatActivityItem `json:"activityLogs"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.ActivityLogs, 3)
		return body.ActivityLogs
	}

	items := list("&include=details")
	hello := &editorCatActivityString{Key: "hello", SourceText: "Hello"}
	require.Equal(t, hello, items[0].String)
	require.Equal(t, &editorCatActivityTextChange{Before: new("Salut"), After: "Bonjour"}, items[0].TextChange)
	require.Equal(t, hello, items[1].String)
	require.Equal(t, &editorCatActivityTextChange{After: "Salut"}, items[1].TextChange)
	version := items[2].FileVersion
	require.NotNil(t, version)
	require.NotEmpty(t, version.StoredFileID)
	version.StoredFileID = ""
	require.Equal(t, &editorCatActivityFileVersion{
		UploadSurface: new("content_sync"), CommitSHA: new("a8b582c"), IngestState: "ingested", IsCurrent: true,
		Changes: &editorCatActivityStringCounts{Added: 4, Changed: 2, Removed: 1},
	}, version)

	for _, item := range list("") {
		require.Nil(t, item.String)
		require.Nil(t, item.TextChange)
		require.Nil(t, item.FileVersion)
	}
}

// A job's entries name the job, not the version it saved.
func TestEditorCatActivityDetailsOfAJob(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	jobID := "job_" + uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into jobs (id, organization_id, project_id, kind, status, input_payload)
        values ($1, $2, $3, 'translation', 'succeeded', '{}')`, jobID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	for _, locale := range []string{"fr", "de"} {
		_, err = scope.Pool.Exec(t.Context(), `
            with saved as (
                insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text)
                values ($1, $2, $3, $4, 'Text ' || $4) returning id
            )
            insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, source_job_id, actor_kind)
            select $1, $2, saved.id, $3, $4, 'Text ' || $4, 'needs_review', 'translation_job', $5, 'agent' from saved`,
			scope.OrganizationID, scope.ProjectID, keyID, locale, jobID)
		require.NoError(t, err)
	}
	mustActivityEvent(t, scope, "agent", "string_segment_translation_updated", "string_segment", keyID,
		[]byte(`{"projectId":"`+scope.ProjectID+`","sourcePath":"a.json","segmentId":"`+keyID+`","targetLocale":"fr","jobId":"`+jobID+`"}`), time.Now(), nil)

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&include=details"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"textChange":{"before":null,"after":"Text fr"}`)
}
