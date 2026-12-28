package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type stringScreenshotsResponse struct {
	Screenshots []editorCatRowScreenshot    `json:"screenshots"`
	Strings     []editorCatStringScreenshot `json:"strings"`
}

func loadStringScreenshots(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath string, ids ...string) stringScreenshotsResponse {
	t.Helper()
	payload, err := json.Marshal(editorCatStringScreenshotsBody{SourcePath: sourcePath, ExternalStringIDs: ids})
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/visual-context/strings"), string(payload))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body stringScreenshotsResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func TestEditorCatStringScreenshots(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	title := mustEditorCatKey(t, scope, file, "home.title", "Welcome")
	button := mustEditorCatKey(t, scope, file, "home.start", "Start")
	bare := mustEditorCatKey(t, scope, file, "home.bare", "Nothing")
	otherFile := mustEditorCatSourceFile(t, scope, "locales/admin.json")
	other := mustEditorCatKey(t, scope, otherFile, "admin.title", "Admin")

	older := mustLibraryScreenshot(t, api, scope, "Old home", "2026-01-01T00:00:00Z")
	newer := mustLibraryScreenshot(t, api, scope, "New home", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, older, title, "manual")
	mustLibraryBinding(t, scope, newer, title, "manual")
	mustLibraryBinding(t, scope, newer, button, "auto")
	mustLibraryBinding(t, scope, newer, other, "manual")
	_, err := scope.Pool.Exec(t.Context(), `
        update project_visual_context_bindings
        set marker_left=10, marker_top=20, marker_width=30, marker_height=5
        where screenshot_id=$1 and translation_key_id=$2`, newer, title)
	require.NoError(t, err)

	// The newest screenshot leads, as in the Details panel. Two strings on it share one link.
	body := loadStringScreenshots(t, api, scope, "locales/en.json", title, button, bare, other, "not-a-string", uuid.NewString(), title)
	require.Equal(t, []editorCatStringScreenshot{
		{ExternalStringID: title, ScreenshotID: newer, Marker: &editorCatVisualContextMarker{Left: 10, Top: 20, Width: 30, Height: 5}, Count: 2},
		{ExternalStringID: button, ScreenshotID: newer, Count: 1},
	}, body.Strings)
	require.Len(t, body.Screenshots, 1)
	require.Equal(t, newer, body.Screenshots[0].ID)
	require.Equal(t, "New home", *body.Screenshots[0].Name)
	require.Contains(t, body.Screenshots[0].ImageURL, newer)

	// All files reaches strings of every file.
	require.Len(t, loadStringScreenshots(t, api, scope, "*", title, other).Strings, 2)

	// A project without any screenshot answers with empty lists, not null.
	empty := loadStringScreenshots(t, api, scope, "locales/en.json", bare)
	require.NotNil(t, empty.Strings)
	require.NotNil(t, empty.Screenshots)

	path := editorCatPathFor(scope, "/files/detail/cat/visual-context/strings")
	tooMany := `"` + strings.Repeat(title+`","`, editorCatStringScreenshotsMax) + title + `"`
	for name, payload := range map[string]string{
		"no strings":       `{"sourcePath":"locales/en.json","externalStringIds":[]}`,
		"no file":          `{"externalStringIds":["` + title + `"]}`,
		"too many strings": `{"sourcePath":"locales/en.json","externalStringIds":[` + tooMany + `]}`,
	} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, path, payload)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}
}

func TestEditorCatStringScreenshotsOnABranch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	mainFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mainTitle := mustEditorCatKey(t, scope, mainFile, "home.title", "Welcome")
	mainStart := mustEditorCatKey(t, scope, mainFile, "home.start", "Start")
	branchID := mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	branchTitle := mustEditorCatBranchKey(t, scope, branchFile, "feature", "home.title", "Welcome back")
	branchStart := mustEditorCatBranchKey(t, scope, branchFile, "feature", "home.start", "Start")

	mainShot := mustLibraryScreenshot(t, api, scope, "Main", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, mainShot, mainTitle, "manual")
	mustLibraryBinding(t, scope, mainShot, mainStart, "manual")
	branchShot := mustLibraryScreenshot(t, api, scope, "Branch", "2026-01-01T00:00:00Z")
	_, err := scope.Pool.Exec(t.Context(), `update project_visual_context_screenshots set branch_id=$2 where id=$1`, branchShot, branchID)
	require.NoError(t, err)
	mustLibraryBinding(t, scope, branchShot, branchTitle, "manual")

	// The branch's own screenshot leads, and main's stands in where the branch has none.
	require.Equal(t, []editorCatStringScreenshot{
		{ExternalStringID: branchTitle, ScreenshotID: branchShot, Count: 2},
		{ExternalStringID: branchStart, ScreenshotID: mainShot, Count: 1},
	}, loadStringScreenshots(t, api, scope, "locales/en.json", branchTitle, branchStart).Strings)
	require.Equal(t, []editorCatStringScreenshot{
		{ExternalStringID: mainTitle, ScreenshotID: mainShot, Count: 1},
	}, loadStringScreenshots(t, api, scope, "locales/en.json", mainTitle).Strings)
}

