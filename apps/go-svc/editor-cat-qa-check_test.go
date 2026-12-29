package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatQaModesFollowPolicyAndDefaults(t *testing.T) {
	require.Equal(t,
		[]string{"same_as_source", "whitespace_only", "not_localized", "escaped_char_mismatch", "unreachable_plural_case", "stray_text", "tag_spaces"},
		editorCatQaModes(nil, "fr"))

	policy := []byte(`{"same_as_source":{"enabled":false,"severity":"warning"},
		"numbers_mismatch":{"enabled":false,"severity":"warning","locales":{"de-de":{"enabled":true,"severity":"error"}}}}`)
	require.NotContains(t, editorCatQaModes(policy, "fr"), "same_as_source")
	require.NotContains(t, editorCatQaModes(policy, "fr"), "numbers_mismatch")
	require.Contains(t, editorCatQaModes(policy, "de_DE"), "numbers_mismatch")
}

func TestRunEditorCatQaCheckRecordsFailuresAndOverride(t *testing.T) {
	maxLength := 4
	record := runEditorCatQaCheck(editorCatQaCheckInput{
		Validation: editorCatValidationInput{
			SourceText: "Hello {name}", SourcePath: "en.json", TargetText: "Bonjour", TargetLocale: "fr", MaxLength: &maxLength,
		},
		Trigger: "editor_save",
		Report: &editorCatQaReport{Overridden: true, Failed: []revisionQaFailure{
			{ID: "spelling", Status: "warn", Category: "spelling"},
			{ID: "ignored-pass", Status: "pass"},
		}},
	})
	require.Equal(t, "server", record.CheckedBy)
	require.Equal(t, "editor_save", record.Trigger)
	ids := []string{}
	for _, failure := range record.Failed {
		ids = append(ids, failure.ID)
	}
	require.Contains(t, ids, "length")
	require.NotEmpty(t, ids)
	require.Equal(t, []revisionQaFailure{{ID: "spelling", Status: "warn", Category: "spelling"}}, record.EditorReported)
	require.True(t, record.Overridden)
}

func TestRunEditorCatQaCheckDropsOverrideWithoutIssues(t *testing.T) {
	record := runEditorCatQaCheck(editorCatQaCheckInput{
		Validation: editorCatValidationInput{SourceText: "Hello {name}", SourcePath: "en.json", TargetText: "Bonjour {name}", TargetLocale: "fr"},
		Trigger:    "editor_save",
		Report:     &editorCatQaReport{Overridden: true},
	})
	require.Empty(t, record.Failed)
	require.False(t, record.Overridden)
}

func TestSanitizeRevisionQaFailuresBoundsInput(t *testing.T) {
	many := make([]revisionQaFailure, 0, maxRevisionQaFailures+10)
	for range maxRevisionQaFailures + 10 {
		many = append(many, revisionQaFailure{ID: strings.Repeat("x", 200), Status: "fail"})
	}
	out := sanitizeRevisionQaFailures(many)
	require.Len(t, out, maxRevisionQaFailures)
	require.Len(t, out[0].ID, maxRevisionQaFieldRunes)
}

func TestEditorCatSaveRecordsServerQaCheckDatabase(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	file := mustEditorCatSourceFile(t, scope, "en.json")
	key := mustEditorCatKey(t, scope, file, "greeting", "Hello {name}")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")

	latest := func() (revisionQaCheck, map[string]any) {
		t.Helper()
		var raw, payload []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			select r.qa_check, e.payload
			from project_translation_revisions r
			left join organization_activity_events e on e.event_type='string_segment_translation_updated'
				and e.payload->>'revisionId' = r.id::text
			where r.translation_key_id=$1 and r.target_locale='fr'
			order by r.created_at desc, r.id desc limit 1`, key).Scan(&raw, &payload))
		var record revisionQaCheck
		require.NoError(t, json.Unmarshal(raw, &record))
		fields := map[string]any{}
		if len(payload) > 0 {
			require.NoError(t, json.Unmarshal(payload, &fields))
		}
		return record, fields
	}

	// The editor saved past a dropped placeholder: go-svc finds it itself and keeps the override.
	body := `{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"` + key + `","text":"Bonjour","qa":{"overridden":true,"failed":[{"id":"spelling","status":"warn"}]}}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	record, payload := latest()
	require.Equal(t, "editor_save", record.Trigger)
	require.NotEmpty(t, record.Failed)
	require.Equal(t, "warn", record.EditorReported[0].Status)
	require.True(t, record.Overridden)
	require.Equal(t, true, payload["qaOverridden"])
	require.EqualValues(t, len(record.Failed)+1, payload["qaFailedCount"])

	// A fixed translation, approved, passes with nothing to override.
	body = `{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"` + key + `","text":"Bonjour {name}","approve":true}`
	rec = editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	record, payload = latest()
	require.Equal(t, "editor_approve", record.Trigger)
	require.Empty(t, record.Failed)
	require.False(t, record.Overridden)
	require.NotContains(t, payload, "qaOverridden")
	require.EqualValues(t, 0, payload["qaFailedCount"])
}
