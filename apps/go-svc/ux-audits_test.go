package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type fakeUXAuditStarter struct {
	auditIDs []string
	err      error
}

func (f *fakeUXAuditStarter) StartUXAudit(_ context.Context, auditID string) error {
	f.auditIDs = append(f.auditIDs, auditID)
	return f.err
}

func uxAuditHandler(t *testing.T, role string, enabled bool) (*testenv.Scope, *handler, *fakeUXAuditStarter) {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role})
	h := workspaceHandler(scope, role, stubWorkspaceFlags{enabled: enabled})
	starter := &fakeUXAuditStarter{}
	h.uxAudits = starter
	return scope, h, starter
}

func decodeUXAudit(t *testing.T, body []byte) *uxAuditPublic {
	t.Helper()
	var payload struct {
		UXAudit *uxAuditPublic `json:"uxAudit"`
	}
	require.NoError(t, json.Unmarshal(body, &payload))
	return payload.UXAudit
}

const twoUXAuditMarkets = `{"siteUrl":"www.example.com/shop?x=1#top","markets":[{"country":"JP","locale":"ja-JP"},{"country":"BR","locale":"pt-BR"}]}`

func TestUXAuditStartReadAndCancel(t *testing.T) {
	scope, h, starter := uxAuditHandler(t, "admin", true)

	none := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.Equal(t, http.StatusOK, none.Code, none.Body.String())
	require.JSONEq(t, `{"uxAudit":null}`, none.Body.String())

	start := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusAccepted, start.Code, start.Body.String())
	audit := decodeUXAudit(t, start.Body.Bytes())
	require.Equal(t, []string{audit.ID}, starter.auditIDs)
	require.Equal(t, "example.com", audit.SiteKey)
	require.Equal(t, "queued", audit.Status)
	require.Len(t, audit.Markets, 2)
	require.Equal(t, "JP", audit.Markets[0].Country)
	require.Equal(t, "pt-BR", audit.Markets[1].Locale)
	var siteURL string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select site_url from ux_audits where id=$1`, audit.ID).Scan(&siteURL))
	require.Equal(t, "https://www.example.com/shop?x=1", siteURL)

	again := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusConflict, again.Code, again.Body.String())
	require.Contains(t, again.Body.String(), "ux_audit_in_progress")

	// A market that was done before the audit is cancelled keeps its result.
	_, err := scope.Pool.Exec(t.Context(), `update ux_audit_markets set status='checked' where audit_id=$1 and country='JP'`, audit.ID)
	require.NoError(t, err)
	cancel := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits/"+audit.ID+"/cancel"), "")
	require.Equal(t, http.StatusOK, cancel.Code, cancel.Body.String())
	cancelled := decodeUXAudit(t, cancel.Body.Bytes())
	require.Equal(t, "cancelled", cancelled.Status)
	require.NotNil(t, cancelled.CompletedAt)
	require.Equal(t, "checked", cancelled.Markets[0].Status)
	require.Equal(t, "not_finished", cancelled.Markets[1].Status)
	require.Equal(t, "cancelled", *cancelled.Markets[1].Reason)

	next := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusAccepted, next.Code, next.Body.String())

	missing := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits/not-a-uuid/cancel"), "")
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())
}

func TestUXAuditReturnsProblemsWithTheirCapture(t *testing.T) {
	scope, h, _ := uxAuditHandler(t, "admin", true)
	start := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	audit := decodeUXAudit(t, start.Body.Bytes())

	problemID := seedUXAuditFinding(t, scope, audit.ID, "JP", "", 8)

	latest := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.Equal(t, http.StatusOK, latest.Code, latest.Body.String())
	got := decodeUXAudit(t, latest.Body.Bytes())
	require.Equal(t, 1, got.PageCount)
	require.Empty(t, got.Markets[1].Findings)
	require.Len(t, got.Markets[0].Findings, 1)
	finding := got.Markets[0].Findings[0]
	require.Equal(t, "pricing", finding.Page)
	require.Equal(t, problemID, finding.ProblemID)
	require.False(t, finding.Dismissed)
	require.JSONEq(t, `[]`, string(finding.Issues))
	require.Equal(t, []string{"phone", "desktop"}, finding.Devices)
	require.Equal(t, uxAuditCapturePublic{FileID: "file_" + audit.ID, Width: 390, Height: 2000}, finding.Capture)

	// Another workspace's members can't reach it.
	other, otherHandler, _ := uxAuditHandler(t, "admin", true)
	foreign := workspaceRequest(t, otherHandler, other, http.MethodPost, other.OrgPath("/ux-audits/"+audit.ID+"/cancel"), "")
	require.Equal(t, http.StatusNotFound, foreign.Code, foreign.Body.String())
	foreign = workspaceRequest(t, otherHandler, other, http.MethodPost, other.OrgPath("/ux-audits/problems/"+problemID+"/dismiss"), "")
	require.Equal(t, http.StatusNotFound, foreign.Code, foreign.Body.String())

	// What someone decided shows in the audit, until they undo it.
	dismiss := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits/problems/"+problemID+"/dismiss"), "")
	require.Equal(t, http.StatusOK, dismiss.Code, dismiss.Body.String())
	require.True(t, decodeUXAudit(t, dismiss.Body.Bytes()).Markets[0].Findings[0].Dismissed)
	restore := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits/problems/"+problemID+"/restore"), "")
	require.Equal(t, http.StatusOK, restore.Code, restore.Body.String())
	require.False(t, decodeUXAudit(t, restore.Body.Bytes()).Markets[0].Findings[0].Dismissed)
}

// seedUXAuditFinding adds what a visit to a market found, and returns its problem. An empty
// problemID makes a new one.
func seedUXAuditFinding(t *testing.T, scope *testenv.Scope, auditID, country, problemID string, impact int) string {
	t.Helper()
	if problemID == "" {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			insert into ux_audit_problems(organization_id, site_key, country)
			select organization_id, site_key, $2 from ux_audits where id=$1 returning id`, auditID, country).Scan(&problemID))
	}
	fileID := "file_" + auditID
	_, err := scope.Pool.Exec(t.Context(), `
		insert into stored_files(id, organization_id, role, source_kind, storage_provider, storage_url, storage_key, filename, content_type, byte_size, sha256)
		values($1, $2, 'output', 'job_output', 's3', 'https://files.example/'||$1::text, 'key-'||$1::text, 'page.jpg', 'image/jpeg', 1, 'x')
		on conflict do nothing`, fileID, scope.OrganizationID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
		with market as (select id from ux_audit_markets where audit_id=$1 and country=$2), made as (
			insert into ux_audit_captures(audit_market_id, stored_file_id, url, page, device, position, width, height, evidence)
			select id, $3, 'https://example.com/pricing', 'pricing', 'phone', 0, 390, 2000, '{}'::jsonb from market
			on conflict do nothing returning id, audit_market_id
		), capture as (
			select id, audit_market_id from made
			union select c.id, c.audit_market_id from ux_audit_captures c join market on market.id=c.audit_market_id
		)
		insert into ux_audit_findings(audit_market_id, capture_id, problem_id, is_new, category, title, headline, reason, devices, impact, confidence, ease, region)
		select audit_market_id, id, $4, false, 'prices', 'Prices show in US dollars', 'Japan sees US dollars', 'r', '{phone,desktop}', $5, 9, 5, '{"x":0,"y":0.1,"width":1,"height":0.1}'
		from capture`, auditID, country, fileID, problemID, impact)
	require.NoError(t, err)
	return problemID
}

func finishUXAudit(t *testing.T, scope *testenv.Scope, auditID string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update ux_audits set status='finished', completed_at=now() where id=$1`, auditID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update ux_audit_markets set status='checked' where audit_id=$1`, auditID)
	require.NoError(t, err)
}

func verifyUXAuditSite(t *testing.T, scope *testenv.Scope, status string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into linked_domains(id, organization_id, created_by_user_id, domain_key, domain_slug, source_url, status, verification_token)
		values(gen_random_uuid(), $1, $2, 'example.com', 'example-com', 'https://example.com/', $3, 'token')
		on conflict (organization_id, domain_key) do update set status=excluded.status`, scope.OrganizationID, scope.UserID, status)
	require.NoError(t, err)
}

