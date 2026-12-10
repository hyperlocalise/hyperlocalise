package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"sort"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
)

type visualContextLibraryResponse struct {
	Screenshots []editorCatVisualContextLibraryScreenshot `json:"screenshots"`
	Total       int                                       `json:"total"`
	CanManage   bool                                      `json:"canManage"`
}

func mustLibraryScreenshot(t *testing.T, api *editorCatAPI, scope *testenv.Scope, name, createdAt string) string {
	t.Helper()
	id := mustReadyVisualContextScreenshot(t, scope)
	_, err := scope.Pool.Exec(t.Context(), `
        update project_visual_context_screenshots
        set name=$2, created_at=$3::timestamptz, object_key=$4
        where id=$1`, id, name, createdAt, "visual-context/"+id+"/shot.png")
	require.NoError(t, err)
	if api.objects != nil {
		data := []byte("png-bytes-" + name)
		_, _, err = api.objects.Put(t.Context(), objectstore.PutInput{
			Key:         "visual-context/" + id + "/shot.png",
			Body:        bytes.NewReader(data),
			Size:        int64(len(data)),
			ContentType: "image/png",
			IfAbsent:    true,
		})
		require.NoError(t, err)
	}
	return id
}

func mustLibraryBinding(t *testing.T, scope *testenv.Scope, screenshotID, keyID, source string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_visual_context_bindings (organization_id, project_id, screenshot_id, translation_key_id, source)
        values ($1,$2,$3,$4,$5)`, scope.OrganizationID, scope.ProjectID, screenshotID, keyID, source)
	require.NoError(t, err)
}

func listLibrary(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) visualContextLibraryResponse {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextLibraryResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func libraryNames(body visualContextLibraryResponse) []string {
	names := make([]string, 0, len(body.Screenshots))
	for _, shot := range body.Screenshots {
		names = append(names, *shot.Name)
	}
	return names
}

func TestEditorCatVisualContextLibraryListsCountsAndFilters(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	fileA := mustEditorCatSourceFile(t, scope, "locales/a.json")
	fileB := mustEditorCatSourceFile(t, scope, "locales/b.json")
	checkout := mustEditorCatKey(t, scope, fileA, "checkout.title", "Checkout")
	pay := mustEditorCatKey(t, scope, fileA, "checkout.pay", "Pay now")
	profile := mustEditorCatKey(t, scope, fileB, "profile.title", "Your profile")

	cart := mustLibraryScreenshot(t, api, scope, "Cart", "2026-01-01T00:00:00Z")
	mustLibraryBinding(t, scope, cart, checkout, "manual")
	mustLibraryBinding(t, scope, cart, pay, "auto")
	settings := mustLibraryScreenshot(t, api, scope, "Settings", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, settings, profile, "manual")
	empty := mustLibraryScreenshot(t, api, scope, "Account empty", "2026-01-03T00:00:00Z")
	_, err := scope.Pool.Exec(t.Context(), `
        update project_visual_context_screenshots
        set figma_file_key='file', figma_node_id='1:2', figma_url='https://www.figma.com/design/file'
        where id=$1`, empty)
	require.NoError(t, err)
	// Pending uploads are not on the page.
	mustPendingVisualContextScreenshot(t, scope)

	all := listLibrary(t, api, scope, "")
	require.True(t, all.CanManage)
	require.Equal(t, 3, all.Total)
	require.Equal(t, []string{"Account empty", "Settings", "Cart"}, libraryNames(all))
	byID := map[string]editorCatVisualContextLibraryScreenshot{}
	for _, shot := range all.Screenshots {
		byID[shot.ID] = shot
	}
	require.Equal(t, 1, byID[cart].ManualBindingsCount)
	require.Equal(t, 1, byID[cart].AutoBindingsCount)
	require.Equal(t, "upload", byID[cart].Source)
	require.Equal(t, "figma", byID[empty].Source)
	require.NotNil(t, byID[cart].CreatedBy)
	require.Equal(t, "Ada Lovelace", *byID[cart].CreatedBy.Name)
	require.Equal(t, "https://objects.test/download/visual-context/"+cart+"/shot.png", byID[cart].ImageURL)
	require.Nil(t, byID[cart].ActiveMatchProcess)

	require.Equal(t, []string{"Account empty"}, libraryNames(listLibrary(t, api, scope, "?filter=unbound")))
	require.Equal(t, []string{"Cart"}, libraryNames(listLibrary(t, api, scope, "?filter=auto_matches")))
	require.Equal(t, []string{"Account empty"}, libraryNames(listLibrary(t, api, scope, "?source=figma")))
	require.Equal(t, []string{"Cart"}, libraryNames(listLibrary(t, api, scope, "?sourcePath=locales/a.json")))
	// Search covers the screenshot name, string keys and source text.
	require.Equal(t, []string{"Settings"}, libraryNames(listLibrary(t, api, scope, "?q=profile.title")))
	require.Equal(t, []string{"Cart"}, libraryNames(listLibrary(t, api, scope, "?q=pay%20NOW")))
	require.Equal(t, []string{"Account empty"}, libraryNames(listLibrary(t, api, scope, "?q=account")))
	require.Empty(t, listLibrary(t, api, scope, "?q=100%25").Screenshots)

	require.Equal(t, []string{"Account empty", "Cart", "Settings"}, libraryNames(listLibrary(t, api, scope, "?sort=name")))
	require.Equal(t, []string{"Cart", "Settings", "Account empty"}, libraryNames(listLibrary(t, api, scope, "?sort=oldest")))
	require.Equal(t, []string{"Cart", "Settings", "Account empty"}, libraryNames(listLibrary(t, api, scope, "?sort=most_strings")))
	require.Equal(t, []string{"Account empty", "Settings", "Cart"}, libraryNames(listLibrary(t, api, scope, "?sort=fewest_strings")))

	page := listLibrary(t, api, scope, "?limit=2&offset=2")
	require.Equal(t, 3, page.Total)
	require.Equal(t, []string{"Cart"}, libraryNames(page))
	past := listLibrary(t, api, scope, "?limit=2&offset=10")
	require.Equal(t, 3, past.Total)
	require.Empty(t, past.Screenshots)

	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_visual_context_match_processes (organization_id, project_id, screenshot_id, status)
        values ($1,$2,$3,'in_progress')`, scope.OrganizationID, scope.ProjectID, settings)
	require.NoError(t, err)
	matching := listLibrary(t, api, scope, "?q=Settings")
	require.Len(t, matching.Screenshots, 1)
	require.NotNil(t, matching.Screenshots[0].ActiveMatchProcess)
	require.Equal(t, "in_progress", matching.Screenshots[0].ActiveMatchProcess.Status)

	for _, query := range []string{"?sort=size", "?filter=mine", "?source=email", "?limit=101"} {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots"+query), "")
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
	}
}