func TestEditorCatStringScreenshotsFromCaptures(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	image := mustEditorCatKey(t, scope, file, "image", "In an image")
	page := mustEditorCatKey(t, scope, file, "page", "In a page")
	noStill := mustEditorCatKey(t, scope, file, "no-still", "In a page with no still")
	gone := mustEditorCatKey(t, scope, file, "gone", "No longer on the page")
	location := api.objects.DefaultLocationID()

	capture := func(screenID string) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into project_visual_context_captures (organization_id, project_id, source, source_instance, screen_id, locale, viewport_width, viewport_height, title)
            values ($1,$2,'storybook','sb',$3,'en',1280,720,$3) returning id::text`,
			scope.OrganizationID, scope.ProjectID, screenID).Scan(&id))
		return id
	}
	revision := func(captureID string, number int, mediaType string, thumbnail *string) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into project_visual_context_asset_revisions (organization_id, project_id, capture_id, revision, media_type, content_type, content_sha256, byte_size, object_location, object_key, status, thumbnail_object_key)
            values ($1,$2,$3,$4,$5,$6,$7,10,$8,$9,'ready',$10) returning id::text`,
			scope.OrganizationID, scope.ProjectID, captureID, number, mediaType,
			map[string]string{"image": "image/png", "html": "application/zip"}[mediaType],
			visualContextTestSHA(uuid.NewString()), location, "captures/"+uuid.NewString(), thumbnail).Scan(&id))
		return id
	}
	occurrence := func(revisionID, keyID string, position int, onImage bool) {
		sql := `insert into project_visual_context_occurrences (organization_id, project_id, revision_id, translation_key_id, position, kind, node_id)
            values ($1,$2,$3,$4,$5,'html_node','n1')`
		if onImage {
			sql = `insert into project_visual_context_occurrences (organization_id, project_id, revision_id, translation_key_id, position, kind, region_left, region_top, region_width, region_height)
            values ($1,$2,$3,$4,$5,'image_region',1,2,3,4)`
		}
		_, err := scope.Pool.Exec(t.Context(), sql, scope.OrganizationID, scope.ProjectID, revisionID, keyID, position)
		require.NoError(t, err)
	}
	imageRevision := revision(capture("checkout"), 1, "image", nil)
	occurrence(imageRevision, image, 0, true)
	still := "stills/page.png"
	pageCapture := capture("page")
	occurrence(revision(pageCapture, 1, "html", &still), gone, 0, false)
	latestPage := revision(pageCapture, 2, "html", &still)
	occurrence(latestPage, page, 0, false)
	occurrence(revision(capture("no-still"), 1, "html", nil), noStill, 0, false)

	body := loadStringScreenshots(t, api, scope, "locales/en.json", image, page, noStill, gone)
	require.Equal(t, []editorCatStringScreenshot{
		{ExternalStringID: image, ScreenshotID: imageRevision, Marker: &editorCatVisualContextMarker{Left: 1, Top: 2, Width: 3, Height: 4}, Count: 1},
		{ExternalStringID: page, ScreenshotID: latestPage, Count: 1},
	}, body.Strings)
	require.Len(t, body.Screenshots, 2)
	require.Contains(t, body.Screenshots[1].ImageURL, "page.png")

	// An uploaded screenshot comes before a capture.
	shot := mustLibraryScreenshot(t, api, scope, "Uploaded", "2026-01-01T00:00:00Z")
	mustLibraryBinding(t, scope, shot, page, "manual")
	require.Equal(t, shot, loadStringScreenshots(t, api, scope, "locales/en.json", page).Strings[0].ScreenshotID)
}
