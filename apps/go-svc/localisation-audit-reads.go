package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/singleflight"
)

// What the public localisation audit pages read: one audit's report, the leaderboard, how many
// audits have each score, and the audits in the sitemap. Only the web server calls these routes,
// with the service token. Starting and running audits stays in the web app.

const (
	localisationAuditLeaderboardLimit = 200
	localisationAuditSitemapLimit     = 200

	localisationAuditScoresCacheTTL  = 5 * time.Minute // unless LOCALISATION_AUDIT_SCORES_CACHE_SECONDS is set
	localisationAuditSitemapCacheTTL = time.Hour
	localisationAuditCacheTimeout    = 100 * time.Millisecond
	localisationAuditLoadTimeout     = 10 * time.Second
	localisationAuditCachePrefix     = "go-svc:localisation-audit:v1:"

	// The same text as LOCALISATION_AUDIT_RECLAIM_BLOCKED_MESSAGE in the web app.
	localisationAuditBlockedMessage = "This domain blocked the audit browser, so the last run could not score it. Allow ordinary browser traffic to public pages through your firewall, CDN, bot protection, or login wall, then start a new audit."
)

// localisationAuditHasSuccessfulPageSQL is the web app's hasLocalisationAuditSuccessfulPage. Older
// reports can be built from refused pages only, and their scores must stay private.
// testdata/localisation-audits/published-cases.json holds the web app and this query to one rule.
const localisationAuditHasSuccessfulPageSQL = `exists (
  select 1
  from jsonb_array_elements(case when jsonb_typeof(a.report->'pages') = 'array' then a.report->'pages' else '[]'::jsonb end) as page
  where (page->>'status') ~ '^2[0-9][0-9]$'
)`

const localisationAuditScoredSQL = `a.status = 'succeeded' and a.score is not null and a.teaser is not null and ` + localisationAuditHasSuccessfulPageSQL

var localisationAuditSlugPattern = regexp.MustCompile(`^[a-z]+(?:-[a-z]+)*$`)

type localisationAuditCache interface {
	Get(context.Context, string) (string, error)
	Set(context.Context, string, string, time.Duration) error
}

type localisationAuditReadsAPI struct {
	pool dictionaryPool
	// cache is nil when Valkey is not configured.
	cache localisationAuditCache
	loads singleflight.Group
	// scoresTTL is how long the leaderboard and the score counts are kept.
	scoresTTL time.Duration
}

func newLocalisationAuditReadsAPI() *localisationAuditReadsAPI {
	return &localisationAuditReadsAPI{scoresTTL: localisationAuditScoresTTL(os.Getenv("LOCALISATION_AUDIT_SCORES_CACHE_SECONDS"))}
}

// localisationAuditScoresTTL is the normal time unless value is a whole number of seconds above 0.
// The e2e stack sets a short one, so that a test does not wait minutes for a new score.
func localisationAuditScoresTTL(value string) time.Duration {
	if value == "" {
		return localisationAuditScoresCacheTTL
	}
	seconds, err := strconv.Atoi(value)
	if err != nil || seconds <= 0 {
		slog.Warn("localisation_audit_scores_cache_seconds_invalid")
		return localisationAuditScoresCacheTTL
	}
	return time.Duration(seconds) * time.Second
}

func (api *localisationAuditReadsAPI) registerInternal(mux *http.ServeMux) {
	mux.HandleFunc("GET /internal/localisation-audits/by-slug/{domainSlug}", api.serve(api.bySlug))
	mux.HandleFunc("GET /internal/localisation-audits/leaderboard", api.serve(func(r *http.Request) (any, error) {
		return api.cached(r.Context(), "leaderboard", api.scoresTTL, api.leaderboard)
	}))
	mux.HandleFunc("GET /internal/localisation-audits/score-counts", api.serve(func(r *http.Request) (any, error) {
		return api.cached(r.Context(), "score-counts", api.scoresTTL, api.scoreCounts)
	}))
	mux.HandleFunc("GET /internal/localisation-audits/sitemap", api.serve(func(r *http.Request) (any, error) {
		return api.cached(r.Context(), "sitemap", localisationAuditSitemapCacheTTL, api.sitemap)
	}))
}

