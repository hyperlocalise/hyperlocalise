package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const hiddenQaText = "Versteckter Text"

type qaLanguageFixture struct {
	api                         *qaReportAPI
	scope                       *testenv.Scope
	runID, keyID                string
	frenchID, germanID          string
	projectReports, workspaceQa string
}

// seedLimitedQaReport makes a scan with a scored French warning and a scored German error in a
// project whose owning team, with the caller in it, works in French only.
func seedLimitedQaReport(t *testing.T, role string) qaLanguageFixture {
	t.Helper()
	api, scope := qaReportTestAPI(t, role)
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	teamID := uuid.NewString()
	exec(`insert into teams (id, organization_id, name, slug) values ($1, $2, 'French team', 'french')`, teamID, scope.OrganizationID)
	exec(`insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, teamID, scope.UserID)
	exec(`update projects set team_id = $2 where id = $1`, scope.ProjectID, teamID)
	f := qaLanguageFixture{
		api: api, scope: scope, keyID: uuid.NewString(),
		projectReports: scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports"),
		workspaceQa:    scope.OrgPath("/qa-reports"),
	}
	exec(`insert into project_translation_keys (id, organization_id, project_id, key, source_text, normalized_source_text)
        values ($1, $2, $3, 'checkout.title', 'Pay 20', 'pay 20')`, f.keyID, scope.OrganizationID, scope.ProjectID)
	f.runID = mustQaRun(t, scope, scope.ProjectID, "succeeded", 2, 1, 1)
	exec(`update translation_qa_runs set summary = '{
        "byCheckType": {"numbers_mismatch": 2}, "bySeverity": {"error": 1, "warning": 1},
        "byLocale": {"de-DE": 1, "fr-FR": 1}, "skippedChecksByLocale": {"de-DE": ["spelling"]},
        "quality": {"model": "mqm", "version": 3, "threshold": 90, "score": 97, "passed": true, "wordCount": 200,
            "penaltyPoints": 6, "criticalCount": 0, "penaltyByDimension": {"accuracy": 6},
            "byLocale": {
                "de-DE": {"score": 95, "passed": true, "wordCount": 100, "penaltyPoints": 5, "criticalCount": 0},
                "fr-FR": {"score": 99, "passed": true, "wordCount": 100, "penaltyPoints": 1, "criticalCount": 0}}},
        "estimation": {"segmentCount": 3, "estimatedCount": 3, "averageScore": 60, "belowThresholdCount": 1, "threshold": 80, "domain": "general",
            "byLocale": {
                "de-DE": {"segmentCount": 1, "estimatedCount": 1, "averageScore": 20, "belowThresholdCount": 1},
                "fr-FR": {"segmentCount": 2, "estimatedCount": 2, "averageScore": 80, "belowThresholdCount": 0}}}
        }'::jsonb where id = $1`, f.runID)
	for locale, text := range map[string]string{"de-DE": hiddenQaText, "fr-FR": "Payez 30"} {
		exec(`insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
            values ($1, $2, $3, $4, $5, 'draft')`, scope.OrganizationID, scope.ProjectID, f.keyID, locale, text)
		id := mustQaScoredFinding(t, scope, f.runID, scope.ProjectID, "checkout.title")
		exec(`update translation_qa_findings set target_locale = $2, target_text = $3, translation_key_id = $4,
            severity = case when $2 = 'de-DE' then 'error' else 'warning' end where id = $1`, id, locale, text, f.keyID)
		if locale == "de-DE" {
			f.germanID = id
		} else {
			f.frenchID = id
		}
	}
	f.limitTeam(t, "fr-FR")
	return f
}

