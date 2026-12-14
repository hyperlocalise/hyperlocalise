package main

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

func postWithKey(h http.Handler, target, contentType string, body io.Reader) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, target, body)
	r.Header.Set("X-Api-Key", "hl_test")
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	return serve(h, r)
}

func TestTranslationBuildRoutes(t *testing.T) {
	readScopes := authz.EffectivePermissions([]string{"files:read"}, "member")

	t.Run("starts a build with the caller's token and body", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, http.MethodPost, r.Method)
			require.Equal(t, "/api/v1/projects/proj%2F1/translations/builds", r.URL.EscapedPath())
			require.Equal(t, "hl_test", r.Header.Get("X-Api-Key"))
			require.Equal(t, "application/json", r.Header.Get("Content-Type"))
			body, err := io.ReadAll(r.Body)
			require.NoError(t, err)
			require.JSONEq(t, `{"locales":["fr"],"approvedOnly":true}`, string(body))
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Set-Cookie", "session=leak")
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"build":{"id":"b1","status":"queued"}}`))
		})
		w := postWithKey(h, "/v1/projects/proj%2F1/translations/builds", "application/json",
			strings.NewReader(`{"locales":["fr"],"approvedOnly":true}`))
		require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
		require.JSONEq(t, `{"build":{"id":"b1","status":"queued"}}`, w.Body.String())
		require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
		require.Empty(t, w.Header().Get("Set-Cookie"))
	})

	t.Run("sends an empty body as an empty object", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, r *http.Request) {
			body, _ := io.ReadAll(r.Body)
			require.Equal(t, "{}", string(body))
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
		})
		w := postWithKey(h, "/v1/projects/p/translations/builds", "application/json", strings.NewReader(""))
		require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
	})

	t.Run("checks the body and scope before forwarding", func(t *testing.T) {
		called := false
		web := func(http.ResponseWriter, *http.Request) { called = true }
		h := translationsHandler(t, resourcePrincipal(readScopes...), web)
		require.Equal(t, http.StatusUnsupportedMediaType,
			postWithKey(h, "/v1/projects/p/translations/builds", "text/plain", strings.NewReader(`{}`)).Code)
		for _, body := range []string{`[]`, `"x"`, `{`, `null`} {
			w := postWithKey(h, "/v1/projects/p/translations/builds", "application/json", strings.NewReader(body))
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
		big := `{"locales":["` + strings.Repeat("a", maxTranslationBuildBodyBytes) + `"]}`
		require.Equal(t, http.StatusRequestEntityTooLarge,
			postWithKey(h, "/v1/projects/p/translations/builds", "application/json", strings.NewReader(big)).Code)
		w := postWithKey(translationsHandler(t, resourcePrincipal(jobReadScopes...), web),
			"/v1/projects/p/translations/builds", "application/json", strings.NewReader(`{}`))
		require.Equal(t, http.StatusForbidden, w.Code)
		w = getWithKey(h, "/v1/projects/p/translations/builds")
		require.Equal(t, http.StatusMethodNotAllowed, w.Code)
		require.False(t, called)
	})

	t.Run("reports a build and passes errors through", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, http.MethodGet, r.Method)
			w.Header().Set("Content-Type", "application/json")
			if r.URL.EscapedPath() == "/api/v1/projects/p/translations/builds/missing" {
				w.WriteHeader(http.StatusNotFound)
				_, _ = w.Write([]byte(`{"error":"build_not_found"}`))
				return
			}
			require.Equal(t, "/api/v1/projects/p/translations/builds/b%201", r.URL.EscapedPath())
			_, _ = w.Write([]byte(`{"build":{"id":"b 1","status":"running"}}`))
		})
		w := getWithKey(h, "/v1/projects/p/translations/builds/b%201")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.JSONEq(t, `{"build":{"id":"b 1","status":"running"}}`, w.Body.String())
		w = getWithKey(h, "/v1/projects/p/translations/builds/missing")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.JSONEq(t, `{"error":"build_not_found"}`, w.Body.String())
	})

	t.Run("streams a finished build's zip", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, "/api/v1/projects/p/translations/builds/b1/download", r.URL.EscapedPath())
			w.Header().Set("Content-Type", "application/zip")
			w.Header().Set("Content-Disposition", `attachment; filename="translations.zip"`)
			w.Header().Set("Content-Length", "3")
			_, _ = w.Write([]byte("PK!"))
		})
		w := getWithKey(h, "/v1/projects/p/translations/builds/b1/download")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "PK!", w.Body.String())
		require.Equal(t, "application/zip", w.Header().Get("Content-Type"))
		require.Equal(t, `attachment; filename="translations.zip"`, w.Header().Get("Content-Disposition"))
		require.Equal(t, "3", w.Header().Get("Content-Length"))
		require.Equal(t, "nosniff", w.Header().Get("X-Content-Type-Options"))
		require.Equal(t, "default-src 'none'; sandbox;", w.Header().Get("Content-Security-Policy"))
	})

	t.Run("passes a build that is not finished through", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			_, _ = w.Write([]byte(`{"error":"build_not_finished"}`))
		})
		w := getWithKey(h, "/v1/projects/p/translations/builds/b1/download")
		require.Equal(t, http.StatusConflict, w.Code)
		require.Empty(t, w.Header().Get("Content-Security-Policy"))
	})

	t.Run("unavailable without a web app or behind a gateway failure", func(t *testing.T) {
		for _, target := range []string{
			"/v1/projects/p/translations/builds/b1", "/v1/projects/p/translations/builds/b1/download",
		} {
			w := getWithKey(translationsHandler(t, resourcePrincipal(readScopes...), nil), target)
			require.Equal(t, http.StatusServiceUnavailable, w.Code, target)
			require.Contains(t, w.Body.String(), `"error":"translations_build_unavailable"`)
		}
		w := postWithKey(translationsHandler(t, resourcePrincipal(readScopes...), nil),
			"/v1/projects/p/translations/builds", "application/json", strings.NewReader(`{}`))
		require.Equal(t, http.StatusServiceUnavailable, w.Code)

		h := translationsHandler(t, resourcePrincipal(readScopes...), func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(http.StatusBadGateway)
		})
		w = getWithKey(h, "/v1/projects/p/translations/builds/b1")
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"translations_build_unavailable"`)
	})
}

