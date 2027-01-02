package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

type visualContextTestCaptureList struct {
	Captures  []editorCatVisualContextLibraryCapture `json:"captures"`
	Truncated bool                                   `json:"truncated"`
	CanManage bool                                   `json:"canManage"`
}

type visualContextTestBindings struct {
	Revision struct {
		ID         string `json:"id"`
		CaptureID  string `json:"captureId"`
		BranchName string `json:"branchName"`
	} `json:"revision"`
	Nodes     []editorCatVisualContextNodeBinding `json:"nodes"`
	CanManage bool                                `json:"canManage"`
}

func (b visualContextTestBindings) node(t *testing.T, id string) editorCatVisualContextNodeBinding {
	t.Helper()
	for _, node := range b.Nodes {
		if node.NodeID == id {
			return node
		}
	}
	t.Fatalf("node %q not listed", id)
	return editorCatVisualContextNodeBinding{}
}

func listVisualContextTestCaptures(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) visualContextTestCaptureList {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextTestCaptureList
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body
}

func loadVisualContextTestBindings(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID string) (int, visualContextTestBindings) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+revisionID+"/bindings"), "")
	var body visualContextTestBindings
	if rec.Code == http.StatusOK {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	}
	return rec.Code, body
}

func bindVisualContextTestNode(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID, body string) (int, visualContextTestBindings) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPut,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+revisionID+"/bindings"), body)
	var parsed visualContextTestBindings
	if rec.Code == http.StatusOK {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &parsed), rec.Body.String())
	}
	return rec.Code, parsed
}

