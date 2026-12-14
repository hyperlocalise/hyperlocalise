package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func mustVisualContextBranch(t *testing.T, scope *testenv.Scope, name string) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_branches (organization_id, project_id, name)
        values ($1, $2, $3) returning id::text`, scope.OrganizationID, scope.ProjectID, name).Scan(&id))
	return id
}

func TestEditorCatVisualContextBranchScreenshots(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	mainFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mainKey := mustEditorCatKey(t, scope, mainFile, "home.title", "Welcome")
	branchID := mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFile, "feature", "home.title", "Welcome back")

	mainShot := mustLibraryScreenshot(t, api, scope, "Main home", "2026-01-02T00:00:00Z")
	mustLibraryBinding(t, scope, mainShot, mainKey, "manual")
	branchShot := mustLibraryScreenshot(t, api, scope, "Branch home", "2026-01-01T00:00:00Z")
	_, err := scope.Pool.Exec(t.Context(), `update project_visual_context_screenshots set branch_id=$2 where id=$1`, branchShot, branchID)
	require.NoError(t, err)
	mustLibraryBinding(t, scope, branchShot, branchKey, "manual")

	// Main sees exactly what it saw before branches had screenshots.
	require.Equal(t, []string{"Main home"}, libraryNames(listLibrary(t, api, scope, "")))
	require.Equal(t, []string{"Main home"}, libraryNames(listLibrary(t, api, scope, "?branch=main")))
	// A branch lists its own first, then main's, even when main's is newer.
	onBranch := listLibrary(t, api, scope, "?branch=feature")
	require.Equal(t, []string{"Branch home", "Main home"}, libraryNames(onBranch))
	require.Equal(t, 2, onBranch.Total)
	require.NotNil(t, onBranch.Screenshots[0].BranchName)
	require.Equal(t, "feature", *onBranch.Screenshots[0].BranchName)
	require.Nil(t, onBranch.Screenshots[1].BranchName)
	require.Equal(t, []string{"Branch home", "Main home"},
		libraryNames(listLibrary(t, api, scope, "?branch=feature&sourcePath=locales/en.json")))

	missing := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots?branch=nope"), "")
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())

	lookup := func(keyID string) []string {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/visual-context"),
			`{"sourcePath":"locales/en.json","externalStringId":"`+keyID+`"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			VisualContext struct {
				Screenshots []editorCatVisualContextScreenshot `json:"screenshots"`
			} `json:"visualContext"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		ids := []string{}
		for _, shot := range body.VisualContext.Screenshots {
			ids = append(ids, shot.ID)
		}
		return ids
	}
	// A branch string shows its branch's screenshot, then main's screenshot of the same string.
	require.Equal(t, []string{branchShot, mainShot}, lookup(branchKey))
	require.Equal(t, []string{mainShot}, lookup(mainKey))

	// A branch screenshot stays on its branch's strings.
	bind := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+branchShot+"/bindings"),
		`{"sourcePath":"locales/en.json","externalStringId":"`+mainKey+`"}`)
	require.Equal(t, http.StatusBadRequest, bind.Code, bind.Body.String())
	require.Contains(t, bind.Body.String(), "visual_context_branch_mismatch")
	bindMain := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+mainShot+"/bindings"),
		`{"sourcePath":"locales/en.json","externalStringId":"`+branchKey+`"}`)
	require.Equal(t, http.StatusOK, bindMain.Code, bindMain.Body.String())
}

func TestEditorCatVisualContextUploadStoresBranch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	branchID := mustVisualContextBranch(t, scope, "feature")
	upload := func(query string) string {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots"+query),
			`{"filename":"shot.png","contentType":"image/png","byteSize":10}`)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		var body struct {
			Screenshot struct {
				ID string `json:"id"`
			} `json:"screenshot"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		var stored *string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select branch_id::text from project_visual_context_screenshots where id=$1`, body.Screenshot.ID).Scan(&stored))
		if stored == nil {
			return ""
		}
		return *stored
	}
	require.Equal(t, "", upload(""))
	require.Equal(t, "", upload("?branch=main"))
	require.Equal(t, branchID, upload("?branch=feature"))
}
