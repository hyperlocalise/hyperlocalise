package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func localisationAuditGet(t *testing.T, api *localisationAuditReadsAPI, path string, token string) *httptest.ResponseRecorder {
	t.Helper()
	mux := http.NewServeMux()
	api.registerInternal(mux)
	req := httptest.NewRequest(http.MethodGet, "/internal/localisation-audits/"+path, nil)
	req.Header.Set(serverCallTokenHeader, token)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func localisationAuditRead(t *testing.T, api *localisationAuditReadsAPI, path string, dest any) {
	t.Helper()
	rec := localisationAuditGet(t, api, path, serverCallToken())
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), dest))
}

func localisationAuditTestSlug(prefix string) string {
	return prefix + "-" + strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return 'g' + r - '0'
		}
		return r
	}, strings.ReplaceAll(uuid.NewString(), "-", ""))
}

type localisationAuditSeed struct {
	status, teaser, report string
	score                  *int
	completedAt            *time.Time
}

func seedLocalisationAudit(t *testing.T, pool *pgxpool.Pool, slug string, seed localisationAuditSeed) {
	t.Helper()
	_, err := pool.Exec(t.Context(), `
        insert into localisation_audits (domain_key, domain_slug, source_url, status, score, teaser, report, completed_at)
        values ($1, $1, 'https://' || $1 || '.example/', $2, $3, nullif($4, '')::jsonb, nullif($5, '')::jsonb, $6)`,
		slug, seed.status, seed.score, seed.teaser, seed.report, seed.completedAt)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), `delete from localisation_audits where domain_slug = $1`, slug)
		require.NoError(t, err)
	})
}

func TestLocalisationAuditReadsNeedTheServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	for _, path := range []string{"by-slug/acme-example", "leaderboard", "score-counts", "sitemap"} {
		require.Equal(t, http.StatusUnauthorized, localisationAuditGet(t, &localisationAuditReadsAPI{}, path, "wrong").Code, path)
		require.Equal(t, http.StatusServiceUnavailable, localisationAuditGet(t, &localisationAuditReadsAPI{}, path, serverCallToken()).Code, path)
	}
	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	require.Equal(t, http.StatusUnauthorized, localisationAuditGet(t, &localisationAuditReadsAPI{}, "leaderboard", serverCallToken()).Code)
}

func TestLocalisationAuditBySlug(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	pool, _ := testenv.Open(t)
	api := &localisationAuditReadsAPI{pool: pool}

	t.Run("a finished audit", func(t *testing.T) {
		slug, score := localisationAuditTestSlug("finished"), 82
		completedAt := time.Date(2026, 12, 1, 2, 3, 4, 567_000_000, time.UTC)
		seedLocalisationAudit(t, pool, slug, localisationAuditSeed{
			status: "succeeded", score: &score, teaser: `{"score":82}`,
			report: `{"score":82,"pages":[{"status":200}]}`, completedAt: &completedAt,
		})
		var body struct{ Audit map[string]any }
		localisationAuditRead(t, api, "by-slug/"+slug, &body)
		require.Equal(t, "succeeded", body.Audit["status"])
		require.EqualValues(t, 82, body.Audit["score"])
		require.Equal(t, "2026-12-01T02:03:04.567Z", body.Audit["completedAt"])
		require.Equal(t, map[string]any{"score": float64(82)}, body.Audit["teaser"])
		require.Nil(t, body.Audit["progressSnapshot"])
		for _, private := range []string{"organizationId", "linkedDomainId", "workflowRunId", "runSource"} {
			require.NotContains(t, body.Audit, private)
		}
	})
	t.Run("an unknown slug", func(t *testing.T) {
		rec := localisationAuditGet(t, api, "by-slug/"+localisationAuditTestSlug("unknown"), serverCallToken())
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), "localisation_audit_not_found")
	})
	t.Run("an invalid slug", func(t *testing.T) {
		rec := localisationAuditGet(t, api, "by-slug/Acme.example", serverCallToken())
		require.Equal(t, http.StatusBadRequest, rec.Code)
	})
}

