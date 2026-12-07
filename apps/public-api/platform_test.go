package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

// platformHandler serves the API with web standing in for the web app; nil web leaves the
// platform unconfigured.
func platformHandler(t *testing.T, p principal, store resourceStore, web http.HandlerFunc, options ...handlerOption) http.Handler {
	t.Helper()
	var client *platformClient
	if web != nil {
		server := httptest.NewServer(web)
		t.Cleanup(server.Close)
		client = &platformClient{baseURL: server.URL, http: server.Client()}
	}
	return newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return p, nil }),
		store, nil, append([]handlerOption{withPlatform(client)}, options...)...)
}

func TestTranslationJobCreateRoute(t *testing.T) {
	stringJob := `{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"]}}`
	fileJob := `{"type":"file","projectId":"p","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"]}}`

	for _, tc := range []struct{ name, body, jobType string }{
		{"string job", stringJob, "string"},
		{"file job without a step", fileJob, "file"},
	} {
		t.Run("sends a "+tc.name+" to the platform to start", func(t *testing.T) {
			store := &fakeResourceStore{}
			h := platformHandler(t, resourcePrincipal(jobWriteScopes...), store, func(w http.ResponseWriter, r *http.Request) {
				require.Equal(t, http.MethodPost, r.Method)
				require.Equal(t, "/api/v1/jobs", r.URL.Path)
				require.Equal(t, "hl_test", r.Header.Get("X-Api-Key"))
				require.Equal(t, "application/json", r.Header.Get("Content-Type"))
				require.Empty(t, r.Header.Get("Idempotency-Key"))
				body, err := io.ReadAll(r.Body)
				require.NoError(t, err)
				require.JSONEq(t, tc.body, string(body))
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusCreated)
				_, _ = w.Write([]byte(`{"job":{"id":"job_9","type":"` + tc.jobType + `","status":"queued"}}`))
			})
			w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", tc.body))
			require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
			require.JSONEq(t, `{"job":{"id":"job_9","type":"`+tc.jobType+`","status":"queued"}}`, w.Body.String())
			require.Empty(t, store.createInput.Type, "the job is not recorded here")
		})
	}

	t.Run("passes the idempotency key and the replay header", func(t *testing.T) {
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, "req-42", r.Header.Get("Idempotency-Key"))
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Idempotent-Replayed", "true")
			_, _ = w.Write([]byte(`{"job":{"id":"job_9","type":"string","status":"running"}}`))
		})
		r := newJSONRequest(http.MethodPost, "/v1/jobs", stringJob)
		r.Header.Set("Idempotency-Key", "req-42")
		w := serve(h, r)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "true", w.Header().Get("Idempotent-Replayed"))
	})

	t.Run("passes the platform's JSON errors through", func(t *testing.T) {
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusPaymentRequired)
			_, _ = w.Write([]byte(`{"error":"usage_limit_reached","message":"Out of words"}`))
		})
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", fileJob))
		require.Equal(t, http.StatusPaymentRequired, w.Code)
		require.JSONEq(t, `{"error":"usage_limit_reached","message":"Out of words"}`, w.Body.String())
	})

	t.Run("checks the body before calling the platform", func(t *testing.T) {
		called := false
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, func(http.ResponseWriter, *http.Request) { called = true })
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", `{"type":"string","projectId":"p","stringInput":{"sourceText":" ","sourceLocale":"en","targetLocales":["fr"]}}`))
		require.Equal(t, http.StatusBadRequest, w.Code)
		r := newJSONRequest(http.MethodPost, "/v1/jobs", stringJob)
		r.Header.Set("Idempotency-Key", "has space")
		w = serve(h, r)
		require.Equal(t, http.StatusBadRequest, w.Code)
		require.False(t, called)
	})

	t.Run("records a file task here", func(t *testing.T) {
		store := &fakeResourceStore{}
		called := false
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), store, func(http.ResponseWriter, *http.Request) { called = true })
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs",
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"post_edit"}}`))
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "file", store.createInput.Type)
		require.False(t, called)
	})

	t.Run("hides a gateway failure page", func(t *testing.T) {
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(http.StatusBadGateway)
		})
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", stringJob))
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"job_queue_unavailable"`)
	})

	t.Run("unavailable without the platform", func(t *testing.T) {
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, nil)
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", stringJob))
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"job_queue_unavailable"`)
	})
}