func TestEditorCatVisualContextCaptureListShowsLatestRevision(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	mustEditorCatKey(t, scope, file, "title", "Pricing")

	// An image-only project lists no captures, and its screenshots are unaffected.
	empty := listVisualContextTestCaptures(t, api, scope, "")
	require.Empty(t, empty.Captures)
	require.True(t, empty.CanManage)

	capture := visualContextTestCapture{
		screenID: "pricing--default", title: "Pricing", content: "v1",
		occurrences: `{"key":"cta","nodeId":"a"},{"key":"cta","nodeId":"b"},{"key":"title","nodeId":"c"}`,
		screenshot:  mustVisualContextPNG(t, 32, 20),
	}
	revision := readyVisualContextTestRevision(t, api, scope, capture)
	list := listVisualContextTestCaptures(t, api, scope, "")
	require.Len(t, list.Captures, 1)
	got := list.Captures[0]
	require.Equal(t, revision.Capture.ID, got.ID)
	require.Equal(t, "storybook", got.Source)
	require.Equal(t, editorCatVisualContextViewport{Width: 1280, Height: 800}, got.Viewport)
	require.Nil(t, got.BranchName)
	require.False(t, got.Inherited)
	require.Nil(t, got.Failure)
	require.NotNil(t, got.Latest)
	require.Equal(t, revision.Revision.ID, got.Latest.ID)
	require.Equal(t, visualContextMediaHTML, got.Latest.MediaType)
	require.Equal(t, 2, got.Latest.MappedKeyCount)
	require.Equal(t, 3, got.Latest.OccurrenceCount)
	require.Equal(t, 3, got.Latest.NodeCount)
	require.Zero(t, got.Latest.UnresolvedCount)
	// The bundle's own screenshot is copied out of the archive as the thumbnail.
	require.NotNil(t, got.Latest.ThumbnailURL)
	var thumbnailKey string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select thumbnail_object_key from project_visual_context_asset_revisions where id=$1`, revision.Revision.ID,
	).Scan(&thumbnailKey))
	require.Contains(t, *got.Latest.ThumbnailURL, thumbnailKey)
	stored, ok := readVisualContextTestObject(t, api, thumbnailKey)
	require.True(t, ok)
	require.Equal(t, capture.screenshot, stored)

	// A refused upload is listed beside the revision that still works.
	broken := capture
	broken.content = "v2"
	broken.bundle = []byte("not a zip")
	_, refused := registerVisualContextTestRevision(t, api, scope, broken)
	finalize := finalizeVisualContextTestRevision(t, api, scope, refused.Revision.ID, broken.bundle)
	require.Equal(t, http.StatusUnprocessableEntity, finalize.Code)
	got = listVisualContextTestCaptures(t, api, scope, "").Captures[0]
	require.Equal(t, revision.Revision.ID, got.Latest.ID)
	require.NotNil(t, got.Failure)
	require.Equal(t, refused.Revision.ID, got.Failure.RevisionID)
	require.Equal(t, previewbundle.CodeArchiveInvalid, got.Failure.Problems[0].Code)

	// A fixed upload clears the failure.
	fixed := capture
	fixed.content = "v3"
	third := readyVisualContextTestRevision(t, api, scope, fixed)
	got = listVisualContextTestCaptures(t, api, scope, "").Captures[0]
	require.Equal(t, third.Revision.ID, got.Latest.ID)
	require.Nil(t, got.Failure)

	// Deleting the capture removes the thumbnail with the rest.
	del := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID), "")
	require.Equal(t, http.StatusNoContent, del.Code)
	_, ok = readVisualContextTestObject(t, api, thumbnailKey)
	require.False(t, ok)
	require.Empty(t, listVisualContextTestCaptures(t, api, scope, "").Captures)
}

func TestEditorCatVisualContextReuploadedViewportKeepsSiblings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")

	desktop := visualContextTestCapture{screenID: "button--primary", title: "Button", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	mobile := desktop
	mobile.width = 375
	dark := desktop
	dark.variant = "dark"
	desktopRevision := readyVisualContextTestRevision(t, api, scope, desktop)
	mobileRevision := readyVisualContextTestRevision(t, api, scope, mobile)
	darkRevision := readyVisualContextTestRevision(t, api, scope, dark)
	require.Len(t, listVisualContextTestCaptures(t, api, scope, "").Captures, 3)

	changed := mobile
	changed.content = "v2"
	next := readyVisualContextTestRevision(t, api, scope, changed)
	require.Equal(t, mobileRevision.Capture.ID, next.Capture.ID)

	captures := listVisualContextTestCaptures(t, api, scope, "").Captures
	require.Len(t, captures, 3)
	latest := map[string]string{}
	for _, capture := range captures {
		latest[capture.ID] = capture.Latest.ID
	}
	require.Equal(t, desktopRevision.Revision.ID, latest[desktopRevision.Capture.ID])
	require.Equal(t, darkRevision.Revision.ID, latest[darkRevision.Capture.ID])
	require.Equal(t, next.Revision.ID, latest[mobileRevision.Capture.ID])

	// Uploading the same bundle again does not add a revision or a capture.
	again := readyVisualContextTestRevision(t, api, scope, changed)
	require.Equal(t, next.Revision.ID, again.Revision.ID)
	require.Len(t, listVisualContextTestCaptures(t, api, scope, "").Captures, 3)
	require.Len(t, listVisualContextTestCaptures(t, api, scope, "?q=button").Captures, 3)
	require.Empty(t, listVisualContextTestCaptures(t, api, scope, "?source=upload").Captures)
}

func TestEditorCatVisualContextManualUploadWithoutWebsite(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")

	manual := visualContextTestCapture{
		screenID: "checkout", content: "hand-written", source: "upload", sourceInstance: "manual",
		occurrences: `{"key":"cta","nodeId":"a"}`,
	}
	revision := readyVisualContextTestRevision(t, api, scope, manual)
	captures := listVisualContextTestCaptures(t, api, scope, "?source=upload").Captures
	require.Len(t, captures, 1)
	require.Equal(t, revision.Capture.ID, captures[0].ID)
	require.Equal(t, "manual", captures[0].SourceInstance)
	// No fallback screenshot and none in the bundle: no thumbnail.
	require.Nil(t, captures[0].Latest.ThumbnailURL)
	require.Equal(t, 1, captures[0].Latest.MappedKeyCount)
}

func TestEditorCatVisualContextResolveUnboundNodes(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	web := mustEditorCatSourceFile(t, scope, "locales/web.json")
	app := mustEditorCatSourceFile(t, scope, "locales/app.json")
	mustEditorCatKey(t, scope, web, "cta", "Buy now")
	webSave := mustEditorCatKey(t, scope, web, "save", "Save")
	mustEditorCatKey(t, scope, app, "save", "Save changes")

	capture := visualContextTestCapture{
		screenID: "form--default", content: "v1",
		occurrences: `{"key":"cta","nodeId":"a"},{"key":"save","nodeId":"b"},{"key":"missing","nodeId":"c"}`,
	}
	revision := readyVisualContextTestRevision(t, api, scope, capture)
	require.Len(t, revision.Unresolved, 2)

	list := listVisualContextTestCaptures(t, api, scope, "")
	require.Equal(t, 3, list.Captures[0].Latest.NodeCount)
	require.Equal(t, 2, list.Captures[0].Latest.UnresolvedCount)

	code, bindings := loadVisualContextTestBindings(t, api, scope, revision.Revision.ID)
	require.Equal(t, http.StatusOK, code)
	require.True(t, bindings.CanManage)
	require.Equal(t, "main", bindings.Revision.BranchName)
	// Nodes that need a person come first.
	require.NotEqual(t, visualContextNodeBound, bindings.Nodes[0].Status)
	require.Equal(t, visualContextNodeBound, bindings.node(t, "a").Status)
	require.Equal(t, "cta", bindings.node(t, "a").Binding.Key)
	ambiguous := bindings.node(t, "b")
	require.Equal(t, visualContextNodeAmbig, ambiguous.Status)
	require.Len(t, ambiguous.Strings, 2)
	require.Equal(t, visualContextNodeNotFound, bindings.node(t, "c").Status)
	require.Empty(t, bindings.node(t, "c").Strings)

	// A person picks one of the strings.
	code, bindings = bindVisualContextTestNode(t, api, scope, revision.Revision.ID,
		`{"nodeId":"b","translationKeyId":"`+webSave+`"}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, visualContextNodeBound, bindings.node(t, "b").Status)
	require.Equal(t, webSave, bindings.node(t, "b").Binding.TranslationKeyID)
	require.Equal(t, 1, listVisualContextTestCaptures(t, api, scope, "").Captures[0].Latest.UnresolvedCount)
	var boundNode string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select node_id from project_visual_context_occurrences where revision_id=$1 and translation_key_id=$2`,
		revision.Revision.ID, webSave).Scan(&boundNode))
	require.Equal(t, "b", boundNode)

	// Registering the identical bundle again returns the stored revision, and the node
	// the person bound is no longer reported as unresolved.
	code, again := registerVisualContextTestRevision(t, api, scope, capture)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, revision.Revision.ID, again.Revision.ID)
	require.Len(t, again.Unresolved, 1)
	require.Equal(t, "missing", again.Unresolved[0].Key)

	// Unknown nodes and strings are refused.
	code, _ = bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"zz","translationKeyId":"`+webSave+`"}`)
	require.Equal(t, http.StatusNotFound, code)
	code, _ = bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"c","translationKeyId":"00000000-0000-0000-0000-000000000000"}`)
	require.Equal(t, http.StatusNotFound, code)

	// CI uploads a new revision: the choice carries over while the node shows the same key.
	next := capture
	next.content = "v2"
	second := readyVisualContextTestRevision(t, api, scope, next)
	require.Len(t, second.Unresolved, 1)
	require.Equal(t, "missing", second.Unresolved[0].Key)
	_, bindings = loadVisualContextTestBindings(t, api, scope, second.Revision.ID)
	require.Equal(t, webSave, bindings.node(t, "b").Binding.TranslationKeyID)

	// Removing a binding makes the node unresolved again.
	code, bindings = bindVisualContextTestNode(t, api, scope, second.Revision.ID, `{"nodeId":"b","translationKeyId":null}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, visualContextNodeAmbig, bindings.node(t, "b").Status)
}

