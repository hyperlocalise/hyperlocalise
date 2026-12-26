package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

type fakePreviewStore struct {
	preview       visualcapture.Preview
	previewErr    error
	previewBranch string
	previewInput  visualcapture.PreviewInput
	checked       []visualcapture.DigestCheck
}

func (s *fakePreviewStore) storePreview(_ context.Context, _ principal, _, branch string, input visualcapture.PreviewInput) (visualcapture.Preview, error) {
	s.previewBranch, s.previewInput = branch, input
	return s.preview, s.previewErr
}

func (s *fakePreviewStore) checkPreviews(_ context.Context, _ principal, _, branch string, captures []visualcapture.DigestCheck) ([]visualcapture.DigestCheckResult, error) {
	s.previewBranch, s.checked = branch, captures
	return []visualcapture.DigestCheckResult{{Status: visualcapture.DigestNew}}, s.previewErr
}

func sendPreview(t *testing.T, scopes []string, store resourceStore, query, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	h := newHandler(authFunc(func(context.Context, string) (principal, error) { return resourcePrincipal(scopes...), nil }), store)
	r := httptest.NewRequest(http.MethodPost, "/v1/projects/project-1/previews"+query, strings.NewReader(body))
	r.Header.Set("x-api-key", "test")
	r.Header.Set("Content-Type", contentType)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestPreviewRoutes(t *testing.T) {
	t.Run("stores a bundle", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.preview = visualcapture.Preview{CaptureID: "capture-1", RevisionID: "revision-1", Digest: "sha256:1", Unresolved: []visualcapture.UnresolvedKey{}, Warnings: []previewbundle.Problem{}, Created: true}
		w := sendPreview(t, writeScopes, store, "?branch=feature&sourceInstance=design-system&fitHeight=true", "application/zip", "bytes")
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.JSONEq(t, `{"preview":{"captureId":"capture-1","revisionId":"revision-1","digest":"sha256:1","unresolved":[],"warnings":[]}}`, w.Body.String())
		require.Equal(t, "feature", store.previewBranch)
		require.Equal(t, visualcapture.PreviewInput{Raw: []byte("bytes"), SourceInstance: "design-system", FitHeight: true}, store.previewInput)

		store.preview.Created = false
		require.Equal(t, http.StatusOK, sendPreview(t, writeScopes, store, "", "application/zip", "bytes").Code)
	})

	t.Run("needs write access, a zip and a valid query", func(t *testing.T) {
		require.Equal(t, http.StatusForbidden, sendPreview(t, readScopes, &fakeResourceStore{}, "", "application/zip", "bytes").Code)
		require.Equal(t, http.StatusUnsupportedMediaType, sendPreview(t, writeScopes, &fakeResourceStore{}, "", "application/json", "{}").Code)
		require.Equal(t, http.StatusBadRequest, sendPreview(t, writeScopes, &fakeResourceStore{}, "?fitHeight=1", "application/zip", "bytes").Code)
		w := sendPreview(t, writeScopes, &fakeResourceStore{}, "", "application/zip", strings.Repeat("x", visualcapture.MaxHTMLBytes+1))
		require.Equal(t, http.StatusRequestEntityTooLarge, w.Code)
	})

	t.Run("lists what is wrong with a bundle", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.previewErr = &previewbundle.ValidationError{Problems: []previewbundle.Problem{{Code: "manifest_missing", Path: "manifest.json", Message: "missing"}}}
		w := sendPreview(t, writeScopes, store, "", "application/zip", "bytes")
		require.Equal(t, http.StatusUnprocessableEntity, w.Code)
		require.Contains(t, w.Body.String(), `"error":"visual_context_bundle_invalid"`)
		require.Contains(t, w.Body.String(), `"details":{"problems":[{"code":"manifest_missing"`)
	})

	t.Run("checks digests", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(writeScopes...), store, http.MethodPost, "/v1/projects/project-1/previews/check?branch=feature",
			`{"captures":[{"sourceType":"storybook","screenId":"button--primary","locale":"en","viewport":{"width":375,"height":200},"variant":"dark","digest":"sha256:1","fitHeight":true}]}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"status":"new"`)
		require.Equal(t, "feature", store.previewBranch)
		require.Len(t, store.checked, 1)
		require.True(t, store.checked[0].FitHeight)
		require.Equal(t, visualcapture.Viewport{Width: 375, Height: 200}, store.checked[0].Viewport)

		w = sendResource(t, resourcePrincipal(readScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/projects/project-1/previews/check", `{"captures":[]}`)
		require.Equal(t, http.StatusForbidden, w.Code)
	})
}
