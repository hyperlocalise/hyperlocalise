package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestUploadLimiterRefusesWhenFull(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = 10 * time.Millisecond
	release, ok := limiter.acquire(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/v1/files", nil), "org_a")
	require.True(t, ok)

	// Another workspace waits for the one process-wide slot, then is refused with 503.
	rec := httptest.NewRecorder()
	_, ok = limiter.acquire(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil), "org_b")
	require.False(t, ok)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Equal(t, uploadsBusyRetryAfter, rec.Header().Get("Retry-After"))
	require.Contains(t, rec.Body.String(), "uploads_busy")
	require.Empty(t, limiter.active["org_b"], "a refused upload gives back its workspace reservation")

	release()
	release() // releasing twice frees one slot only
	require.Empty(t, limiter.slots)

	// The slot is free again.
	release, ok = limiter.acquire(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/v1/files", nil), "org_b")
	require.True(t, ok)
	release()
}

func TestUploadLimiterCapsEachWorkspace(t *testing.T) {
	limiter := newUploadLimiter(8)
	limiter.wait = time.Minute
	require.Equal(t, defaultConcurrentUploadsPerOrganization, limiter.perOrganization)
	acquire := func(org string) (*httptest.ResponseRecorder, func(), bool) {
		rec := httptest.NewRecorder()
		release, ok := limiter.acquire(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil), org)
		return rec, release, ok
	}
	var releases []func()
	for range defaultConcurrentUploadsPerOrganization {
		_, release, ok := acquire("org_busy")
		require.True(t, ok)
		releases = append(releases, release)
	}

	// The busy workspace is refused at once, without waiting for a slot.
	started := time.Now()
	rec, _, ok := acquire("org_busy")
	require.False(t, ok)
	require.Less(t, time.Since(started), time.Second)
	require.Equal(t, http.StatusTooManyRequests, rec.Code)
	require.Equal(t, uploadsBusyRetryAfter, rec.Header().Get("Retry-After"))
	require.Contains(t, rec.Body.String(), "too_many_uploads")

	// Other workspaces still get the slots it does not hold.
	for i := range 8 - defaultConcurrentUploadsPerOrganization {
		_, release, ok := acquire("org_other_" + strconv.Itoa(i/defaultConcurrentUploadsPerOrganization))
		require.True(t, ok)
		releases = append(releases, release)
	}
	require.Len(t, limiter.slots, 8)

	for _, release := range releases {
		release()
	}
	require.Empty(t, limiter.slots)
	require.Empty(t, limiter.active)
}

func TestUploadLimiterCapsWorkspaceAtProcessSize(t *testing.T) {
	require.Equal(t, 1, newUploadLimiter(1).perOrganization)
}

func TestUploadLimiterStopsWaitingWhenTheCallerLeaves(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = time.Minute
	limiter.slots <- struct{}{}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	rec := httptest.NewRecorder()
	_, ok := limiter.acquire(rec, httptest.NewRequest(http.MethodPost, "/v1/files", nil).WithContext(ctx), "org_a")
	require.False(t, ok)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
}

func TestNilUploadLimiterAdmitsEverything(t *testing.T) {
	var limiter *uploadLimiter
	release, ok := limiter.acquire(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/v1/files", nil), "org_a")
	require.True(t, ok)
	release()
}

func TestUploadRoutesAreLimitedAfterAuthentication(t *testing.T) {
	limiter := newUploadLimiter(1)
	limiter.wait = time.Millisecond
	limiter.slots <- struct{}{}
	p := resourcePrincipal("files:write", "projects:write", "glossaries:write", "translation-memories:write", "translations:approve")
	auth := authFunc(func(_ context.Context, token string) (principal, error) {
		if token != "good" {
			return principal{}, errUnauthorized
		}
		return p, nil
	})
	handler := newHandlerWithOutbound(auth, &fakeResourceStore{}, nil, func(s *apiServer) { s.uploads = limiter })
	paths := []string{
		"/v1/files", "/v1/projects/p/bilingual-file", "/v1/glossaries/g/import", "/v1/translation-memories/m/import",
	}
	for _, path := range paths {
		// An unauthenticated request never waits for, or holds, a slot.
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("X-Api-Key", "bad")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code, path)

		req = httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("X-Api-Key", "good")
		rec = httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		require.Equal(t, http.StatusServiceUnavailable, rec.Code, path)
		require.Equal(t, uploadsBusyRetryAfter, rec.Header().Get("Retry-After"), path)
		require.Contains(t, rec.Body.String(), "uploads_busy", path)
	}
	require.Empty(t, limiter.active)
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