func TestEditorCatVisualContextCaptureBindingPermissions(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, file, "cta", "Buy now")
	revision := readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{
		screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`,
	})

	api.membership = scope.Membership("member")
	scope.MustTeam(t, "default", "Default", "member")
	list := listVisualContextTestCaptures(t, api, scope, "")
	require.Len(t, list.Captures, 1)
	require.False(t, list.CanManage)
	code, bindings := loadVisualContextTestBindings(t, api, scope, revision.Revision.ID)
	require.Equal(t, http.StatusOK, code)
	require.False(t, bindings.CanManage)
	code, _ = bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"a","translationKeyId":null}`)
	require.Equal(t, http.StatusForbidden, code)
	code, _ = bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"a","translationKeyId":"`+keyID+`"}`)
	require.Equal(t, http.StatusForbidden, code)
	del := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID), "")
	require.Equal(t, http.StatusForbidden, del.Code)
}

func TestEditorCatVisualContextCaptureListOnBranch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	mainFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, mainFile, "home.title", "Welcome")
	mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFile, "feature", "home.title", "Welcome back")

	occurrence := `{"key":"home.title","nodeId":"t"}`
	home := visualContextTestCapture{screenID: "home--default", content: "main", occurrences: occurrence}
	about := visualContextTestCapture{screenID: "about--default", content: "main", occurrences: occurrence}
	mainHome := readyVisualContextTestRevision(t, api, scope, home)
	mainAbout := readyVisualContextTestRevision(t, api, scope, about)
	branchHome := home
	branchHome.content = "branch"
	branchHome.query = "?branch=feature"
	featureHome := readyVisualContextTestRevision(t, api, scope, branchHome)

	// Main lists only its own captures.
	onMain := listVisualContextTestCaptures(t, api, scope, "")
	require.Len(t, onMain.Captures, 2)
	for _, capture := range onMain.Captures {
		require.Nil(t, capture.BranchName)
		require.False(t, capture.Inherited)
	}

	// The branch lists its own capture first and hides main's capture of the same screen.
	onBranch := listVisualContextTestCaptures(t, api, scope, "?branch=feature").Captures
	require.Len(t, onBranch, 2)
	require.Equal(t, featureHome.Capture.ID, onBranch[0].ID)
	require.Equal(t, "feature", *onBranch[0].BranchName)
	require.False(t, onBranch[0].Inherited)
	require.Equal(t, mainAbout.Capture.ID, onBranch[1].ID)
	require.True(t, onBranch[1].Inherited)
	for _, capture := range onBranch {
		require.NotEqual(t, mainHome.Capture.ID, capture.ID)
	}

	// A branch capture's nodes resolve against the branch's strings.
	_, bindings := loadVisualContextTestBindings(t, api, scope, featureHome.Revision.ID)
	require.Equal(t, "feature", bindings.Revision.BranchName)
	require.Equal(t, branchKey, bindings.node(t, "t").Binding.TranslationKeyID)
	// And refuse a string from another branch.
	_, mainBindings := loadVisualContextTestBindings(t, api, scope, mainHome.Revision.ID)
	mainKey := mainBindings.node(t, "t").Binding.TranslationKeyID
	code, _ := bindVisualContextTestNode(t, api, scope, featureHome.Revision.ID, `{"nodeId":"t","translationKeyId":"`+mainKey+`"}`)
	require.Equal(t, http.StatusNotFound, code)

	missing := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures?branch=nope"), "")
	require.Equal(t, http.StatusNotFound, missing.Code)
}

func TestEditorCatVisualContextCarriedChoiceForAnotherKeyPassesFinalize(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	bannerTitle := mustEditorCatKey(t, scope, file, "promo.banner.title", "Holiday sale")

	// The bundle names a key the branch does not have; a person binds the node to the
	// string it really shows, which has another key.
	capture := visualContextTestCapture{screenID: "promo--default", content: "v1", occurrences: `{"key":"promo.banner","nodeId":"p"}`}
	first := readyVisualContextTestRevision(t, api, scope, capture)
	require.Len(t, first.Unresolved, 1)
	code, _ := bindVisualContextTestNode(t, api, scope, first.Revision.ID, `{"nodeId":"p","translationKeyId":"`+bannerTitle+`"}`)
	require.Equal(t, http.StatusOK, code)

	// The next changed upload carries the choice and still becomes ready.
	next := capture
	next.content = "v2"
	second := readyVisualContextTestRevision(t, api, scope, next)
	require.Empty(t, second.Unresolved)
	_, bindings := loadVisualContextTestBindings(t, api, scope, second.Revision.ID)
	require.Equal(t, bannerTitle, bindings.node(t, "p").Binding.TranslationKeyID)
	latest := listVisualContextTestCaptures(t, api, scope, "").Captures[0].Latest
	require.Equal(t, second.Revision.ID, latest.ID)

	// A bundle whose node no longer shows the key the choice was made for is refused.
	changed := next
	changed.content = "v3"
	files := visualContextTestUnzip(t, changed.bundleBytes(t))
	files["manifest.json"] = strings.Replace(files["manifest.json"], `"key":"promo.banner"`, `"key":"promo.footer"`, 1)
	changed.bundle = visualContextTestZip(t, files)
	_, third := registerVisualContextTestRevision(t, api, scope, changed)
	finalize := finalizeVisualContextTestRevision(t, api, scope, third.Revision.ID, changed.bundle)
	require.Equal(t, http.StatusUnprocessableEntity, finalize.Code, finalize.Body.String())
	var invalid visualContextTestInvalid
	require.NoError(t, json.Unmarshal(finalize.Body.Bytes(), &invalid))
	require.Contains(t, invalid.codes(), visualcapture.CodeKeyMismatch)

	// A binding the import supplied is still checked against the manifest.
	mustEditorCatKey(t, scope, file, "other", "Other")
	supplied := visualContextTestCapture{screenID: "other--default", content: "v1", occurrences: `{"key":"other","nodeId":"o"}`}
	files = visualContextTestUnzip(t, supplied.bundleBytes(t))
	files["manifest.json"] = strings.Replace(files["manifest.json"], `"key":"other"`, `"key":"promo.banner.title"`, 1)
	supplied.bundle = visualContextTestZip(t, files)
	_, mismatched := registerVisualContextTestRevision(t, api, scope, supplied)
	finalize = finalizeVisualContextTestRevision(t, api, scope, mismatched.Revision.ID, supplied.bundle)
	require.Equal(t, http.StatusUnprocessableEntity, finalize.Code)
}

func TestEditorCatVisualContextProtectedBranchRefusesBindingChanges(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	mustVisualContextBranch(t, scope, "feature")
	file := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	keyID := mustEditorCatBranchKey(t, scope, file, "feature", "cta", "Buy now")
	revision := readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{
		screenID: "cta--primary", content: "v1", query: "?branch=feature", occurrences: `{"key":"cta","nodeId":"a"}`,
	})
	_, err := scope.Pool.Exec(t.Context(),
		`update project_branches set is_protected = true where project_id = $1 and name = 'feature'`, scope.ProjectID)
	require.NoError(t, err)

	code, _ := bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"a","translationKeyId":null}`)
	require.Equal(t, http.StatusConflict, code)
	code, _ = bindVisualContextTestNode(t, api, scope, revision.Revision.ID, `{"nodeId":"a","translationKeyId":"`+keyID+`"}`)
	require.Equal(t, http.StatusConflict, code)
	_, bindings := loadVisualContextTestBindings(t, api, scope, revision.Revision.ID)
	require.Equal(t, keyID, bindings.node(t, "a").Binding.TranslationKeyID)
}

