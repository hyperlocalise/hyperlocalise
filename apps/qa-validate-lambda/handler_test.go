package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/stretchr/testify/require"
)

// fakeSpeller knows no word but these, in French only.
type fakeSpeller map[string]bool

func (f fakeSpeller) Supports(locale string) bool { return locale == "fr-FR" }

func (f fakeSpeller) Spell(_, word string) (bool, error) {
	if word == "Panne" {
		return false, errors.New("dictionary cannot be read")
	}
	return f[word], nil
}

func (f fakeSpeller) Suggest(string, string) ([]string, error) {
	return []string{"un", "deux", "trois", "quatre"}, nil
}

func newTestHandler() (*qaValidateHandler, *bytes.Buffer) {
	var logs bytes.Buffer
	return &qaValidateHandler{
		logger:  slog.New(slog.NewJSONHandler(&logs, nil)),
		speller: fakeSpeller{"Enregistrer": true},
	}, &logs
}

type fields = map[string]any

func testRequest(segments ...fields) fields {
	return fields{
		"schemaVersion":  1,
		"organizationId": "org-1",
		"projectId":      "project-1",
		"runId":          "run-1",
		"page":           3,
		"policy":         fields{"version": 1, "checks": qavalidate.DefaultPolicy().Checks},
		"segments":       segments,
	}
}

func segment(id, source, target string) fields {
	return fields{"id": id, "sourceText": source, "targetText": target, "sourcePath": "app.json", "targetLocale": "fr-FR", "maxLength": 0}
}

func handle(t *testing.T, handler *qaValidateHandler, request fields) (qavalidate.Report, error) {
	t.Helper()
	payload, err := json.Marshal(request)
	require.NoError(t, err)
	return handler.Handle(t.Context(), payload)
}

func checkTypes(result qavalidate.Result) []string {
	types := []string{}
	for _, check := range result.Checks {
		types = append(types, check.CheckType)
	}
	return types
}

func TestHandleReturnsAResultPerSegmentInOrder(t *testing.T) {
	handler, logs := newTestHandler()

	report, err := handle(t, handler, testRequest(
		segment("b", "Save", "Enregistrer"),
		segment("a", "Save {name}", "Enregistrer"),
		segment("c", "Save", "Enregistrerr"),
	))

	require.NoError(t, err)
	require.Len(t, report.Results, 3)
	require.Equal(t, "b", report.Results[0].ID)
	require.Empty(t, report.Results[0].Checks)
	require.Equal(t, "a", report.Results[1].ID)
	require.Equal(t, []string{"placeholder_mismatch"}, checkTypes(report.Results[1]))
	require.Equal(t, []string{"spelling"}, checkTypes(report.Results[2]))
	require.Equal(t, []string{"Enregistrerr", "un", "deux", "trois"}, report.Results[2].Checks[0].RelatedTokens)
	for _, logged := range []string{`"run_id":"run-1"`, `"page":3`, `"segments":3`, `"findings":2`} {
		require.Contains(t, logs.String(), logged)
	}
	require.NotContains(t, logs.String(), "Enregistrer")
}

func TestHandleIgnoresAndLogsWhatItDoesNotKnow(t *testing.T) {
	handler, logs := newTestHandler()
	request := testRequest(segment("a", "Save", "Enregistrerr"))
	request["segments"].([]fields)[0]["tone"] = "formal"
	checks := qavalidate.DefaultPolicy().Checks
	checks["tone_of_voice"] = qavalidate.Setting{Enabled: true, Severity: "info"}
	delete(checks, "numbers_mismatch")
	request["policy"].(fields)["checks"] = checks

	report, err := handle(t, handler, request)

	require.NoError(t, err)
	require.Equal(t, []string{"spelling"}, checkTypes(report.Results[0]))
	require.Contains(t, logs.String(), `"unknown_checks":["tone_of_voice"]`)
	require.Contains(t, logs.String(), `"missing_checks":["numbers_mismatch"]`)
	require.Contains(t, logs.String(), "unknown_field")
	require.Contains(t, logs.String(), "tone")
	require.NotContains(t, logs.String(), "formal")
}

func TestHandleSkipsSpellingWithoutAReadableDictionary(t *testing.T) {
	handler, logs := newTestHandler()
	german := segment("de", "Save", "Speichernn")
	german["targetLocale"] = "xx-XX"

	report, err := handle(t, handler, testRequest(german, segment("fr", "Outage", "Panne")))

	require.NoError(t, err)
	for _, result := range report.Results {
		require.Empty(t, result.Checks)
		require.Equal(t, []string{"spelling"}, result.SkippedChecks)
	}
	require.Contains(t, logs.String(), `"locales_without_spelling":["fr-FR","xx-XX"]`)
}

func TestHandleRejectsInvalidRequests(t *testing.T) {
	valid := segment("a", "Save", "Enregistrer")
	tests := map[string]struct {
		change func(fields)
		want   string
	}{
		"schema version": {func(r fields) { r["schemaVersion"] = 2 }, "unsupported schemaVersion 2"},
		"policy version": {func(r fields) { r["policy"].(fields)["version"] = 2 }, "unsupported QA policy version 2"},
		"no segments":    {func(r fields) { r["segments"] = []fields{} }, "no segments"},
		"same id twice":  {func(r fields) { r["segments"] = []fields{valid, valid} }, "duplicate segment id"},
		"wrong type":     {func(r fields) { r["segments"] = "Bonjour" }, "expected shape"},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			handler, logs := newTestHandler()
			request := testRequest(valid)
			test.change(request)

			_, err := handle(t, handler, request)

			require.ErrorIs(t, err, errInvalidRequest)
			require.ErrorContains(t, err, test.want)
			require.Contains(t, logs.String(), "qa_validate_rejected")
			require.NotContains(t, logs.String(), "Bonjour")
		})
	}
}
