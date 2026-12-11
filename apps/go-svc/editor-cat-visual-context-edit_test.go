package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
)

type visualContextDetailResponse struct {
	Screenshot         editorCatVisualContextDetailScreenshot `json:"screenshot"`
	Bindings           []editorCatVisualContextDetailBinding  `json:"bindings"`
	ActiveMatchProcess *editorCatVisualContextLibraryProcess  `json:"activeMatchProcess"`
	CanManage          bool                                   `json:"canManage"`
}

func loadVisualContextDetail(t *testing.T, api *editorCatAPI, scope *testenv.Scope, screenshotID string) visualContextDetailResponse {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/visual-context/screenshots/"+screenshotID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextDetailResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func bindingByKey(t *testing.T, body visualContextDetailResponse, keyID string) editorCatVisualContextDetailBinding {
	t.Helper()
	for _, binding := range body.Bindings {
		if binding.ExternalStringID == keyID {
			return binding
		}
	}
	t.Fatalf("no binding for key %s", keyID)
	return editorCatVisualContextDetailBinding{}
}

func TestEditorCatVisualContextDetailUpdateAndAccept(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	manualKey := mustEditorCatKey(t, scope, fileID, "cart.title", "Cart")
	autoKey := mustEditorCatKey(t, scope, fileID, "cart.total", "Total")
	screenshotID := mustLibraryScreenshot(t, api, scope, "Checkout", "2026-12-01T00:00:00Z")
	mustLibraryBinding(t, scope, screenshotID, manualKey, "manual")
	mustLibraryBinding(t, scope, screenshotID, autoKey, "auto")
	_, err := scope.Pool.Exec(t.Context(), `
        update project_visual_context_bindings
        set marker_left=1, marker_top=2, marker_width=3, marker_height=4, missing_from_image=true
        where screenshot_id=$1 and translation_key_id=$2`, screenshotID, autoKey)
	require.NoError(t, err)

	detail := loadVisualContextDetail(t, api, scope, screenshotID)
	require.True(t, detail.CanManage)
	require.Equal(t, "Checkout", *detail.Screenshot.Name)
	require.Contains(t, detail.Screenshot.ImageURL, "https://objects.test/download/")
	require.Len(t, detail.Bindings, 2)
	auto := bindingByKey(t, detail, autoKey)
	require.Equal(t, "auto", auto.Source)
	require.Equal(t, "cart.total", auto.Key)
	require.Equal(t, "Total", auto.SourceText)
	require.Equal(t, "locales/en.json", *auto.SourcePath)
	require.True(t, auto.MissingFromImage)
	require.InDelta(t, 3, auto.Marker.Width, 0.0001)
	manual := bindingByKey(t, detail, manualKey)
	require.Nil(t, manual.Marker)

	bindingsPath := "/files/detail/cat/visual-context/screenshots/" + screenshotID + "/bindings/"
	invalid := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, bindingsPath+auto.ID), `{"marker":{"left":90,"top":0,"width":20,"height":5}}`)
	require.Equal(t, http.StatusBadRequest, invalid.Code, invalid.Body.String())
	missingMarker := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, bindingsPath+auto.ID), `{}`)
	require.Equal(t, http.StatusBadRequest, missingMarker.Code, missingMarker.Body.String())

	moved := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, bindingsPath+auto.ID), `{"marker":{"left":10,"top":20,"width":30,"height":5}}`)
	require.Equal(t, http.StatusOK, moved.Code, moved.Body.String())
	detail = loadVisualContextDetail(t, api, scope, screenshotID)
	auto = bindingByKey(t, detail, autoKey)
	require.Equal(t, "manual", auto.Source)
	require.False(t, auto.MissingFromImage)
	require.InDelta(t, 10, auto.Marker.Left, 0.0001)

	_, err = scope.Pool.Exec(t.Context(), `update project_visual_context_bindings set source='auto' where id=$1`, auto.ID)
	require.NoError(t, err)
	accept := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, bindingsPath+auto.ID+"/accept"), "")
	require.Equal(t, http.StatusOK, accept.Code, accept.Body.String())
	require.Equal(t, "manual", bindingByKey(t, loadVisualContextDetail(t, api, scope, screenshotID), autoKey).Source)

	unknown := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, bindingsPath+"00000000-0000-4000-8000-000000000000/accept"), "")
	require.Equal(t, http.StatusNotFound, unknown.Code, unknown.Body.String())
}

