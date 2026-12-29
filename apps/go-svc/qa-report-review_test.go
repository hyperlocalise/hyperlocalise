package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestQaFindingStatus(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name, raw, want string
		ok              bool
	}{
		{name: "empty defaults", raw: "", want: "", ok: true},
		{name: "all", raw: "all", want: "all", ok: true},
		{name: "open", raw: "open", want: "open", ok: true},
		{name: "ignored", raw: "ignored", want: "ignored", ok: true},
		{name: "resolved", raw: "resolved", want: "resolved", ok: true},
		{name: "trims", raw: "  open  ", want: "open", ok: true},
		{name: "rejects unknown", raw: "closed", ok: false},
		{name: "rejects resolved typo", raw: "resolve", ok: false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			req := httptestWithStatusQuery(tc.raw)
			got, err := qaFindingStatus(req)
			if !tc.ok {
				require.Error(t, err)
				var failure *qaReportError
				require.ErrorAs(t, err, &failure)
				require.Equal(t, 400, failure.status)
				require.Equal(t, "invalid_qa_report_query", failure.code)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.want, got)
		})
	}
}

func httptestWithStatusQuery(status string) *http.Request {
	values := url.Values{}
	if status != "" {
		values.Set("status", status)
	}
	req, err := http.NewRequest(http.MethodGet, "/v1/orgs/acme/qa-reports/findings?"+values.Encode(), nil)
	if err != nil {
		panic(err)
	}
	return req
}

func TestQaReportFindingsRejectInvalidStatus(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports/findings?status=closed"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_qa_report_query")
}

func TestQaReportReviewForbiddenForMember(t *testing.T) {
	api, scope := qaReportTestAPI(t, "member")
	rec := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+uuid.NewString()),
		`{"status":"ignored","reason":"false positive"}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Contains(t, rec.Body.String(), "forbidden")
}

func TestQaReportReviewValidation(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "review-validation")

	for _, tc := range []struct {
		name, body string
	}{
		{name: "unknown status", body: `{"status":"resolved","reason":"done"}`},
		{name: "ignored without reason", body: `{"status":"ignored","reason":""}`},
		{name: "ignored whitespace reason", body: `{"status":"ignored","reason":"   "}`},
		{name: "ignored reason too long", body: `{"status":"ignored","reason":"` + strings.Repeat("x", 1001) + `"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := qaReportRequest(api, scope, http.MethodPatch,
				scope.OrgPath("/qa-reports/findings/"+findingID), tc.body)
			require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), "invalid_qa_review")
		})
	}
}