// The web app's report-coverage.published-cases.test.ts reads the same file.
func TestLocalisationAuditPublishedCases(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	raw, err := os.ReadFile("testdata/localisation-audits/published-cases.json")
	require.NoError(t, err)
	var file struct {
		Blocked struct{ ErrorCode, ErrorMessage string }
		Cases   []struct {
			Name, Status, Published string
			Report                  json.RawMessage
		}
	}
	require.NoError(t, json.Unmarshal(raw, &file))
	require.NotEmpty(t, file.Cases)
	pool, _ := testenv.Open(t)
	api := &localisationAuditReadsAPI{pool: pool}

	for _, tc := range file.Cases {
		t.Run(tc.Name, func(t *testing.T) {
			slug, score, report := localisationAuditTestSlug("case"), 80, string(tc.Report)
			if report == "null" {
				report = ""
			}
			completedAt := time.Now()
			seedLocalisationAudit(t, pool, slug, localisationAuditSeed{
				status: tc.Status, score: &score, teaser: `{"score":80}`, report: report, completedAt: &completedAt,
			})
			var body struct{ Audit localisationAuditRecord }
			localisationAuditRead(t, api, "by-slug/"+slug, &body)
			require.Equal(t, tc.Published, body.Audit.Status)
			if tc.Published == "blocked" {
				require.Nil(t, body.Audit.Score)
				require.Equal(t, "null", string(body.Audit.Teaser))
				require.Equal(t, "null", string(body.Audit.Report))
				require.Equal(t, file.Blocked.ErrorCode, *body.Audit.ErrorCode)
				require.Equal(t, file.Blocked.ErrorMessage, *body.Audit.ErrorMessage)
			} else {
				require.Equal(t, 80, *body.Audit.Score)
			}

			listed := tc.Published == "succeeded" && report != ""
			var leaderboard struct {
				Entries []localisationAuditLeaderboardEntry
			}
			localisationAuditRead(t, api, "leaderboard", &leaderboard)
			require.Equal(t, listed, containsLocalisationAudit(leaderboard.Entries, func(e localisationAuditLeaderboardEntry) bool { return e.DomainSlug == slug }))
			var sitemap struct {
				Audits []localisationAuditSitemapEntry
			}
			localisationAuditRead(t, api, "sitemap", &sitemap)
			require.Equal(t, listed, containsLocalisationAudit(sitemap.Audits, func(e localisationAuditSitemapEntry) bool { return e.DomainSlug == slug }))
		})
	}
}

func containsLocalisationAudit[T any](list []T, match func(T) bool) bool {
	for _, item := range list {
		if match(item) {
			return true
		}
	}
	return false
}

func TestLocalisationAuditLeaderboardAndCounts(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	pool, _ := testenv.Open(t)
	api := &localisationAuditReadsAPI{pool: pool}
	// Scores above 100 do not exist, so only this test's audits have them.
	high, low := 1_000_002, 1_000_001
	older, newer := time.Now().Add(-time.Hour), time.Now()
	const report = `{"pages":[{"status":200}]}`
	first, second, third := localisationAuditTestSlug("first"), localisationAuditTestSlug("second"), localisationAuditTestSlug("third")
	seedLocalisationAudit(t, pool, third, localisationAuditSeed{status: "succeeded", score: &low, teaser: `{}`, report: report, completedAt: &older})
	seedLocalisationAudit(t, pool, second, localisationAuditSeed{status: "succeeded", score: &low, teaser: `{"methodologyVersion":2}`, report: report, completedAt: &newer})
	seedLocalisationAudit(t, pool, first, localisationAuditSeed{
		status: "succeeded", score: &high, report: report, completedAt: &older,
		teaser: `{"methodologyVersion":1,"companyProfile":{"name":"First","logoUrl":"https://first.example/logo.png"}}`,
	})

	var leaderboard struct {
		Entries []localisationAuditLeaderboardEntry
	}
	localisationAuditRead(t, api, "leaderboard", &leaderboard)
	require.GreaterOrEqual(t, len(leaderboard.Entries), 3)
	name, logo := "First", "https://first.example/logo.png"
	require.Equal(t, []localisationAuditLeaderboardEntry{
		{DomainKey: first, DomainSlug: first, Score: high, CompanyName: &name, LogoURL: &logo, MethodologyVersion: 1},
		{DomainKey: second, DomainSlug: second, Score: low, MethodologyVersion: 2},
		{DomainKey: third, DomainSlug: third, Score: low, MethodologyVersion: 1},
	}, leaderboard.Entries[:3])

	var counts struct{ Counts []localisationAuditScoreCount }
	localisationAuditRead(t, api, "score-counts", &counts)
	require.Subset(t, counts.Counts, []localisationAuditScoreCount{
		{MethodologyVersion: 1, Score: low, Audits: 1},
		{MethodologyVersion: 2, Score: low, Audits: 1},
		{MethodologyVersion: 1, Score: high, Audits: 1},
	})
}

type localisationAuditCacheStub struct {
	get func(context.Context, string) (string, error)
	set func(context.Context, string, string, time.Duration) error
}

