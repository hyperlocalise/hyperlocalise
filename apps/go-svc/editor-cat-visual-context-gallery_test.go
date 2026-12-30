package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type visualContextTestGallery struct {
	Items        []editorCatVisualContextGalleryItem    `json:"items"`
	Total        int                                    `json:"total"`
	LibraryTotal int                                    `json:"libraryTotal"`
	Counts       editorCatVisualContextGalleryCounts    `json:"counts"`
	Attention    editorCatVisualContextGalleryAttention `json:"attention"`
	CanManage    bool                                   `json:"canManage"`
}

func listVisualContextTestGallery(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) visualContextTestGallery {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/library"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body visualContextTestGallery
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body
}

// names lists the items by screenshot name or capture title.
func (g visualContextTestGallery) names() []string {
	names := []string{}
	for _, item := range g.Items {
		if item.Screenshot != nil {
			names = append(names, *item.Screenshot.Name)
		} else {
			names = append(names, *item.Capture.Cover.Title)
		}
	}
	return names
}

func setVisualContextTestRevisionTime(t *testing.T, scope *testenv.Scope, revisionID, at string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(),
		`update project_visual_context_asset_revisions set created_at=$2::timestamptz where id=$1`, revisionID, at)
	require.NoError(t, err)
}

func TestEditorCatVisualContextGalleryMixesKinds(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	other := mustEditorCatSourceFile(t, scope, "locales/other.json")
	cta := mustEditorCatKey(t, scope, file, "cta", "Buy now")
	title := mustEditorCatKey(t, scope, file, "title", "Welcome")
	profile := mustEditorCatKey(t, scope, other, "profile", "Your profile")

	require.Empty(t, listVisualContextTestGallery(t, api, scope, "").Items)

	cart := mustLibraryScreenshot(t, api, scope, "Cart", "2026-01-01T00:00:00Z")
	mustLibraryBinding(t, scope, cart, profile, "auto")
	mustLibraryScreenshot(t, api, scope, "Account", "2026-01-04T00:00:00Z")
	// Pending uploads are not on the page.
	mustPendingVisualContextScreenshot(t, scope)

	// One screen at two sizes and two themes is one item.
	desktop := visualContextTestCapture{
		screenID: "button--primary", title: "Button", content: "v1",
		occurrences: `{"key":"cta","nodeId":"a"},{"key":"missing","nodeId":"b"}`,
	}
	mobile := desktop
	mobile.width = 375
	mobile.occurrences = `{"key":"cta","nodeId":"a"},{"key":"title","nodeId":"c"},{"key":"missing","nodeId":"b"}`
	dark := desktop
	dark.variant = "dark"
	cover := readyVisualContextTestRevision(t, api, scope, desktop)
	for _, revision := range []visualContextTestRevision{
		cover, readyVisualContextTestRevision(t, api, scope, mobile), readyVisualContextTestRevision(t, api, scope, dark),
	} {
		setVisualContextTestRevisionTime(t, scope, revision.Revision.ID, "2026-01-02T00:00:00Z")
	}
	video := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(20_000, "avc1", "a"), durationMs: 20_000,
	})
	setVisualContextTestRevisionTime(t, scope, video.Revision.ID, "2026-01-03T00:00:00Z")

	all := listVisualContextTestGallery(t, api, scope, "")
	require.True(t, all.CanManage)
	require.Equal(t, []string{"Account", "Walkthrough", "Button", "Cart"}, all.names())
	require.Equal(t, 4, all.Total)
	require.Equal(t, 4, all.LibraryTotal)
	require.Equal(t, editorCatVisualContextGalleryCounts{All: 4, Image: 2, HTML: 1, Video: 1}, all.Counts)
	require.Equal(t, editorCatVisualContextGalleryAttention{ToReviewCount: 1, ToReviewItems: 1, UnresolvedCount: 1}, all.Attention)

	button := all.Items[2]
	require.Equal(t, "html", button.Kind)
	require.Nil(t, button.Screenshot)
	require.Equal(t, cover.Capture.ID, button.Capture.Cover.ID)
	require.NotNil(t, button.Capture.Cover.CreatedBy)
	require.Equal(t, 3, button.Capture.CaptureCount)
	require.Equal(t, []editorCatVisualContextViewport{{Width: 375, Height: 800}, {Width: 1280, Height: 800}}, sortedViewports(button.Capture.Viewports))
	require.ElementsMatch(t, []string{"default", "dark"}, button.Capture.Variants)
	require.Equal(t, []string{"en"}, button.Capture.Locales)
	require.Equal(t, 2, button.Capture.StringsCount)
	require.Equal(t, 1, button.Capture.UnresolvedCount)
	require.Equal(t, cart, all.Items[3].Screenshot.ID)
	require.Equal(t, 1, all.Items[3].Screenshot.AutoBindingsCount)
	require.NotEmpty(t, all.Items[3].Screenshot.ImageURL)

	// The tabs count what the other filters keep.
	html := listVisualContextTestGallery(t, api, scope, "?kind=html")
	require.Equal(t, []string{"Button"}, html.names())
	require.Equal(t, 1, html.Total)
	require.Equal(t, 4, html.Counts.All)
	unbound := listVisualContextTestGallery(t, api, scope, "?filter=unbound")
	require.Equal(t, []string{"Account", "Walkthrough"}, unbound.names())
	require.Equal(t, editorCatVisualContextGalleryCounts{All: 2, Image: 1, Video: 1}, unbound.Counts)
	require.Equal(t, 4, unbound.LibraryTotal)
	require.Equal(t, all.Attention, unbound.Attention)
	require.Equal(t, []string{"Cart"}, listVisualContextTestGallery(t, api, scope, "?filter=auto_matches").names())
	require.Equal(t, []string{"Button"}, listVisualContextTestGallery(t, api, scope, "?filter=needs_fix").names())

	// A search finds a string on any of the screen's captures.
	require.Equal(t, []string{"Button"}, listVisualContextTestGallery(t, api, scope, "?q=welcome").names())
	require.Equal(t, []string{"Cart"}, listVisualContextTestGallery(t, api, scope, "?q=profile").names())
	require.Equal(t, []string{"Walkthrough"}, listVisualContextTestGallery(t, api, scope, "?q=walk").names())
	require.Equal(t, []string{"Button"}, listVisualContextTestGallery(t, api, scope, "?source=storybook").names())
	require.Equal(t, []string{"Account", "Walkthrough", "Cart"}, listVisualContextTestGallery(t, api, scope, "?source=upload").names())
	require.Equal(t, []string{"Button"}, listVisualContextTestGallery(t, api, scope, "?sourcePath=locales/en.json").names())
	require.Equal(t, []string{"Cart"}, listVisualContextTestGallery(t, api, scope, "?sourcePath=locales/other.json").names())

	require.Equal(t, []string{"Account", "Button", "Cart", "Walkthrough"}, listVisualContextTestGallery(t, api, scope, "?sort=name").names())
	require.Equal(t, []string{"Cart", "Button", "Walkthrough", "Account"}, listVisualContextTestGallery(t, api, scope, "?sort=oldest").names())
	require.Equal(t, []string{"Button", "Cart", "Account", "Walkthrough"}, listVisualContextTestGallery(t, api, scope, "?sort=most_strings").names())
	require.Equal(t, []string{"Account", "Walkthrough", "Cart", "Button"}, listVisualContextTestGallery(t, api, scope, "?sort=fewest_strings").names())

	page := listVisualContextTestGallery(t, api, scope, "?limit=2&offset=2")
	require.Equal(t, []string{"Button", "Cart"}, page.names())
	require.Equal(t, 4, page.Total)
	past := listVisualContextTestGallery(t, api, scope, "?offset=20")
	require.Empty(t, past.Items)
	require.Equal(t, 4, past.Total)

	// Strings found in a video wait for review until someone decides.
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_visual_context_video_suggestions (
            organization_id, project_id, revision_id, group_id, translation_key_id, start_ms, end_ms, confidence
        ) values ($1,$2,$3,gen_random_uuid(),$4,0,1000,1), ($1,$2,$3,gen_random_uuid(),$5,0,1000,1)`,
		scope.OrganizationID, scope.ProjectID, video.Revision.ID, cta, title)
	require.NoError(t, err)
	review := listVisualContextTestGallery(t, api, scope, "?filter=auto_matches")
	require.Equal(t, []string{"Walkthrough", "Cart"}, review.names())
	require.Equal(t, 2, review.Items[0].Capture.ToReviewCount)
	require.Equal(t, 3, review.Attention.ToReviewCount)
	require.Equal(t, 2, review.Attention.ToReviewItems)

	for _, query := range []string{"?kind=audio", "?filter=other", "?sort=other", "?source=other"} {
		rec := editorCatRequestScope(api, scope, http.MethodGet,
			editorCatPathFor(scope, "/files/detail/cat/visual-context/library"+query), "")
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
	}
}

func sortedViewports(viewports []editorCatVisualContextViewport) []editorCatVisualContextViewport {
	if len(viewports) == 2 && viewports[0].Width > viewports[1].Width {
		return []editorCatVisualContextViewport{viewports[1], viewports[0]}
	}
	return viewports
}

func TestEditorCatVisualContextGalleryRefusedAndStandIns(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	cta := mustEditorCatKey(t, scope, file, "cta", "Buy now")

	// A screenshot that only stands in for a capture is not listed beside it.
	standIn := mustLibraryScreenshot(t, api, scope, "Stand-in", "2026-01-01T00:00:00Z")
	readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{
		screenID: "card", title: "Card", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`, fallbackScreenshotID: standIn,
	})
	require.Equal(t, []string{"Card"}, listVisualContextTestGallery(t, api, scope, "").names())
	mustLibraryBinding(t, scope, standIn, cta, "manual")
	require.ElementsMatch(t, []string{"Card", "Stand-in"}, listVisualContextTestGallery(t, api, scope, "").names())

	// An upload that never finished is not on the page. A refused one is, with its kind.
	broken := visualContextTestCapture{screenID: "broken", title: "Broken", content: "v1", bundle: []byte("not a zip")}
	_, refused := registerVisualContextTestRevision(t, api, scope, broken)
	require.Empty(t, listVisualContextTestGallery(t, api, scope, "?q=broken").Items)
	require.Equal(t, http.StatusUnprocessableEntity, finalizeVisualContextTestRevision(t, api, scope, refused.Revision.ID, broken.bundle).Code)
	gallery := listVisualContextTestGallery(t, api, scope, "?filter=needs_fix")
	require.Equal(t, []string{"Broken"}, gallery.names())
	require.Equal(t, "html", gallery.Items[0].Kind)
	require.Equal(t, 1, gallery.Items[0].Capture.RefusedCount)
	require.Nil(t, gallery.Items[0].Capture.Cover.Latest)
	require.NotNil(t, gallery.Items[0].Capture.Cover.Failure)
	require.Equal(t, 1, gallery.Attention.RefusedCount)
}