func (api *localisationAuditReadsAPI) serve(read func(*http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if api.pool == nil {
			writeWorkspaceError(w, r, workspaceFailure(503, "localisation_audits_unavailable", "Localisation audits are unavailable"))
			return
		}
		body, err := read(r)
		if err != nil {
			writeWorkspaceError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, body)
	}
}

type localisationAuditRecord struct {
	ID               string          `json:"id"`
	DomainKey        string          `json:"domainKey"`
	DomainSlug       string          `json:"domainSlug"`
	SourceURL        string          `json:"sourceUrl"`
	Status           string          `json:"status"`
	AttemptNumber    int             `json:"attemptNumber"`
	ProgressStage    *string         `json:"progressStage"`
	ProgressSnapshot json.RawMessage `json:"progressSnapshot"`
	Score            *int            `json:"score"`
	Teaser           json.RawMessage `json:"teaser"`
	Report           json.RawMessage `json:"report"`
	ErrorCode        *string         `json:"errorCode"`
	ErrorMessage     *string         `json:"errorMessage"`
	StatusUpdatedAt  time.Time       `json:"statusUpdatedAt"`
	LastAttemptAt    *time.Time      `json:"lastAttemptAt"`
	CompletedAt      *time.Time      `json:"completedAt"`
	CreatedAt        time.Time       `json:"createdAt"`
	UpdatedAt        time.Time       `json:"updatedAt"`
}

// bySlug reads one audit as the public may see it. It is never kept in Valkey: the web app keeps
// finished reports itself, and an unfinished one changes every few seconds.
func (api *localisationAuditReadsAPI) bySlug(r *http.Request) (any, error) {
	slug := r.PathValue("domainSlug")
	if !localisationAuditSlugPattern.MatchString(slug) {
		return nil, workspaceFailure(400, "invalid_domain_slug", "Domain slug is invalid")
	}
	var audit localisationAuditRecord
	var blocked bool
	err := api.pool.QueryRow(r.Context(), `
    select a.id::text, a.domain_key, a.domain_slug, a.source_url, a.status, a.attempt_number,
           a.progress_stage, a.progress_snapshot, a.score, a.teaser, a.report, a.error_code,
           a.error_message, a.status_updated_at, a.last_attempt_at, a.completed_at, a.created_at,
           a.updated_at,
           a.status = 'succeeded' and a.report is not null and not `+localisationAuditHasSuccessfulPageSQL+`
    from localisation_audits a
    where a.domain_slug = $1`, slug).Scan(
		&audit.ID, &audit.DomainKey, &audit.DomainSlug, &audit.SourceURL, &audit.Status, &audit.AttemptNumber,
		&audit.ProgressStage, &audit.ProgressSnapshot, &audit.Score, &audit.Teaser, &audit.Report, &audit.ErrorCode,
		&audit.ErrorMessage, &audit.StatusUpdatedAt, &audit.LastAttemptAt, &audit.CompletedAt, &audit.CreatedAt,
		&audit.UpdatedAt, &blocked)
	if isNoRows(err) {
		return nil, workspaceFailure(404, "localisation_audit_not_found", "Localisation audit not found")
	}
	if err != nil {
		return nil, err
	}
	if blocked {
		code, message := "crawl_blocked", localisationAuditBlockedMessage
		audit.Status = "blocked"
		audit.Score, audit.Teaser, audit.Report = nil, nil, nil
		audit.ErrorCode, audit.ErrorMessage = &code, &message
	}
	return map[string]any{"audit": audit}, nil
}

type localisationAuditLeaderboardEntry struct {
	DomainKey  string `json:"domainKey"`
	DomainSlug string `json:"domainSlug"`
	Score      int    `json:"score"`
	// CompanyName and LogoURL are as the audited site gave them. The web app cleans them.
	CompanyName        *string `json:"companyName"`
	LogoURL            *string `json:"logoUrl"`
	MethodologyVersion int     `json:"methodologyVersion"`
}

// leaderboard lists the scored audits, best first, whichever scoring rules gave the score.
func (api *localisationAuditReadsAPI) leaderboard(ctx context.Context) (any, error) {
	rows, err := api.pool.Query(ctx, `
    select a.domain_key, a.domain_slug, a.score, a.teaser->'companyProfile'->>'name',
           a.teaser->'companyProfile'->>'logoUrl', coalesce((a.teaser->>'methodologyVersion')::int, 1)
    from localisation_audits a
    where `+localisationAuditScoredSQL+`
    order by a.score desc, a.completed_at desc, a.domain_key asc
    limit $1`, localisationAuditLeaderboardLimit)
	return localisationAuditList("entries", rows, err, func(entry *localisationAuditLeaderboardEntry) []any {
		return []any{&entry.DomainKey, &entry.DomainSlug, &entry.Score, &entry.CompanyName, &entry.LogoURL, &entry.MethodologyVersion}
	})
}

