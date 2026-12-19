package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProjectTranslationSourceRoute(t *testing.T) {
	t.Run("forwards valid request to platform with caller token", func(t *testing.T) {
		var gotMethod, gotPath, gotKey, gotBody string
		platform := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotMethod = r.Method
			gotPath = r.URL.Path
			gotKey = r.Header.Get("X-Api-Key")
			raw, _ := io.ReadAll(r.Body)
			gotBody = string(raw)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"destinationPath":"locales/en-US.json","sourceFileVersionId":"ver-1"}`))
		}))
		defer platform.Close()

		h := newHandlerWithOutbound(
			authFunc(func(context.Context, string) (principal, error) {
				return resourcePrincipal("files:write"), nil
			}),
			&fakeResourceStore{},
			nil,
			withPlatform(&platformClient{baseURL: platform.URL, http: platform.Client()}),
		)
		payload := `{"sourcePath":"locales/zh-CN.json","destinationProjectId":"project-2"}`
		r := httptest.NewRequest(http.MethodPost, "/v1/projects/project-1/files/translation-source", strings.NewReader(payload))
		r.Header.Set("X-Api-Key", "hl_test_key")
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)

		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, http.MethodPost, gotMethod)
		require.Equal(t, "/api/v1/projects/project-1/files/translation-source", gotPath)
		require.Equal(t, "hl_test_key", gotKey)
		require.JSONEq(t, payload, gotBody)
		require.JSONEq(t, `{"destinationPath":"locales/en-US.json","sourceFileVersionId":"ver-1"}`, w.Body.String())
	})

	t.Run("requires files:write permission", func(t *testing.T) {
		h := newHandler(
			authFunc(func(context.Context, string) (principal, error) {
				return resourcePrincipal("files:read"), nil
			}),
			&fakeResourceStore{},
		)
		r := httptest.NewRequest(http.MethodPost, "/v1/projects/project-1/files/translation-source",
			strings.NewReader(`{"sourcePath":"a.json","destinationProjectId":"project-2"}`))
		r.Header.Set("X-Api-Key", "hl_test_key")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("validates payload fields", func(t *testing.T) {
		h := newHandler(
			authFunc(func(context.Context, string) (principal, error) {
				return resourcePrincipal("files:write"), nil
			}),
			&fakeResourceStore{},
		)
		for _, body := range []string{
			`{"sourcePath":"a.json"}`,
			`{"sourcePath":"","destinationProjectId":"project-2"}`,
			`{"sourcePath":"a.json","destinationProjectId":"project-2","replaceVersionId":"not-a-uuid"}`,
			`{"sourcePath":"a.json","destinationProjectId":"project-2","unknown":true}`,
		} {
			r := httptest.NewRequest(http.MethodPost, "/v1/projects/project-1/files/translation-source", strings.NewReader(body))
			r.Header.Set("X-Api-Key", "hl_test_key")
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})
}
