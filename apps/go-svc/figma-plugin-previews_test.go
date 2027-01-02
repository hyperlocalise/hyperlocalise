package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

const figmaTestFixtureDir = "../../internal/previewbundle/testdata/fixtures/valid/figma-product-card"

// figmaTestBundleFiles is the bundle the plugin writes for its product card fixture.
func figmaTestBundleFiles(t *testing.T) map[string]string {
	t.Helper()
	files := map[string]string{}
	require.NoError(t, filepath.WalkDir(figmaTestFixtureDir, func(path string, entry os.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		name, err := filepath.Rel(figmaTestFixtureDir, path)
		files[filepath.ToSlash(name)] = string(content)
		return err
	}))
	require.Contains(t, files, "manifest.json")
	return files
}

// figmaTestBundle zips the fixture after edit changed it.
func figmaTestBundle(t *testing.T, edit func(files map[string]string)) string {
	t.Helper()
	files := figmaTestBundleFiles(t)
	if edit != nil {
		edit(files)
	}
	return string(visualContextTestZip(t, files))
}

func figmaTestReplace(t *testing.T, files map[string]string, name, old, replacement string) {
	t.Helper()
	require.Contains(t, files[name], old)
	files[name] = strings.Replace(files[name], old, replacement, 1)
}

func figmaTestPreview(t *testing.T, rec *httptest.ResponseRecorder, status int) visualcapture.Preview {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	var body struct {
		Preview visualcapture.Preview `json:"preview"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotEmpty(t, body.Preview.CaptureID)
	require.NotEmpty(t, body.Preview.RevisionID)
	return body.Preview
}

func countFigmaTestRevisions(t *testing.T, scope *testenv.Scope) (captures, revisions int) {
	t.Helper()
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select (select count(*) from project_visual_context_captures where project_id=$1),
               (select count(*) from project_visual_context_asset_revisions where project_id=$1)`, scope.ProjectID,
	).Scan(&captures, &revisions))
	return captures, revisions
}

func TestFigmaPreviewUploadAndReexport(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	_, token := mustFigmaConnection(t, scope)
	headers := map[string]string{figmaConnectionTokenHeader: token}
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	titleID := mustEditorCatKey(t, scope, file, "product.title", "Title")
	mustEditorCatKey(t, scope, file, "cart.add", "Add to cart")

	bundle := figmaTestBundle(t, nil)
	first := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, bundle), http.StatusCreated)
	// product.price is not in the project.
	require.Len(t, first.Unresolved, 1)
	require.Equal(t, "product.price", first.Unresolved[0].Key)
	require.Equal(t, visualcapture.KeyNotFound, first.Unresolved[0].Reason)

	var source, instance, createdBy, revisionBy string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select c.source, c.source_instance, c.created_by_user_id::text, v.created_by_user_id::text
        from project_visual_context_captures c join project_visual_context_asset_revisions v on v.capture_id = c.id
        where v.id = $1`, first.RevisionID).Scan(&source, &instance, &createdBy, &revisionBy))
	require.Equal(t, []string{"figma", "figma", scope.UserID, scope.UserID}, []string{source, instance, createdBy, revisionBy})

	// The editor shows the frame, with the reference image as its thumbnail.
	_, assets := lookupVisualContextTestAssets(t, api, scope, titleID)
	require.Len(t, assets, 1)
	require.Equal(t, first.RevisionID, assets[0].RevisionID)
	require.Equal(t, "Product card", *assets[0].Title)
	code, _ := loadVisualContextTestPreview(t, api, scope, first.RevisionID)
	require.Equal(t, http.StatusOK, code)
	var thumbnail *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select thumbnail_object_key from project_visual_context_asset_revisions where id=$1`, first.RevisionID).Scan(&thumbnail))
	require.NotNil(t, thumbnail)

	// The same bytes store nothing: the deleted upload stays deleted.
	uploadKey, _ := visualContextTestObjectKeys(t, scope, first.RevisionID)
	store, err := api.objects.Resolve(api.objects.DefaultLocationID())
	require.NoError(t, err)
	require.NoError(t, store.Delete(t.Context(), uploadKey))
	again := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, bundle), http.StatusOK)
	require.Equal(t, first, again)
	_, stored := readVisualContextTestObject(t, api, uploadKey)
	require.False(t, stored)

	// A changed frame is a new revision of the same capture.
	changed := figmaTestBundle(t, func(files map[string]string) {
		figmaTestReplace(t, files, "index.html", "</body>", `<script>alert(1)</script></body>`)
	})
	second := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, changed), http.StatusCreated)
	require.Equal(t, first.CaptureID, second.CaptureID)
	require.NotEqual(t, first.RevisionID, second.RevisionID)
	require.Len(t, second.Warnings, 1)
	require.Equal(t, previewbundle.CodeActiveContentRemoved, second.Warnings[0].Code)
	// Sending it again, as after a lost answer, still names what was removed.
	resent := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, changed), http.StatusOK)
	require.Equal(t, second, resent)
	captures, revisions := countFigmaTestRevisions(t, scope)
	require.Equal(t, []int{1, 2}, []int{captures, revisions})
}

