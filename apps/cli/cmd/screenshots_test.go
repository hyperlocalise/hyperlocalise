package cmd

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
)

// fakeScreenshotsAPI is an in-memory public API for the screenshots commands.
type fakeScreenshotsAPI struct {
	t       *testing.T
	server  *httptest.Server
	mu      sync.Mutex
	shots   []remoteScreenshot
	nextID  int
	puts    map[string][]byte
	calls   []string
	markers map[string][]screenshotMarker
	apiKeys []string
	// relocate records each replacement finalize's relocate flag.
	relocate []bool
	matches  []map[string]any
	coverage map[string]any
}

func newFakeScreenshotsAPI(t *testing.T) *fakeScreenshotsAPI {
	t.Helper()
	api := &fakeScreenshotsAPI{t: t, puts: map[string][]byte{}, markers: map[string][]screenshotMarker{}}
	api.server = httptest.NewServer(http.HandlerFunc(api.handle))
	t.Cleanup(api.server.Close)
	return api
}

func (a *fakeScreenshotsAPI) handle(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.calls = append(a.calls, r.Method+" "+r.URL.Path)
	if strings.HasPrefix(r.URL.Path, "/objects/") {
		require.Empty(a.t, r.Header.Get("x-api-key"), "the API key must not reach object storage")
		body, _ := io.ReadAll(r.Body)
		a.puts[strings.TrimPrefix(r.URL.Path, "/objects/")] = body
		w.WriteHeader(http.StatusOK)
		return
	}
	a.apiKeys = append(a.apiKeys, r.Header.Get("x-api-key"))
	const prefix = "/v1/projects/project-1/screenshots"
	path := strings.TrimPrefix(r.URL.Path, prefix)
	parts := strings.Split(strings.Trim(path, "/"), "/")
	decode := func(dst any) { require.NoError(a.t, json.NewDecoder(r.Body).Decode(dst)) }
	switch {
	case r.Method == http.MethodGet && path == "":
		var out []remoteScreenshot
		for i := len(a.shots) - 1; i >= 0; i-- {
			shot := a.shots[i]
			if name := r.URL.Query().Get("name"); name != "" && (shot.Name == nil || *shot.Name != name) {
				continue
			}
			if status := r.URL.Query().Get("status"); status != "" && shot.Status != status {
				continue
			}
			out = append(out, shot)
		}
		writeTestJSON(w, http.StatusOK, map[string]any{"screenshots": out, "pagination": map[string]int{"total": len(out)}})
	case r.Method == http.MethodPost && path == "":
		var body struct {
			Filename string             `json:"filename"`
			Name     string             `json:"name"`
			Markers  []screenshotMarker `json:"markers"`
		}
		decode(&body)
		a.nextID++
		id := fmt.Sprintf("00000000-0000-4000-8000-%012d", a.nextID)
		name := body.Name
		a.shots = append(a.shots, remoteScreenshot{ID: id, Name: &name, Filename: body.Filename, Status: "upload_pending"})
		a.markers[id] = body.Markers
		writeTestJSON(w, http.StatusCreated, map[string]any{
			"screenshot": map[string]string{"id": id},
			"upload":     map[string]any{"url": a.server.URL + "/objects/" + id, "method": "PUT", "headers": map[string][]string{"Content-Type": {"image/png"}}},
		})
	case r.Method == http.MethodPost && len(parts) == 2 && parts[1] == "finalize":
		a.shot(parts[0]).Status = "ready"
		writeTestJSON(w, http.StatusOK, map[string]any{"screenshot": a.shot(parts[0])})
	case r.Method == http.MethodPost && len(parts) == 2 && parts[1] == "replacement":
		writeTestJSON(w, http.StatusCreated, map[string]any{
			"replacement": map[string]string{"id": "replacement-1", "filename": "home.png"},
			"upload":      map[string]any{"url": a.server.URL + "/objects/" + parts[0] + "-replacement", "method": "PUT"},
		})
	case r.Method == http.MethodPost && len(parts) == 4 && parts[1] == "replacement" && parts[3] == "finalize":
		var body struct {
			Relocate bool `json:"relocate"`
		}
		decode(&body)
		a.relocate = append(a.relocate, body.Relocate)
		var match any
		if body.Relocate {
			match = map[string]string{"id": "relocation-1"}
		}
		writeTestJSON(w, http.StatusOK, map[string]any{"screenshot": a.shot(parts[0]), "match": match})
	case r.Method == http.MethodPost && len(parts) == 2 && parts[1] == "matches":
		var body map[string]any
		decode(&body)
		a.matches = append(a.matches, body)
		writeTestJSON(w, http.StatusAccepted, map[string]any{"match": map[string]string{"id": "match-1", "status": "queued"}})
	case r.Method == http.MethodGet && path == "/coverage":
		require.Equal(a.t, "release", r.URL.Query().Get("branch"))
		writeTestJSON(w, http.StatusOK, map[string]any{"coverage": a.coverage})
	case r.Method == http.MethodPost && len(parts) == 2 && parts[1] == "markers":
		var body struct {
			Markers []screenshotMarker `json:"markers"`
		}
		decode(&body)
		a.markers[parts[0]] = append(a.markers[parts[0]], body.Markers...)
		writeTestJSON(w, http.StatusOK, map[string]any{"markers": []any{}})
	case r.Method == http.MethodDelete && len(parts) == 1:
		for i, shot := range a.shots {
			if shot.ID == parts[0] {
				a.shots = append(a.shots[:i], a.shots[i+1:]...)
				break
			}
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		a.t.Errorf("unexpected request %s %s", r.Method, r.URL.String())
		w.WriteHeader(http.StatusNotFound)
	}
}

func (a *fakeScreenshotsAPI) shot(id string) *remoteScreenshot {
	for i := range a.shots {
		if a.shots[i].ID == id {
			return &a.shots[i]
		}
	}
	a.t.Fatalf("no screenshot %s", id)
	return nil
}

func writeTestJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func runScreenshotsCmd(t *testing.T, args ...string) (string, error) {
	t.Helper()
	cmd := newRootCmd("")
	var out bytes.Buffer
	cmd.SetOut(&out)
	cmd.SetErr(&out)
	cmd.SetArgs(args)
	err := cmd.Execute()
	return out.String(), err
}

func writeTestFile(t *testing.T, path, content string) {
	t.Helper()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o755))
	require.NoError(t, os.WriteFile(path, []byte(content), 0o644))
}

