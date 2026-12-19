package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
)

func TestResolveVisualContextKeyRefs(t *testing.T) {
	enPath, frPath := "locales/en.json", "admin/en.json"
	candidates := map[string][]visualContextKeyCandidate{
		"home.title": {{id: "k1", sourcePath: &enPath}},
		"save":       {{id: "k2", sourcePath: &frPath}, {id: "k3", sourcePath: &enPath}},
	}
	missingPath := "missing.json"
	resolved, unresolved := resolveVisualContextKeyRefs([]visualContextKeyRef{
		{key: "home.title"},
		{key: "save"},
		{key: "save", sourcePath: &enPath},
		{key: "home.title", sourcePath: &missingPath},
		{key: "gone"},
	}, candidates)
	require.Equal(t, []string{"k1", "", "k3", "", ""}, resolved)
	require.Equal(t, []editorCatVisualContextUnresolvedKey{
		{Index: 1, Key: "save", Reason: visualContextKeyAmbiguous, SourcePaths: []string{frPath, enPath}},
		{Index: 3, Key: "home.title", SourcePath: &missingPath, Reason: visualContextKeyNotFound},
		{Index: 4, Key: "gone", Reason: visualContextKeyNotFound},
	}, unresolved)
}

func TestNormalizeVisualContextRevisionBodyChecksOccurrenceKinds(t *testing.T) {
	sha := visualContextTestSHA("x")
	base := func(media, contentType string, occurrence editorCatVisualContextOccurrenceInput) editorCatVisualContextRevisionBody {
		return editorCatVisualContextRevisionBody{
			Source: "storybook", SourceInstance: "sb", ScreenID: "button--primary", Locale: "en",
			Viewport:    editorCatVisualContextViewport{Width: 1280, Height: 720},
			Asset:       editorCatVisualContextAssetBody{MediaType: media, ContentType: contentType, ContentSHA256: sha, ByteSize: 10},
			Occurrences: []editorCatVisualContextOccurrenceInput{occurrence},
		}
	}
	node := "n1"
	start, end := 0, 500
	duration := 1000
	ok := base("html", "application/zip", editorCatVisualContextOccurrenceInput{Key: "a", NodeID: &node})
	_, err := normalizeVisualContextRevisionBody(&ok)
	require.NoError(t, err)
	require.Equal(t, "default", *ok.Variant)

	wrongKind := base("html", "application/zip", editorCatVisualContextOccurrenceInput{Key: "a", StartMs: &start, EndMs: &end})
	_, err = normalizeVisualContextRevisionBody(&wrongKind)
	require.Error(t, err)

	video := base("video", "video/mp4", editorCatVisualContextOccurrenceInput{Key: "a", StartMs: &start, EndMs: &end})
	_, err = normalizeVisualContextRevisionBody(&video)
	require.Error(t, err, "a video needs a duration")
	video.Asset.DurationMs = &duration
	_, err = normalizeVisualContextRevisionBody(&video)
	require.NoError(t, err)

	region := base("image", "image/png", editorCatVisualContextOccurrenceInput{Key: "a", Region: &editorCatVisualContextMarker{Left: 90, Top: 0, Width: 20, Height: 10}})
	_, err = normalizeVisualContextRevisionBody(&region)
	require.Error(t, err, "a region must fit in the image")

	badType := base("html", "text/html", editorCatVisualContextOccurrenceInput{Key: "a", NodeID: &node})
	_, err = normalizeVisualContextRevisionBody(&badType)
	require.Error(t, err)
}

func visualContextTestSHA(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:])
}

type visualContextTestRevision struct {
	Capture struct {
		ID    string  `json:"id"`
		Title *string `json:"title"`
	} `json:"capture"`
	Revision struct {
		ID              string `json:"id"`
		Revision        int    `json:"revision"`
		Status          string `json:"status"`
		OccurrenceCount int    `json:"occurrenceCount"`
	} `json:"revision"`
	Unresolved []editorCatVisualContextUnresolvedKey `json:"unresolved"`
	Upload     *struct {
		URL string `json:"url"`
	} `json:"upload"`
}

