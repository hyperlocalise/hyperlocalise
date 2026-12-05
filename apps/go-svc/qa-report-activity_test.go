package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestQaSegmentActivitiesGroupByStringAndLocale(t *testing.T) {
	keyA, keyB := "key-a", "key-b"
	path := "locales/en.json"
	activities := qaSegmentActivitiesFromFindings([]qaFindingRow{
		{ProjectID: "p", TranslationKeyID: &keyA, SourcePath: &path, TargetLocale: "fr", CheckType: "numbers_mismatch"},
		{ProjectID: "p", TranslationKeyID: &keyA, SourcePath: &path, TargetLocale: "fr", CheckType: "length"},
		{ProjectID: "p", TranslationKeyID: &keyA, SourcePath: &path, TargetLocale: "fr", CheckType: "length"},
		{ProjectID: "p", TranslationKeyID: &keyA, TargetLocale: "de", CheckType: "length"},
		{ProjectID: "p", TranslationKeyID: &keyB, TargetLocale: "fr", CheckType: "same_as_source"},
		{ProjectID: "p", TargetLocale: "fr", CheckType: "length"},
	})
	require.Len(t, activities, 3)
	require.Equal(t, []string{"length", "numbers_mismatch"}, activities[0].checkTypes)
	require.Equal(t, 3, activities[0].findingCount)

	payload := activities[0].payload(map[string]any{"reset": true})
	require.Equal(t, "key-a", payload["segmentId"])
	require.Equal(t, "fr", payload["targetLocale"])
	require.Equal(t, "en.json", payload["fileName"])
	require.Equal(t, 3, payload["itemCount"])
	require.Equal(t, true, payload["reset"])
	require.NotContains(t, activities[2].payload(nil), "itemCount")
}

func TestQaReviewWritesSegmentActivity(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyA := mustEditorCatKey(t, scope, file, "greeting", "Hello")
	keyB := mustEditorCatKey(t, scope, file, "farewell", "Bye")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 4, 4, 0)
	finding := func(key, keyID string) string {
		id := mustQaFinding(t, scope, runID, scope.ProjectID, key)
		if keyID != "" {
			_, err := scope.Pool.Exec(ctx, `update translation_qa_findings set translation_key_id=$2 where id=$1`, id, keyID)
			require.NoError(t, err)
		}
		return id
	}
	a1, b1, deleted := finding("greeting", keyA), finding("farewell", keyB), finding("gone", "")

	type event struct {
		segmentID string
		payload   map[string]any
	}
	events := func(eventType string) []event {
		t.Helper()
		rows, err := scope.Pool.Query(ctx, `select target_id, payload from organization_activity_events
            where organization_id=$1 and event_type=$2 order by target_id`, scope.OrganizationID, eventType)
		require.NoError(t, err)
		defer rows.Close()
		out := []event{}
		for rows.Next() {
			var e event
			var raw []byte
			require.NoError(t, rows.Scan(&e.segmentID, &raw))
			require.NoError(t, json.Unmarshal(raw, &e.payload))
			out = append(out, e)
		}
		require.NoError(t, rows.Err())
		return out
	}

	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+a1+`","`+b1+`","`+deleted+`"],"status":"ignored","reason":"Brand term"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	ignored := events(qaActivityFindingIgnored)
	require.Len(t, ignored, 2, "one event per string; a deleted key has none")
	for _, e := range ignored {
		require.Contains(t, []string{keyA, keyB}, e.segmentID)
		require.Equal(t, e.segmentID, e.payload["segmentId"])
		require.Equal(t, "de-DE", e.payload["targetLocale"])
		require.Equal(t, "locales/en.json", e.payload["sourcePath"])
		require.Equal(t, []any{"not_localized"}, e.payload["checkTypes"])
		require.NotContains(t, e.payload, "reason", "a reviewer's reason stays out of the activity log")
	}

	rec = qaReportRequest(api, scope, http.MethodPatch, scope.OrgPath("/qa-reports/findings/"+a1), `{"status":"open"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	reopened := events(qaActivityFindingReopened)
	require.Len(t, reopened, 1)
	require.Equal(t, keyA, reopened[0].segmentID)

	annotation := mustQaReviewerAnnotation(t, scope, runID, "greeting")
	_, err := scope.Pool.Exec(ctx, `update translation_qa_findings set translation_key_id=$2 where id=$1`, annotation, keyA)
	require.NoError(t, err)
	rec = qaReportRequest(api, scope, http.MethodDelete, scope.OrgPath("/qa-reports/findings/"+annotation), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	removed := events(qaActivityErrorRemoved)
	require.Len(t, removed, 1)
	require.Equal(t, []any{"reviewer_annotation"}, removed[0].payload["checkTypes"])
}