func TestUXAuditComparesWithTheCheckBefore(t *testing.T) {
	scope, h, _ := uxAuditHandler(t, "admin", true)
	start := func() string {
		rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		return decodeUXAudit(t, rec.Body.Bytes()).ID
	}
	first := start()
	stays := seedUXAuditFinding(t, scope, first, "JP", "", 8)
	gone := seedUXAuditFinding(t, scope, first, "JP", "", 6)
	notSeen := seedUXAuditFinding(t, scope, first, "JP", "", 5)
	dismissed := seedUXAuditFinding(t, scope, first, "JP", "", 4)
	finishUXAudit(t, scope, first)

	second := start()
	seedUXAuditFinding(t, scope, second, "JP", stays, 8)
	seedUXAuditFinding(t, scope, second, "JP", dismissed, 4)
	finishUXAudit(t, scope, second)
	_, err := scope.Pool.Exec(t.Context(), `
		update ux_audit_problems set fixed_by_market_id=(select id from ux_audit_markets where audit_id=$2 and country='JP') where id=$1`, gone, second)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update ux_audit_problems set dismissed_at=now() where id=$1`, dismissed)
	require.NoError(t, err)

	latest := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	market := decodeUXAudit(t, latest.Body.Bytes()).Markets[0]
	require.Equal(t, []uxAuditFixedPublic{{ProblemID: gone, Title: "Prices show in US dollars", Page: "pricing"}}, market.Fixed)
	require.NotNil(t, market.Previous, latest.Body.String())
	require.False(t, market.Previous.IncludedCheckout)
	// The one that this audit couldn't look at again and the dismissed one stay out of the comparison.
	require.ElementsMatch(t, []uxAuditRatingPublic{{Impact: 8, Confidence: 9}, {Impact: 6, Confidence: 9}}, market.Previous.Ratings)
	require.NotEmpty(t, notSeen)
}

const uxAuditWithCheckout = `{"siteUrl":"example.com","markets":[{"country":"JP","locale":"ja-JP"}],"includesCheckout":true,"repeatsWeekly":true}`

func TestUXAuditChecksCheckoutOnlyOnVerifiedSites(t *testing.T) {
	scope, h, starter := uxAuditHandler(t, "admin", true)
	site := func() string {
		return workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/site?url=https://www.example.com/a"), "").Body.String()
	}
	verifyUXAuditSite(t, scope, "pending_verification")
	rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), uxAuditWithCheckout)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "ux_audit_site_not_verified")
	require.Empty(t, starter.auditIDs)
	require.JSONEq(t, `{"verified":false}`, site())

	verifyUXAuditSite(t, scope, "verified")
	require.JSONEq(t, `{"verified":true}`, site())
	rec = workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), uxAuditWithCheckout)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	audit := decodeUXAudit(t, rec.Body.Bytes())
	require.True(t, audit.IncludesCheckout)
	require.True(t, audit.SiteVerified)
}

func TestUXAuditRepeatsEveryWeek(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	scope, h, starter := uxAuditHandler(t, "admin", true)
	verifyUXAuditSite(t, scope, "verified")
	// Schedules that other tests left behind.
	_, err := scope.Pool.Exec(t.Context(), `delete from ux_audit_schedules`)
	require.NoError(t, err)

	latest := func() *uxAuditPublic {
		return decodeUXAudit(t, workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "").Body.Bytes())
	}
	runDue := func() string {
		req := httptest.NewRequest(http.MethodPost, "/internal/ux-audits/run-due", nil)
		req.Header.Set(serverCallTokenHeader, serverCallToken())
		rec := httptest.NewRecorder()
		mux := http.NewServeMux()
		registerRoutes(mux, h, stubSessionVerifier{})
		mux.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	due := func() {
		_, err := scope.Pool.Exec(t.Context(), `update ux_audit_schedules set next_run_at=now() - interval '8 days' where organization_id=$1`, scope.OrganizationID)
		require.NoError(t, err)
	}
	nextRunIn := func() time.Duration {
		var next time.Time
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select next_run_at from ux_audit_schedules where organization_id=$1`, scope.OrganizationID).Scan(&next))
		return time.Until(next)
	}

	rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), uxAuditWithCheckout)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.NotNil(t, decodeUXAudit(t, rec.Body.Bytes()).NextRunAt)
	require.JSONEq(t, `{"started":0,"postponed":0}`, runDue())

	// The first audit still runs, so the weekly one waits a few hours.
	due()
	require.JSONEq(t, `{"started":0,"postponed":1}`, runDue())
	require.InDelta(t, uxAuditScheduleRetry.Hours(), nextRunIn().Hours(), 1)

	// The site is no longer verified: the weekly audit leaves the checkout out. After the pause, the
	// weeks in between are left out too.
	finishUXAudit(t, scope, starter.auditIDs[0])
	verifyUXAuditSite(t, scope, "pending_verification")
	due()
	require.JSONEq(t, `{"started":1,"postponed":0}`, runDue())
	require.InDelta(t, 6*24, nextRunIn().Hours(), 1)
	weekly := latest()
	require.Equal(t, starter.auditIDs[len(starter.auditIDs)-1], weekly.ID)
	require.False(t, weekly.IncludesCheckout)
	require.Len(t, weekly.Markets, 1)
	var trigger string
	var requestedBy *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select trigger, requested_by_user_id from ux_audits where id=$1`, weekly.ID).Scan(&trigger, &requestedBy))
	require.Equal(t, uxAuditTriggerWeekly, trigger)
	require.Nil(t, requestedBy)

	// An audit of another site that isn't repeated leaves the weekly one alone.
	finishUXAudit(t, scope, weekly.ID)
	rec = workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), `{"siteUrl":"other.example.com","markets":[{"country":"JP","locale":"ja-JP"}]}`)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Nil(t, latest().NextRunAt)
	require.Positive(t, nextRunIn())

	// The report turns the repeat on again for its own site, checkout and markets.
	repeat := workspaceRequest(t, h, scope, http.MethodPut, scope.OrgPath("/ux-audits/schedule"), "")
	require.Equal(t, http.StatusOK, repeat.Code, repeat.Body.String())
	require.NotNil(t, decodeUXAudit(t, repeat.Body.Bytes()).NextRunAt)
	var siteKey, markets string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select site_key, markets from ux_audit_schedules where organization_id=$1`, scope.OrganizationID).Scan(&siteKey, &markets))
	require.Equal(t, "other.example.com", siteKey)
	require.JSONEq(t, `[{"country":"JP","locale":"ja-JP"}]`, markets)

	stop := workspaceRequest(t, h, scope, http.MethodDelete, scope.OrgPath("/ux-audits/schedule"), "")
	require.Equal(t, http.StatusOK, stop.Code, stop.Body.String())
	var left int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from ux_audit_schedules where organization_id=$1`, scope.OrganizationID).Scan(&left))
	require.Zero(t, left)
	require.Nil(t, decodeUXAudit(t, stop.Body.Bytes()).NextRunAt)
}

func TestUXAuditRunDueNeedsTheServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	_, h, _ := uxAuditHandler(t, "admin", true)
	mux := http.NewServeMux()
	registerRoutes(mux, h, stubSessionVerifier{})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/internal/ux-audits/run-due", nil))
	require.Equal(t, http.StatusUnauthorized, rec.Code, rec.Body.String())
}

func TestUXAuditStartRefusals(t *testing.T) {
	scope, h, starter := uxAuditHandler(t, "admin", true)
	for name, body := range map[string]string{
		"private site":     `{"siteUrl":"http://10.0.0.1","markets":[{"country":"JP","locale":"ja-JP"}]}`,
		"no markets":       `{"siteUrl":"example.com","markets":[]}`,
		"twice the same":   `{"siteUrl":"example.com","markets":[{"country":"JP","locale":"ja-JP"},{"country":"JP","locale":"en-JP"}]}`,
		"not a country":    `{"siteUrl":"example.com","markets":[{"country":"419","locale":"es-419"}]}`,
		"another's locale": `{"siteUrl":"example.com","markets":[{"country":"JP","locale":"ja-KR"}]}`,
	} {
		rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), body)
		require.Equal(t, http.StatusBadRequest, rec.Code, name+": "+rec.Body.String())
	}
	require.Empty(t, starter.auditIDs)

	// An audit that couldn't be started leaves nothing behind.
	starter.err = errors.New("web down")
	rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, rec.Body.String())
	latest := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.JSONEq(t, `{"uxAudit":null}`, latest.Body.String())
	rec = workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), `{"siteUrl":"example.com","markets":[{"country":"JP","locale":"ja-JP"}],"repeatsWeekly":true}`)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, rec.Body.String())
	var repeats bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select exists(select 1 from ux_audit_schedules where organization_id=$1)`, scope.OrganizationID).Scan(&repeats))
	require.False(t, repeats)

	// One whose answer was lost may be running, so it stays.
	starter.err = errWorkflowStartUnknown
	rec = workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
}