type visualContextTestCapture struct {
	screenID, variant, content, query, title string
	width                                    int
	occurrences                              string
	fallbackScreenshotID                     string
	// bundle replaces the bundle built from the fields, to upload an invalid one.
	bundle []byte
	// extraHTML goes into the page body of the built bundle.
	extraHTML string
	// screenshot is put in the built bundle as its fallback screenshot.png.
	screenshot []byte
	// source and sourceInstance default to a Storybook capture.
	source, sourceInstance string
}

func (c visualContextTestCapture) sourceFields() (string, string, string) {
	source, instance := c.source, c.sourceInstance
	if source == "" {
		source = "storybook"
	}
	if instance == "" {
		instance = "https://storybook.example.test"
	}
	bundleType := source
	if source == "upload" {
		bundleType = "html"
	}
	return source, instance, bundleType
}

// bundleBytes is the capture's .hlpreview.zip: a page that shows content, with one
// element and manifest node for each occurrence's node ID. The same fields always give
// the same bytes.
func (c visualContextTestCapture) bundleBytes(t *testing.T) []byte {
	t.Helper()
	if c.bundle != nil {
		return c.bundle
	}
	width := c.width
	if width == 0 {
		width = 1280
	}
	variant := c.variant
	if variant == "" {
		variant = "default"
	}
	var occurrences []struct {
		Key        string `json:"key"`
		NodeID     string `json:"nodeId"`
		SourcePath string `json:"sourcePath"`
	}
	require.NoError(t, json.Unmarshal([]byte("["+c.occurrences+"]"), &occurrences))
	nodes := []map[string]string{}
	var page strings.Builder
	page.WriteString(`<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><main>`)
	page.WriteString(html.EscapeString(c.content))
	seen := map[string]bool{}
	for _, occurrence := range occurrences {
		if seen[occurrence.NodeID] {
			continue
		}
		seen[occurrence.NodeID] = true
		node := map[string]string{"id": occurrence.NodeID, "key": occurrence.Key}
		if occurrence.SourcePath != "" {
			node["sourcePath"] = occurrence.SourcePath
		}
		nodes = append(nodes, node)
		fmt.Fprintf(&page, `<span data-hl-node=%q>%s</span>`, occurrence.NodeID, html.EscapeString(occurrence.Key))
	}
	page.WriteString(c.extraHTML)
	page.WriteString(`</main></body></html>`)
	_, _, bundleType := c.sourceFields()
	fields := map[string]any{
		"format": "hlpreview", "version": 1,
		"source":    map[string]string{"type": bundleType, "screenId": c.screenID, "title": c.title, "variant": variant},
		"locale":    "en",
		"direction": "ltr",
		"viewport":  map[string]int{"width": width, "height": 800},
		"nodes":     nodes,
	}
	files := map[string]string{
		"index.html": page.String(),
		"styles.css": "main { font-family: sans-serif; }",
	}
	if c.screenshot != nil {
		fields["screenshot"] = "screenshot.png"
		files["screenshot.png"] = string(c.screenshot)
	}
	manifest, err := json.Marshal(fields)
	require.NoError(t, err)
	files["manifest.json"] = string(manifest)
	return visualContextTestZip(t, files)
}

// visualContextTestZip writes the files in path order with a fixed timestamp.
func visualContextTestZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for _, name := range names {
		w, err := writer.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC)})
		require.NoError(t, err)
		_, err = w.Write([]byte(files[name]))
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())
	return out.Bytes()
}

func (c visualContextTestCapture) body(t *testing.T) string {
	width := c.width
	if width == 0 {
		width = 1280
	}
	variant := c.variant
	if variant == "" {
		variant = "default"
	}
	title := c.title
	if title == "" {
		title = c.screenID
	}
	bundle := c.bundleBytes(t)
	fallback := "null"
	if c.fallbackScreenshotID != "" {
		fallback = fmt.Sprintf("%q", c.fallbackScreenshotID)
	}
	source, instance, _ := c.sourceFields()
	return fmt.Sprintf(`{
        "source":%q,"sourceInstance":%q,
        "screenId":%q,"locale":"en","viewport":{"width":%d,"height":800},"variant":%q,"title":%q,
        "asset":{"mediaType":"html","contentType":"application/zip","contentSha256":%q,"byteSize":%d},
        "fallbackScreenshotId":%s,"occurrences":[%s]
    }`, source, instance, c.screenID, width, variant, title, visualContextTestSHA(string(bundle)), len(bundle), fallback, c.occurrences)
}

