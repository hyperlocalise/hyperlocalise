package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"sort"
	"testing"

	"github.com/stretchr/testify/require"
)

type visualContextCoverageResponse struct {
	Coverage editorCatVisualContextCoverage `json:"coverage"`
}

func TestEditorCatVisualContextCoverageCountsPerFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	fileA := mustEditorCatSourceFile(t, scope, "locales/a.json")
	fileB := mustEditorCatSourceFile(t, scope, "locales/b.json")
	checkout := mustEditorCatKey(t, scope, fileA, "checkout.title", "Checkout")
	pay := mustEditorCatKey(t, scope, fileA, "checkout.pay", "Pay now")
	mustEditorCatKey(t, scope, fileA, "checkout.help", "Need help?")
	profile := mustEditorCatKey(t, scope, fileB, "profile.title", "Your profile")
	accepted := mustEditorCatKey(t, scope, fileB, "profile.save", "Save")
	hidden := mustEditorCatKey(t, scope, fileB, "profile.legacy", "Legacy")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
	require.NoError(t, err)
	// Another branch is not counted.
	otherFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/a.json", "release")
	mustEditorCatBranchKey(t, scope, otherFile, "release", "checkout.title", "Checkout")

	cart := mustLibraryScreenshot(t, api, scope, "Cart", "2026-01-01T00:00:00Z")
	mustLibraryBinding(t, scope, cart, checkout, "manual")
	mustLibraryBinding(t, scope, cart, pay, "auto")
	settings := mustLibraryScreenshot(t, api, scope, "Settings", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, settings, profile, "auto")
	mustLibraryBinding(t, scope, settings, accepted, "manual")
	mustLibraryBinding(t, scope, settings, hidden, "manual")
	// A string on two screenshots counts once, and a manual binding on either covers it.
	mustLibraryBinding(t, scope, cart, profile, "manual")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/coverage"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextCoverageResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	coverage := body.Coverage
	require.Equal(t, "main", coverage.Branch)
	require.Equal(t, editorCatVisualContextCoverageCounts{
		TotalStrings: 5, CoveredStrings: 3, PendingStrings: 1, UncoveredStrings: 1,
	}, coverage.editorCatVisualContextCoverageCounts)
	require.Len(t, coverage.Files, 2)
	// Least covered first.
	require.Equal(t, "locales/a.json", *coverage.Files[0].SourcePath)
	require.Equal(t, editorCatVisualContextCoverageCounts{
		TotalStrings: 3, CoveredStrings: 1, PendingStrings: 1, UncoveredStrings: 1,
	}, coverage.Files[0].editorCatVisualContextCoverageCounts)
	require.Equal(t, "locales/b.json", *coverage.Files[1].SourcePath)
	require.Equal(t, editorCatVisualContextCoverageCounts{
		TotalStrings: 2, CoveredStrings: 2, PendingStrings: 0, UncoveredStrings: 0,
	}, coverage.Files[1].editorCatVisualContextCoverageCounts)

	release := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/coverage?branch=release"), "")
	require.Equal(t, http.StatusOK, release.Code, release.Body.String())
	var releaseBody visualContextCoverageResponse
	require.NoError(t, json.Unmarshal(release.Body.Bytes(), &releaseBody))
	require.Equal(t, "release", releaseBody.Coverage.Branch)
	require.Equal(t, 1, releaseBody.Coverage.TotalStrings)
	require.Equal(t, 1, releaseBody.Coverage.UncoveredStrings)
}

