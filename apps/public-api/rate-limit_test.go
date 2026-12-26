package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestRateLimiter(t *testing.T) {
	now := time.Date(2026, 12, 13, 10, 0, 0, 0, time.UTC)
	limiter := newRateLimiter(2)
	limiter.now = func() time.Time { return now }

	admit := func(key string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		limiter.admit(w, key)
		return w
	}
	w := admit("a")
	require.Equal(t, "2", w.Header().Get("X-RateLimit-Limit"))
	require.Equal(t, "1", w.Header().Get("X-RateLimit-Remaining"))
	require.Equal(t, "60", w.Header().Get("X-RateLimit-Reset"))

	now = now.Add(15 * time.Second)
	w = admit("a")
	require.Equal(t, "0", w.Header().Get("X-RateLimit-Remaining"))
	require.Equal(t, "45", w.Header().Get("X-RateLimit-Reset"))

	w = admit("a")
	require.Equal(t, http.StatusTooManyRequests, w.Code)
	require.Equal(t, "45", w.Header().Get("Retry-After"))
	require.Contains(t, w.Body.String(), "rate_limited")

	require.Equal(t, "1", admit("b").Header().Get("X-RateLimit-Remaining"), "each token has its own budget")

	now = now.Add(45 * time.Second)
	w = admit("a")
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "1", w.Header().Get("X-RateLimit-Remaining"), "a new window starts")

	var disabled *rateLimiter
	w = httptest.NewRecorder()
	require.True(t, disabled.admit(w, "a"))
	require.Empty(t, w.Header().Get("X-RateLimit-Limit"))
	require.Nil(t, newRateLimiter(0))
}

func TestRequestsPerMinuteFromEnv(t *testing.T) {
	n, err := requestsPerMinuteFromEnv("")
	require.NoError(t, err)
	require.Equal(t, defaultRequestsPerMinute, n)
	n, err = requestsPerMinuteFromEnv("0")
	require.NoError(t, err)
	require.Zero(t, n)
	for _, bad := range []string{"-1", "x", "100001"} {
		_, err = requestsPerMinuteFromEnv(bad)
		require.Error(t, err, bad)
	}
}

func TestRateLimitedRoutes(t *testing.T) {
	p := resourcePrincipal("projects:read")
	h := newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return p, nil }),
		&fakeResourceStore{}, nil, withRateLimit(1))
	send := func() *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/v1/projects", nil)
		r.Header.Set("X-Api-Key", "hl_test")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	w := send()
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	require.Equal(t, "1", w.Header().Get("X-RateLimit-Limit"))
	require.Equal(t, "0", w.Header().Get("X-RateLimit-Remaining"))
	w = send()
	require.Equal(t, http.StatusTooManyRequests, w.Code)
	require.NotEmpty(t, w.Header().Get("Retry-After"))
}
