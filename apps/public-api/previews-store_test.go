package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

type testPreview struct {
	height int
	text   string
	// nodes maps a node ID to its key, and "key@file" names the file too.
	nodes map[string]string
	// invalid leaves out the page.
	invalid bool
}

func (p testPreview) archive(t *testing.T) []byte {
	t.Helper()
	nodes := []previewbundle.Node{}
	page := "<!DOCTYPE html><html><head></head><body>"
	for _, id := range []string{"a", "b"} {
		name, ok := p.nodes[id]
		if !ok {
			continue
		}
		key, file, _ := strings.Cut(name, "@")
		nodes = append(nodes, previewbundle.Node{ID: id, Key: key, SourcePath: file})
		page += fmt.Sprintf(`<p data-hl-node="%s">%s</p>`, id, p.text)
	}
	manifest, err := json.Marshal(previewbundle.Manifest{
		Format: "hlpreview", Version: 1,
		Source: previewbundle.Source{Type: "storybook", ScreenID: "checkout--default"},
		Locale: "en", Direction: "ltr", Viewport: previewbundle.Viewport{Width: 375, Height: p.height}, Nodes: nodes,
	})
	require.NoError(t, err)
	files := map[string]string{"manifest.json": string(manifest), "index.html": page + "</body></html>"}
	if p.invalid {
		delete(files, "index.html")
	}
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for _, name := range []string{"manifest.json", "index.html"} {
		if content, ok := files[name]; ok {
			file, err := writer.Create(name)
			require.NoError(t, err)
			_, err = file.Write([]byte(content))
			require.NoError(t, err)
		}
	}
	require.NoError(t, writer.Close())
	return out.Bytes()
}

func (f dbFixture) checkPreview(t *testing.T, height int, digest, instance string) visualcapture.DigestCheckResult {
	t.Helper()
	results, err := f.store.checkPreviews(t.Context(), f.actor, f.project, "", []visualcapture.DigestCheck{{
		SourceType: "storybook", SourceInstance: instance, ScreenID: "checkout--default", Locale: "en",
		Viewport: visualcapture.Viewport{Width: 375, Height: height}, Digest: digest, FitHeight: true,
	}})
	require.NoError(t, err)
	require.Len(t, results, 1)
	return results[0]
}

func TestPreviewStoreReplacesAndChecks(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	f.createString(t, "locales/en.json", "checkout.title", "Review", nil)
	store := func(preview testPreview, instance string) (visualcapture.Preview, error) {
		return f.store.storePreview(t.Context(), f.actor, f.project, "", visualcapture.PreviewInput{
			Raw: preview.archive(t), SourceInstance: instance, FitHeight: true,
		})
	}

	nodes := map[string]string{"a": "checkout.title"}
	first, err := store(testPreview{height: 200, text: "Review", nodes: nodes}, "")
	require.NoError(t, err)
	require.True(t, first.Created)
	require.Empty(t, first.Unresolved)
	require.Equal(t, visualcapture.DigestUnchanged, f.checkPreview(t, 200, first.Digest, "").Status)

	again, err := store(testPreview{height: 200, text: "Review", nodes: nodes}, "")
	require.NoError(t, err)
	require.False(t, again.Created)
	require.Equal(t, first.RevisionID, again.RevisionID)

	// Longer text makes the story taller. It is still the same capture.
	taller, err := store(testPreview{height: 240, text: "Review your order", nodes: nodes}, "")
	require.NoError(t, err)
	require.Equal(t, first.CaptureID, taller.CaptureID)
	require.Equal(t, visualcapture.DigestChanged, f.checkPreview(t, 200, first.Digest, "").Status)
	require.Equal(t, visualcapture.DigestUnchanged, f.checkPreview(t, 240, taller.Digest, "").Status)

	// A refused replacement keeps the last preview.
	_, err = store(testPreview{height: 240, text: "Broken", nodes: nodes, invalid: true}, "")
	var invalid *previewbundle.ValidationError
	require.ErrorAs(t, err, &invalid)
	require.Equal(t, visualcapture.DigestUnchanged, f.checkPreview(t, 240, taller.Digest, "").Status)

	// Another Storybook with the same story has its own capture.
	require.Equal(t, visualcapture.DigestNew, f.checkPreview(t, 240, taller.Digest, "design-system").Status)
	other, err := store(testPreview{height: 240, text: "Review your order", nodes: nodes}, "design-system")
	require.NoError(t, err)
	require.NotEqual(t, first.CaptureID, other.CaptureID)
	require.Equal(t, visualcapture.DigestUnchanged, f.checkPreview(t, 240, taller.Digest, "").Status)

	_, err = f.store.storePreview(t.Context(), f.actor, f.project, "missing", visualcapture.PreviewInput{Raw: testPreview{height: 1, nodes: nodes}.archive(t)})
	require.ErrorIs(t, err, errScreenshotBranchNotFound)
}

func TestPreviewCheckAsksForAnUploadOnceAStringExists(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	f.sourceFile(t, "locales/admin.json")
	f.createString(t, "locales/en.json", "save", "Save", nil)
	f.createString(t, "locales/admin.json", "save", "Save", nil)

	preview := testPreview{height: 200, text: "Text", nodes: map[string]string{"a": "save", "b": "checkout.pay"}}
	stored, err := f.store.storePreview(t.Context(), f.actor, f.project, "", visualcapture.PreviewInput{Raw: preview.archive(t), FitHeight: true})
	require.NoError(t, err)
	require.Len(t, stored.Unresolved, 2)
	// "save" is in two files, so uploading again would not bind it.
	require.Equal(t, visualcapture.DigestUnchanged, f.checkPreview(t, 200, stored.Digest, "").Status)

	f.createString(t, "locales/en.json", "checkout.pay", "Pay", nil)
	require.Equal(t, visualcapture.DigestChanged, f.checkPreview(t, 200, stored.Digest, "").Status)
}

func TestPreviewStoreNeedsANativeProjectAndStorage(t *testing.T) {
	f := newDBFixture(t)
	input := visualcapture.PreviewInput{Raw: testPreview{height: 200, nodes: map[string]string{"a": "k"}}.archive(t)}
	_, err := f.store.storePreview(t.Context(), f.actor, f.project, "", input)
	var refusal *visualcapture.Error
	require.ErrorAs(t, err, &refusal)
	require.Equal(t, "object_storage_unavailable", refusal.Code)

	f.store.objects = screenshotObjects(t)
	f.exec(t, `UPDATE projects SET source = 'external_tms' WHERE id = $1`, f.project)
	_, err = f.store.storePreview(t.Context(), f.actor, f.project, "", input)
	require.ErrorIs(t, err, errProjectNotNative)
}
