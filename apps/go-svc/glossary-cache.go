package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
)

const (
	GLOSSARY_READ_CACHE_TIMEOUT   = 100 * time.Millisecond
	GLOSSARY_CACHE_MUTATE_TIMEOUT = 200 * time.Millisecond
	GLOSSARY_CACHE_BYPASS_TIMEOUT = time.Second
	GLOSSARY_TERM_COUNT_CACHE_TTL = 10 * time.Minute
	GLOSSARY_COLLECTION_CACHE_TTL = 5 * time.Minute
	GLOSSARY_AUTHORS_CACHE_TTL    = 30 * time.Second
	GLOSSARY_CACHE_BYPASS_TTL     = GLOSSARY_TERM_COUNT_CACHE_TTL + time.Minute
	GLOSSARY_READ_CACHE_MAX_BYTES = 1 << 20
)

type glossaryReadCache interface {
	Get(context.Context, string) (string, error)
	GetMany(context.Context, ...string) (map[string]string, error)
	Set(context.Context, string, string, time.Duration) error
	Incr(context.Context, string) (int64, error)
	Del(context.Context, string) error
}

func glossaryRevisionKey(organizationID, glossaryID string) string {
	return "go-svc:glossary:v1:" + organizationID + ":" + glossaryID + ":rev"
}

func glossaryBypassKey(organizationID, glossaryID string) string {
	return "go-svc:glossary:v1:" + organizationID + ":" + glossaryID + ":bypass"
}

func glossaryCacheKey(organizationID, glossaryID string, rev int64, parts ...string) string {
	var b strings.Builder
	b.WriteString("go-svc:glossary:v1:")
	b.WriteString(organizationID)
	b.WriteByte(':')
	b.WriteString(glossaryID)
	b.WriteByte(':')
	b.WriteString(strconv.FormatInt(rev, 10))
	for _, part := range parts {
		b.WriteByte(':')
		b.WriteString(part)
	}
	return b.String()
}

// glossaryVersionedCacheKey includes the glossary row's updated_at so writers outside
// go-svc can invalidate cached reads without bumping the Valkey revision.
func glossaryVersionedCacheKey(organizationID, glossaryID string, rev int64, g glossaryRecord, parts ...string) string {
	keyParts := append([]string{glossaryContentVersion(g)}, parts...)
	return glossaryCacheKey(organizationID, glossaryID, rev, keyParts...)
}

func glossaryQueryDigest(parts ...string) string {
	sum := sha256.Sum256([]byte(strings.Join(parts, "\x00")))
	return hex.EncodeToString(sum[:16])
}

func (api *glossaryAPI) cacheGet(ctx context.Context, key string) (string, bool) {
	cacheCtx, cancel := context.WithTimeout(ctx, GLOSSARY_READ_CACHE_TIMEOUT)
	defer cancel()
	raw, err := api.readCache.Get(cacheCtx, key)
	return raw, err == nil && len(raw) > 0 && len(raw) <= GLOSSARY_READ_CACHE_MAX_BYTES
}

func (api *glossaryAPI) cacheSetTTL(ctx context.Context, key, value string, ttl, timeout time.Duration) error {
	if api.readCache == nil || len(value) == 0 || len(value) > GLOSSARY_READ_CACHE_MAX_BYTES {
		return nil
	}
	cacheCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	return api.readCache.Set(cacheCtx, key, value, ttl)
}

func (api *glossaryAPI) cacheSet(ctx context.Context, key, value string, ttl time.Duration) {
	if err := api.cacheSetTTL(ctx, key, value, ttl, GLOSSARY_READ_CACHE_TIMEOUT); err != nil {
		slog.WarnContext(ctx, "glossary_cache_write_failed")
	}
}

func (api *glossaryAPI) setGlossaryBypass(ctx context.Context, actor glossaryActor, glossaryID string, timeout time.Duration) error {
	return api.cacheSetTTL(ctx, glossaryBypassKey(actor.organizationID, glossaryID), "1", GLOSSARY_CACHE_BYPASS_TTL, timeout)
}

// bypassGlossaryCache makes reads skip the cache after its revision could not be raised. When
// Valkey does not answer within timeout, it tries once more in the background.
func (api *glossaryAPI) bypassGlossaryCache(ctx context.Context, actor glossaryActor, glossaryID string, timeout time.Duration) {
	if api.setGlossaryBypass(ctx, actor, glossaryID, timeout) == nil {
		return
	}
	task := background.Task{Name: "glossary_cache_bypass", Timeout: 2 * GLOSSARY_CACHE_BYPASS_TIMEOUT}
	backgroundWork.Go(ctx, task, func(ctx context.Context) {
		if err := api.setGlossaryBypass(ctx, actor, glossaryID, GLOSSARY_CACHE_BYPASS_TIMEOUT); err != nil {
			slog.WarnContext(ctx, "glossary_cache_bypass_failed")
		}
	})
}

