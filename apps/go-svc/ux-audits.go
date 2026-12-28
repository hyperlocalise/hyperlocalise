package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/language"
)

const (
	workspaceUXAuditFlag       = "workspace-ux-audit"
	uxAuditMaxMarkets          = 16
	uxAuditStartPathTemplate   = "/api/internal/ux-audits/%s/start"
	uxAuditSuggestFetchTimeout = 12 * time.Second
)

// uxAuditStarter asks the web app to start the workflow of a queued UX audit. An error other than
// errWorkflowStartUnknown means the workflow did not start.
type uxAuditStarter interface {
	StartUXAudit(ctx context.Context, auditID string) error
}

type webUXAuditStarter struct{}

func (webUXAuditStarter) StartUXAudit(ctx context.Context, auditID string) error {
	return startWebWorkflow(ctx, nil, fmt.Sprintf(uxAuditStartPathTemplate, auditID))
}

// uxAuditAPI serves UX audits: a public website checked as visitors from several markets. The
// visits themselves are a workflow of the web app.
type uxAuditAPI struct {
	workspace *workspaceAPI
	starter   uxAuditStarter
	fetch     publicPageFetcher
	// allowAI refuses a workspace whose plan, settings or credit don't allow AI. Nil allows all.
	allowAI func(ctx context.Context, organizationID, projectID string) (status int, code, message string, ok bool)
}

func newUXAuditAPI(workspace *workspaceAPI, starter uxAuditStarter, ai *irisGenerationAPI) *uxAuditAPI {
	if starter == nil {
		starter = webUXAuditStarter{}
	}
	api := &uxAuditAPI{workspace: workspace, starter: starter, fetch: fetchPublicPage}
	if ai != nil {
		api.allowAI = ai.ensureAIAllowed
	}
	return api
}

func (api *uxAuditAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/ux-audits"
	read := func(a workspaceActor) bool { return a.canReadProjects() }
	write := func(a workspaceActor) bool { return a.canWriteProjects() }
	route := func(pattern string, allow func(workspaceActor) bool, fn func(*http.Request, workspaceActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.workspace.handleWithWorkspace(func(r *http.Request, a workspaceActor) (any, int, error) {
			if err := api.workspace.requireFlag(r.Context(), a, workspaceUXAuditFlag, "UX audits are not enabled for this workspace"); err != nil {
				return nil, 0, err
			}
			return fn(r, a)
		}, allow))
	}
	route("GET "+base+"/latest", read, api.latest)
	route("POST "+base, write, api.start)
	route("POST "+base+"/{auditId}/cancel", write, api.cancel)
	route("POST "+base+"/suggested-markets", write, api.suggestMarkets)
}

type uxAuditMarketInput struct {
	// Country is an ISO 3166-1 alpha-2 code, such as JP.
	Country string `json:"country"`
	// Locale is the language the visitor asks for, with the same country, such as ja-JP.
	Locale string `json:"locale"`
}

// parseUXAuditSite returns the page to start from and the host that names the site.
func parseUXAuditSite(raw string) (siteURL, siteKey string, err error) {
	siteKey, _, _, err = resolveLinkedDomainIdentity(raw)
	if err != nil {
		return "", "", err
	}
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return "", "", err
	}
	// Some sites answer on www. only, so the host stays as typed.
	parsed.Fragment = ""
	if parsed.Path == "" {
		parsed.Path = "/"
	}
	return parsed.String(), siteKey, nil
}

func validUXAuditMarkets(markets []uxAuditMarketInput) bool {
	if len(markets) == 0 || len(markets) > uxAuditMaxMarkets {
		return false
	}
	seen := map[string]bool{}
	for _, market := range markets {
		country, err := language.ParseRegion(market.Country)
		if err != nil || !country.IsCountry() || country.String() != market.Country || seen[market.Country] {
			return false
		}
		tag, err := language.Parse(market.Locale)
		if err != nil {
			return false
		}
		if region, confidence := tag.Region(); confidence != language.Exact || region != country {
			return false
		}
		seen[market.Country] = true
	}
	return true
}