func registerVisualContextTestRevision(t *testing.T, api *editorCatAPI, scope *testenv.Scope, capture visualContextTestCapture) (int, visualContextTestRevision) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions"+capture.query), capture.body(t))
	var body visualContextTestRevision
	if rec.Code == http.StatusOK || rec.Code == http.StatusCreated {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	}
	return rec.Code, body
}

// readyVisualContextTestRevision registers a revision, uploads its bytes and finalizes it.
func readyVisualContextTestRevision(t *testing.T, api *editorCatAPI, scope *testenv.Scope, capture visualContextTestCapture) visualContextTestRevision {
	t.Helper()
	code, revision := registerVisualContextTestRevision(t, api, scope, capture)
	require.Contains(t, []int{http.StatusCreated, http.StatusOK}, code)
	finalize := finalizeVisualContextTestRevision(t, api, scope, revision.Revision.ID, capture.bundleBytes(t))
	require.Equal(t, http.StatusOK, finalize.Code, finalize.Body.String())
	return revision
}

// finalizeVisualContextTestRevision uploads the bytes and finalizes the revision.
func finalizeVisualContextTestRevision(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID string, content []byte) *httptest.ResponseRecorder {
	t.Helper()
	putVisualContextTestRevisionBytes(t, api, scope, revisionID, content)
	return editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+revisionID+"/finalize"), `{}`)
}