func (c localisationAuditCacheStub) Get(ctx context.Context, key string) (string, error) {
	return c.get(ctx, key)
}

func (c localisationAuditCacheStub) Set(ctx context.Context, key, value string, ttl time.Duration) error {
	return c.set(ctx, key, value, ttl)
}

func TestLocalisationAuditCachedKeepsTheResultInValkey(t *testing.T) {
	_, cache := testenv.Open(t)
	name := "test-" + uuid.NewString()
	t.Cleanup(func() { _ = cache.Del(context.Background(), localisationAuditCachePrefix+name) })
	var loads atomic.Int32
	load := func(context.Context) (any, error) {
		loads.Add(1)
		return map[string]int{"value": 1}, nil
	}
	// Two APIs stand for two tasks: they share Valkey only.
	for range 2 {
		value, err := (&localisationAuditReadsAPI{cache: cache}).cached(t.Context(), name, time.Minute, load)
		require.NoError(t, err)
		require.JSONEq(t, `{"value":1}`, string(value.(json.RawMessage)))
	}
	require.EqualValues(t, 1, loads.Load())
}

func TestLocalisationAuditCachedWorksWithoutValkey(t *testing.T) {
	load := func(context.Context) (any, error) { return 1, nil }
	slow := func(ctx context.Context) error {
		<-ctx.Done()
		return ctx.Err()
	}
	caches := map[string]localisationAuditCache{
		"not configured": nil,
		"failing": localisationAuditCacheStub{
			get: func(context.Context, string) (string, error) { return "", errors.New("down") },
			set: func(context.Context, string, string, time.Duration) error { return errors.New("down") },
		},
		"not answering": localisationAuditCacheStub{
			get: func(ctx context.Context, _ string) (string, error) { return "", slow(ctx) },
			set: func(ctx context.Context, _, _ string, _ time.Duration) error { return slow(ctx) },
		},
		"holding a broken value": localisationAuditCacheStub{
			get: func(context.Context, string) (string, error) { return `{"value":`, nil },
			set: func(context.Context, string, string, time.Duration) error { return nil },
		},
	}
	for name, cache := range caches {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				started := time.Now()
				value, err := (&localisationAuditReadsAPI{cache: cache}).cached(t.Context(), "leaderboard", time.Minute, load)
				require.NoError(t, err)
				require.Equal(t, "1", string(value.(json.RawMessage)))
				require.LessOrEqual(t, time.Since(started), 2*localisationAuditCacheTimeout)
			})
		})
	}
}

func TestLocalisationAuditCachedDoesNotKeepAFailure(t *testing.T) {
	stored := 0
	api := &localisationAuditReadsAPI{cache: localisationAuditCacheStub{
		get: func(context.Context, string) (string, error) { return "", errors.New("miss") },
		set: func(context.Context, string, string, time.Duration) error { stored++; return nil },
	}}
	_, err := api.cached(t.Context(), "leaderboard", time.Minute, func(context.Context) (any, error) { return nil, errors.New("database is down") })
	require.ErrorContains(t, err, "database is down")
	require.Zero(t, stored)
	_, err = api.cached(t.Context(), "leaderboard", time.Minute, func(context.Context) (any, error) { return 1, nil })
	require.NoError(t, err)
	require.Equal(t, 1, stored)
}

func TestLocalisationAuditCachedSharesOneLoad(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		api := &localisationAuditReadsAPI{}
		loads := 0
		load := func(ctx context.Context) (any, error) {
			loads++
			select {
			case <-time.After(time.Second):
				return 1, nil
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		// The first request gives up. The others still get the result of the load it started.
		first, giveUp := context.WithCancel(t.Context())
		errs := make(chan error, 10)
		go func() {
			_, err := api.cached(first, "leaderboard", time.Minute, load)
			errs <- err
		}()
		synctest.Wait()
		for range 9 {
			go func() {
				_, err := api.cached(t.Context(), "leaderboard", time.Minute, load)
				errs <- err
			}()
		}
		synctest.Wait()
		giveUp()
		require.ErrorIs(t, <-errs, context.Canceled)
		for range 9 {
			require.NoError(t, <-errs)
		}
		require.Equal(t, 1, loads)
	})
}

func TestLocalisationAuditScoresTTL(t *testing.T) {
	for value, want := range map[string]time.Duration{
		"":    5 * time.Minute,
		"1":   time.Second,
		"0":   5 * time.Minute,
		"-1":  5 * time.Minute,
		"two": 5 * time.Minute,
	} {
		require.Equal(t, want, localisationAuditScoresTTL(value), value)
	}
}
