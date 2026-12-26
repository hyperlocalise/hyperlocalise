package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

type visualContextTestPreview struct {
	Preview struct {
		RevisionID string                 `json:"revisionId"`
		CaptureID  string                 `json:"captureId"`
		Revision   int                    `json:"revision"`
		Digest     string                 `json:"digest"`
		Manifest   previewbundle.Manifest `json:"manifest"`
		BundleURL  string                 `json:"bundleUrl"`
	} `json:"preview"`
}

type visualContextTestInvalid struct {
	Error   string `json:"error"`
	Details struct {
		Problems []previewbundle.Problem `json:"problems"`
	} `json:"details"`
}

func (b visualContextTestInvalid) codes() []string {
	codes := make([]string, 0, len(b.Details.Problems))
	for _, problem := range b.Details.Problems {
		codes = append(codes, problem.Code)
	}
	return codes
}

func loadVisualContextTestPreview(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID string) (int, visualContextTestPreview) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+revisionID+"/preview"), "")
	var body visualContextTestPreview
	if rec.Code == http.StatusOK {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	}
	return rec.Code, body
}

// readVisualContextTestObject reads a stored object; ok is false when it is gone.
func readVisualContextTestObject(t *testing.T, api *editorCatAPI, key string) ([]byte, bool) {
	t.Helper()
	store, err := api.objects.Resolve(api.objects.DefaultLocationID())
	require.NoError(t, err)
	body, _, err := store.Get(t.Context(), key)
	if err != nil {
		require.ErrorIs(t, err, objectstore.ErrNotFound)
		return nil, false
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(body)
	require.NoError(t, err)
	return data, true
}

func visualContextTestUnzip(t *testing.T, data []byte) map[string]string {
	t.Helper()
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	require.NoError(t, err)
	files := map[string]string{}
	for _, file := range reader.File {
		rc, err := file.Open()
		require.NoError(t, err)
		content, err := io.ReadAll(rc)
		require.NoError(t, err)
		require.NoError(t, rc.Close())
		files[file.Name] = string(content)
	}
	return files
}

func visualContextTestObjectKeys(t *testing.T, scope *testenv.Scope, revisionID string) (string, *string) {
	t.Helper()
	var key string
	var preview *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select object_key, preview_object_key from project_visual_context_asset_revisions where id=$1`, revisionID,
	).Scan(&key, &preview))
	return key, preview
}

func TestEditorCatVisualContextBundleIsSanitizedAndPublished(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")

	capture := visualContextTestCapture{
		screenID: "cta--primary", content: "v1", title: "CTA", occurrences: `{"key":"cta","nodeId":"a"}`,
		extraHTML: `<script>fetch("https://evil.test")</script><img src="https://tracker.test/p.gif" onerror="alert(1)">`,
	}
	code, revision := registerVisualContextTestRevision(t, api, scope, capture)
	require.Equal(t, http.StatusCreated, code)
	// Not readable until it is validated.
	code, _ = loadVisualContextTestPreview(t, api, scope, revision.Revision.ID)
	require.Equal(t, http.StatusNotFound, code)

	finalize := finalizeVisualContextTestRevision(t, api, scope, revision.Revision.ID, capture.bundleBytes(t))
	require.Equal(t, http.StatusOK, finalize.Code, finalize.Body.String())
	var finalized struct {
		Revision struct {
			Status string `json:"status"`
			Digest string `json:"digest"`
		} `json:"revision"`
		Warnings []previewbundle.Problem `json:"warnings"`
	}
	require.NoError(t, json.Unmarshal(finalize.Body.Bytes(), &finalized))
	require.Equal(t, "ready", finalized.Revision.Status)
	require.True(t, previewbundle.IsDigest(finalized.Revision.Digest))
	warned := map[string]bool{}
	for _, warning := range finalized.Warnings {
		warned[warning.Code] = true
	}
	require.True(t, warned[previewbundle.CodeActiveContentRemoved])
	require.True(t, warned[previewbundle.CodeExternalResourceRemoved])

	code, preview := loadVisualContextTestPreview(t, api, scope, revision.Revision.ID)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, revision.Capture.ID, preview.Preview.CaptureID)
	require.Equal(t, finalized.Revision.Digest, preview.Preview.Digest)
	require.Equal(t, "cta--primary", preview.Preview.Manifest.Source.ScreenID)
	require.Equal(t, []previewbundle.Node{{ID: "a", Key: "cta"}}, preview.Preview.Manifest.Nodes)
	require.NotEmpty(t, preview.Preview.BundleURL)

	// Only the sanitized copy is published; the upload is kept beside it, private.
	uploadKey, previewKey := visualContextTestObjectKeys(t, scope, revision.Revision.ID)
	require.NotNil(t, previewKey)
	require.NotEqual(t, uploadKey, *previewKey)
	require.Contains(t, preview.Preview.BundleURL, *previewKey)
	stored, ok := readVisualContextTestObject(t, api, *previewKey)
	require.True(t, ok)
	files := visualContextTestUnzip(t, stored)
	page := files[previewbundle.EntryPath]
	require.Contains(t, page, `data-hl-node="a"`)
	require.NotContains(t, page, "<script")
	require.NotContains(t, page, "evil.test")
	require.NotContains(t, page, "tracker.test")
	require.NotContains(t, page, "onerror")
	require.Contains(t, files, "styles.css")
}

func TestEditorCatVisualContextInvalidReplacementKeepsPreviousPreview(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, file, "cta", "Buy now")
	mustEditorCatKey(t, scope, file, "other", "Other")

	first := visualContextTestCapture{screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	previous := readyVisualContextTestRevision(t, api, scope, first)

	valid := first.bundleBytes(t)
	files := visualContextTestUnzip(t, valid)
	evil := func(name string, extra map[string]string, edit func(map[string]string)) visualContextTestCapture {
		copied := map[string]string{}
		for path, content := range files {
			copied[path] = content
		}
		for path, content := range extra {
			copied[path] = content
		}
		if edit != nil {
			edit(copied)
		}
		replacement := first
		replacement.content = name
		replacement.bundle = visualContextTestZip(t, copied)
		return replacement
	}
	cases := []struct {
		name    string
		capture visualContextTestCapture
		code    string
	}{
		{"traversal", evil("traversal", map[string]string{"../../etc/passwd.css": "a{}"}, nil), previewbundle.CodePathInvalid},
		{"executable", evil("executable", map[string]string{"payload.js": "alert(1)"}, nil), previewbundle.CodeFileTypeUnsupported},
		{"svg", evil("svg", map[string]string{"x.svg": "<svg><script>alert(1)</script></svg>"}, nil), previewbundle.CodeFileTypeUnsupported},
		{"missing resource", evil("missing", nil, func(f map[string]string) {
			f["index.html"] = strings.Replace(f["index.html"], "<main>", `<main><img src="secret.png">`, 1)
		}), previewbundle.CodeResourceMissing},
		{"missing node", evil("node", nil, func(f map[string]string) {
			f["index.html"] = strings.Replace(f["index.html"], `data-hl-node="a"`, ``, 1)
		}), previewbundle.CodeNodeMissing},
		{"other screen", evil("screen", nil, func(f map[string]string) {
			f["manifest.json"] = strings.Replace(f["manifest.json"], `"cta--primary"`, `"cta--secondary"`, 1)
		}), visualcapture.CodeCaptureMismatch},
		{"other viewport", evil("viewport", nil, func(f map[string]string) {
			f["manifest.json"] = strings.Replace(f["manifest.json"], `"width":1280`, `"width":375`, 1)
		}), visualcapture.CodeCaptureMismatch},
		{"node shows another key", evil("key", nil, func(f map[string]string) {
			f["manifest.json"] = strings.Replace(f["manifest.json"], `"key":"cta"`, `"key":"other"`, 1)
		}), visualcapture.CodeKeyMismatch},
		{"node not mapped", evil("unmapped", nil, func(f map[string]string) {
			f["manifest.json"] = strings.Replace(f["manifest.json"], `"nodes":[{"id":"a","key":"cta"}]`, `"nodes":[]`, 1)
		}), visualcapture.CodeNodeUnmapped},
		{"not a zip", visualContextTestCapture{screenID: "cta--primary", occurrences: first.occurrences, bundle: []byte("<html><script>alert(1)</script></html>")}, previewbundle.CodeArchiveInvalid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			code, replacement := registerVisualContextTestRevision(t, api, scope, tc.capture)
			require.Equal(t, http.StatusCreated, code)
			finalize := finalizeVisualContextTestRevision(t, api, scope, replacement.Revision.ID, tc.capture.bundleBytes(t))
			require.Equal(t, http.StatusUnprocessableEntity, finalize.Code, finalize.Body.String())
			var body visualContextTestInvalid
			require.NoError(t, json.Unmarshal(finalize.Body.Bytes(), &body))
			require.Equal(t, "visual_context_bundle_invalid", body.Error)
			require.Contains(t, body.codes(), tc.code, finalize.Body.String())

			// The refused upload is deleted and never published.
			uploadKey, previewKey := visualContextTestObjectKeys(t, scope, replacement.Revision.ID)
			require.Nil(t, previewKey)
			_, stored := readVisualContextTestObject(t, api, uploadKey)
			require.False(t, stored)
			code, _ = loadVisualContextTestPreview(t, api, scope, replacement.Revision.ID)
			require.Equal(t, http.StatusNotFound, code)

			// The string keeps the previous revision and its preview.
			_, assets := lookupVisualContextTestAssets(t, api, scope, keyID)
			require.Len(t, assets, 1)
			require.Equal(t, previous.Revision.ID, assets[0].RevisionID)
			code, _ = loadVisualContextTestPreview(t, api, scope, previous.Revision.ID)
			require.Equal(t, http.StatusOK, code)
		})
	}

	// A fixed bundle for the same capture replaces the previous revision.
	fixed := first
	fixed.content = "v2"
	second := readyVisualContextTestRevision(t, api, scope, fixed)
	_, assets := lookupVisualContextTestAssets(t, api, scope, keyID)
	require.Len(t, assets, 1)
	require.Equal(t, second.Revision.ID, assets[0].RevisionID)
}

func TestEditorCatVisualContextPreviewAccess(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	revision := readyVisualContextTestRevision(t, api, scope, visualContextTestCapture{
		screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`,
	})

	// Another project in the same workspace cannot read it through its own path.
	ownProject := scope.ProjectID
	otherProject := scope.MustProject(t, "proj_"+strings.ReplaceAll(uuid.NewString(), "-", "")[:12], "Other")
	scope.ProjectID = ownProject
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		scope.OrgPath("/projects/"+otherProject+"/files/detail/cat/visual-context/captures/revisions/"+revision.Revision.ID+"/preview"), "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "visual_context_preview_not_found")

	// Another workspace cannot either, even with the right project ID in the path.
	otherAPI, otherScope := editorCatTestAPI(t, "admin")
	otherAPI.objects = api.objects
	rec = editorCatRequestScope(otherAPI, otherScope, http.MethodGet,
		otherScope.OrgPath("/projects/"+ownProject+"/files/detail/cat/visual-context/captures/revisions/"+revision.Revision.ID+"/preview"), "")
	require.Contains(t, []int{http.StatusNotFound, http.StatusForbidden}, rec.Code, rec.Body.String())
	code, _ := loadVisualContextTestPreview(t, otherAPI, otherScope, revision.Revision.ID)
	require.Equal(t, http.StatusNotFound, code)

	// Unknown and malformed IDs are not found.
	code, _ = loadVisualContextTestPreview(t, api, scope, uuid.NewString())
	require.Equal(t, http.StatusNotFound, code)
	code, _ = loadVisualContextTestPreview(t, api, scope, "not-a-uuid")
	require.Equal(t, http.StatusNotFound, code)
}