// glossaryRevision returns the revision that keys the glossary's cached reads, or false when the
// cache must not be used.
func (api *glossaryAPI) glossaryRevision(ctx context.Context, organizationID, glossaryID string) (int64, bool) {
	if api.readCache == nil {
		return 0, false
	}
	key, bypassKey := glossaryRevisionKey(organizationID, glossaryID), glossaryBypassKey(organizationID, glossaryID)
	readCtx, cancelRead := context.WithTimeout(ctx, GLOSSARY_READ_CACHE_TIMEOUT)
	values, err := api.readCache.GetMany(readCtx, bypassKey, key)
	cancelRead()
	if err != nil || values[bypassKey] != "" {
		return 0, false
	}
	if raw, found := values[key]; found {
		rev, parseErr := strconv.ParseInt(raw, 10, 64)
		return rev, parseErr == nil && rev > 0
	}
	cacheCtx, cancel := context.WithTimeout(ctx, GLOSSARY_READ_CACHE_TIMEOUT)
	defer cancel()
	rev, incrErr := api.readCache.Incr(cacheCtx, key)
	if incrErr != nil || rev <= 0 {
		return 0, false
	}
	return rev, true
}

// bumpGlossaryCache marks the glossary changed by actor and drops its cached reads. Call it after
// every write to a glossary's content. The write waits for Valkey at most
// GLOSSARY_CACHE_MUTATE_TIMEOUT: updated_at, which it sets first, already keys the cached reads.
func (api *glossaryAPI) bumpGlossaryCache(ctx context.Context, actor glossaryActor, glossaryID string) {
	if api.pool != nil {
		if _, err := api.pool.Exec(ctx, `update glossaries set updated_at=now(), updated_by_user_id=$3 where id=$1 and organization_id=$2`, glossaryID, actor.organizationID, actor.userID); err != nil {
			slog.WarnContext(ctx, "glossary_touch_failed")
		}
	}
	if api.readCache == nil {
		return
	}
	cacheCtx, cancel := context.WithTimeout(ctx, GLOSSARY_CACHE_MUTATE_TIMEOUT)
	defer cancel()
	key := glossaryRevisionKey(actor.organizationID, glossaryID)
	for range 2 {
		if _, err := api.readCache.Incr(cacheCtx, key); err != nil {
			continue
		}
		if err := api.readCache.Del(cacheCtx, glossaryBypassKey(actor.organizationID, glossaryID)); err != nil {
			slog.WarnContext(ctx, "glossary_cache_bypass_clear_failed")
		}
		return
	}
	slog.WarnContext(ctx, "glossary_cache_bump_failed")
	deadline, _ := cacheCtx.Deadline()
	api.bypassGlossaryCache(ctx, actor, glossaryID, time.Until(deadline))
}

func (api *glossaryAPI) cachedJSON(ctx context.Context, key string, ttl time.Duration, load func() (any, int, error)) (any, int, error) {
	if raw, ok := api.cacheGet(ctx, key); ok {
		var value any
		if json.Unmarshal([]byte(raw), &value) == nil && value != nil {
			return value, 200, nil
		}
	}
	value, status, err := load()
	if err != nil || status != 200 {
		return value, status, err
	}
	payload, marshalErr := json.Marshal(value)
	if marshalErr == nil {
		api.cacheSet(ctx, key, string(payload), ttl)
	}
	return value, status, nil
}

// glossaryContentVersion keys cached reads to the glossary row's updated_at as well as the
// Valkey revision. Writers outside go-svc (the interchange lambda and the public API) cannot bump
// the revision, so they bump updated_at instead and the next read misses the stale entries.
//
// It also holds the languages the reader is limited to: everyone in the workspace shares the
// cache, so a reader with fewer languages must not be served what someone else loaded.
func glossaryContentVersion(g glossaryRecord) string {
	version := "u" + g.UpdatedAt
	if g.readLocales != nil {
		version += ":l" + glossaryQueryDigest(g.readLocales...)
	}
	return version
}

func (api *glossaryAPI) cachedGlossaryJSON(ctx context.Context, actor glossaryActor, g glossaryRecord, ttl time.Duration, parts []string, load func() (any, int, error)) (any, int, error) {
	rev, ok := api.glossaryRevision(ctx, actor.organizationID, g.ID)
	if !ok {
		return load()
	}
	return api.cachedJSON(ctx, glossaryVersionedCacheKey(actor.organizationID, g.ID, rev, g, parts...), ttl, load)
}

func (api *glossaryAPI) cachedGlossaryTermCount(ctx context.Context, actor glossaryActor, g glossaryRecord) (int, error) {
	glossaryID := g.ID
	rev, ok := api.glossaryRevision(ctx, actor.organizationID, glossaryID)
	if !ok {
		return api.glossaryTermCount(ctx, g)
	}
	key := glossaryVersionedCacheKey(actor.organizationID, glossaryID, rev, g, "term-count")
	if raw, found := api.cacheGet(ctx, key); found {
		var count int
		if json.Unmarshal([]byte(raw), &count) == nil && count >= 0 {
			return count, nil
		}
	}
	count, err := api.glossaryTermCount(ctx, g)
	if err != nil {
		return 0, err
	}
	payload, marshalErr := json.Marshal(count)
	if marshalErr == nil {
		api.cacheSet(ctx, key, string(payload), GLOSSARY_TERM_COUNT_CACHE_TTL)
	}
	return count, nil
}

func glossaryPageDigest(r *http.Request) string {
	query := r.URL.Query()
	if len(query) == 0 {
		return glossaryQueryDigest()
	}
	keys := make([]string, 0, len(query))
	for key := range query {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, key := range keys {
		parts = append(parts, key+"="+strings.Join(query[key], "\x1f"))
	}
	return glossaryQueryDigest(parts...)
}
