package storybookcapture

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// The browser tests capture testdata/storybook with the web app's Playwright. They are
// skipped where Node.js, Playwright or its browser is not installed.
const playwrightProject = "../../../hyperlocalise-web"

func storybookServer(t *testing.T) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.FileServer(http.Dir("testdata/storybook")))
	t.Cleanup(server.Close)
	return server
}

func ids(stories []Story) []string {
	out := make([]string, len(stories))
	for i, story := range stories {
		out[i] = story.ID
	}
	return out
}

func TestDiscoverListsStoriesTheFilterPicks(t *testing.T) {
	server := storybookServer(t)
	discover := func(include, exclude []string) []string {
		filter, err := NewFilter(include, exclude)
		require.NoError(t, err)
		stories, err := Discover(t.Context(), server.Client(), server.URL+"/", filter)
		require.NoError(t, err)
		return ids(stories)
	}
	all := discover(nil, nil)
	require.Len(t, all, 9)
	require.True(t, slices.IsSorted(all))
	require.NotContains(t, all, "shop-cart--docs")
	require.NotContains(t, all, "shop-cart--page:adds")
	require.Equal(t, []string{"shop-cart--dialog", "shop-cart--page", "shop-cart--private"}, discover([]string{"shop/cart"}, nil))
	require.Equal(t, []string{"shop-cart--page"}, discover([]string{"shop-cart--*"}, []string{"Shop/Cart/{Dialog,Private}"}))

	_, err := NewFilter([]string{"[a"}, nil)
	require.ErrorContains(t, err, "[a")
	_, err = Discover(t.Context(), server.Client(), "localhost:6006", Filter{})
	require.ErrorContains(t, err, "http://")
	_, err = Discover(t.Context(), server.Client(), server.URL+"/missing", Filter{})
	require.ErrorContains(t, err, "no index.json")
}

func TestReadEventsStopsOnAFatalErrorAndNoticesAnEarlyEnd(t *testing.T) {
	var skipped []string
	handler := Handler{Skipped: func(storyID, reason string) error {
		skipped = append(skipped, storyID+" "+reason)
		return nil
	}}
	finished, err := readEvents(strings.NewReader(`{"type":"skipped","storyId":"a","reason":"disabled"}`+"\n"), handler)
	require.NoError(t, err)
	require.False(t, finished)
	require.Equal(t, []string{"a disabled"}, skipped)
	finished, err = readEvents(strings.NewReader(`{"type":"done"}`+"\n"), handler)
	require.NoError(t, err)
	require.True(t, finished)
	_, err = readEvents(strings.NewReader(`{"type":"fatal","message":"no Playwright"}`+"\n"), handler)
	require.EqualError(t, err, "no Playwright")
	_, err = readEvents(strings.NewReader("Debugger attached\n"), handler)
	require.Error(t, err)
}

// run is what one capture of the stories gave.
type run struct {
	captures []Capture
	skipped  map[string]string
	failed   map[string]Failure
}

func (r run) capture(t *testing.T, storyID, variant string, width int) Capture {
	t.Helper()
	for _, capture := range r.captures {
		if capture.StoryID == storyID && capture.Manifest.Source.Variant == variant && capture.Manifest.Viewport.Width == width {
			return capture
		}
	}
	require.Failf(t, "not captured", "%s %s %d", storyID, variant, width)
	return Capture{}
}

func captureStories(t *testing.T, url string, storyIDs ...string) run {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node is not installed")
	}
	project, err := filepath.Abs(playwrightProject)
	require.NoError(t, err)
	if _, err := os.Stat(filepath.Join(project, "node_modules/playwright")); err != nil {
		t.Skip("the web app's dependencies are not installed")
	}
	browser := os.Getenv("STORYBOOK_CAPTURE_TEST_BROWSER")
	if browser == "" {
		check := exec.CommandContext(t.Context(), "node", "-e",
			`process.exit(require("fs").existsSync(require("playwright").chromium.executablePath()) ? 0 : 1)`)
		check.Dir = project
		if check.Run() != nil {
			t.Skip("Playwright's Chromium is not installed; set STORYBOOK_CAPTURE_TEST_BROWSER to use another")
		}
	}
	stories := make([]Story, len(storyIDs))
	for i, id := range storyIDs {
		stories[i] = Story{ID: id}
	}
	result := run{skipped: map[string]string{}, failed: map[string]Failure{}}
	err = Run(t.Context(), Options{
		URL: url, ProjectDir: project, BrowserPath: browser, Concurrency: 4, Timeout: 5 * time.Second,
		CapturedAt: time.Now(), Stderr: t.Output(),
	}, stories, Handler{
		Captured: func(capture Capture) error { result.captures = append(result.captures, capture); return nil },
		Skipped:  func(storyID, reason string) error { result.skipped[storyID] = reason; return nil },
		Failed:   func(failure Failure) error { result.failed[failure.StoryID] = failure; return nil },
	})
	require.NoError(t, err)
	return result
}

func files(t *testing.T, archive []byte) map[string]string {
	t.Helper()
	reader, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	require.NoError(t, err)
	out := map[string]string{}
	for _, entry := range reader.File {
		file, err := entry.Open()
		require.NoError(t, err)
		content, err := io.ReadAll(file)
		require.NoError(t, err)
		out[entry.Name] = string(content)
	}
	return out
}