func TestScreenshotsUploadCreatesThenReplaces(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	writeTestFile(t, "shots/checkout/pay.png", "png-1")
	writeTestFile(t, "shots/checkout/pay.markers.json", `{"name":"checkout","markers":[
		{"key":"checkout.pay","marker":{"left":10,"top":20,"width":30,"height":5}},
		{"key":"checkout.total"}
	]}`)
	writeTestFile(t, "shots/home.png", "png-2")
	writeTestFile(t, "shots/notes.txt", "ignored")

	// One at a time, so api.shots keeps the plans' order.
	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/**/*", "--api-url", api.server.URL, "--match", "keys:footer.legal", "--concurrency", "1")
	require.NoError(t, err, out)
	require.Contains(t, out, "action=upload complete=true planned=2 created=2 replaced=0 unchanged=0 failed=0")
	require.Len(t, api.shots, 2)
	require.Equal(t, "checkout", *api.shots[0].Name)
	require.Equal(t, "home", *api.shots[1].Name)
	require.Equal(t, []byte("png-1"), api.puts[api.shots[0].ID])
	checkout := api.markers[api.shots[0].ID]
	require.Len(t, checkout, 3)
	require.Equal(t, "checkout.pay", checkout[0].Key)
	require.Equal(t, 30.0, checkout[0].Marker.Width)
	require.Equal(t, screenshotMarker{Key: "footer.legal"}, checkout[2])
	for _, key := range api.apiKeys {
		require.Equal(t, "key-1", key)
	}

	// The same name replaces the image, keeps the screenshot, and refreshes boxed markers only
	// for keys it already binds.
	api.shot(api.shots[0].ID).Markers = []remoteScreenshotMarker{{Key: "checkout.total"}, {Key: "footer.legal"}}
	writeTestFile(t, "shots/checkout/pay.png", "png-3")
	delete(api.markers, api.shots[0].ID)
	out, err = runScreenshotsCmd(t, "screenshots", "upload", "shots/checkout/pay.png", "--api-url", api.server.URL,
		"--match", "keys:footer.legal", "--output", "json")
	require.NoError(t, err, out)
	var report screenshotUploadReport
	require.NoError(t, json.Unmarshal([]byte(out), &report))
	require.Equal(t, 1, report.Replaced)
	require.Equal(t, "replaced", report.Results[0].Action)
	require.Len(t, api.shots, 2)
	require.Equal(t, []byte("png-3"), api.puts[api.shots[0].ID+"-replacement"])
	require.Equal(t, []bool{false}, api.relocate, "exact boxes turn relocation off")
	require.Equal(t, []screenshotMarker{{Key: "checkout.pay", Marker: &screenshotMarkerBox{Left: 10, Top: 20, Width: 30, Height: 5}}},
		api.markers[api.shots[0].ID])
}

