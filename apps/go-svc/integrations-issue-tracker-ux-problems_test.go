package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestLinearUXProblemIssue(t *testing.T) {
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.test")
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	audits := workspaceHandler(scope, "admin", stubWorkspaceFlags{enabled: true})
	audits.uxAudits = &fakeUXAuditStarter{}
	start := workspaceRequest(t, audits, scope, http.MethodPost, scope.OrgPath("/ux-audits"), twoUXAuditMarkets)
	audit := decodeUXAudit(t, start.Body.Bytes())
	problemID := seedUXAuditFinding(t, scope, audit.ID, "JP", "", 8)

	var made atomic.Int64
	down := true
	provider := &devToolsProvider{answer: func(devToolsCall) (int, string, error) {
		if down {
			return 500, ``, nil
		}
		issue := made.Add(1)
		return 200, fmt.Sprintf(`{"data":{"issueCreate":{"success":true,"issue":{"identifier":"ENG-%d","url":"https://linear.app/i/ENG-%d"}}}}`, issue, issue), nil
	}}
	send := func(role, id string) *httptest.ResponseRecorder {
		scope.SetRole(t, role)
		h, _ := devToolsHandler(scope, role, &stubPipesAccounts{}, provider)
		return pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/ux-problem-issues"),
			devToolsJSON(t, map[string]any{"teamId": "t1", "problemId": id}))
	}

	// Linear fails, so the problem can be sent again.
	requirePipesError(t, send("admin", problemID), http.StatusServiceUnavailable, "linear_request_failed")
	down = false
	rec := send("admin", problemID)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"},"alreadySent":false}`, rec.Body.String())
	sent := provider.calls[len(provider.calls)-1].body
	require.Contains(t, sent, "Prices show in US dollars (example.com, Japan)")
	require.Contains(t, sent, "https://example.com/pricing")
	require.Contains(t, sent, "/ux-audit")

	rec = send("admin", problemID)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"},"alreadySent":true}`, rec.Body.String())
	require.EqualValues(t, 1, made.Load())

	latest := workspaceRequest(t, audits, scope, http.MethodGet, scope.OrgPath("/ux-audits/latest"), "")
	require.JSONEq(t, `[{"tracker":"linear","identifier":"ENG-1","url":"https://linear.app/i/ENG-1"}]`,
		string(decodeUXAudit(t, latest.Body.Bytes()).Markets[0].Findings[0].Issues))

	requirePipesError(t, send("translator", problemID), http.StatusForbidden, "forbidden")
	other := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, _ := devToolsHandler(other, "admin", &stubPipesAccounts{}, provider)
	rec = pipesRequest(t, h, other, http.MethodPost, other.OrgPath("/linear/ux-problem-issues"),
		devToolsJSON(t, map[string]any{"teamId": "t1", "problemId": problemID}))
	requirePipesError(t, rec, http.StatusBadRequest, "linear_problem_unavailable")
}

func TestDraftUXProblemIssue(t *testing.T) {
	advice, element, found, expected := "Show yen.", "main `x`", "US$12", "¥1,980"
	draft := draftUXProblemIssue(trackerUXProblem{
		siteKey: "example.com", country: "JP", title: "Prices show in US dollars", reason: "Visitors expect yen.", pageURL: "https://example.com/pricing",
		advice: &advice, element: &element, found: &found, expected: &expected, impact: 7, confidence: 8,
	}, "https://app.test/org/a/ux-audit")
	require.Equal(t, "Prices show in US dollars (example.com, Japan)", draft.title)
	// 39.2 rounds to 39, which the report calls "Fix soon".
	require.Equal(t, issuePriorityMedium, draft.priority)
	require.Equal(t, "Visitors expect yen.\n\nShow yen.\n\n**Market:** Japan\n**Page:** https://example.com/pricing\n**Element:** `main 'x'`\n\n**Found**\n```\nUS$12\n```\n\n**Expected in Japan**\n```\n¥1,980\n```\n\n[Open the UX audit in Hyperlocalise](https://app.test/org/a/ux-audit)", draft.markdown())
	require.Equal(t, issuePriorityHigh, uxProblemPriority(8, 9))
	require.Equal(t, issuePriorityLow, uxProblemPriority(3, 9))
}