func putVisualContextTestRevisionBytes(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID string, content []byte) {
	t.Helper()
	var key string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select object_key from project_visual_context_asset_revisions where id=$1`, revisionID).Scan(&key))
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader(content), Size: int64(len(content)), ContentType: "application/zip",
	})
	require.NoError(t, err)
}

func lookupVisualContextTestAssets(t *testing.T, api *editorCatAPI, scope *testenv.Scope, keyID string) (map[string]json.RawMessage, []editorCatVisualContextAsset) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/visual-context"),
		`{"sourcePath":"locales/en.json","externalStringId":"`+keyID+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var raw struct {
		VisualContext map[string]json.RawMessage `json:"visualContext"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &raw))
	var assets []editorCatVisualContextAsset
	if encoded, ok := raw.VisualContext["assets"]; ok {
		require.NoError(t, json.Unmarshal(encoded, &assets))
	}
	return raw.VisualContext, assets
}

func TestEditorCatVisualContextRevisionResolvesKeysAndReportsAmbiguity(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	enFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	adminFile := mustEditorCatSourceFile(t, scope, "admin/en.json")
	titleKey := mustEditorCatKey(t, scope, enFile, "home.title", "Welcome")
	saveKey := mustEditorCatKey(t, scope, enFile, "save", "Save")
	mustEditorCatKey(t, scope, adminFile, "save", "Save")

	capture := visualContextTestCapture{screenID: "home--default", content: "bundle-1", occurrences: `
        {"key":"home.title","nodeId":"n1"},
        {"key":"home.title","nodeId":"n7"},
        {"key":"save","nodeId":"n2"},
        {"key":"save","sourcePath":"locales/en.json","nodeId":"n3"},
        {"key":"missing","nodeId":"n4"}`}
	code, revision := registerVisualContextTestRevision(t, api, scope, capture)
	require.Equal(t, http.StatusCreated, code)
	require.Equal(t, 1, revision.Revision.Revision)
	require.Equal(t, "upload_pending", revision.Revision.Status)
	require.Equal(t, 3, revision.Revision.OccurrenceCount)
	require.NotNil(t, revision.Upload)
	require.Len(t, revision.Unresolved, 2)
	require.Equal(t, visualContextKeyAmbiguous, revision.Unresolved[0].Reason)
	require.Equal(t, 2, revision.Unresolved[0].Index)
	require.Equal(t, []string{"admin/en.json", "locales/en.json"}, revision.Unresolved[0].SourcePaths)
	require.Equal(t, visualContextKeyNotFound, revision.Unresolved[1].Reason)

	// Pending revisions are not context yet.
	_, assets := lookupVisualContextTestAssets(t, api, scope, titleKey)
	require.Empty(t, assets)

	finalize := finalizeVisualContextTestRevision(t, api, scope, revision.Revision.ID, capture.bundleBytes(t))
	require.Equal(t, http.StatusOK, finalize.Code, finalize.Body.String())

	_, assets = lookupVisualContextTestAssets(t, api, scope, titleKey)
	require.Len(t, assets, 1)
	require.Equal(t, "html", assets[0].MediaType)
	require.Equal(t, "home--default", assets[0].ScreenID)
	require.Nil(t, assets[0].ImageURL, "HTML bundles are not handed out as image URLs")
	require.Len(t, assets[0].Occurrences, 2)
	require.Equal(t, "n1", *assets[0].Occurrences[0].NodeID)
	require.Equal(t, "n7", *assets[0].Occurrences[1].NodeID)

	_, assets = lookupVisualContextTestAssets(t, api, scope, saveKey)
	require.Len(t, assets, 1)
	require.Len(t, assets[0].Occurrences, 1)
	require.Equal(t, "n3", *assets[0].Occurrences[0].NodeID)
}

func TestEditorCatVisualContextRevisionRetriesAndReplacement(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, file, "cta", "Buy now")

	first := visualContextTestCapture{screenID: "cta--primary", content: "v1", title: "CTA", occurrences: `{"key":"cta","nodeId":"a"}`}
	code, created := registerVisualContextTestRevision(t, api, scope, first)
	require.Equal(t, http.StatusCreated, code)
	// A retry of the same content returns the same revision with a fresh upload URL.
	code, retried := registerVisualContextTestRevision(t, api, scope, first)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, created.Revision.ID, retried.Revision.ID)
	require.Equal(t, created.Capture.ID, retried.Capture.ID)
	require.Equal(t, 1, retried.Revision.OccurrenceCount)
	require.NotNil(t, retried.Upload)

	// Bytes that do not match the registered digest are refused and removed.
	putVisualContextTestRevisionBytes(t, api, scope, created.Revision.ID, []byte("v!"))
	mismatch := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+created.Revision.ID+"/finalize"), `{}`)
	require.Equal(t, http.StatusUnprocessableEntity, mismatch.Code, mismatch.Body.String())
	require.Contains(t, mismatch.Body.String(), "visual_context_asset_content_mismatch")
	missing := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+created.Revision.ID+"/finalize"), `{}`)
	require.Equal(t, http.StatusConflict, missing.Code, missing.Body.String())
	readyVisualContextTestRevision(t, api, scope, first)

	// A renamed story keeps its capture: the title is display metadata.
	renamed := first
	renamed.title = "Call to action"
	renamed.content = "v2"
	_, second := registerVisualContextTestRevision(t, api, scope, renamed)
	require.Equal(t, created.Capture.ID, second.Capture.ID)
	require.Equal(t, 2, second.Revision.Revision)
	require.Equal(t, "Call to action", *second.Capture.Title)

	// Until the replacement is ready, the string keeps the previous revision.
	_, assets := lookupVisualContextTestAssets(t, api, scope, keyID)
	require.Len(t, assets, 1)
	require.Equal(t, created.Revision.ID, assets[0].RevisionID)
	readyVisualContextTestRevision(t, api, scope, renamed)
	_, assets = lookupVisualContextTestAssets(t, api, scope, keyID)
	require.Len(t, assets, 1)
	require.Equal(t, second.Revision.ID, assets[0].RevisionID)
	require.Equal(t, 2, assets[0].Revision)
	require.Equal(t, "Call to action", *assets[0].Title)

	// Sending the first content again does not roll back: it is the existing revision 1.
	code, again := registerVisualContextTestRevision(t, api, scope, first)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, created.Revision.ID, again.Revision.ID)
	require.Equal(t, "ready", again.Revision.Status)
	require.Nil(t, again.Upload)
}

func TestEditorCatVisualContextConcurrentRevisions(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")

	const writers = 6
	var wg sync.WaitGroup
	codes := make([]int, writers*2)
	results := make([]visualContextTestRevision, writers*2)
	for i := range writers {
		// Distinct content: each gets its own revision number.
		distinct := visualContextTestCapture{screenID: "cta--primary", content: fmt.Sprintf("content-%d", i), occurrences: `{"key":"cta","nodeId":"a"}`}
		// Identical content: every writer gets the same revision.
		same := visualContextTestCapture{screenID: "cta--secondary", content: "shared", occurrences: `{"key":"cta","nodeId":"a"}`}
		wg.Add(2)
		go func() {
			defer wg.Done()
			codes[i], results[i] = registerVisualContextTestRevision(t, api, scope, distinct)
		}()
		go func() {
			defer wg.Done()
			codes[writers+i], results[writers+i] = registerVisualContextTestRevision(t, api, scope, same)
		}()
	}
	wg.Wait()
	numbers := map[int]bool{}
	for i := range writers {
		require.Equal(t, http.StatusCreated, codes[i])
		numbers[results[i].Revision.Revision] = true
	}
	require.Len(t, numbers, writers)
	for n := 1; n <= writers; n++ {
		require.True(t, numbers[n], "revision %d", n)
	}
	sharedIDs := map[string]bool{}
	createdCount := 0
	for i := writers; i < writers*2; i++ {
		require.Contains(t, []int{http.StatusCreated, http.StatusOK}, codes[i])
		if codes[i] == http.StatusCreated {
			createdCount++
		}
		sharedIDs[results[i].Revision.ID] = true
	}
	require.Equal(t, 1, createdCount)
	require.Len(t, sharedIDs, 1)
	var captures int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from project_visual_context_captures where project_id=$1`, scope.ProjectID).Scan(&captures))
	require.Equal(t, 2, captures)
}

