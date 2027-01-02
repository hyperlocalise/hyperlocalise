package cmd

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/storybookcapture"
	"github.com/stretchr/testify/require"
)

func previewsTestClient(baseURL string, waited *[]time.Duration) *previewsClient {
	return &previewsClient{
		screenshotsClient: &screenshotsClient{baseURL: baseURL, apiKey: "key", projectID: "project-1", httpClient: http.DefaultClient},
		sleep: func(_ context.Context, wait time.Duration) error {
			if waited != nil {
				*waited = append(*waited, wait)
			}
			return nil
		},
	}
}

func previewsTestResults(t *testing.T, stories ...string) []previewResult {
	t.Helper()
	directory := t.TempDir()
	results := make([]previewResult, len(stories))
	for i, story := range stories {
		path := filepath.Join(directory, story+previewBundleSuffix)
		require.NoError(t, os.WriteFile(path, []byte("bundle of "+story), 0o600))
		results[i] = previewResult{
			StoryID: story, Action: previewActionCaptured, Path: path,
			check: previewCheckCapture{SourceType: "storybook", ScreenID: story, Locale: "en", Viewport: previewCheckViewport{375, 200}, Variant: "default", Digest: "sha256:" + story, FitHeight: story != "fixed"},
		}
	}
	return results
}

func TestPreviewsUploadSendsOnlyWhatChanged(t *testing.T) {
	var mu sync.Mutex
	uploads := map[string]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "key", r.Header.Get("x-api-key"))
		require.Equal(t, "feature", r.URL.Query().Get("branch"))
		if r.URL.Path == "/v1/projects/project-1/previews/check" {
			var body struct {
				Captures []map[string]any `json:"captures"`
			}
			require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
			require.Len(t, body.Captures, 4)
			require.Equal(t, "web", body.Captures[0]["sourceInstance"])
			require.Equal(t, true, body.Captures[0]["fitHeight"])
			_, _ = io.WriteString(w, `{"captures":[{"status":"unchanged"},{"status":"changed"},{"status":"new"},{"status":"new"}]}`)
			return
		}
		require.Equal(t, "/v1/projects/project-1/previews", r.URL.Path)
		require.Equal(t, "web", r.URL.Query().Get("sourceInstance"))
		content, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		mu.Lock()
		uploads[string(content)] = r.URL.Query().Get("fitHeight")
		mu.Unlock()
		if strings.Contains(string(content), "broken") {
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = io.WriteString(w, `{"error":"visual_context_bundle_invalid"}`)
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"preview":{"unresolved":[{"index":0,"key":"save","sourcePath":null,"reason":"ambiguous","sourcePaths":["a.json","b.json"]}]}}`)
	}))
	defer server.Close()

	client := previewsTestClient(server.URL, nil)
	client.branch, client.sourceInstance = "feature", "web"
	results := previewsTestResults(t, "same", "changed", "fixed", "broken")
	require.NoError(t, client.uploadChanged(t.Context(), results))
	require.Equal(t, map[string]string{"bundle of changed": "true", "bundle of fixed": "", "bundle of broken": "true"}, uploads)
	actions := []string{}
	for _, result := range results {
		actions = append(actions, result.Action)
	}
	require.Equal(t, []string{"unchanged", "uploaded", "uploaded", "failed"}, actions)

	report := newPreviewsReport("out", results)
	require.Equal(t, []int{2, 0, 1, 0, 1, 2}, []int{report.Uploaded, report.Captured, report.Unchanged, report.Skipped, report.Failed, report.Warnings})
	var text strings.Builder
	require.NoError(t, writePreviewsReport(&text, report))
	require.Contains(t, text.String(), `warning key_ambiguous: "save" is in several files (a.json, b.json); set sourcePath`)
	require.Contains(t, text.String(), "previews uploaded=2 captured=0 unchanged=1 skipped=0 failed=1 warnings=2\n")
}

func TestPreviewsUploadWaitsWhileTheServiceIsBusy(t *testing.T) {
	answers := []int{http.StatusTooManyRequests, http.StatusServiceUnavailable, http.StatusOK}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		status := answers[min(calls, len(answers)-1)]
		calls++
		if status == http.StatusTooManyRequests {
			w.Header().Set("Retry-After", "5")
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, `{"captures":[{"status":"unchanged"}]}`)
	}))
	defer server.Close()
	var waited []time.Duration
	client := previewsTestClient(server.URL, &waited)
	require.NoError(t, client.uploadChanged(t.Context(), previewsTestResults(t, "same")))
	require.Equal(t, []time.Duration{5 * time.Second, 2 * time.Second}, waited)

	answers, calls, waited = []int{http.StatusForbidden}, 0, nil
	require.Error(t, client.uploadChanged(t.Context(), previewsTestResults(t, "same")))
	require.Equal(t, 1, calls)
	require.Empty(t, waited)
}

func TestPreviewsStorybookChecksItsFlags(t *testing.T) {
	t.Setenv("HYPERLOCALISE_API_KEY", "")
	for args, want := range map[string]string{
		"--concurrency=0":                       "--concurrency must be between",
		"--timeout=10ms":                        "--timeout must be at least",
		"--branch=feature":                      "need --upload",
		"--upload --project=project-1":          "api key is required",
		"--static-dir=" + t.TempDir():           "is not a built Storybook",
		"--url=http://a.test --static-dir=dist": "none of the others can be",
		"--story=[a":                            "story pattern",
	} {
		cmd := newPreviewsCmd()
		cmd.SetArgs(append([]string{"storybook"}, strings.Fields(args)...))
		cmd.SetOut(io.Discard)
		cmd.SetErr(io.Discard)
		require.ErrorContains(t, cmd.Execute(), want, args)
	}
}

func TestPreviewsFilesHaveSafeNamesAndReplaceEarlierOnes(t *testing.T) {
	require.Equal(t, "en-US", previewFileName("en-US"))
	require.Equal(t, "_a_b", previewFileName("../a/b"))

	directory := t.TempDir()
	for _, name := range []string{"en-375x200-default.hlpreview.zip", "notes.txt"} {
		require.NoError(t, os.WriteFile(filepath.Join(directory, name), nil, 0o600))
	}
	require.NoError(t, removePreviews(directory))
	left, err := os.ReadDir(directory)
	require.NoError(t, err)
	require.Len(t, left, 1)
	require.Equal(t, "notes.txt", left[0].Name())
	require.NoError(t, removePreviews(filepath.Join(directory, "missing")))

	result := newPreviewResult(storybookcapture.Capture{StoryID: "a--b", Digest: "sha256:1", FitHeight: true})
	require.Equal(t, previewActionCaptured, result.Action)
	require.True(t, result.check.FitHeight)
}