func codes(problems []Problem) []string {
	out := make([]string, len(problems))
	for i, problem := range problems {
		out[i] = problem.Code
	}
	return out
}

func TestRunCapturesEachViewportAndVariant(t *testing.T) {
	t.Parallel()
	server := storybookServer(t)
	first := captureStories(t, server.URL, "shop-cart--page")
	require.Empty(t, first.failed)
	require.Len(t, first.captures, 4)

	capture := first.capture(t, "shop-cart--page", "default", 400)
	require.True(t, capture.FitHeight)
	require.Less(t, capture.Manifest.Viewport.Height, 600)
	require.Equal(t, "en", capture.Manifest.Locale)
	keys := map[string]int{}
	paths := map[string]string{}
	for _, node := range capture.Manifest.Nodes {
		keys[node.Key]++
		paths[node.Key] = node.SourcePath
	}
	require.Equal(t, map[string]int{"cart.title": 1, "cart.edit": 2, "cart.total": 1, "cart.note": 1}, keys)
	require.Equal(t, "lang/en.json", paths["cart.edit"])
	require.Equal(t, "lang/totals.json", paths["cart.total"])
	require.ElementsMatch(t, []string{"asset_missing", "mapping_missing"}, codes(capture.Problems))

	content := files(t, capture.Archive)
	require.Contains(t, content, "screenshot.png")
	var css strings.Builder
	images := 0
	for name, body := range content {
		if strings.HasSuffix(name, ".css") {
			css.WriteString(body)
		}
		if strings.HasPrefix(name, "assets/") && strings.HasSuffix(name, ".png") {
			images++
		}
	}
	require.Contains(t, css.String(), "--ink", "imported stylesheets are included")
	require.Contains(t, css.String(), "padding-left", "rules added by scripts are included")
	require.Equal(t, 1, images, "the SVG background is drawn as a picture")

	fixed := first.capture(t, "shop-cart--page", "dark", 800)
	require.False(t, fixed.FitHeight)
	require.Equal(t, 600, fixed.Manifest.Viewport.Height)
	for _, width := range []int{400, 800} {
		require.Contains(t, files(t, first.capture(t, "shop-cart--page", "dark", width).Archive)["index.html"], `data-theme="dark"`)
		require.Contains(t, files(t, first.capture(t, "shop-cart--page", "default", width).Archive)["index.html"], `data-theme="light"`)
	}

	second := captureStories(t, server.URL, "shop-cart--page")
	for _, before := range first.captures {
		after := second.capture(t, before.StoryID, before.Manifest.Source.Variant, before.Manifest.Viewport.Width)
		require.Equal(t, before.Digest, after.Digest, "nothing changed")
	}
}

func TestRunLeavesPrivateContentOut(t *testing.T) {
	t.Parallel()
	server := storybookServer(t)
	result := captureStories(t, server.URL, "shop-cart--private")
	capture := result.capture(t, "shop-cart--private", "default", 400)
	for name, body := range files(t, capture.Archive) {
		require.NotContains(t, body, "secret", name)
	}
	require.Len(t, capture.Manifest.Nodes, 1)
	require.NotContains(t, codes(capture.Problems), "layout_differs")
}

func TestRunCapturesContentOutsideTheRoot(t *testing.T) {
	t.Parallel()
	server := storybookServer(t)
	result := captureStories(t, server.URL, "shop-cart--dialog")
	capture := result.capture(t, "shop-cart--dialog", "default", 400)
	require.Equal(t, "dialog.title", capture.Manifest.Nodes[0].Key)
	require.Empty(t, capture.Problems, "the copy shows the dialog in the same place")
}

func TestRunReportsEachStory(t *testing.T) {
	t.Parallel()
	server := storybookServer(t)
	result := captureStories(t, server.URL,
		"states--invalid", "states--never-ready", "states--no-match", "states--no-strings", "states--off", "states--throws", "shop-cart--dialog")
	require.Equal(t, map[string]string{"states--no-strings": "no_strings", "states--off": "disabled"}, result.skipped)
	got := map[string]string{}
	for id, failure := range result.failed {
		got[id] = failure.Code
	}
	require.Equal(t, map[string]string{
		"states--invalid": "invalid_settings", "states--never-ready": "timeout",
		"states--no-match": "mapping_missing", "states--throws": "story_failed",
	}, got)
	require.Contains(t, result.failed["states--throws"].Message, "boom")
	require.Equal(t, "400px default", result.failed["states--no-match"].Target)
	require.Len(t, result.captures, 1, "the others are still captured")
}

func TestRunSaysWhenTheAddonIsMissing(t *testing.T) {
	t.Parallel()
	pages := http.FileServer(http.Dir("testdata/storybook"))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/iframe.html" {
			_, _ = io.WriteString(w, `<!doctype html><body class="sb-show-main">Story</body>`)
			return
		}
		pages.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	result := captureStories(t, server.URL, "shop-cart--page", "shop-cart--dialog", "states--off", "states--throws", "states--invalid")
	require.Len(t, result.failed, 5)
	for _, failure := range result.failed {
		require.Equal(t, "addon_missing", failure.Code)
	}
}