func translationImportForm(t *testing.T, fields map[string]string, content []byte) (string, *bytes.Buffer) {
	t.Helper()
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	for name, value := range fields {
		require.NoError(t, writer.WriteField(name, value))
	}
	part, err := writer.CreateFormFile("file", "fr.json")
	require.NoError(t, err)
	_, err = part.Write(content)
	require.NoError(t, err)
	require.NoError(t, writer.Close())
	return writer.FormDataContentType(), &buf
}

func TestTranslationImportRoutes(t *testing.T) {
	t.Run("streams the form to the platform", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(writeScopes...), func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, http.MethodPost, r.Method)
			require.Equal(t, "/api/v1/projects/p/translations/imports", r.URL.EscapedPath())
			require.Equal(t, "hl_test", r.Header.Get("X-Api-Key"))
			require.NoError(t, r.ParseMultipartForm(1<<20))
			require.Equal(t, "en.json", r.FormValue("sourcePath"))
			require.Equal(t, "fr", r.FormValue("locale"))
			require.Equal(t, "approved", r.FormValue("status"))
			file, _, err := r.FormFile("file")
			require.NoError(t, err)
			content, _ := io.ReadAll(file)
			require.Equal(t, `{"a":"b"}`, string(content))
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"import":{"id":"i1","status":"queued"}}`))
		})
		contentType, body := translationImportForm(t, map[string]string{"sourcePath": "en.json", "locale": "fr", "status": "approved"}, []byte(`{"a":"b"}`))
		w := postWithKey(h, "/v1/projects/p/translations/imports", contentType, body)
		require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
		require.JSONEq(t, `{"import":{"id":"i1","status":"queued"}}`, w.Body.String())
	})

	t.Run("reports an import", func(t *testing.T) {
		h := translationsHandler(t, resourcePrincipal(writeScopes...), func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, "/api/v1/projects/p/translations/imports/i1", r.URL.EscapedPath())
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"import":{"id":"i1","status":"finished"}}`))
		})
		w := getWithKey(h, "/v1/projects/p/translations/imports/i1")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	})

	t.Run("refuses bodies over 25 MiB", func(t *testing.T) {
		called := false
		h := translationsHandler(t, resourcePrincipal(writeScopes...), func(w http.ResponseWriter, r *http.Request) {
			called = true
			_, _ = io.Copy(io.Discard, r.Body)
		})
		contentType, body := translationImportForm(t, map[string]string{"sourcePath": "en.json", "locale": "fr"},
			bytes.Repeat([]byte("a"), maxFileUploadBytes+1))
		w := postWithKey(h, "/v1/projects/p/translations/imports", contentType, body)
		require.Equal(t, http.StatusRequestEntityTooLarge, w.Code)
		require.Contains(t, w.Body.String(), `"error":"file_upload_too_large"`)
		require.False(t, called)

		// Without a Content-Length the limit applies while the body streams.
		contentType, body = translationImportForm(t, map[string]string{"sourcePath": "en.json", "locale": "fr"},
			bytes.Repeat([]byte("a"), maxFileUploadBytes+1))
		r := httptest.NewRequest(http.MethodPost, "/v1/projects/p/translations/imports", io.MultiReader(body))
		r.ContentLength = -1
		r.Header.Set("X-Api-Key", "hl_test")
		r.Header.Set("Content-Type", contentType)
		w = serve(h, r)
		require.Equal(t, http.StatusRequestEntityTooLarge, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"error":"file_upload_too_large"`)
	})

	t.Run("checks the media type and scope before forwarding", func(t *testing.T) {
		called := false
		web := func(http.ResponseWriter, *http.Request) { called = true }
		h := translationsHandler(t, resourcePrincipal(writeScopes...), web)
		w := postWithKey(h, "/v1/projects/p/translations/imports", "application/json", strings.NewReader(`{}`))
		require.Equal(t, http.StatusUnsupportedMediaType, w.Code)
		contentType, body := translationImportForm(t, map[string]string{"sourcePath": "en.json", "locale": "fr"}, []byte("x"))
		w = postWithKey(translationsHandler(t, resourcePrincipal(readScopes...), web),
			"/v1/projects/p/translations/imports", contentType, body)
		require.Equal(t, http.StatusForbidden, w.Code)
		require.False(t, called)
	})

	t.Run("unavailable without a web app", func(t *testing.T) {
		contentType, body := translationImportForm(t, map[string]string{"sourcePath": "en.json", "locale": "fr"}, []byte("x"))
		w := postWithKey(translationsHandler(t, resourcePrincipal(writeScopes...), nil),
			"/v1/projects/p/translations/imports", contentType, body)
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"translations_import_unavailable"`)
		w = getWithKey(translationsHandler(t, resourcePrincipal(writeScopes...), nil), "/v1/projects/p/translations/imports/i1")
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"translations_import_unavailable"`)
	})
}
