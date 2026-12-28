package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"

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

	_, err := scope.Pool.Exec(t.Context(), `
		with file as (
			insert into stored_files(id, organization_id, role, source_kind, storage_provider, storage_url, storage_key, filename, content_type, byte_size, sha256)
			values('file_'||$1::text, $2, 'output', 'job_output', 's3', 'https://files.example/'||$1::text, 'key-'||$1::text, 'page.jpg', 'image/jpeg', 1, 'x') returning id
		), capture as (
			insert into ux_audit_captures(audit_market_id, stored_file_id, url, page, device, position, width, height, evidence)
			select m.id, file.id, 'https://example.com/pricing', 'pricing', 'phone', 0, 390, 2000, '{}'::jsonb
			from ux_audit_markets m, file where m.audit_id=$1::text::uuid and m.country='JP' returning id, audit_market_id
		)
		insert into ux_audit_findings(audit_market_id, capture_id, category, title, headline, reason, devices, impact, confidence, ease, region)
		select audit_market_id, id, 'prices', 'Prices show in US dollars', 'Japan sees US dollars', 'r', '{phone,desktop}', 8, 9, 5, '{"x":0,"y":0.1,"width":1,"height":0.1}'
		from capture`, audit.ID, scope.OrganizationID)
	require.NoError(t, err)

	latest := workspaceRequest(t, h, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.Equal(t, http.StatusOK, latest.Code, latest.Body.String())
	got := decodeUXAudit(t, latest.Body.Bytes())
	require.Equal(t, 1, got.PageCount)
	require.Empty(t, got.Markets[1].Findings)
	require.Len(t, got.Markets[0].Findings, 1)
	finding := got.Markets[0].Findings[0]
	require.Equal(t, "pricing", finding.Page)
	require.Equal(t, []string{"phone", "desktop"}, finding.Devices)
	require.Equal(t, uxAuditCapturePublic{FileID: "file_" + audit.ID, Width: 390, Height: 2000}, finding.Capture)

	// Another workspace's members can't reach it.
	other, otherHandler, _ := uxAuditHandler(t, "admin", true)
	foreign := workspaceRequest(t, otherHandler, other, http.MethodPost, other.OrgPath("/ux-audits/"+audit.ID+"/cancel"), "")
	require.Equal(t, http.StatusNotFound, foreign.Code, foreign.Body.String())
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