func TestEditorCatVisualContextKeyInSeveralStoriesAndViewports(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, file, "nav.home", "Home")
	shotID := mustLibraryScreenshot(t, api, scope, "Header", "2026-01-01T00:00:00Z")

	occurrence := `{"key":"nav.home","nodeId":"nav-1"}`
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "header--default", content: "h-desktop", occurrences: occurrence})
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "header--default", width: 375, content: "h-mobile", occurrences: occurrence})
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "header--default", variant: "dark", content: "h-dark", occurrences: occurrence})
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "footer--default", content: "f", occurrences: occurrence})
	// A fallback image is a library screenshot.
	unknownFallback := visualContextTestCapture{screenID: "sidebar--default", content: "s", occurrences: occurrence, fallbackScreenshotID: "00000000-0000-4000-8000-000000000000"}
	code, _ := registerVisualContextTestRevision(t, api, scope, unknownFallback)
	require.Equal(t, http.StatusNotFound, code)
	withFallback := visualContextTestCapture{screenID: "sidebar--default", content: "s", occurrences: occurrence, fallbackScreenshotID: shotID}
	readyVisualContextTestRevision(t, api, scope, withFallback)

	_, assets := lookupVisualContextTestAssets(t, api, scope, keyID)
	require.Len(t, assets, 5)
	type identity struct {
		screen, variant string
		width           int
	}
	seen := map[identity]bool{}
	for _, asset := range assets {
		seen[identity{asset.ScreenID, asset.Variant, asset.Viewport.Width}] = true
		if asset.ScreenID == "sidebar--default" {
			require.NotNil(t, asset.FallbackImageURL)
		} else {
			require.Nil(t, asset.FallbackImageURL)
		}
	}
	require.True(t, seen[identity{"header--default", "default", 1280}])
	require.True(t, seen[identity{"header--default", "default", 375}])
	require.True(t, seen[identity{"header--default", "dark", 1280}])
	require.True(t, seen[identity{"footer--default", "default", 1280}])
}

