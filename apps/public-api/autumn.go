package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	autumnDefaultBaseURL    = "https://api.useautumn.com"
	autumnDefaultAPIVersion = "2.2.0"
	queriesBoardFeatureID   = "queries-board"

	// autumnRequestTimeout bounds each Autumn call, which sits on the request path.
	autumnRequestTimeout = 5 * time.Second
	// queriesEntitlementTTL is how long a workspace's Queries answer is reused.
	queriesEntitlementTTL = time.Minute
	// queriesEntitlementFailureTTL is how long a failed check is reused, so an Autumn outage
	// does not cost every request a timeout, yet recovery shows quickly.
	queriesEntitlementFailureTTL = 5 * time.Second
	// queriesEntitlementCacheSize bounds the cache: past it, expired entries go, then all.
	queriesEntitlementCacheSize = 10_000
)

// errEntitlementCheckFailed means Autumn could not say whether the workspace has a feature.
var errEntitlementCheckFailed = errors.New("entitlement check failed")

type queriesEntitlement struct {
	enabled bool
	failed  bool
	expires time.Time
}

type autumnClient struct {
	secretKey  string
	baseURL    string
	apiVersion string
	http       *http.Client

	queriesMu    sync.Mutex
	queriesCache map[string]queriesEntitlement
	// now is the clock, for tests; nil means time.Now.
	now func() time.Time
}

func newAutumnClient(apiKey string) *autumnClient {
	key := strings.TrimSpace(apiKey)
	if key == "" {
		return nil
	}
	return &autumnClient{
		secretKey:  key,
		baseURL:    autumnDefaultBaseURL,
		apiVersion: autumnDefaultAPIVersion,
		http:       &http.Client{Timeout: autumnRequestTimeout},
	}
}

func (c *autumnClient) clock() time.Time {
	if c.now != nil {
		return c.now()
	}
	return time.Now()
}

func (c *autumnClient) cachedQueriesEntitlement(organizationID string, now time.Time) (queriesEntitlement, bool) {
	c.queriesMu.Lock()
	defer c.queriesMu.Unlock()
	entry, ok := c.queriesCache[organizationID]
	if !ok || !now.Before(entry.expires) {
		return queriesEntitlement{}, false
	}
	return entry, true
}

func (c *autumnClient) storeQueriesEntitlement(organizationID string, entry queriesEntitlement, now time.Time) {
	c.queriesMu.Lock()
	defer c.queriesMu.Unlock()
	if c.queriesCache == nil {
		c.queriesCache = make(map[string]queriesEntitlement)
	}
	if _, ok := c.queriesCache[organizationID]; !ok && len(c.queriesCache) >= queriesEntitlementCacheSize {
		for id, cached := range c.queriesCache {
			if !now.Before(cached.expires) {
				delete(c.queriesCache, id)
			}
		}
		if len(c.queriesCache) >= queriesEntitlementCacheSize {
			clear(c.queriesCache)
		}
	}
	c.queriesCache[organizationID] = entry
}

// queriesEnabled reports whether the workspace's plan includes Queries, reusing a recent answer.
// An error means Autumn could not answer, which callers keep apart from a plan without it.
func (c *autumnClient) queriesEnabled(ctx context.Context, organizationID string) (bool, error) {
	if c == nil || c.secretKey == "" {
		return false, nil
	}
	organizationID = strings.TrimSpace(organizationID)
	if organizationID == "" {
		return false, nil
	}
	now := c.clock()
	if entry, ok := c.cachedQueriesEntitlement(organizationID, now); ok {
		if entry.failed {
			return false, errEntitlementCheckFailed
		}
		return entry.enabled, nil
	}
	enabled, err := c.checkQueriesEntitlement(ctx, organizationID)
	switch {
	case err == nil:
		c.storeQueriesEntitlement(organizationID, queriesEntitlement{enabled: enabled, expires: now.Add(queriesEntitlementTTL)}, now)
	case ctx.Err() == nil:
		// A caller hanging up says nothing about Autumn, so only a real failure is reused.
		c.storeQueriesEntitlement(organizationID, queriesEntitlement{failed: true, expires: now.Add(queriesEntitlementFailureTTL)}, now)
	}
	return enabled, err
}

func (c *autumnClient) checkQueriesEntitlement(ctx context.Context, organizationID string) (bool, error) {
	body, err := json.Marshal(map[string]string{
		"customer_id": organizationID,
		"feature_id":  queriesBoardFeatureID,
	})
	if err != nil {
		return false, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/balances.check", bytes.NewReader(body))
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+c.secretKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Api-Version", c.apiVersion)
	res, err := c.http.Do(req)
	if err != nil {
		return false, fmt.Errorf("%w: %w", errEntitlementCheckFailed, err)
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 64*1024))
	if err != nil {
		return false, fmt.Errorf("%w: %w", errEntitlementCheckFailed, err)
	}
	if res.StatusCode >= http.StatusInternalServerError || res.StatusCode == http.StatusTooManyRequests {
		return false, fmt.Errorf("%w: status %d", errEntitlementCheckFailed, res.StatusCode)
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		// Autumn refused this customer or feature outright, as before: no Queries.
		return false, nil
	}
	var parsed struct {
		Allowed bool `json:"allowed"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return false, fmt.Errorf("%w: %w", errEntitlementCheckFailed, err)
	}
	return parsed.Allowed, nil
}

func (c *autumnClient) queriesEnabledForPermissions(ctx context.Context, organizationID string, permissions []string) entitlements {
	if !contains(permissions, "queries:read") {
		return entitlements{}
	}
	enabled, err := c.queriesEnabled(ctx, organizationID)
	if err != nil {
		return entitlements{QueriesUnknown: true, QueriesErr: err}
	}
	return entitlements{Queries: enabled}
}

func autumnClientFromEnv(apiKey string) *autumnClient {
	client := newAutumnClient(apiKey)
	if baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("AUTUMN_API_URL")), "/"); client != nil && baseURL != "" {
		client.baseURL = baseURL
	}
	return client
}

// errUsageCheckFailed means Autumn could not say whether the workspace has room.
var errUsageCheckFailed = errors.New("usage check failed")

// allowsUsage reports whether the workspace's balance for feature covers required units, as
// go-svc checks project creation.
func (c *autumnClient) allowsUsage(ctx context.Context, organizationID, featureID string, required float64) (bool, error) {
	body, err := json.Marshal(map[string]any{
		"customer_id":      organizationID,
		"feature_id":       featureID,
		"required_balance": required,
		"with_preview":     true,
	})
	if err != nil {
		return false, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/balances.check", bytes.NewReader(body))
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+c.secretKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Api-Version", c.apiVersion)
	res, err := c.http.Do(req)
	if err != nil {
		return false, errUsageCheckFailed
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 64*1024))
	if err != nil || res.StatusCode < 200 || res.StatusCode >= 300 {
		return false, errUsageCheckFailed
	}
	var parsed struct {
		Allowed bool `json:"allowed"`
	}
	if json.Unmarshal(raw, &parsed) != nil {
		return false, errUsageCheckFailed
	}
	return parsed.Allowed, nil
}