func TestEditorCatVisualContextLibraryReadOnlyForMember(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	shot := mustLibraryScreenshot(t, api, scope, "Home", "2026-01-01T00:00:00Z")

	body := listLibrary(t, api, scope, "")
	require.False(t, body.CanManage)
	require.Len(t, body.Screenshots, 1)

	rename := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+shot), `{"name":"New"}`)
	require.Equal(t, http.StatusForbidden, rename.Code)
}

func TestEditorCatVisualContextLibraryRename(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	shot := mustLibraryScreenshot(t, api, scope, "Home", "2026-01-01T00:00:00Z")
	path := editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+shot)

	rec := editorCatRequestScope(api, scope, http.MethodPatch, path, `{"name":"  Home page  "}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var name string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select name from project_visual_context_screenshots where id=$1`, shot).Scan(&name))
	require.Equal(t, "Home page", name)

	require.Equal(t, http.StatusBadRequest, editorCatRequestScope(api, scope, http.MethodPatch, path, `{"name":"   "}`).Code)
	require.Equal(t, http.StatusBadRequest, editorCatRequestScope(api, scope, http.MethodPatch, path, `{}`).Code)
	missing := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+uuid.NewString()), `{"name":"x"}`)
	require.Equal(t, http.StatusNotFound, missing.Code)
}

func TestEditorCatVisualContextLibraryDownloadZip(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	first := mustLibraryScreenshot(t, api, scope, "Home", "2026-01-01T00:00:00Z")
	second := mustLibraryScreenshot(t, api, scope, "Home", "2026-01-02T00:00:00Z")
	third := mustLibraryScreenshot(t, api, scope, "a/b", "2026-01-03T00:00:00Z")
	path := editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/download")

	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"screenshotIds":["`+first+`","`+second+`","`+third+`","`+first+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "application/zip", rec.Header().Get("Content-Type"))
	require.Contains(t, rec.Header().Get("Content-Disposition"), "screenshots.zip")
	reader, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	require.NoError(t, err)
	names := make([]string, 0, len(reader.File))
	contents := map[string]string{}
	for _, file := range reader.File {
		names = append(names, file.Name)
		opened, err := file.Open()
		require.NoError(t, err)
		data, err := io.ReadAll(opened)
		require.NoError(t, err)
		require.NoError(t, opened.Close())
		contents[file.Name] = string(data)
	}
	sort.Strings(names)
	require.Equal(t, []string{"Home (2).png", "Home.png", "a_b.png"}, names)
	require.Equal(t, "png-bytes-a/b", contents["a_b.png"])

	missing := editorCatRequestScope(api, scope, http.MethodPost, path, `{"screenshotIds":["`+uuid.NewString()+`"]}`)
	require.Equal(t, http.StatusNotFound, missing.Code)
	require.Equal(t, http.StatusBadRequest, editorCatRequestScope(api, scope, http.MethodPost, path, `{"screenshotIds":[]}`).Code)
	tooMany := make([]string, visualContextZipMaxScreenshots+1)
	for i := range tooMany {
		tooMany[i] = `"` + uuid.NewString() + `"`
	}
	require.Equal(t, http.StatusBadRequest, editorCatRequestScope(api, scope, http.MethodPost, path, `{"screenshotIds":[`+strings.Join(tooMany, ",")+`]}`).Code)
}

func TestEditorCatVisualContextCreateRecordsSource(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	path := editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots")

	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"filename":"a.png","contentType":"image/png","byteSize":10,"source":"capture"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Screenshot struct {
			ID string `json:"id"`
		} `json:"screenshot"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	var source string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select source from project_visual_context_screenshots where id=$1`, created.Screenshot.ID).Scan(&source))
	require.Equal(t, "capture", source)

	plain := editorCatRequestScope(api, scope, http.MethodPost, path, `{"filename":"b.png","contentType":"image/png","byteSize":10}`)
	require.Equal(t, http.StatusCreated, plain.Code, plain.Body.String())
	require.NoError(t, json.Unmarshal(plain.Body.Bytes(), &created))
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select source from project_visual_context_screenshots where id=$1`, created.Screenshot.ID).Scan(&source))
	require.Equal(t, "upload", source)

	bad := editorCatRequestScope(api, scope, http.MethodPost, path, `{"filename":"c.png","contentType":"image/png","byteSize":10,"source":"figma"}`)
	require.Equal(t, http.StatusBadRequest, bad.Code)
}