func TestUXAuditStartNeedsAI(t *testing.T) {
	scope, h, starter := uxAuditHandler(t, "admin", true)
	h.irisGeneration = &irisGenerationAPI{pool: scope.Pool}
	_, err := scope.Pool.Exec(t.Context(), `update organizations set ai_disabled=true where id=$1`, scope.OrganizationID)
	require.NoError(t, err)
	rec := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "ai_disabled")
	require.Empty(t, starter.auditIDs)
}

func TestUXAuditNeedsTheFlagAndARole(t *testing.T) {
	scope, h, _ := uxAuditHandler(t, "admin", false)
	off := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.Equal(t, http.StatusForbidden, off.Code, off.Body.String())
	require.Contains(t, off.Body.String(), "feature_unavailable")

	scope, h, starter := uxAuditHandler(t, "translator", true)
	start := workspaceRequest(t, h, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	require.Equal(t, http.StatusForbidden, start.Code, start.Body.String())
	require.Empty(t, starter.auditIDs)
}

func TestUXAuditCountriesFromPage(t *testing.T) {
	page := `<html lang="en"><link rel="alternate" hreflang="x-default" href="/"><link rel="alternate" hreflang="ja" href="/ja">
		<link rel="alternate" hreflang="pt-BR" href="/br"><link rel="alternate" hreflang="ja-JP" href="/jp"><link rel="alternate" hreflang="es-419" href="/es">`
	require.Equal(t, []string{"JP", "BR"}, uxAuditCountriesFromPage(page))
	require.Equal(t, []string{"DE"}, uxAuditCountriesFromPage(`<html class="a" lang="de">`))
	require.Empty(t, uxAuditCountriesFromPage(`<p>Hello</p>`))
}
