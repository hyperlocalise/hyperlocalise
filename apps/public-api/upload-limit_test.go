package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestUploadLimiterRefusesWhenFull(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = 10 * time.Millisecond
	release := make(chan struct{})
	entered := make(chan struct{})
	held := limiter.limit(func(w http.ResponseWriter, _ *http.Request) {
		close(entered)
		<-release
		w.WriteHeader(http.StatusCreated)
	})
	done := make(chan int)
	go func() {
		rec := httptest.NewRecorder()
		held(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil))
		done <- rec.Code
	}()
	<-entered

	called := false
	next := limiter.limit(func(http.ResponseWriter, *http.Request) { called = true })
	rec := httptest.NewRecorder()
	next(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil))
	require.False(t, called)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Equal(t, uploadsBusyRetryAfter, rec.Header().Get("Retry-After"))
	require.Contains(t, rec.Body.String(), "uploads_busy")

	// GETs (bilingual file downloads) do not take a slot.
	rec = httptest.NewRecorder()
	next(rec, httptest.NewRequest(http.MethodGet, "/v1/projects/p/bilingual-file", nil))
	require.True(t, called)

	close(release)
	require.Equal(t, http.StatusCreated, <-done)

	// The slot is free again.
	called = false
	rec = httptest.NewRecorder()
	next(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil))
	require.True(t, called)
}

func TestUploadLimiterStopsWaitingWhenTheCallerLeaves(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = time.Minute
	limiter.slots <- struct{}{}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	rec := httptest.NewRecorder()
	limiter.limit(func(http.ResponseWriter, *http.Request) { t.Fatal("handler ran") })(
		rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil).WithContext(ctx))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
}

func TestUploadRoutesAreLimited(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = time.Millisecond
	limiter.slots <- struct{}{}
	handler := newHandlerWithOutbound(nil, nil, nil, func(s *apiServer) { s.uploads = limiter })
	for _, path := range []string{
		"/v1/files", "/v1/projects/p/bilingual-file", "/v1/glossaries/g/import", "/v1/translation-memories/m/import",
	} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, nil))
		require.Equal(t, http.StatusServiceUnavailable, rec.Code, path)
		require.Equal(t, uploadsBusyRetryAfter, rec.Header().Get("Retry-After"), path)
	}
}

func TestConcurrentUploadsFromEnv(t *testing.T) {
	n, err := concurrentUploadsFromEnv("")
	require.NoError(t, err)
	require.Equal(t, defaultConcurrentUploads, n)
	n, err = concurrentUploadsFromEnv("3")
	require.NoError(t, err)
	require.Equal(t, 3, n)
	for _, value := range []string{"0", "x", "65"} {
		_, err := concurrentUploadsFromEnv(value)
		require.Error(t, err, value)
	}
}