func (api *uxAuditAPI) start(r *http.Request, a workspaceActor) (any, int, error) {
	var body struct {
		SiteURL string               `json:"siteUrl"`
		Markets []uxAuditMarketInput `json:"markets"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	siteURL, siteKey, err := parseUXAuditSite(body.SiteURL)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_site_url", "Enter the address of a public website.")
	}
	if !validUXAuditMarkets(body.Markets) {
		return nil, 0, workspaceFailure(400, "invalid_markets", fmt.Sprintf("Choose from 1 to %d different markets.", uxAuditMaxMarkets))
	}
	// The pages are judged by AI, so we don't visit a site for a workspace that can't use it.
	if api.allowAI != nil {
		if status, code, message, ok := api.allowAI(r.Context(), a.organizationID, ""); !ok {
			return nil, 0, workspaceFailure(status, code, message)
		}
	}
	countries, locales := make([]string, len(body.Markets)), make([]string, len(body.Markets))
	for i, market := range body.Markets {
		countries[i], locales[i] = market.Country, market.Locale
	}

	var auditID string
	err = pgx.BeginFunc(r.Context(), api.workspace.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `
			insert into ux_audits(organization_id, requested_by_user_id, site_url, site_key)
			values($1, $2, $3, $4) returning id`,
			a.organizationID, a.userID, siteURL, siteKey).Scan(&auditID); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `
			insert into ux_audit_markets(audit_id, country, locale, position)
			select $1, m.country, m.locale, m.position
			from unnest($2::text[], $3::text[]) with ordinality as m(country, locale, position)`,
			auditID, countries, locales)
		return err
	})
	if isUniqueViolation(err) {
		return nil, 0, workspaceFailure(409, "ux_audit_in_progress", "A UX audit is already running in this workspace.")
	}
	if err != nil {
		return nil, 0, err
	}

	// The audit is committed: a member who hangs up does not stop its start.
	ctx := context.WithoutCancel(r.Context())
	err = api.starter.StartUXAudit(ctx, auditID)
	if errors.Is(err, errWorkflowStartUnknown) {
		// The audit stays queued. If nothing picks it up, the member can cancel it.
		slog.WarnContext(ctx, "ux_audit_start_unknown", "organization_id", a.organizationID, "audit_id", auditID, "error", err)
	} else if err != nil {
		slog.ErrorContext(ctx, "ux_audit_start_failed", "organization_id", a.organizationID, "audit_id", auditID, "error", err)
		ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		// Nothing was checked, so nothing is kept: people see the start again, with the reason.
		if _, err := api.workspace.pool.Exec(ctx, `delete from ux_audits where id=$1 and status='queued'`, auditID); err != nil {
			slog.ErrorContext(ctx, "ux_audit_start_cleanup_failed", "audit_id", auditID, "error", err)
		}
		return nil, 0, workspaceFailure(503, "ux_audit_start_failed", "The UX audit could not be started. Try again.")
	}
	audit, err := api.load(r.Context(), a, auditID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"uxAudit": audit}, http.StatusAccepted, nil
}

func (api *uxAuditAPI) latest(r *http.Request, a workspaceActor) (any, int, error) {
	var auditID string
	err := api.workspace.pool.QueryRow(r.Context(), `
		select id from ux_audits where organization_id=$1 order by created_at desc limit 1`, a.organizationID).Scan(&auditID)
	if isNoRows(err) {
		return map[string]any{"uxAudit": nil}, http.StatusOK, nil
	}
	if err != nil {
		return nil, 0, err
	}
	audit, err := api.load(r.Context(), a, auditID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"uxAudit": audit}, http.StatusOK, nil
}

func (api *uxAuditAPI) cancel(r *http.Request, a workspaceActor) (any, int, error) {
	auditID := r.PathValue("auditId")
	if _, err := uuid.Parse(auditID); err != nil {
		return nil, 0, workspaceFailure(404, "ux_audit_not_found", "UX audit was not found.")
	}
	err := pgx.BeginFunc(r.Context(), api.workspace.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `
			update ux_audits set status='cancelled', completed_at=now(), updated_at=now()
			where id=$1 and organization_id=$2 and status in ('queued', 'checking')`, auditID, a.organizationID)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		_, err = tx.Exec(r.Context(), `
			update ux_audit_markets set status='not_finished', reason='cancelled', updated_at=now()
			where audit_id=$1 and status in ('queued', 'checking')`, auditID)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	// An audit that had just finished is returned as it is.
	audit, err := api.load(r.Context(), a, auditID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"uxAudit": audit}, http.StatusOK, nil
}

type uxAuditPublic struct {
	ID          string                `json:"id"`
	SiteKey     string                `json:"siteKey"`
	Status      string                `json:"status"`
	CompletedAt any                   `json:"completedAt"`
	PageCount   int                   `json:"pageCount"`
	Markets     []uxAuditMarketPublic `json:"markets"`
}

type uxAuditMarketPublic struct {
	Country  string                 `json:"country"`
	Locale   string                 `json:"locale"`
	Status   string                 `json:"status"`
	Reason   *string                `json:"reason"`
	Page     *string                `json:"page"`
	Device   *string                `json:"device"`
	Findings []uxAuditFindingPublic `json:"findings"`
}

type uxAuditCapturePublic struct {
	FileID string `json:"fileId"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type uxAuditFindingPublic struct {
	ID          string               `json:"id"`
	Title       string               `json:"title"`
	Headline    string               `json:"headline"`
	Reason      string               `json:"reason"`
	Advice      *string              `json:"advice"`
	Page        string               `json:"page"`
	PageURL     string               `json:"pageUrl"`
	Devices     []string             `json:"devices"`
	Impact      int                  `json:"impact"`
	Confidence  int                  `json:"confidence"`
	Ease        int                  `json:"ease"`
	Capture     uxAuditCapturePublic `json:"capture"`
	CaptureNote *string              `json:"captureNote"`
	Region      any                  `json:"region"`
	Element     *string              `json:"element"`
	Found       *string              `json:"found"`
	Expected    *string              `json:"expected"`
	VisitedAt   any                  `json:"visitedAt"`
	Response    *string              `json:"response"`
	LoadMs      *int                 `json:"loadMs"`
}

func (api *uxAuditAPI) load(ctx context.Context, a workspaceActor, auditID string) (*uxAuditPublic, error) {
	audit := &uxAuditPublic{Markets: []uxAuditMarketPublic{}}
	var completedAt *time.Time
	err := api.workspace.pool.QueryRow(ctx, `
		select a.id, a.site_key, a.status, a.completed_at,
			(select count(distinct (c.audit_market_id, c.url))
				from ux_audit_captures c join ux_audit_markets m on m.id=c.audit_market_id
				where m.audit_id=a.id)
		from ux_audits a where a.id=$1 and a.organization_id=$2`, auditID, a.organizationID).
		Scan(&audit.ID, &audit.SiteKey, &audit.Status, &completedAt, &audit.PageCount)
	if isNoRows(err) {
		return nil, workspaceFailure(404, "ux_audit_not_found", "UX audit was not found.")
	}
	if err != nil {
		return nil, err
	}
	audit.CompletedAt = isoTime(completedAt)

	places := map[string]int{}
	rows, err := api.workspace.pool.Query(ctx, `
		select id, country, locale, status, reason, current_page, current_device
		from ux_audit_markets where audit_id=$1 order by position`, auditID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		market := uxAuditMarketPublic{Findings: []uxAuditFindingPublic{}}
		if err := rows.Scan(&id, &market.Country, &market.Locale, &market.Status, &market.Reason, &market.Page, &market.Device); err != nil {
			return nil, err
		}
		places[id] = len(audit.Markets)
		audit.Markets = append(audit.Markets, market)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	found, err := api.workspace.pool.Query(ctx, `
		select f.audit_market_id, f.id, f.title, f.headline, f.reason, f.advice, c.page, c.url, f.devices,
			f.impact, f.confidence, f.ease, c.stored_file_id, c.width, c.height, f.capture_note, f.region,
			f.element, f.found, f.expected, c.created_at, c.response, c.load_ms
		from ux_audit_findings f
		join ux_audit_captures c on c.id=f.capture_id
		join ux_audit_markets m on m.id=f.audit_market_id
		where m.audit_id=$1
		order by c.position, f.created_at, f.id`, auditID)
	if err != nil {
		return nil, err
	}
	defer found.Close()
	for found.Next() {
		var marketID string
		var region []byte
		var visitedAt time.Time
		var f uxAuditFindingPublic
		if err := found.Scan(&marketID, &f.ID, &f.Title, &f.Headline, &f.Reason, &f.Advice, &f.Page, &f.PageURL, &f.Devices,
			&f.Impact, &f.Confidence, &f.Ease, &f.Capture.FileID, &f.Capture.Width, &f.Capture.Height, &f.CaptureNote, &region,
			&f.Element, &f.Found, &f.Expected, &visitedAt, &f.Response, &f.LoadMs); err != nil {
			return nil, err
		}
		f.Region, f.VisitedAt = rawJSON(region), isoTime(&visitedAt)
		if place, ok := places[marketID]; ok {
			audit.Markets[place].Findings = append(audit.Markets[place].Findings, f)
		}
	}
	return audit, found.Err()
}

var (
	hreflangLinkPattern = regexp.MustCompile(`(?i)<link\b[^>]*\bhreflang=["']([^"']+)`)
	htmlLangPattern     = regexp.MustCompile(`(?i)<html\b[^>]*\blang=["']([^"']+)`)
)

// uxAuditCountriesFromPage reads the countries a homepage says it is for, in the page's own order.
// A language alone, such as ja, stands for the country most of its speakers are in.
func uxAuditCountriesFromPage(html string) []string {
	matches := hreflangLinkPattern.FindAllStringSubmatch(html, -1)
	if len(matches) == 0 {
		matches = htmlLangPattern.FindAllStringSubmatch(html, 1)
	}
	countries, seen := []string{}, map[string]bool{}
	for _, match := range matches {
		value := strings.TrimSpace(match[1])
		if strings.EqualFold(value, "x-default") {
			continue
		}
		tag, err := language.Parse(value)
		if err != nil {
			continue
		}
		region, confidence := tag.Region()
		if confidence == language.No || !region.IsCountry() || seen[region.String()] {
			continue
		}
		seen[region.String()] = true
		countries = append(countries, region.String())
		if len(countries) == uxAuditMaxMarkets {
			break
		}
	}
	return countries
}

// suggestMarkets reads the homepage's own language links. It costs nothing, so it runs as soon as
// someone has typed a site.
func (api *uxAuditAPI) suggestMarkets(r *http.Request, _ workspaceActor) (any, int, error) {
	var body struct {
		SiteURL string `json:"siteUrl"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	siteURL, _, err := parseUXAuditSite(body.SiteURL)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_site_url", "Enter the address of a public website.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), uxAuditSuggestFetchTimeout)
	defer cancel()
	html, err := followPublicRedirects(ctx, siteURL, api.fetch, func(_, _ *url.URL) bool { return true })
	if err != nil {
		return nil, 0, workspaceFailure(422, "site_unreachable", "The website could not be read.")
	}
	return map[string]any{"countries": uxAuditCountriesFromPage(html)}, http.StatusOK, nil
}