type localisationAuditScoreCount struct {
	MethodologyVersion int `json:"methodologyVersion"`
	Score              int `json:"score"`
	Audits             int `json:"audits"`
}

// scoreCounts says how many audits have each score. Scores under different scoring rules are
// counted apart.
func (api *localisationAuditReadsAPI) scoreCounts(ctx context.Context) (any, error) {
	rows, err := api.pool.Query(ctx, `
    select coalesce((a.teaser->>'methodologyVersion')::int, 1) as methodology_version, a.score, count(*)::int
    from localisation_audits a
    where `+localisationAuditScoredSQL+`
    group by methodology_version, a.score
    order by methodology_version, a.score`)
	return localisationAuditList("counts", rows, err, func(count *localisationAuditScoreCount) []any {
		return []any{&count.MethodologyVersion, &count.Score, &count.Audits}
	})
}

type localisationAuditSitemapEntry struct {
	DomainSlug  string    `json:"domainSlug"`
	CompletedAt time.Time `json:"completedAt"`
}

// sitemap lists the audits that finished last.
func (api *localisationAuditReadsAPI) sitemap(ctx context.Context) (any, error) {
	rows, err := api.pool.Query(ctx, `
    select a.domain_slug, a.completed_at
    from localisation_audits a
    where a.status = 'succeeded' and a.completed_at is not null and `+localisationAuditHasSuccessfulPageSQL+`
    order by a.completed_at desc
    limit $1`, localisationAuditSitemapLimit)
	return localisationAuditList("audits", rows, err, func(entry *localisationAuditSitemapEntry) []any {
		return []any{&entry.DomainSlug, &entry.CompletedAt}
	})
}

func localisationAuditList[T any](name string, rows pgx.Rows, err error, fields func(*T) []any) (any, error) {
	if err != nil {
		return nil, err
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (T, error) {
		var item T
		return item, row.Scan(fields(&item)...)
	})
	if err != nil {
		return nil, err
	}
	return map[string][]T{name: list}, nil
}

// cached answers from Valkey, or runs load and keeps its result. Valkey is only a shortcut: when
// it fails or is slow, the answer comes from Postgres. Requests that miss at the same time share
// one load, which goes on if the request that started it is given up.
func (api *localisationAuditReadsAPI) cached(ctx context.Context, name string, ttl time.Duration, load func(context.Context) (any, error)) (any, error) {
	key := localisationAuditCachePrefix + name
	if value, ok := api.cacheGet(ctx, key); ok {
		return value, nil
	}
	loading := api.loads.DoChan(name, func() (any, error) {
		loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), localisationAuditLoadTimeout)
		defer cancel()
		value, err := load(loadCtx)
		if err != nil {
			return nil, err
		}
		payload, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		api.cacheSet(loadCtx, key, string(payload), ttl)
		return json.RawMessage(payload), nil
	})
	select {
	case result := <-loading:
		return result.Val, result.Err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (api *localisationAuditReadsAPI) cacheGet(ctx context.Context, key string) (json.RawMessage, bool) {
	if api.cache == nil {
		return nil, false
	}
	cacheCtx, cancel := context.WithTimeout(ctx, localisationAuditCacheTimeout)
	defer cancel()
	raw, err := api.cache.Get(cacheCtx, key)
	if err != nil || !json.Valid([]byte(raw)) {
		return nil, false
	}
	return json.RawMessage(raw), true
}

func (api *localisationAuditReadsAPI) cacheSet(ctx context.Context, key, value string, ttl time.Duration) {
	if api.cache == nil {
		return
	}
	cacheCtx, cancel := context.WithTimeout(ctx, localisationAuditCacheTimeout)
	defer cancel()
	if err := api.cache.Set(cacheCtx, key, value, ttl); err != nil {
		slog.WarnContext(ctx, "localisation_audit_cache_write_failed")
	}
}