func TestFigmaPreviewUpdatesCaptureUploadedByHand(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	_, token := mustFigmaConnection(t, scope)
	headers := map[string]string{figmaConnectionTokenHeader: token}
	first := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, figmaTestBundle(t, nil)), http.StatusCreated)
	_, err := scope.Pool.Exec(t.Context(), `update project_visual_context_captures set source_instance='manual' where id=$1`, first.CaptureID)
	require.NoError(t, err)

	changed := figmaTestBundle(t, func(files map[string]string) {
		figmaTestReplace(t, files, "index.html", "</body>", `<p>v2</p></body>`)
	})
	second := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, changed), http.StatusCreated)
	require.Equal(t, first.CaptureID, second.CaptureID)
	captures, _ := countFigmaTestRevisions(t, scope)
	require.Equal(t, 1, captures)

	// The same frame on a version branch is its own capture.
	mustVisualContextBranch(t, scope, "redesign")
	branched := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "?branch=redesign", headers, changed), http.StatusCreated)
	require.NotEqual(t, first.CaptureID, branched.CaptureID)
}

func TestFigmaPreviewRefusesInvalidBundles(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	_, token := mustFigmaConnection(t, scope)
	headers := map[string]string{figmaConnectionTokenHeader: token}
	previous := figmaTestPreview(t, figmaTestRequest(api, scope.ProjectID, "", headers, figmaTestBundle(t, nil)), http.StatusCreated)
	refused := func(t *testing.T, bundle, code string) {
		t.Helper()
		rec := figmaTestRequest(api, scope.ProjectID, "", headers, bundle)
		requireFigmaTestError(t, rec, http.StatusUnprocessableEntity, "visual_context_bundle_invalid")
		var body visualContextTestInvalid
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Contains(t, body.codes(), code)
	}

	broken := figmaTestBundle(t, func(files map[string]string) { files["payload.js"] = "alert(1)" })
	refused(t, broken, previewbundle.CodeFileTypeUnsupported)
	var pendingID string
	var problems string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select id::text, validation_problems::text from project_visual_context_asset_revisions
        where capture_id=$1 and status='upload_pending'`, previous.CaptureID).Scan(&pendingID, &problems))
	require.Contains(t, problems, previewbundle.CodeFileTypeUnsupported)
	uploadKey, _ := visualContextTestObjectKeys(t, scope, pendingID)
	_, stored := readVisualContextTestObject(t, api, uploadKey)
	require.False(t, stored)
	code, _ := loadVisualContextTestPreview(t, api, scope, previous.RevisionID)
	require.Equal(t, http.StatusOK, code)
	// Sending it again is refused again, not reported as done.
	refused(t, broken, previewbundle.CodeFileTypeUnsupported)

	// Without a usable Figma manifest nothing is registered.
	_, before := countFigmaTestRevisions(t, scope)
	refused(t, "not a zip", previewbundle.CodeArchiveInvalid)
	refused(t, figmaTestBundle(t, func(files map[string]string) { delete(files, "manifest.json") }), previewbundle.CodeManifestMissing)
	refused(t, figmaTestBundle(t, func(files map[string]string) {
		figmaTestReplace(t, files, "manifest.json", `"type": "figma"`, `"type": "storybook"`)
	}), previewbundle.CodeManifestInvalid)
	_, after := countFigmaTestRevisions(t, scope)
	require.Equal(t, before, after)
}

func TestFigmaPreviewProjectChecks(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	_, token := mustFigmaConnection(t, scope)
	headers := map[string]string{figmaConnectionTokenHeader: token}
	bundle := figmaTestBundle(t, nil)

	requireFigmaTestError(t, figmaTestRequest(api, "proj_missing", "", headers, bundle), http.StatusNotFound, "project_not_found")
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "?branch=gone", headers, bundle), http.StatusNotFound, "branch_not_found")
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "", map[string]string{
		figmaConnectionTokenHeader: token, "Content-Type": "text/plain",
	}, bundle), http.StatusUnsupportedMediaType, "visual_context_asset_unsupported_type")
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "", headers, strings.Repeat("x", visualcapture.MaxHTMLBytes+1)),
		http.StatusRequestEntityTooLarge, "visual_context_upload_too_large")

	branchID := mustVisualContextBranch(t, scope, "release")
	_, err := scope.Pool.Exec(t.Context(), `update project_branches set is_protected=true where id=$1`, branchID)
	require.NoError(t, err)
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "?branch=release", headers, bundle), http.StatusConflict, "protected_branch")

	_, err = scope.Pool.Exec(t.Context(), `update projects set source='external_tms' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "", headers, bundle), http.StatusNotImplemented, "provider_cat_deferred")

	captures, _ := countFigmaTestRevisions(t, scope)
	require.Zero(t, captures)
}

func TestFigmaPreviewNeedsEditAccess(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	_, token := mustFigmaConnection(t, scope)
	requireFigmaTestError(t, figmaTestRequest(api, scope.ProjectID, "", map[string]string{figmaConnectionTokenHeader: token}, figmaTestBundle(t, nil)),
		http.StatusForbidden, "project_edit_forbidden")
}