func TestEditorCatQueueFiltersByScreenshotCoverage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/a.json")
	covered := mustEditorCatKey(t, scope, file, "a.covered", "Covered")
	pending := mustEditorCatKey(t, scope, file, "a.pending", "Pending")
	mixed := mustEditorCatKey(t, scope, file, "a.mixed", "Mixed")
	none := mustEditorCatKey(t, scope, file, "a.none", "None")
	shot := mustLibraryScreenshot(t, api, scope, "Shot", "2026-01-01T00:00:00Z")
	other := mustLibraryScreenshot(t, api, scope, "Other", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, shot, covered, "manual")
	mustLibraryBinding(t, scope, shot, pending, "auto")
	mustLibraryBinding(t, scope, shot, mixed, "auto")
	mustLibraryBinding(t, scope, other, mixed, "manual")

	// Only what a capture's latest working revision shows is covered by it.
	captured := mustEditorCatKey(t, scope, file, "a.captured", "Captured")
	dropped := mustEditorCatKey(t, scope, file, "a.dropped", "Dropped")
	capture := visualContextTestCapture{
		screenID: "home", content: "v1", occurrences: `{"key":"a.captured","nodeId":"a"},{"key":"a.dropped","nodeId":"b"}`,
	}
	readyVisualContextTestRevision(t, api, scope, capture)
	capture.content = "v2"
	capture.occurrences = `{"key":"a.captured","nodeId":"a"}`
	readyVisualContextTestRevision(t, api, scope, capture)

	queueIDs := func(state string) []string {
		t.Helper()
		path := "/files/detail/cat/queue?sourcePath=locales/a.json&targetLocale=fr&queueAdvanced=" +
			url.QueryEscape(`{"screenshots":"`+state+`"}`)
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, path), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		ids := make([]string, 0, len(body.ContentEditorQueue.Segments))
		for _, segment := range body.ContentEditorQueue.Segments {
			ids = append(ids, segment.ExternalStringID)
		}
		sort.Strings(ids)
		return ids
	}
	sorted := func(ids ...string) []string {
		sort.Strings(ids)
		return ids
	}

	require.Equal(t, sorted(covered, mixed, captured), queueIDs("with"))
	require.Equal(t, sorted(none, dropped), queueIDs("without"))
	require.Equal(t, sorted(pending), queueIDs("auto_only"))

	// The coverage figures count the same strings the queue lists.
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/coverage"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextCoverageResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, editorCatVisualContextCoverageCounts{
		TotalStrings: 6, CoveredStrings: 3, PendingStrings: 1, UncoveredStrings: 2,
	}, body.Coverage.editorCatVisualContextCoverageCounts)
}

func TestParseEditorCatAdvancedFilterScreenshots(t *testing.T) {
	for _, state := range []string{"with", "without", "auto_only"} {
		filter, err := parseEditorCatAdvancedFilter(`{"screenshots":"` + state + `"}`)
		require.NoError(t, err)
		require.Equal(t, &editorCatAdvancedFilter{Screenshots: state}, filter)
	}
	unknown, err := parseEditorCatAdvancedFilter(`{"screenshots":"some"}`)
	require.NoError(t, err)
	require.Nil(t, unknown)

	image := editorCatWholeFileSubject{contentKind: "image_file"}
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Screenshots: "with"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Screenshots: "auto_only"}))
	require.True(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Screenshots: "without"}))
}

func TestSortVisualContextCoverageFiles(t *testing.T) {
	path := func(value string) *string { return &value }
	files := []editorCatVisualContextCoverageFile{
		{SourcePath: path("b.json"), TotalStrings: 4, CoveredStrings: 2},
		{SourcePath: nil, TotalStrings: 4, CoveredStrings: 2},
		{SourcePath: path("a.json"), TotalStrings: 4, CoveredStrings: 2},
		{SourcePath: path("big.json"), TotalStrings: 10, CoveredStrings: 5},
		{SourcePath: path("full.json"), TotalStrings: 3, CoveredStrings: 3},
		{SourcePath: path("none.json"), TotalStrings: 1},
	}
	sortVisualContextCoverageFiles(files)
	order := make([]string, 0, len(files))
	for _, file := range files {
		if file.SourcePath == nil {
			order = append(order, "<none>")
		} else {
			order = append(order, *file.SourcePath)
		}
	}
	require.Equal(t, []string{"none.json", "big.json", "a.json", "b.json", "<none>", "full.json"}, order)
}