func TestEditorCatVisualContextEditForbiddenForMember(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, fileID, "cart.title", "Cart")
	screenshotID := mustLibraryScreenshot(t, api, scope, "Checkout", "2026-12-01T00:00:00Z")
	mustLibraryBinding(t, scope, screenshotID, keyID, "auto")
	detail := loadVisualContextDetail(t, api, scope, screenshotID)
	require.False(t, detail.CanManage)
	bindingID := detail.Bindings[0].ID
	base := "/files/detail/cat/visual-context/screenshots/" + screenshotID
	accept := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, base+"/bindings/"+bindingID+"/accept"), "")
	require.Equal(t, http.StatusForbidden, accept.Code)
	move := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, base+"/bindings/"+bindingID), `{"marker":{"left":1,"top":1,"width":1,"height":1}}`)
	require.Equal(t, http.StatusForbidden, move.Code)
	replace := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, base+"/replacement"), `{"filename":"new.png","contentType":"image/png","byteSize":10}`)
	require.Equal(t, http.StatusForbidden, replace.Code)
}

func TestEditorCatVisualContextReplaceKeepsBindingsAndQueuesRelocation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	publisher := &stubVisualContextMatchPublisher{}
	api.matchPublisher = publisher
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	manualKey := mustEditorCatKey(t, scope, fileID, "cart.title", "Cart")
	autoKey := mustEditorCatKey(t, scope, fileID, "cart.total", "Total")
	screenshotID := mustLibraryScreenshot(t, api, scope, "Checkout", "2026-12-01T00:00:00Z")
	mustLibraryBinding(t, scope, screenshotID, manualKey, "manual")
	mustLibraryBinding(t, scope, screenshotID, autoKey, "auto")
	oldKey := "visual-context/" + screenshotID + "/shot.png"
	base := "/files/detail/cat/visual-context/screenshots/" + screenshotID + "/replacement"

	create := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, base), `{"filename":"Checkout v2.png","contentType":"image/png","byteSize":128,"width":4,"height":3}`)
	require.Equal(t, http.StatusCreated, create.Code, create.Body.String())
	var created struct {
		Replacement struct {
			ID       string `json:"id"`
			Filename string `json:"filename"`
		} `json:"replacement"`
		Upload struct {
			URL string `json:"url"`
		} `json:"upload"`
	}
	require.NoError(t, json.Unmarshal(create.Body.Bytes(), &created))
	require.Equal(t, "Checkout_v2.png", created.Replacement.Filename)
	finalizePath := editorCatPathFor(scope, base+"/"+created.Replacement.ID+"/finalize")
	finalizeBody := `{"filename":"Checkout_v2.png","width":4,"height":3}`

	notUploaded := editorCatRequestScope(api, scope, http.MethodPost, finalizePath, finalizeBody)
	require.Equal(t, http.StatusConflict, notUploaded.Code, notUploaded.Body.String())

	newKey := strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/")
	payload := mustVisualContextPNG(t, 4, 3)
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: newKey, Body: bytes.NewReader(payload), Size: int64(len(payload)), ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)

	finalize := editorCatRequestScope(api, scope, http.MethodPost, finalizePath, finalizeBody)
	require.Equal(t, http.StatusOK, finalize.Code, finalize.Body.String())
	var finalized struct {
		Screenshot struct {
			ImageURL string `json:"imageUrl"`
		} `json:"screenshot"`
		Process *editorCatVisualContextMatchProcess `json:"process"`
	}
	require.NoError(t, json.Unmarshal(finalize.Body.Bytes(), &finalized))
	require.Equal(t, "https://objects.test/download/"+newKey, finalized.Screenshot.ImageURL)
	require.NotNil(t, finalized.Process)
	require.Len(t, publisher.messages, 1)
	require.Equal(t, finalized.Process.ID, publisher.messages[0].ProcessID)

	var relocate bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select relocate_bindings from project_visual_context_match_processes where id=$1`, finalized.Process.ID).Scan(&relocate))
	require.True(t, relocate)

	detail := loadVisualContextDetail(t, api, scope, screenshotID)
	require.Len(t, detail.Bindings, 2)
	require.Equal(t, "Checkout_v2.png", detail.Screenshot.Filename)
	require.Equal(t, 4, *detail.Screenshot.Width)
	require.NotNil(t, detail.ActiveMatchProcess)

	store, err := api.objects.Resolve("r2-primary")
	require.NoError(t, err)
	_, err = store.Stat(t.Context(), oldKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	var storedFiles int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from stored_files s join project_visual_context_screenshots v on v.stored_file_id=s.id where v.id=$1 and s.storage_key=$2`, screenshotID, newKey).Scan(&storedFiles))
	require.Equal(t, 1, storedFiles)

	again := editorCatRequestScope(api, scope, http.MethodPost, finalizePath, finalizeBody)
	require.Equal(t, http.StatusConflict, again.Code, again.Body.String())

	// A concurrent retry that loses the swap must not delete the image the winner committed.
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, finalizePath, nil)
	actor := editorCatActor{userID: scope.UserID, organizationID: scope.OrganizationID}
	project := editorCatProject{ID: scope.ProjectID}
	changed := editorCatFailure(409, "visual_context_screenshot_changed", "changed")
	err = api.discardVisualContextReplacement(request, actor, project, screenshotID, "r2-primary", newKey, changed)
	var failure *editorCatError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, "visual_context_replacement_already_applied", failure.code)
	_, err = store.Stat(t.Context(), newKey)
	require.NoError(t, err, "the screenshot's image must survive")

	// An upload the screenshot does not point at is still dropped.
	orphanKey := newKey + "-orphan"
	_, _, err = api.objects.Put(t.Context(), objectstore.PutInput{
		Key: orphanKey, Body: bytes.NewReader(payload), Size: int64(len(payload)), ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)
	err = api.discardVisualContextReplacement(request, actor, project, screenshotID, "r2-primary", orphanKey, changed)
	require.ErrorIs(t, err, changed)
	_, err = store.Stat(t.Context(), orphanKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

func TestEditorCatVisualContextReplaceRejectsInvalidImage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	screenshotID := mustLibraryScreenshot(t, api, scope, "Checkout", "2026-12-01T00:00:00Z")
	base := "/files/detail/cat/visual-context/screenshots/" + screenshotID + "/replacement"
	create := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, base), `{"filename":"new.png","contentType":"image/png","byteSize":10}`)
	require.Equal(t, http.StatusCreated, create.Code, create.Body.String())
	var created struct {
		Replacement struct {
			ID string `json:"id"`
		} `json:"replacement"`
		Upload struct {
			URL string `json:"url"`
		} `json:"upload"`
	}
	require.NoError(t, json.Unmarshal(create.Body.Bytes(), &created))
	newKey := strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/")
	payload := []byte("not an image")
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: newKey, Body: bytes.NewReader(payload), Size: int64(len(payload)), ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)
	finalize := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, base+"/"+created.Replacement.ID+"/finalize"), `{"filename":"new.png"}`)
	require.Equal(t, http.StatusUnsupportedMediaType, finalize.Code, finalize.Body.String())

	store, err := api.objects.Resolve("r2-primary")
	require.NoError(t, err)
	_, err = store.Stat(t.Context(), newKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	_, err = store.Stat(t.Context(), "visual-context/"+screenshotID+"/shot.png")
	require.NoError(t, err)
}