func TestEditorCatVisualContextCaptureListByScreenID(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	button := readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "button--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`})
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{screenID: "button--primary-large", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`})

	// An exact match, unlike the search.
	require.Len(t, listVisualContextTestCaptures(t, api, scope, "?q=button--primary").Captures, 2)
	exact := listVisualContextTestCaptures(t, api, scope, "?screenId=button--primary").Captures
	require.Len(t, exact, 1)
	require.Equal(t, button.Capture.ID, exact[0].ID)
}

func TestEditorCatVisualContextNodeFileLimitsCarryOverAndCandidates(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	web := mustEditorCatSourceFile(t, scope, "locales/web.json")
	app := mustEditorCatSourceFile(t, scope, "locales/app.json")
	webCta := mustEditorCatKey(t, scope, web, "cta", "Buy now")
	appCta := mustEditorCatKey(t, scope, app, "cta", "Buy")
	webTitle := mustEditorCatKey(t, scope, web, "title", "Welcome")

	capture := visualContextTestCapture{
		screenID: "home--default", content: "v1",
		occurrences: `{"key":"cta","nodeId":"a","sourcePath":"locales/web.json"},` +
			`{"key":"title","nodeId":"t","sourcePath":"locales/web.json"}`,
	}
	first := readyVisualContextTestRevision(t, api, scope, capture)
	require.Empty(t, first.Unresolved)
	_, bindings := loadVisualContextTestBindings(t, api, scope, first.Revision.ID)
	require.Equal(t, webCta, bindings.node(t, "a").Binding.TranslationKeyID)
	require.Equal(t, webTitle, bindings.node(t, "t").Binding.TranslationKeyID)

	// The title string moves to another file, and node a now names a file that is not
	// synced yet. Neither old binding is carried: each names a string of another file.
	_, err := scope.Pool.Exec(t.Context(),
		`update project_translation_keys set repository_source_file_id = $1 where id = $2`, app, webTitle)
	require.NoError(t, err)
	next := capture
	next.content = "v2"
	next.occurrences = `{"key":"cta","nodeId":"a","sourcePath":"locales/new.json"},` +
		`{"key":"title","nodeId":"t","sourcePath":"locales/web.json"}`
	second := readyVisualContextTestRevision(t, api, scope, next)
	require.Len(t, second.Unresolved, 2)
	for _, entry := range second.Unresolved {
		require.Equal(t, visualcapture.KeyNotFound, entry.Reason)
	}

	// Strings of other files are not offered for a node that names its file.
	_, bindings = loadVisualContextTestBindings(t, api, scope, second.Revision.ID)
	require.Equal(t, visualContextNodeNotFound, bindings.node(t, "a").Status)
	require.Empty(t, bindings.node(t, "a").Strings)
	require.Equal(t, "locales/new.json", *bindings.node(t, "a").SourcePath)
	require.Equal(t, visualContextNodeNotFound, bindings.node(t, "t").Status)
	require.Empty(t, bindings.node(t, "t").Strings)

	// A person can still choose another file's string. The next upload naming the same
	// file keeps that choice and is accepted.
	code, _ := bindVisualContextTestNode(t, api, scope, second.Revision.ID, `{"nodeId":"a","translationKeyId":"`+appCta+`"}`)
	require.Equal(t, http.StatusOK, code)
	third := next
	third.content = "v3"
	revision := readyVisualContextTestRevision(t, api, scope, third)
	require.Len(t, revision.Unresolved, 1)
	require.Equal(t, "title", revision.Unresolved[0].Key)
	_, bindings = loadVisualContextTestBindings(t, api, scope, revision.Revision.ID)
	require.Equal(t, appCta, bindings.node(t, "a").Binding.TranslationKeyID)

	// A choice made while the node named one file is not carried once it names another.
	moved := third
	moved.content = "v4"
	moved.occurrences = `{"key":"cta","nodeId":"a","sourcePath":"locales/other.json"},` +
		`{"key":"title","nodeId":"t","sourcePath":"locales/web.json"}`
	revision = readyVisualContextTestRevision(t, api, scope, moved)
	require.Len(t, revision.Unresolved, 2)
}

func TestEditorCatVisualContextFinalizeChecksNodeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	web := mustEditorCatSourceFile(t, scope, "locales/web.json")
	mustEditorCatSourceFile(t, scope, "locales/app.json")
	mustEditorCatKey(t, scope, web, "cta", "Buy now")

	// The registration binds the key's only string, in web.json, but the manifest says the
	// node shows the string of app.json.
	capture := visualContextTestCapture{screenID: "file--default", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	files := visualContextTestUnzip(t, capture.bundleBytes(t))
	files["manifest.json"] = strings.Replace(files["manifest.json"], `"key":"cta"}`, `"key":"cta","sourcePath":"locales/app.json"}`, 1)
	capture.bundle = visualContextTestZip(t, files)
	code, revision := registerVisualContextTestRevision(t, api, scope, capture)
	require.Equal(t, http.StatusCreated, code)
	require.Empty(t, revision.Unresolved)
	finalize := finalizeVisualContextTestRevision(t, api, scope, revision.Revision.ID, capture.bundle)
	require.Equal(t, http.StatusUnprocessableEntity, finalize.Code, finalize.Body.String())
	var invalid visualContextTestInvalid
	require.NoError(t, json.Unmarshal(finalize.Body.Bytes(), &invalid))
	require.Contains(t, invalid.codes(), visualcapture.CodeFileMismatch)
}