func TestQaReportReviewIgnoreAndReopenMatchingFindings(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()

	olderRun := uuid.NewString()
	latestRun := uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `
        insert into translation_qa_runs(id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
        values
            ($1,$2,$3,'manual','succeeded','{}'::jsonb,now() - interval '2 hours',now() - interval '2 hours'),
            ($4,$2,$3,'manual','succeeded','{}'::jsonb,now(),now())`,
		olderRun, scope.OrganizationID, scope.ProjectID, latestRun)
	require.NoError(t, err)

	latestID := mustQaFinding(t, scope, latestRun, scope.ProjectID, "same-key")
	olderID := mustQaFinding(t, scope, olderRun, scope.ProjectID, "same-key")
	otherID := uuid.NewString()
	_, err = scope.Pool.Exec(ctx, `
        insert into translation_qa_findings (
            id, run_id, organization_id, project_id, key, target_locale, check_type, severity, category, message, source_text, target_text
        ) values ($1, $2, $3, $4, 'other-key', 'de-DE', 'same_as_source', 'warning', 'qa', 'Target matches source', 'Hello', 'Hello')`,
		otherID, latestRun, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	ignore := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+latestID),
		`{"status":"ignored","reason":"Accepted brand exception"}`)
	require.Equal(t, http.StatusOK, ignore.Code, ignore.Body.String())

	var ignoreBody struct {
		Finding struct {
			ID           string `json:"id"`
			Status       string `json:"status"`
			IgnoreReason string `json:"ignoreReason"`
		} `json:"finding"`
	}
	require.NoError(t, json.Unmarshal(ignore.Body.Bytes(), &ignoreBody))
	require.Equal(t, latestID, ignoreBody.Finding.ID)
	require.Equal(t, "ignored", ignoreBody.Finding.Status)
	require.Equal(t, "Accepted brand exception", ignoreBody.Finding.IgnoreReason)

	var latestStatus, olderStatus, otherStatus string
	var latestReason, olderReason *string
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status, ignore_reason from translation_qa_findings where id=$1`, latestID,
	).Scan(&latestStatus, &latestReason))
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status, ignore_reason from translation_qa_findings where id=$1`, olderID,
	).Scan(&olderStatus, &olderReason))
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status from translation_qa_findings where id=$1`, otherID,
	).Scan(&otherStatus))

	require.Equal(t, "ignored", latestStatus)
	require.Equal(t, "ignored", olderStatus)
	require.NotNil(t, latestReason)
	require.Equal(t, "Accepted brand exception", *latestReason)
	require.NotNil(t, olderReason)
	require.Equal(t, "Accepted brand exception", *olderReason)
	require.Equal(t, "open", otherStatus)

	reopen := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+latestID),
		`{"status":"open","reason":"should be cleared"}`)
	require.Equal(t, http.StatusOK, reopen.Code, reopen.Body.String())

	var reopenBody struct {
		Finding struct {
			Status       string `json:"status"`
			IgnoreReason string `json:"ignoreReason"`
		} `json:"finding"`
	}
	require.NoError(t, json.Unmarshal(reopen.Body.Bytes(), &reopenBody))
	require.Equal(t, "open", reopenBody.Finding.Status)
	require.Equal(t, "", reopenBody.Finding.IgnoreReason)

	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status, ignore_reason from translation_qa_findings where id=$1`, latestID,
	).Scan(&latestStatus, &latestReason))
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status, ignore_reason from translation_qa_findings where id=$1`, olderID,
	).Scan(&olderStatus, &olderReason))
	require.Equal(t, "open", latestStatus)
	require.Equal(t, "open", olderStatus)
	require.Nil(t, latestReason)
	require.Nil(t, olderReason)
}

func TestQaReportReviewKeepsDeletedKeysSeparate(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()

	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 2, 2, 0)
	selectedID := mustQaFinding(t, scope, runID, scope.ProjectID, "deleted-key-a")
	siblingID := mustQaFinding(t, scope, runID, scope.ProjectID, "deleted-key-b")

	rec := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+selectedID),
		`{"status":"ignored","reason":"False positive for this key only"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	var selectedStatus, siblingStatus string
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status from translation_qa_findings where id=$1`, selectedID,
	).Scan(&selectedStatus))
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select status from translation_qa_findings where id=$1`, siblingID,
	).Scan(&siblingStatus))
	require.Equal(t, "ignored", selectedStatus)
	require.Equal(t, "open", siblingStatus)
}

func TestQaReportReviewRejectsStaleFinding(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	staleRun := uuid.NewString()
	latestRun := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into translation_qa_runs(id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
        values
            ($1,$2,$3,'manual','succeeded','{}'::jsonb,now() - interval '2 hours',now() - interval '2 hours'),
            ($4,$2,$3,'manual','succeeded','{}'::jsonb,now(),now())`,
		staleRun, scope.OrganizationID, scope.ProjectID, latestRun)
	require.NoError(t, err)
	_ = mustQaFinding(t, scope, latestRun, scope.ProjectID, "latest")
	staleID := mustQaFinding(t, scope, staleRun, scope.ProjectID, "stale-only")

	rec := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+staleID),
		`{"status":"ignored","reason":"too old"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "qa_finding_stale")
}

func TestQaReportBulkReviewIgnoresAndReopensFindings(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 3, 3, 0)
	firstID := mustQaFinding(t, scope, runID, scope.ProjectID, "bulk-a")
	secondID := mustQaFinding(t, scope, runID, scope.ProjectID, "bulk-b")
	untouchedID := mustQaFinding(t, scope, runID, scope.ProjectID, "bulk-c")

	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+firstID+`","`+secondID+`"],"status":"ignored","reason":"Brand term"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Findings []struct {
			ID           string `json:"id"`
			Status       string `json:"status"`
			IgnoreReason string `json:"ignoreReason"`
		} `json:"findings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Findings, 2)
	require.Equal(t, "ignored", body.Findings[0].Status)
	require.Equal(t, "Brand term", body.Findings[0].IgnoreReason)

	statusOf := func(id string) string {
		var status string
		require.NoError(t, scope.Pool.QueryRow(ctx,
			`select status from translation_qa_findings where id=$1`, id).Scan(&status))
		return status
	}
	require.Equal(t, "ignored", statusOf(firstID))
	require.Equal(t, "ignored", statusOf(secondID))
	require.Equal(t, "open", statusOf(untouchedID))

	reopen := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+firstID+`","`+secondID+`"],"status":"open"}`)
	require.Equal(t, http.StatusOK, reopen.Code, reopen.Body.String())
	require.Equal(t, "open", statusOf(firstID))
	require.Equal(t, "open", statusOf(secondID))
}