func TestEditorCatVisualContextScreenshotOnlyResponseUnchanged(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, file, "home.title", "Welcome")
	shot := mustLibraryScreenshot(t, api, scope, "Home", "2026-01-01T00:00:00Z")
	mustLibraryBinding(t, scope, shot, keyID, "manual")
	// A capture of another string does not change this string's response.
	mustEditorCatKey(t, scope, file, "other", "Other")
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "other--default", content: "o", occurrences: `{"key":"other","nodeId":"x"}`})

	visualContext, assets := lookupVisualContextTestAssets(t, api, scope, keyID)
	require.Empty(t, assets)
	require.Len(t, visualContext, 1, "only screenshots: %v", visualContext)
	var screenshots []editorCatVisualContextScreenshot
	require.NoError(t, json.Unmarshal(visualContext["screenshots"], &screenshots))
	require.Len(t, screenshots, 1)
	require.Equal(t, shot, screenshots[0].ID)
}

func TestEditorCatVisualContextCaptureBranchIsolationAndDeletion(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	mainFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mainKey := mustEditorCatKey(t, scope, mainFile, "home.title", "Welcome")
	mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFile, "feature", "home.title", "Welcome back")

	occurrence := `{"key":"home.title","nodeId":"t"}`
	mainCapture := visualContextTestCapture{screenID: "home--default", content: "main", occurrences: occurrence}
	branchCapture := visualContextTestCapture{screenID: "home--default", content: "branch", query: "?branch=feature", occurrences: occurrence}
	mainRevision := readyVisualContextTestRevision(t, api, scope, mainCapture)
	branchRevision := readyVisualContextTestRevision(t, api, scope, branchCapture)
	// The same story on two branches is two captures, each bound to its own branch's string.
	require.NotEqual(t, mainRevision.Capture.ID, branchRevision.Capture.ID)
	var boundKey string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select translation_key_id::text from project_visual_context_occurrences where revision_id=$1`,
		branchRevision.Revision.ID).Scan(&boundKey))
	require.Equal(t, branchKey, boundKey)

	_, assets := lookupVisualContextTestAssets(t, api, scope, mainKey)
	require.Len(t, assets, 1)
	require.Equal(t, mainRevision.Capture.ID, assets[0].CaptureID)
	// A branch string sees its own capture first, then main's.
	_, assets = lookupVisualContextTestAssets(t, api, scope, branchKey)
	require.Len(t, assets, 2)
	require.Equal(t, branchRevision.Capture.ID, assets[0].CaptureID)
	require.Equal(t, mainRevision.Capture.ID, assets[1].CaptureID)

	missingBranch := branchCapture
	missingBranch.query = "?branch=nope"
	code, _ := registerVisualContextTestRevision(t, api, scope, missingBranch)
	require.Equal(t, http.StatusNotFound, code)

	// Deleting a capture removes its revisions, occurrences and bytes.
	var mainObject string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select object_key from project_visual_context_asset_revisions where id=$1`, mainRevision.Revision.ID).Scan(&mainObject))
	del := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+mainRevision.Capture.ID), "")
	require.Equal(t, http.StatusNoContent, del.Code, del.Body.String())
	_, assets = lookupVisualContextTestAssets(t, api, scope, mainKey)
	require.Empty(t, assets)
	store, err := api.objects.Resolve(api.objects.DefaultLocationID())
	require.NoError(t, err)
	_, err = store.Stat(t.Context(), mainObject)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	again := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+mainRevision.Capture.ID), "")
	require.Equal(t, http.StatusNotFound, again.Code)

	// Deleting the branch removes its captures and returns their bytes for cleanup.
	var branchObject string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select object_key from project_visual_context_asset_revisions where id=$1`, branchRevision.Revision.ID).Scan(&branchObject))
	removed, err := nativeproject.DeleteBranch(t.Context(), scope.Pool, scope.ProjectID, "feature", "")
	require.NoError(t, err)
	require.Contains(t, removed, nativeproject.ScreenshotObject{Location: api.objects.DefaultLocationID(), Key: branchObject})
	var left int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from project_visual_context_captures where project_id=$1`, scope.ProjectID).Scan(&left))
	require.Zero(t, left)
}

func TestEditorCatVisualContextMemberCannotRegisterRevision(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	code, _ := registerVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "s", content: "c"})
	require.Equal(t, http.StatusForbidden, code)
}