func TestEditorCatVisualContextMemberReadsPreviewButCannotFinalize(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	capture := visualContextTestCapture{screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	revision := readyVisualContextTestRevision(t, api, scope, capture)
	pending := capture
	pending.content = "v2"
	_, next := registerVisualContextTestRevision(t, api, scope, pending)

	api.membership = scope.Membership("member")
	scope.MustTeam(t, "default", "Default", "member")
	code, preview := loadVisualContextTestPreview(t, api, scope, revision.Revision.ID)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, revision.Revision.ID, preview.Preview.RevisionID)
	finalize := finalizeVisualContextTestRevision(t, api, scope, next.Revision.ID, pending.bundleBytes(t))
	require.Equal(t, http.StatusForbidden, finalize.Code)
	check := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/digest-check"),
		`{"captures":[{"sourceInstance":"https://storybook.example.test","screenId":"cta--primary","locale":"en","viewport":{"width":1280,"height":800},"digest":"sha256:`+strings.Repeat("0", 64)+`"}]}`)
	require.Equal(t, http.StatusForbidden, check.Code)
}

func TestEditorCatVisualContextDigestCheck(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	mustVisualContextBranch(t, scope, "feature")

	capture := visualContextTestCapture{screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	result, err := previewbundle.Validate(capture.bundleBytes(t), previewbundle.DefaultLimits())
	require.NoError(t, err)
	digest := result.Digest

	check := func(query string, captures string) []visualcapture.DigestCheckResult {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost,
			editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/digest-check"+query), `{"captures":[`+captures+`]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Captures []visualcapture.DigestCheckResult `json:"captures"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Captures
	}
	identity := func(screen string, width int, digest string) string {
		return `{"sourceInstance":"https://storybook.example.test","screenId":"` + screen + `","locale":"en",` +
			`"viewport":{"width":` + strconv.Itoa(width) + `,"height":800},"digest":"` + digest + `"}`
	}
	otherDigest := "sha256:" + strings.Repeat("a", 64)

	before := check("", identity("cta--primary", 1280, digest))
	require.Equal(t, visualcapture.DigestNew, before[0].Status)
	require.Nil(t, before[0].CaptureID)

	// A registered revision that is not ready yet still needs its upload.
	code, pending := registerVisualContextTestRevision(t, api, scope, capture)
	require.Equal(t, http.StatusCreated, code)
	require.Equal(t, visualcapture.DigestNew, check("", identity("cta--primary", 1280, digest))[0].Status)
	finalize := finalizeVisualContextTestRevision(t, api, scope, pending.Revision.ID, capture.bundleBytes(t))
	require.Equal(t, http.StatusOK, finalize.Code, finalize.Body.String())

	results := check("", strings.Join([]string{
		identity("cta--primary", 1280, digest),
		identity("cta--primary", 1280, otherDigest),
		identity("cta--primary", 375, digest),
		identity("cta--secondary", 1280, digest),
	}, ","))
	require.Len(t, results, 4)
	require.Equal(t, 0, results[0].Index)
	require.Equal(t, visualcapture.DigestUnchanged, results[0].Status)
	require.Equal(t, pending.Capture.ID, *results[0].CaptureID)
	require.Equal(t, pending.Revision.ID, *results[0].RevisionID)
	require.Equal(t, 1, *results[0].Revision)
	require.Equal(t, visualcapture.DigestChanged, results[1].Status)
	require.Equal(t, visualcapture.DigestNew, results[2].Status, "another viewport is another capture")
	require.Equal(t, visualcapture.DigestNew, results[3].Status)

	// The same capture on another branch is checked against that branch only.
	require.Equal(t, visualcapture.DigestNew, check("?branch=feature", identity("cta--primary", 1280, digest))[0].Status)
	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/digest-check?branch=nope"), `{"captures":[`+identity("cta--primary", 1280, digest)+`]}`)
	require.Equal(t, http.StatusNotFound, rec.Code)

	// A capture timestamp does not change the digest, so a re-capture needs no upload.
	files := visualContextTestUnzip(t, capture.bundleBytes(t))
	files["manifest.json"] = strings.Replace(files["manifest.json"], `"format"`, `"capturedAt":"2027-01-01T00:00:00Z","format"`, 1)
	recaptured, err := previewbundle.Validate(visualContextTestZip(t, files), previewbundle.DefaultLimits())
	require.NoError(t, err)
	require.Equal(t, digest, recaptured.Digest)

	for _, bad := range []string{
		`{"captures":[]}`,
		`{"captures":[` + identity("cta--primary", 1280, "abc") + `]}`,
		`{"captures":[` + identity("", 1280, digest) + `]}`,
		`{"captures":[` + identity("cta--primary", 0, digest) + `]}`,
	} {
		rec := editorCatRequestScope(api, scope, http.MethodPost,
			editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/digest-check"), bad)
		require.Equal(t, http.StatusBadRequest, rec.Code, bad)
	}
}

func TestEditorCatVisualContextDeletingCaptureRemovesPreview(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, file, "cta", "Buy now")
	mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta", "Buy now")

	capture := visualContextTestCapture{screenID: "cta--primary", content: "v1", occurrences: `{"key":"cta","nodeId":"a"}`}
	revision := readyVisualContextTestRevision(t, api, scope, capture)
	uploadKey, previewKey := visualContextTestObjectKeys(t, scope, revision.Revision.ID)
	require.NotNil(t, previewKey)
	del := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID), "")
	require.Equal(t, http.StatusNoContent, del.Code, del.Body.String())
	_, stored := readVisualContextTestObject(t, api, uploadKey)
	require.False(t, stored)
	_, stored = readVisualContextTestObject(t, api, *previewKey)
	require.False(t, stored)

	// Deleting a branch returns both objects of its revisions for cleanup.
	onBranch := capture
	onBranch.query = "?branch=feature"
	branchRevision := readyVisualContextTestRevision(t, api, scope, onBranch)
	branchUpload, branchPreview := visualContextTestObjectKeys(t, scope, branchRevision.Revision.ID)
	require.NotNil(t, branchPreview)
	removed, err := nativeproject.DeleteBranch(t.Context(), scope.Pool, scope.ProjectID, "feature", "")
	require.NoError(t, err)
	location := api.objects.DefaultLocationID()
	require.Contains(t, removed, nativeproject.ScreenshotObject{Location: location, Key: branchUpload})
	require.Contains(t, removed, nativeproject.ScreenshotObject{Location: location, Key: *branchPreview})
}