func TestQaReportBulkReviewRejectsInvalidBatches(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "bulk-invalid")
	tooMany := make([]string, 101)
	for i := range tooMany {
		tooMany[i] = `"` + uuid.NewString() + `"`
	}

	for _, tc := range []struct {
		name, body, code string
	}{
		{name: "no findings", body: `{"findingIds":[],"status":"ignored","reason":"x"}`, code: "invalid_qa_review"},
		{name: "too many findings", body: `{"findingIds":[` + strings.Join(tooMany, ",") + `],"status":"ignored","reason":"x"}`, code: "invalid_qa_review"},
		{name: "missing reason", body: `{"findingIds":["` + findingID + `"],"status":"ignored"}`, code: "invalid_qa_review"},
		{name: "unknown finding", body: `{"findingIds":["` + findingID + `","` + uuid.NewString() + `"],"status":"ignored","reason":"x"}`, code: "qa_finding_not_found"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"), tc.body)
			require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), tc.code)
		})
	}

	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select status from translation_qa_findings where id=$1`, findingID).Scan(&status))
	require.Equal(t, "open", status, "a rejected batch must not change any finding")
}

func TestQaReportBulkReviewForbiddenForMember(t *testing.T) {
	api, scope := qaReportTestAPI(t, "member")
	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+uuid.NewString()+`"],"status":"ignored","reason":"x"}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestQaReportWorkspaceFindingsKeepKeyGroupsTogether(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 3, 1, 2)
	insert := func(key, severity, check string) {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into translation_qa_findings (
                id, run_id, organization_id, project_id, key, target_locale, check_type, severity, category, message, source_text, target_text
            ) values ($1, $2, $3, $4, $5, 'de-DE', $6, $7, 'qa', $6, 'Hello', 'Hallo')`,
			uuid.NewString(), runID, scope.OrganizationID, scope.ProjectID, key, check, severity)
		require.NoError(t, err)
	}
	insert("a-warning-only", "warning", "length")
	insert("b-mixed", "warning", "length")
	insert("b-mixed", "error", "placeholder_mismatch")

	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports/findings?status=all"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Findings []struct {
			Key      string `json:"key"`
			Severity string `json:"severity"`
		} `json:"findings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Findings, 3)
	got := []string{}
	for _, f := range body.Findings {
		got = append(got, f.Key+":"+f.Severity)
	}
	require.Equal(t, []string{"b-mixed:error", "b-mixed:warning", "a-warning-only:warning"}, got)
}

func TestQaReportReviewMustFixFindingNeedsManager(t *testing.T) {
	for _, tc := range []struct {
		role   string
		status int
	}{
		{role: "translator", status: http.StatusForbidden},
		{role: "localization_manager", status: http.StatusOK},
	} {
		t.Run(tc.role, func(t *testing.T) {
			api, scope := qaReportTestAPI(t, tc.role)
			scope.MustTeam(t, "default", "Default", "member")
			_, err := scope.Pool.Exec(t.Context(), `update projects
                set qa_check_policy = qa_check_policy || '{"not_localized":{"enabled":true,"severity":"error","dismissible":false}}'::jsonb
                where id = $1`, scope.ProjectID)
			require.NoError(t, err)
			runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
			findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "must-fix")

			rec := qaReportRequest(api, scope, http.MethodPatch,
				scope.OrgPath("/qa-reports/findings/"+findingID),
				`{"status":"ignored","reason":"Looks fine"}`)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			if tc.status == http.StatusForbidden {
				require.Contains(t, rec.Body.String(), "qa_finding_must_fix")
			}
		})
	}
}