func TestScreenshotsUploadLeavesUnchangedImagesAlone(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	t.Chdir(t.TempDir())
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	name, sum := "home", fmt.Sprintf("%x", sha256.Sum256([]byte("png-1")))
	api.shots = []remoteScreenshot{{ID: "00000000-0000-4000-8000-000000000001", Name: &name, Status: "ready", SHA256: &sum}}
	writeTestFile(t, "shots/home.png", "png-1")
	writeTestFile(t, "shots/home.markers.json", `{"markers":[{"key":"home.title"}]}`)

	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/home.png", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Contains(t, out, "complete=true planned=1 created=0 replaced=0 unchanged=1 failed=0")
	require.Empty(t, api.puts)
	require.Equal(t, []screenshotMarker{{Key: "home.title"}}, api.markers[api.shots[0].ID], "its markers are still sent")

	writeTestFile(t, "shots/home.png", "png-2")
	out, err = runScreenshotsCmd(t, "screenshots", "upload", "shots/home.png", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Contains(t, out, "replaced=1 unchanged=0")
}

func TestScreenshotsUploadNamesBadImagesAndSendsTheRest(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	t.Chdir(t.TempDir())
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	writeTestFile(t, "shots/empty.png", "")
	writeTestFile(t, "shots/home.png", "png")
	writeTestFile(t, "shots/large.png", "")
	require.NoError(t, os.Truncate("shots/large.png", screenshotMaxBytes+1))

	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/*.png", "--api-url", api.server.URL)
	require.ErrorContains(t, err, "failed for 2 image(s): shots/empty.png: screenshots must be between 1 byte and 10 MB; shots/large.png")
	require.Contains(t, out, "failed path=shots/empty.png")
	require.Contains(t, out, "created path=shots/home.png")
	require.Contains(t, out, "complete=false planned=3 created=1 replaced=0 unchanged=0 failed=2")
	require.Len(t, api.shots, 1)
}

func TestScreenshotsUploadRunsConcurrentlyInPlanOrder(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	names := []string{}
	for i := range 12 {
		name := fmt.Sprintf("shot-%02d", i)
		names = append(names, name)
		writeTestFile(t, "shots/"+name+".png", "png-"+name)
	}

	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/*.png", "--api-url", api.server.URL, "--concurrency", "5", "--output", "json")
	require.NoError(t, err, out)
	var report screenshotUploadReport
	require.NoError(t, json.Unmarshal([]byte(out), &report))
	require.True(t, report.Complete)
	require.Equal(t, 12, report.Created)
	require.Len(t, api.shots, 12)
	for i, result := range report.Results {
		require.Equal(t, names[i], result.Name)
		require.Equal(t, []byte("png-"+names[i]), api.puts[result.ScreenshotID])
	}
}

func TestScreenshotsUploadDryRunMakesNoRequests(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	dir := t.TempDir()
	t.Chdir(dir)
	writeTestFile(t, "shots/a.png", "png")
	writeTestFile(t, "markers.json", `{"markers":[{"key":"a.title"}]}`)

	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/a.png", "--markers", "markers.json",
		"--match", "file:locales/en.json", "--dry-run", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Contains(t, out, `planned path=shots/a.png name="a" markers=1`)
	require.Contains(t, out, "dry_run=true")
	require.Empty(t, api.calls)
}

func TestScreenshotsUploadRejectsBadInput(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writeTestFile(t, "a/one.png", "png")
	writeTestFile(t, "b/one.png", "png")
	writeTestFile(t, "markers.json", `{"markers":[{"key":"a","marker":{"left":90,"top":0,"width":20,"height":5}}]}`)

	_, err := runScreenshotsCmd(t, "screenshots", "upload", "a/one.png", "b/one.png", "--name-from", "file", "--dry-run")
	require.ErrorContains(t, err, `both name a screenshot "one"`)

	_, err = runScreenshotsCmd(t, "screenshots", "upload", "a/one.png", "--markers", "markers.json", "--dry-run")
	require.ErrorContains(t, err, "fit in the image")

	_, err = runScreenshotsCmd(t, "screenshots", "upload", "**/*.png", "--markers", "markers.json", "--dry-run")
	require.ErrorContains(t, err, "--markers applies to one image")

	_, err = runScreenshotsCmd(t, "screenshots", "upload", "a/one.png", "--match", "files:x", "--dry-run")
	require.ErrorContains(t, err, "--match must be")

	_, err = runScreenshotsCmd(t, "screenshots", "upload", "a/one.png", "--concurrency", "0", "--dry-run")
	require.ErrorContains(t, err, "--concurrency must be between 1 and 16")

	_, err = runScreenshotsCmd(t, "screenshots", "upload", "*.gif", "--dry-run")
	require.ErrorContains(t, err, "no PNG, JPEG or WebP images match")

	t.Setenv("HYPERLOCALISE_API_KEY", "")
	_, err = runScreenshotsCmd(t, "screenshots", "upload", "a/one.png", "--project", "project-1")
	require.ErrorContains(t, err, "HYPERLOCALISE_API_KEY")
}

func TestScreenshotsListAndDelete(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	t.Chdir(t.TempDir())
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	name, other := "checkout", "home"
	api.shots = []remoteScreenshot{
		{ID: "00000000-0000-4000-8000-000000000001", Name: &name, Status: "ready", Filename: "a.png"},
		{ID: "00000000-0000-4000-8000-000000000002", Name: &other, Status: "ready", Filename: "b.png"},
		{ID: "00000000-0000-4000-8000-000000000003", Name: &name, Status: "ready", Filename: "c.png"},
	}

	out, err := runScreenshotsCmd(t, "screenshots", "list", "--project", "project-1", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Equal(t, 3, strings.Count(out, "\n"))

	out, err = runScreenshotsCmd(t, "screenshots", "delete", "checkout", "--dry-run", "--project", "project-1", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Equal(t, 2, strings.Count(out, "dry_run=true"))
	require.Len(t, api.shots, 3)

	out, err = runScreenshotsCmd(t, "screenshots", "delete", "checkout", "00000000-0000-4000-8000-000000000002",
		"--project", "project-1", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Empty(t, api.shots)

	_, err = runScreenshotsCmd(t, "screenshots", "delete", "missing", "--project", "project-1", "--api-url", api.server.URL)
	require.ErrorContains(t, err, `no screenshot is named "missing"`)
}

func TestScreenshotNameFor(t *testing.T) {
	require.Equal(t, "checkout/pay", screenshotNameFor(filepath.Join("shots", "checkout", "pay.png"), "shots", screenshotNameFromPath))
	require.Equal(t, "pay", screenshotNameFor(filepath.Join("shots", "checkout", "pay.png"), "shots", screenshotNameFromFile))
}

func TestScreenshotsUploadRelocatesAndAutoMatches(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	t.Chdir(t.TempDir())
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	writeTestFile(t, "shots/home.png", "png")
	writeTestFile(t, "shots/home.markers.json", `{"markers":[{"key":"home.title","marker":{"left":1,"top":1,"width":5,"height":5}}]}`)

	out, err := runScreenshotsCmd(t, "screenshots", "upload", "shots/home.png", "--api-url", api.server.URL,
		"--auto-match", "--match", "keys:home.title,home.cta")
	require.NoError(t, err, out)
	require.Contains(t, out, "match=match-1")
	require.Equal(t, []map[string]any{{"keys": []any{"home.cta"}}}, api.matches, "keys with boxes are not matched again")

	// A replacement with no boxes keeps relocation on and reports its run.
	require.NoError(t, os.Remove("shots/home.markers.json"))
	out, err = runScreenshotsCmd(t, "screenshots", "upload", "shots/home.png", "--api-url", api.server.URL, "--auto-match")
	require.NoError(t, err, out)
	require.Equal(t, []bool{true}, api.relocate)
	require.Contains(t, out, "replaced path=shots/home.png")
	require.Contains(t, out, "match=relocation-1")
	require.Len(t, api.matches, 1, "a replaced screenshot gets the relocation run, not another match")
}

func TestScreenshotsCoverage(t *testing.T) {
	api := newFakeScreenshotsAPI(t)
	t.Chdir(t.TempDir())
	t.Setenv("HYPERLOCALISE_API_KEY", "key-1")
	t.Setenv("HYPERLOCALISE_PROJECT_ID", "project-1")
	api.coverage = map[string]any{
		"branch": "release", "totalStrings": 4, "coveredStrings": 3, "pendingStrings": 1, "uncoveredStrings": 0,
		"files": []any{map[string]any{"filePath": "en.json", "totalStrings": 4, "coveredStrings": 3, "pendingStrings": 1, "uncoveredStrings": 0}},
	}

	out, err := runScreenshotsCmd(t, "screenshots", "coverage", "--branch", "release", "--min-covered", "75", "--api-url", api.server.URL)
	require.NoError(t, err, out)
	require.Contains(t, out, "en.json\tcovered=3 pending=1 uncovered=0 total=4")
	require.Contains(t, out, "covered_percent=75.0")

	_, err = runScreenshotsCmd(t, "screenshots", "coverage", "--branch", "release", "--min-covered", "80", "--api-url", api.server.URL)
	require.ErrorContains(t, err, "below --min-covered")
}