func TestEditorCatVisualContextGalleryBranches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	mainFile := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mainKey := mustEditorCatKey(t, scope, mainFile, "cta", "Buy now")
	branchID := mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta", "Buy it")

	mustLibraryBinding(t, scope, mustLibraryScreenshot(t, api, scope, "Main shot", "2026-03-01T00:00:00Z"), mainKey, "manual")
	branchShot := mustLibraryScreenshot(t, api, scope, "Branch shot", "2026-01-01T00:00:00Z")
	_, err := scope.Pool.Exec(t.Context(), `update project_visual_context_screenshots set branch_id=$2 where id=$1`, branchShot, branchID)
	require.NoError(t, err)
	page := visualContextTestCapture{screenID: "home", title: "Home", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	onMain := readyVisualContextTestRevision(t, api, scope, page)
	setVisualContextTestRevisionTime(t, scope, onMain.Revision.ID, "2026-02-01T00:00:00Z")

	require.Equal(t, []string{"Main shot", "Home"}, listVisualContextTestGallery(t, api, scope, "").names())
	// The branch's own come first, however old.
	feature := listVisualContextTestGallery(t, api, scope, "?branch=feature")
	require.Equal(t, []string{"Branch shot", "Main shot", "Home"}, feature.names())
	require.True(t, feature.Items[2].Capture.Cover.Inherited)
	// Main's pictures show main's copy of the file.
	require.Equal(t, []string{"Main shot", "Home"},
		listVisualContextTestGallery(t, api, scope, "?branch=feature&sourcePath=locales/en.json").names())

	page.query = "?branch=feature"
	page.title = "Home on feature"
	onBranch := readyVisualContextTestRevision(t, api, scope, page)
	setVisualContextTestRevisionTime(t, scope, onBranch.Revision.ID, "2026-02-02T00:00:00Z")
	require.Equal(t, []string{"Home on feature", "Branch shot", "Main shot"}, listVisualContextTestGallery(t, api, scope, "?branch=feature").names())
	require.Equal(t, []string{"Main shot", "Home"}, listVisualContextTestGallery(t, api, scope, "").names())
}
