package main

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAutumnQueriesEntitlement(t *testing.T) {
	t.Run("denies without key", func(t *testing.T) {
		client := newAutumnClient("")
		enabled, err := client.queriesEnabled(t.Context(), "org-1")
		require.NoError(t, err)
		require.False(t, enabled)
	})

	t.Run("uses a client with a timeout", func(t *testing.T) {
		client := newAutumnClient("test-key")
		require.NotSame(t, http.DefaultClient, client.http)
		require.Equal(t, autumnRequestTimeout, client.http.Timeout)
	})

	t.Run("calls the address from AUTUMN_API_URL", func(t *testing.T) {
		t.Setenv("AUTUMN_API_URL", "")
		require.Equal(t, autumnDefaultBaseURL, autumnClientFromEnv("test-key").baseURL)
		t.Setenv("AUTUMN_API_URL", "http://autumn-mock:4020/")
		require.Equal(t, "http://autumn-mock:4020", autumnClientFromEnv("test-key").baseURL)
		require.Nil(t, autumnClientFromEnv(""))
	})

	t.Run("checks remote feature", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, "/v1/balances.check", r.URL.Path)
			require.Equal(t, "Bearer test-key", r.Header.Get("Authorization"))
			_, _ = w.Write([]byte(`{"allowed":true}`))
		}))
		t.Cleanup(upstream.Close)

		client := &autumnClient{
			secretKey:  "test-key",
			baseURL:    upstream.URL,
			apiVersion: autumnDefaultAPIVersion,
			http:       upstream.Client(),
		}
		enabled, err := client.queriesEnabled(t.Context(), "org-1")
		require.NoError(t, err)
		require.True(t, enabled)
		ent := client.queriesEnabledForPermissions(t.Context(), "org-1", []string{"queries:read"})
		require.True(t, ent.Queries)
		require.False(t, ent.QueriesUnknown)
	})

	t.Run("caches answers per workspace", func(t *testing.T) {
		var calls atomic.Int32
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			calls.Add(1)
			_, _ = w.Write([]byte(`{"allowed":false}`))
		}))
		t.Cleanup(upstream.Close)
		now := time.Now()
		client := &autumnClient{secretKey: "k", baseURL: upstream.URL, http: upstream.Client(), now: func() time.Time { return now }}

		for range 3 {
			enabled, err := client.queriesEnabled(t.Context(), "org-1")
			require.NoError(t, err)
			require.False(t, enabled)
		}
		require.EqualValues(t, 1, calls.Load())

		_, _ = client.queriesEnabled(t.Context(), "org-2")
		require.EqualValues(t, 2, calls.Load())

		now = now.Add(queriesEntitlementTTL)
		_, _ = client.queriesEnabled(t.Context(), "org-1")
		require.EqualValues(t, 3, calls.Load())
	})

	t.Run("reports outages briefly", func(t *testing.T) {
		var calls atomic.Int32
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if calls.Add(1) == 1 {
				w.WriteHeader(http.StatusBadGateway)
				return
			}
			_, _ = w.Write([]byte(`{"allowed":true}`))
		}))
		t.Cleanup(upstream.Close)
		now := time.Now()
		client := &autumnClient{secretKey: "k", baseURL: upstream.URL, http: upstream.Client(), now: func() time.Time { return now }}

		ent := client.queriesEnabledForPermissions(t.Context(), "org-1", []string{"queries:read"})
		require.True(t, ent.QueriesUnknown)
		require.False(t, ent.Queries)
		require.ErrorIs(t, ent.QueriesErr, errEntitlementCheckFailed)
		_, err := client.queriesEnabled(t.Context(), "org-1")
		require.ErrorIs(t, err, errEntitlementCheckFailed)
		require.EqualValues(t, 1, calls.Load())

		now = now.Add(queriesEntitlementFailureTTL)
		ent = client.queriesEnabledForPermissions(t.Context(), "org-1", []string{"queries:read"})
		require.Equal(t, entitlements{Queries: true}, ent)
		require.EqualValues(t, 2, calls.Load())
	})

	t.Run("bounds the cache", func(t *testing.T) {
		now := time.Now()
		client := &autumnClient{}
		for i := range queriesEntitlementCacheSize {
			client.storeQueriesEntitlement(strconv.Itoa(i), queriesEntitlement{expires: now.Add(time.Minute)}, now)
		}
		client.storeQueriesEntitlement("one-more", queriesEntitlement{expires: now.Add(time.Minute)}, now)
		require.LessOrEqual(t, len(client.queriesCache), queriesEntitlementCacheSize)
		_, ok := client.cachedQueriesEntitlement("one-more", now)
		require.True(t, ok)
	})
}