func TestQaReportReviewMustFixFollowsLocaleLevel(t *testing.T) {
	api, scope := qaReportTestAPI(t, "translator")
	scope.MustTeam(t, "default", "Default", "member")
	_, err := scope.Pool.Exec(t.Context(), `update projects
        set qa_check_policy = qa_check_policy || '{"not_localized":{"enabled":true,"severity":"error","dismissible":false,"locales":{"de-de":{"enabled":true,"severity":"warning"}}}}'::jsonb
        where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "warning-in-german")

	rec := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+findingID),
		`{"status":"ignored","reason":"Looks fine"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestQaFindingSearch(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name, raw, want string
		ok              bool
	}{
		{name: "none", raw: "", want: "", ok: true},
		{name: "only spaces", raw: "   ", want: "", ok: true},
		{name: "trims", raw: "  pay now ", want: "%pay now%", ok: true},
		{name: "escapes wildcards", raw: `100%_\`, want: `%100\%\_\\%`, ok: true},
		{name: "composes accents", raw: "e\u0301te\u0301", want: "%été%", ok: true},
		{name: "counts characters", raw: strings.Repeat("語", 256), want: "%" + strings.Repeat("語", 256) + "%", ok: true},
		{name: "rejects long text", raw: strings.Repeat("x", 257)},
		{name: "rejects NUL", raw: "a\x00b"},
		{name: "rejects invalid UTF-8", raw: "a\xffb"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			req, err := http.NewRequest(http.MethodGet, "/findings?"+url.Values{"search": {tc.raw}}.Encode(), nil)
			require.NoError(t, err)
			got, err := qaFindingSearch(req)
			if !tc.ok {
				var failure *qaReportError
				require.ErrorAs(t, err, &failure)
				require.Equal(t, 400, failure.status)
				require.Equal(t, "invalid_qa_report_query", failure.code)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.want, got)
		})
	}
}

func TestQaReportFindingsSearch(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 4, 0, 4)
	insert := func(key, message, source, target, status string) string {
		id := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into translation_qa_findings (
                id, run_id, organization_id, project_id, key, target_locale, check_type, severity, category, message, source_text, target_text, status
            ) values ($1, $2, $3, $4, $5, 'fr-FR', 'length', 'warning', 'qa', $6, $7, $8, $9)`,
			id, runID, scope.OrganizationID, scope.ProjectID, key, message, source, target, status)
		require.NoError(t, err)
		return id
	}
	insert("checkout.pay_now", "Use the approved term", "Pay now", "Régler maintenant", "open")
	insert("checkoutXpay", "Too long", "Total", "Total 100%", "open")
	insert("help.summer", "Too long", "Summer hours", "Horaires d'e\u0301te\u0301", "open")
	closedID := insert("help.closed", "Too long", "Pay later", "Payer plus tard", "ignored")

	for _, base := range []string{
		scope.OrgPath("/qa-reports/findings"),
		scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/" + runID),
	} {
		for _, tc := range []struct {
			name, query string
			want        []string
		}{
			{name: "key, with a literal underscore", query: "search=t.pay_n", want: []string{"checkout.pay_now"}},
			{name: "source, in any case", query: "search=PAY+NOW", want: []string{"checkout.pay_now"}},
			{name: "translation, with accents", query: "search=r%C3%A9gler", want: []string{"checkout.pay_now"}},
			{name: "accents stored in parts", query: "search=%C3%A9t%C3%A9", want: []string{"help.summer"}},
			{name: "message", query: "search=approved+term", want: []string{"checkout.pay_now"}},
			{name: "literal percent", query: "search=0%25", want: []string{"checkoutXpay"}},
			{name: "every status", query: "search=pay", want: []string{"checkout.pay_now", "checkoutXpay", "help.closed"}},
			{name: "with another filter", query: "search=pay&status=open&severity=warning&locale=fr-FR", want: []string{"checkout.pay_now", "checkoutXpay"}},
			{name: "a finding's ID", query: "search=" + closedID, want: []string{"help.closed"}},
			{name: "nothing", query: "search=nowhere", want: []string{}},
		} {
			rec := qaReportRequest(api, scope, http.MethodGet, base+"?"+tc.query, "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Total    int `json:"total"`
				Findings []struct {
					Key string `json:"key"`
				} `json:"findings"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			got := []string{}
			for _, f := range body.Findings {
				got = append(got, f.Key)
			}
			require.ElementsMatch(t, tc.want, got, "%s: %s", base, tc.name)
			require.Equal(t, len(tc.want), body.Total, "%s: %s", base, tc.name)
		}
		// The total counts the matches, whatever the page holds.
		rec := qaReportRequest(api, scope, http.MethodGet, base+"?search=pay&limit=1", "")
		require.Contains(t, rec.Body.String(), `"total":3`)
		rec = qaReportRequest(api, scope, http.MethodGet, base+"?search="+strings.Repeat("x", 257), "")
		require.Equal(t, http.StatusBadRequest, rec.Code)
	}
}