func (f qaLanguageFixture) limitTeam(t *testing.T, locales ...string) {
	t.Helper()
	if locales == nil {
		locales = []string{}
	}
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set owning_team_locales = $2 where id = $1`, f.scope.ProjectID, locales)
	require.NoError(t, err)
}

func (f qaLanguageFixture) get(t *testing.T, path string) (map[string]any, string) {
	t.Helper()
	rec := qaReportRequest(f.api, f.scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	body := map[string]any{}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body, rec.Body.String()
}

func TestQaFindingsStayInTheOwningTeamsLanguages(t *testing.T) {
	f := seedLimitedQaReport(t, "reviewer")
	lists := map[string]string{
		"scan":      f.projectReports + "/" + f.runID,
		"workspace": f.workspaceQa + "/findings",
	}
	for name, path := range lists {
		t.Run(name, func(t *testing.T) {
			body, raw := f.get(t, path)
			require.EqualValues(t, 1, body["total"], raw)
			require.NotContains(t, raw, hiddenQaText)
			require.Contains(t, raw, f.frenchID)

			body, raw = f.get(t, path+"?locale=de-DE")
			require.EqualValues(t, 0, body["total"], raw)
			require.Empty(t, body["findings"])
		})
	}
	body, _ := f.get(t, f.projectReports+"/latest-findings?locale=de-DE")
	require.Empty(t, body["findings"])
	body, _ = f.get(t, f.projectReports+"/latest-findings?locale=fr-FR")
	require.Len(t, body["findings"], 1)

	// A share of the project in German adds that language.
	_, err := f.scope.Pool.Exec(t.Context(), `insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'viewer', '{de-DE}')`, f.scope.OrganizationID, f.scope.ProjectID, f.scope.UserID)
	require.NoError(t, err)
	for name, path := range lists {
		body, raw := f.get(t, path)
		require.EqualValues(t, 2, body["total"], "%s: %s", name, raw)
	}
}

func TestQaFindingActionsStayInTheOwningTeamsLanguages(t *testing.T) {
	f := seedLimitedQaReport(t, "reviewer")
	finding := func(id string) string { return f.workspaceQa + "/findings/" + id }
	mqm := `"dimension":"accuracy","severity":"major"`
	for name, request := range map[string]struct{ method, path, body string }{
		"review":            {http.MethodPatch, finding(f.germanID), `{"status":"ignored","reason":"Fine"}`},
		"review many":       {http.MethodPost, f.workspaceQa + "/findings/review", `{"status":"ignored","reason":"Fine","findingIds":["` + f.frenchID + `","` + f.germanID + `"]}`},
		"mark":              {http.MethodPost, finding(f.germanID) + "/annotations", `{` + mqm + `}`},
		"mark translation":  {http.MethodPost, f.projectReports + "/annotations", `{` + mqm + `,"translationKeyId":"` + f.keyID + `","targetLocale":"de-DE"}`},
		"classify":          {http.MethodPatch, finding(f.germanID) + "/classification", `{` + mqm + `}`},
		"remove":            {http.MethodDelete, finding(f.germanID), ""},
		"explain":           {http.MethodPost, finding(f.germanID) + "/explain", ""},
		"workspace promote": {http.MethodPost, f.workspaceQa + "/findings/promote", `{"findingIds":["` + f.germanID + `"]}`},
		"project promote":   {http.MethodPost, f.projectReports + "/findings/promote", `{"findingIds":["` + f.germanID + `"]}`},
		"history":           {http.MethodGet, f.projectReports + "/segments/" + f.keyID + "/history?locale=de-DE", ""},
	} {
		t.Run(name, func(t *testing.T) {
			rec := qaReportRequest(f.api, f.scope, request.method, request.path, request.body)
			require.Contains(t, []int{http.StatusBadRequest, http.StatusNotFound}, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), "not_found")
			require.NotContains(t, rec.Body.String(), hiddenQaText)
		})
	}
	var findings, open, issues int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*)::int, count(*) filter (where status = 'open')::int,
        (select count(*)::int from issue_sheet_issues where project_id = $1)
        from translation_qa_findings where project_id = $1`, f.scope.ProjectID).Scan(&findings, &open, &issues))
	require.Equal(t, []int{2, 2, 0}, []int{findings, open, issues}, "nothing changed")

	rec := qaReportRequest(f.api, f.scope, http.MethodPatch, finding(f.frenchID), `{"status":"ignored","reason":"Fine"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	f.get(t, f.projectReports+"/segments/"+f.keyID+"/history?locale=fr-FR")

	pipes := &pipesAPI{pool: f.scope.Pool}
	_, err := f.scope.Pool.Exec(t.Context(), `update translation_qa_findings set status = 'open' where project_id = $1`, f.scope.ProjectID)
	require.NoError(t, err)
	linear, err := pipes.loadTrackerQaFindings(t.Context(), pipesActor{userID: f.scope.UserID, organizationID: f.scope.OrganizationID, role: "reviewer"},
		[]string{f.frenchID, f.germanID})
	require.NoError(t, err)
	require.Len(t, linear, 1)
	require.Equal(t, "fr-FR", linear[0].targetLocale)
}

func TestQaReportNumbersCountTheOwningTeamsLanguages(t *testing.T) {
	f := seedLimitedQaReport(t, "reviewer")
	report := func(t *testing.T, name string) map[string]any {
		t.Helper()
		switch name {
		case "scan":
			body, _ := f.get(t, f.projectReports+"/"+f.runID)
			return body["report"].(map[string]any)
		case "last successful":
			body, _ := f.get(t, f.projectReports+"/last-successful?beforeRunId="+f.runID)
			return body
		case "scans":
			body, _ := f.get(t, f.projectReports)
			return body["reports"].([]any)[0].(map[string]any)
		default:
			body, _ := f.get(t, f.workspaceQa)
			return body["reports"].([]any)[0].(map[string]any)["report"].(map[string]any)
		}
	}
	for _, name := range []string{"scan", "last successful", "scans", "workspace"} {
		t.Run(name, func(t *testing.T) {
			f.limitTeam(t, "fr-FR")
			got := report(t, name)
			raw, err := json.Marshal(got)
			require.NoError(t, err)
			require.NotContains(t, string(raw), "de-DE")
			require.EqualValues(t, []any{1.0, 0.0, 1.0}, []any{got["findingCount"], got["errorCount"], got["warningCount"]})
			summary := got["summary"].(map[string]any)
			require.Equal(t, map[string]any{"numbers_mismatch": 1.0}, summary["byCheckType"])
			require.Equal(t, map[string]any{"warning": 1.0}, summary["bySeverity"])
			require.Equal(t, map[string]any{"fr-FR": 1.0}, summary["byLocale"])
			quality := summary["quality"].(map[string]any)
			require.EqualValues(t, []any{99.0, true, 100.0, 1.0}, []any{quality["score"], quality["passed"], quality["wordCount"], quality["penaltyPoints"]})
			estimation := summary["estimation"].(map[string]any)
			require.EqualValues(t, []any{2.0, 80.0, 0.0}, []any{estimation["segmentCount"], estimation["averageScore"], estimation["belowThresholdCount"]})

			f.limitTeam(t)
			got = report(t, name)
			require.EqualValues(t, 2, got["findingCount"])
			require.Contains(t, got["summary"].(map[string]any)["byLocale"], "de-DE")
		})
	}
}

func TestQaLanguageLimitLeavesManagersEveryLanguage(t *testing.T) {
	f := seedLimitedQaReport(t, "localization_manager")
	for _, path := range []string{f.projectReports + "/" + f.runID, f.workspaceQa + "/findings"} {
		body, raw := f.get(t, path)
		require.EqualValues(t, 2, body["total"], raw)
	}
	body, _ := f.get(t, f.projectReports)
	require.EqualValues(t, 2, body["reports"].([]any)[0].(map[string]any)["findingCount"])
}
