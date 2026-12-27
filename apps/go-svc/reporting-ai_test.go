package main

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// usage inserts a billing row; tokensOf a token row that points at a parent row.
func (f reportingMoneyFixture) usage(featureID, source, operationKey string, columns map[string]any) string {
	f.t.Helper()
	if operationKey == "" {
		operationKey = "test:" + uuid.NewString()
	}
	get := func(key string, fallback any) any {
		if value, ok := columns[key]; ok {
			return value
		}
		return fallback
	}
	f.exec(`insert into usage_events (organization_id, feature_id, status, operation_key, source, job_id, model_id, credential_source, amount_usd, quantity, dimensions, created_at, actor_user_id)
        values ($1, $2::usage_feature_id, $3::usage_event_status, $4, $5, $6, $7, $8, $9::numeric, $10, $11::jsonb, $12::timestamptz, $13::uuid)`,
		f.scope.OrganizationID, featureID, get("status", "tracking_succeeded"), operationKey, source, get("jobId", nil), get("modelId", nil),
		get("credentialSource", nil), get("amountUsd", nil), get("quantity", 1), get("dimensions", "{}"), get("createdAt", "2026-06-10T12:00:00Z"),
		get("actorUserId", nil))
	return operationKey
}

func (f reportingMoneyFixture) tokensOf(parent string, input, output int, columns map[string]any) {
	f.t.Helper()
	merged := map[string]any{"modelId": "openai/gpt-6-luna", "credentialSource": "byok", "amountUsd": "0"}
	for key, value := range columns {
		merged[key] = value
	}
	merged["dimensions"] = fmt.Sprintf(`{"input_tokens": %d, "output_tokens": %d, "parent_operation_key": "%s"}`, input, output, parent)
	f.usage("ai_tokens", "agent_runtime_complete", "", merged)
}

func aiUsage(t *testing.T, f reportingMoneyFixture, query string) map[string]any {
	t.Helper()
	return reportingReadJSON(t, f.scope, "admin", "/reports/ai-usage?"+reportingTestWeek+"&"+query)["aiUsage"].(map[string]any)
}

func aiRows(usage map[string]any, keys ...string) [][]any {
	return rowValues(usage["rows"], keys...)
}

func TestReportingAiUsageCountsTokensImagesAndVideosAndGroupsThem(t *testing.T) {
	f := seedReportingMoney(t)
	hidden := mustReportingNamedProject(t, f.scope, "rp_hidden", "Hidden")
	job := f.job("job_ai", f.scope.ProjectID, "running", false, "Release")
	hiddenJob := f.job("job_hidden", hidden, "running", false, "")
	var automation string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `insert into workspace_automations (organization_id, name, instructions, project_id) values ($1, 'Nightly', '', $2) returning id`, f.scope.OrganizationID, f.scope.ProjectID).Scan(&automation))
	translation := f.usage("translation_jobs", "translation_job_create", "", map[string]any{"jobId": job})
	hiddenTranslation := f.usage("translation_jobs", "translation_job_create", "", map[string]any{"jobId": hiddenJob})
	chat := f.usage("agent_runs", "chat_agent_turn", "", nil)
	nightly := f.usage("agent_runs", "workspace_orchestrator", "", map[string]any{"dimensions": fmt.Sprintf(`{"automation_id": "%s"}`, automation)})
	f.tokensOf(translation, 1000, 200, map[string]any{"jobId": job})
	f.tokensOf(translation, 500, 100, map[string]any{"jobId": job, "modelId": "anthropic/claude-haiku-4.5"})
	f.tokensOf(hiddenTranslation, 9999, 9999, map[string]any{"jobId": hiddenJob})
	f.tokensOf(chat, 300, 30, nil)
	f.tokensOf(nightly, 40, 4, nil)
	f.tokensOf(translation, 7, 7, map[string]any{"jobId": job, "status": "rejected"})
	f.tokensOf(translation, 7, 7, map[string]any{"jobId": job, "createdAt": "2026-05-01T00:00:00Z"})
	// The week before: the previous period.
	f.tokensOf(translation, 11, 1, map[string]any{"jobId": job, "createdAt": "2026-06-03T00:00:00Z"})
	// Images and videos: billing reserves a row for each, and writes its token row, with the
	// charge, once it is made. A failed one leaves only its reservation.
	project := fmt.Sprintf(`{"project_id": "%s"}`, f.scope.ProjectID)
	for _, source := range []string{"project_image_variant", "project_image_variant", "project_video_variant"} {
		made := f.usage("agent_runs", source, "", map[string]any{"dimensions": project})
		f.tokensOf(made, 0, 1, map[string]any{"modelId": "google/imagen-5", "credentialSource": "gateway", "amountUsd": "0.04"})
	}
	f.usage("agent_runs", "project_image_variant", "", map[string]any{"status": "reserved", "dimensions": project})
	// Hide the other project from the admin by taking it off every team the admin is on.
	f.exec(`update projects set team_id = (select id from teams where organization_id = $1 and slug = 'default') where id = $2`, f.scope.OrganizationID, f.scope.ProjectID)

	byArea := aiUsage(t, f, "groupBy=area&projectId="+f.scope.ProjectID)
	require.Equal(t, [][]any{
		{"translation", float64(2), float64(1500)},
		{"running_automations", float64(1), float64(40)},
		{"images_and_video", float64(0), float64(0)},
	}, aiRows(byArea, "key", "calls", "inputTokens"))
	require.Equal(t, []any{}, byArea["rows"].([]any)[0].(map[string]any)["children"])
	images := byArea["rows"].([]any)[2].(map[string]any)
	require.Equal(t, float64(2), images["images"])
	require.Equal(t, float64(1), images["videos"])
	totals := byArea["totals"].(map[string]any)
	require.Equal(t, float64(3), totals["calls"])
	require.Equal(t, float64(1540), totals["inputTokens"])
	// The images' and video's own tokens count too: one each when the model reports none.
	require.Equal(t, float64(307), totals["outputTokens"])
	require.Equal(t, float64(2), totals["images"])
	require.Equal(t, float64(1), totals["videos"])
	require.Equal(t, "0.12000000", totals["chargeUsd"])
	require.Equal(t, float64(3), totals["ownKeyCalls"])
	require.Equal(t, float64(1), byArea["previous"].(map[string]any)["calls"])
	require.Equal(t, float64(11), byArea["previous"].(map[string]any)["inputTokens"])
	require.Equal(t, float64(3), byArea["totalGroups"])

	// By model, then area; by task and automation, named.
	byModel := aiUsage(t, f, "groupBy=model&thenBy=area&projectId="+f.scope.ProjectID)
	var seen [][]any
	for _, row := range byModel["rows"].([]any) {
		r := row.(map[string]any)
		var children []any
		for _, child := range r["children"].([]any) {
			children = append(children, child.(map[string]any)["key"])
		}
		seen = append(seen, []any{r["key"], r["calls"], children})
	}
	require.Equal(t, [][]any{
		{"openai/gpt-6-luna", float64(2), []any{"translation", "running_automations"}},
		{"anthropic/claude-haiku-4.5", float64(1), []any{"translation"}},
		// An image's model and key are those of the call that made it.
		{"google/imagen-5", float64(0), []any{"images_and_video"}},
	}, seen)
	require.Equal(t, [][]any{{"openai"}, {"anthropic"}, {"google"}}, aiRows(aiUsage(t, f, "groupBy=provider&projectId="+f.scope.ProjectID), "key"))
	byTask := aiUsage(t, f, "groupBy=task&projectId="+f.scope.ProjectID)
	require.Equal(t, []any{job, "Release", float64(2)}, aiRows(byTask, "key", "label", "calls")[0])
	byAutomation := aiUsage(t, f, "groupBy=automation&projectId="+f.scope.ProjectID)
	require.Equal(t, [][]any{{nil, nil, float64(2)}, {automation, "Nightly", float64(1)}}, aiRows(byAutomation, "key", "label", "calls"))
	nightlyOnly := aiUsage(t, f, "groupBy=area&automationId="+automation+"&projectId="+f.scope.ProjectID)
	require.Equal(t, "Nightly", nightlyOnly["automationName"])
	require.Equal(t, float64(1), nightlyOnly["totals"].(map[string]any)["calls"])

	// AI used outside any project counts for a billing role, and never for one project; the
	// hidden project's calls count for an admin, who opens every project.
	workspaceWide := aiUsage(t, f, "groupBy=project")
	require.Equal(t, float64(5), workspaceWide["totals"].(map[string]any)["calls"])
	require.Equal(t, [][]any{{hidden, "Hidden"}, {f.scope.ProjectID, "Docs"}, {nil, nil}}, aiRows(workspaceWide, "key", "label"))
	require.Equal(t, float64(3), aiUsage(t, f, "groupBy=area&projectId="+f.scope.ProjectID)["totals"].(map[string]any)["calls"])
}

func TestReportingAiUsageNarrowsToADetailAndKeepsTheChargeApartFromOwnKeyCalls(t *testing.T) {
	f := seedReportingMoney(t)
	call := func(columns map[string]any) {
		merged := map[string]any{"modelId": "openai/gpt-6-luna", "dimensions": fmt.Sprintf(`{"project_id": "%s", "input_tokens": 100, "output_tokens": 10}`, f.scope.ProjectID)}
		for key, value := range columns {
			merged[key] = value
		}
		source := "chat_agent_turn"
		if s, ok := columns["source"]; ok {
			source = s.(string)
		}
		f.usage("ai_tokens", source, "", merged)
	}
	call(map[string]any{"credentialSource": "gateway", "amountUsd": "0.25"})
	call(map[string]any{"credentialSource": "gateway", "amountUsd": "0.5"})
	// Charge not received from billing yet.
	call(map[string]any{"credentialSource": "gateway", "status": "tracking_pending"})
	call(map[string]any{"credentialSource": "byok", "amountUsd": "0"})
	call(map[string]any{})
	call(map[string]any{"credentialSource": "gateway", "amountUsd": "9", "source": "content_editor_ai_suggestion"})

	byKey := aiUsage(t, f, "groupBy=key&area=assistants_and_chat")
	totals := byKey["totals"].(map[string]any)
	require.Equal(t, float64(5), totals["calls"])
	require.Equal(t, "0.75000000", totals["chargeUsd"])
	require.Equal(t, float64(2), totals["unrecordedCharges"])
	require.Equal(t, float64(1), totals["ownKeyCalls"])
	require.Equal(t, [][]any{
		{"our_ai", float64(3), "0.75000000", float64(1)},
		// Equal groups in the order of their keys.
		{"not_recorded", float64(1), "0.00000000", float64(1)},
		{"own_key", float64(1), "0.00000000", float64(0)},
	}, aiRows(byKey, "key", "calls", "chargeUsd", "unrecordedCharges"))
	ownKey := aiUsage(t, f, "groupBy=area&key=own_key")["totals"].(map[string]any)
	require.Equal(t, float64(1), ownKey["calls"])
	require.Equal(t, "0.00000000", ownKey["chargeUsd"])
	editor := aiUsage(t, f, "groupBy=feature&feature=content_editor_ai_suggestion&channel=app")
	require.Equal(t, [][]any{{"content_editor_ai_suggestion", "9.00000000"}}, aiRows(editor, "key", "chargeUsd"))
}

func TestReportingAiUsageCountsCacheTokensAndRanksByTheMeasureChosen(t *testing.T) {
	f := seedReportingMoney(t)
	project := func(input, output int) string {
		return fmt.Sprintf(`{"project_id": "%s", "input_tokens": %d, "output_tokens": %d}`, f.scope.ProjectID, input, output)
	}
	// Billing's quantity is every token; input and output leave out cache and reasoning.
	f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"modelId": "anthropic/claude-haiku-4.5", "credentialSource": "gateway", "amountUsd": "0.01", "quantity": 1600, "dimensions": project(400, 200)})
	// Fewer tokens, more credit.
	f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"modelId": "openai/gpt-6-luna", "credentialSource": "gateway", "amountUsd": "0.5", "quantity": 300, "dimensions": project(200, 100)})
	byTokens := aiUsage(t, f, "groupBy=model")
	totals := byTokens["totals"].(map[string]any)
	require.Equal(t, float64(600), totals["inputTokens"])
	require.Equal(t, float64(300), totals["outputTokens"])
	require.Equal(t, float64(1000), totals["cacheAndReasoningTokens"])
	require.Equal(t, [][]any{{"anthropic/claude-haiku-4.5"}, {"openai/gpt-6-luna"}}, aiRows(byTokens, "key"))
	require.Equal(t, units(1600, 300), byTokens["series"].(map[string]any)["points"].([]any)[2].(map[string]any)["tokens"])
	byCredit := aiUsage(t, f, "groupBy=model&rankBy=charge")
	require.Equal(t, [][]any{{"openai/gpt-6-luna"}, {"anthropic/claude-haiku-4.5"}}, aiRows(byCredit, "key"))
	require.Equal(t, []any{"openai/gpt-6-luna", "anthropic/claude-haiku-4.5"}, groupKeys(byCredit["series"].(map[string]any), "key"))
	// The rows under a group follow the same measure.
	underArea := aiUsage(t, f, "groupBy=area&thenBy=model&rankBy=charge")
	var children []any
	for _, child := range underArea["rows"].([]any)[0].(map[string]any)["children"].([]any) {
		children = append(children, child.(map[string]any)["key"])
	}
	require.Equal(t, []any{"openai/gpt-6-luna", "anthropic/claude-haiku-4.5"}, children)
	// Two small runs make a third model the largest by runs.
	for range 2 {
		f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"modelId": "google/gemini-3.5-flash", "dimensions": project(1, 0)})
	}
	byRuns := aiUsage(t, f, "groupBy=model&rankBy=calls")
	require.Equal(t, []any{"google/gemini-3.5-flash", float64(2)}, aiRows(byRuns, "key", "calls")[0])
}

func TestReportingAiUsageChartsTheLargestGroupsPerDayAndFoldsTheRestIntoOther(t *testing.T) {
	f := seedReportingMoney(t)
	for i, model := range []string{"a/one", "a/two", "a/three", "a/four", "a/five", "a/six", "a/seven"} {
		// Alternate days, June 8 and 9; "one" has the most tokens.
		f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{
			"modelId": model, "credentialSource": "gateway", "amountUsd": "1", "createdAt": fmt.Sprintf("2026-06-0%dT09:00:00Z", 8+i%2),
			"dimensions": fmt.Sprintf(`{"project_id": "%s", "input_tokens": %d}`, f.scope.ProjectID, 100-i),
		})
	}
	series := aiUsage(t, f, "groupBy=model")["series"].(map[string]any)
	require.Equal(t, []any{"a/one", "a/two", "a/three", "a/four", "a/five", "Other"}, groupKeys(series, "key"))
	require.Equal(t, true, series["groups"].([]any)[5].(map[string]any)["other"])
	points := series["points"].([]any)
	require.Len(t, points, 7)
	require.Equal(t, "2026-06-08", points[0].(map[string]any)["start"])
	// June 8: one, three, five and seven (Other); June 9: two, four and six (Other).
	require.Equal(t, units(100, 0, 98, 0, 96, 94), points[0].(map[string]any)["tokens"])
	require.Equal(t, units(1, 0, 1, 0, 1, 1), points[0].(map[string]any)["calls"])
	require.Equal(t, units(1, 0, 1, 0, 1, 1), points[0].(map[string]any)["chargeUsd"])
	require.Equal(t, units(0, 99, 0, 97, 0, 95), points[1].(map[string]any)["tokens"])
	// A long period is charted by week, from each week's Monday.
	weekly := reportingReadJSON(t, f.scope, "admin", "/reports/ai-usage?from=2026-04-15&to=2026-06-14&groupBy=model")["aiUsage"].(map[string]any)["series"].(map[string]any)["points"].([]any)
	require.Equal(t, "2026-04-13", weekly[0].(map[string]any)["start"])
	require.Equal(t, units(1, 1, 1, 1, 1, 2), weekly[len(weekly)-1].(map[string]any)["calls"])
}

func TestReportingAiUsagePagesGroupsKeepingEachGroupsRowsWithIt(t *testing.T) {
	f := seedReportingMoney(t)
	var jobs []string
	for i := range reportingAiPageSize + 2 {
		job := f.job(fmt.Sprintf("job_%d", i), f.scope.ProjectID, "running", false, "")
		jobs = append(jobs, job)
		for _, model := range []string{"openai/gpt-6-luna", "anthropic/claude-haiku-4.5"} {
			f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"modelId": model, "jobId": job, "credentialSource": "gateway", "amountUsd": "0.000000005", "dimensions": fmt.Sprintf(`{"input_tokens": %d}`, 1000-i)})
		}
	}
	first := aiUsage(t, f, "groupBy=task&thenBy=model")
	require.Equal(t, float64(reportingAiPageSize+2), first["totalGroups"])
	require.Len(t, first["rows"], reportingAiPageSize)
	require.Equal(t, []any{jobs[0], float64(2)}, aiRows(first, "key", "calls")[0])
	require.Len(t, first["rows"].([]any)[0].(map[string]any)["children"], 2)
	second := aiUsage(t, f, "groupBy=task&thenBy=model&page=2")
	require.Equal(t, [][]any{{jobs[len(jobs)-2]}, {jobs[len(jobs)-1]}}, aiRows(second, "key"))
	for _, row := range second["rows"].([]any) {
		require.Len(t, row.(map[string]any)["children"], 2)
	}
	// A page past the end still says how many groups there are.
	past := aiUsage(t, f, "groupBy=task&thenBy=model&page=9")
	require.Equal(t, []any{}, past["rows"])
	require.Equal(t, float64(reportingAiPageSize+2), past["totalGroups"])
	// The largest rows under a group, and the rest as one "Other"; a download has every row.
	luna := aiUsage(t, f, "groupBy=model&thenBy=task")["rows"].([]any)[0].(map[string]any)
	children := luna["children"].([]any)
	require.Len(t, children, reportingAiChildRows+1)
	for i := range reportingAiChildRows {
		require.Equal(t, jobs[i], children[i].(map[string]any)["key"])
	}
	other := children[reportingAiChildRows].(map[string]any)
	require.Nil(t, other["key"])
	require.Equal(t, true, other["other"])
	require.Equal(t, float64(len(jobs)-reportingAiChildRows), other["calls"])
	// The 42 rows' own credit, 42 × 0.000000005, rounded once.
	require.Equal(t, "0.00000021", other["chargeUsd"])
	lines := reportingReadCSV(t, f.scope, "admin", "/reports/ai-usage?"+reportingTestWeek+"&groupBy=model&thenBy=task&format=csv")
	require.Equal(t, `"model","jobId","jobTitle","calls","inputTokens","outputTokens","cacheAndReasoningTokens","images","videos","chargeUsd","unrecordedCharges","ownKeyCalls","characters"`, lines[0])
	require.Len(t, lines, 1+2*len(jobs))
}

func TestReportingAiUsagePlacesAnAutomationsToolStepsInTheAutomation(t *testing.T) {
	f := seedReportingMoney(t)
	var automation, run string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `insert into workspace_automations (organization_id, name, instructions, project_id) values ($1, 'Repo sync', '', $2) returning id`, f.scope.OrganizationID, f.scope.ProjectID).Scan(&automation))
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `insert into workspace_automation_runs (organization_id, automation_id, trigger_source) values ($1, $2, 'manual') returning id`, f.scope.OrganizationID, automation).Scan(&run))
	// The main run records its automation; the GitHub step records only the run, in its key.
	main := f.usage("agent_runs", "workspace_orchestrator", "workspace-automation:"+run+":agent_runs", map[string]any{"dimensions": fmt.Sprintf(`{"automation_id": "%s"}`, automation)})
	github := f.usage("agent_runs", "workspace_github_repository_agent", "workspace-github-repo:"+run+":agent_runs", nil)
	f.tokensOf(main, 10, 1, nil)
	f.tokensOf(github, 500, 50, nil)
	byAutomation := aiUsage(t, f, "groupBy=automation&thenBy=feature")
	require.Equal(t, [][]any{{automation, float64(2), float64(510)}}, aiRows(byAutomation, "key", "calls", "inputTokens"))
	require.Equal(t, [][]any{{"workspace_github_repository_agent", float64(1)}, {"workspace_orchestrator", float64(1)}}, rowValues(byAutomation["rows"].([]any)[0].(map[string]any)["children"], "key", "calls"))
	narrowed := aiUsage(t, f, "groupBy=area&automationId="+automation)
	require.Equal(t, float64(2), narrowed["totals"].(map[string]any)["calls"])
	require.Equal(t, "Repo sync", narrowed["automationName"])
	require.Equal(t, float64(0), aiUsage(t, f, "groupBy=area&jobId=job_elsewhere")["totals"].(map[string]any)["calls"])
}

func TestReportingAiUsageCountsBillingRowsOnlyFromWhenReportsStarted(t *testing.T) {
	f := seedReportingMoney(t)
	f.exec(`delete from reporting_workspaces where organization_id = $1`, f.scope.OrganizationID)
	for _, at := range []string{"2026-06-10T11:59:00Z", "2026-06-10T12:00:00Z", "2026-06-10T12:01:00Z"} {
		f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"credentialSource": "gateway", "amountUsd": "1", "createdAt": at, "dimensions": fmt.Sprintf(`{"project_id": "%s", "input_tokens": 100}`, f.scope.ProjectID)})
	}
	// Before Reports has started, nothing, in Costs either.
	require.Equal(t, float64(0), aiUsage(t, f, "groupBy=area")["totals"].(map[string]any)["calls"])
	require.Equal(t, "0.00000000", reportingReadJSON(t, f.scope, "admin", "/reports/costs?"+reportingTestWeek)["costs"].(map[string]any)["totals"].(map[string]any)["aiUsd"])
	// From the moment it started, that moment included.
	f.exec(`insert into reporting_workspaces (organization_id, started_at) values ($1, '2026-06-10T12:00:00Z')`, f.scope.OrganizationID)
	started := aiUsage(t, f, "groupBy=area")["totals"].(map[string]any)
	require.Equal(t, float64(2), started["calls"])
	require.Equal(t, "2.00000000", started["chargeUsd"])
	require.Equal(t, "2.00000000", reportingReadJSON(t, f.scope, "admin", "/reports/costs?"+reportingTestWeek)["costs"].(map[string]any)["totals"].(map[string]any)["aiUsd"])

	// A fractional or unreadable token count is read without failing.
	f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"dimensions": fmt.Sprintf(`{"input_tokens": "12.5", "output_tokens": 3, "project_id": "%s"}`, f.scope.ProjectID)})
	f.usage("ai_tokens", "chat_agent_turn", "", map[string]any{"dimensions": fmt.Sprintf(`{"input_tokens": "many", "output_tokens": null, "project_id": "%s"}`, f.scope.ProjectID)})
	odd := aiUsage(t, f, "groupBy=area")["totals"].(map[string]any)
	require.Equal(t, float64(4), odd["calls"])
	require.Equal(t, float64(212.5), odd["inputTokens"])
	require.Equal(t, float64(3), odd["outputTokens"])
}

func TestReportingAiUsageRefusesMalformedQueries(t *testing.T) {
	f := seedReportingMoney(t)
	for _, query := range []string{"groupBy=model&thenBy=model", "area=everything", "rankBy=cost", "key=", "page=0"} {
		status, body := reportingSend(t, f.scope, "admin", "GET", "/reports/ai-usage?"+query, "")
		require.Equal(t, 400, status, query)
		require.Equal(t, "invalid_report_query", body["error"], query)
	}
	empty := reportingReadJSON(t, f.scope, "admin", "/reports/ai-usage?groupBy=model&thenBy=area")["aiUsage"].(map[string]any)
	require.Equal(t, []any{}, empty["rows"])
	require.Equal(t, "model", empty["groupBy"])
	require.Equal(t, "area", empty["thenBy"])
	require.Equal(t, float64(0), empty["totals"].(map[string]any)["calls"])
	require.Nil(t, empty["automationName"])
}

func TestReportingAiUsagePlacesEachSourceInItsAreaAndChannel(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	area := func(source, agentRunKind string) string {
		t.Helper()
		var placed string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), "select "+reportingAiAreaSQL("$1::text", "$2::text"), source, agentRunKind).Scan(&placed))
		return placed
	}
	channel := func(source string, viaAPIKey bool) string {
		t.Helper()
		var placed string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), "select "+reportingAiChannelSQL("$1::text", "$2::boolean"), source, viaAPIKey).Scan(&placed))
		return placed
	}
	for _, c := range []struct{ source, kind, want string }{
		{"translation_job_create", "", "translation"},
		{"email_translation_job_create", "", "translation"},
		{"agent_run_create", "translate", "translation"},
		{"agent_run_create", "review", "review_and_qa"},
		{"agent_run_create", "qa_fix", "review_and_qa"},
		{"agent_run_create", "glossary_suggestion", "review_and_qa"},
		{"agent_run_create", "comment_only", "review_and_qa"},
		{"agent_run_create", "something_new", "other"},
		{"project_video_variant", "", "images_and_video"},
		{"project_video_url_translation", "", "images_and_video"},
		{"project_image_url_translation", "", "images_and_video"},
		{"slack_image_localization", "", "images_and_video"},
		{"email_image_localization", "", "images_and_video"},
		{"contentful_image_localization", "", "images_and_video"},
		{"project_image_variant", "", "images_and_video"},
		{"guideline_check", "", "review_and_qa"},
		{"guideline_explain", "", "review_and_qa"},
		{"ux_audit", "", "review_and_qa"},
		{"image_text_extraction", "", "images_and_video"},
		{"iris_image_generation", "", "images_and_video"},
		{"iris_video_generation", "", "images_and_video"},
		{"iris_generation", "", "images_and_video"},
		{"iris_chat_turn", "", "assistants_and_chat"},
		{"iris_localise_translate", "", "translation"},
		{"slack_agent_turn", "", "assistants_and_chat"},
		{"chat_agent_turn", "", "assistants_and_chat"},
		{"web_chat_agent_turn", "", "assistants_and_chat"},
		{"chat_translate_string", "", "assistants_and_chat"},
		{"repository_agent_workflow", "", "assistants_and_chat"},
		{"project_file_string_context_lookup", "", "assistants_and_chat"},
		{"automation_assistant_turn", "", "building_automations"},
		{"workspace_github_repository_agent", "", "running_automations"},
		{"workspace_crowdin_review_suggestion", "", "running_automations"},
		{"visual_workflow_ai_step", "", "running_automations"},
		{"github_pull_request_review", "", "review_and_qa"},
		{"github_repository_commit_review", "", "review_and_qa"},
		{"content_editor_ai_suggestion", "", "translation"},
		{"content_editor_dictation", "", "translation"},
		{"content_editor_document_regenerate", "", "translation"},
		{"contentful_field_translation", "", "translation"},
		{"contentful_agent", "", "translation"},
		{"something_new", "", "other"},
	} {
		require.Equal(t, c.want, area(c.source, c.kind), c.source+" "+c.kind)
	}
	for _, c := range []struct {
		source string
		api    bool
		want   string
	}{
		{"translation_job_create", true, "api"},
		{"translation_job_create", false, "app"},
		{"content_editor_ai_suggestion", false, "app"},
		{"slack_image_localization", false, "slack"},
		{"email_translation_job_create", false, "email"},
		{"web_chat_agent_turn", false, "web_chat"},
		{"agent_run_create", false, "connected_tms"},
		{"workspace_gitlab_repository_agent", false, "gitlab"},
		{"workspace_github_repository_agent", false, "github"},
		{"github_pull_request_review", false, "github"},
		{"repository_agent_workflow", false, "github"},
		{"workspace_orchestrator", false, "automation"},
		{"workspace_crowdin_review_suggestion", false, "automation"},
		{"visual_workflow_ai_step", false, "automation"},
		{"contentful_field_translation", false, "contentful"},
		{"contentful_agent", false, "contentful"},
		{"iris_chat_turn", false, "iris"},
		{"iris_image_generation", false, "iris"},
		// A named channel wins over the API.
		{"slack_agent_turn", true, "slack"},
	} {
		require.Equal(t, c.want, channel(c.source, c.api), c.source)
	}
}

func TestReportingAiUsageGroupsIrisChargesByThreadAndMember(t *testing.T) {
	f := seedReportingMoney(t)
	iris := func(source, thread, title string, amount string, columns map[string]any) {
		dimensions := map[string]any{"input_tokens": 1000, "output_tokens": 100}
		if source == "iris_image_generation" {
			dimensions = map[string]any{"units": 1}
		}
		if thread != "" {
			dimensions["iris_thread_id"] = thread
			dimensions["iris_thread_title"] = title
		}
		raw, err := json.Marshal(dimensions)
		require.NoError(t, err)
		merged := map[string]any{
			"modelId": "anthropic/claude-opus-4.5", "credentialSource": "gateway", "amountUsd": amount,
			"dimensions": string(raw), "actorUserId": f.scope.UserID,
		}
		for key, value := range columns {
			merged[key] = value
		}
		f.usage("ai_tokens", source, "", merged)
	}
	iris("iris_chat_turn", "thread_launch", "Launch", "0.75", map[string]any{"createdAt": "2026-06-10T10:00:00Z"})
	// The thread was renamed; its latest title names it.
	iris("iris_chat_turn", "thread_launch", "Launch film", "0.5", map[string]any{"createdAt": "2026-06-10T11:00:00Z"})
	iris("iris_image_generation", "thread_launch", "Launch film", "0.03", map[string]any{"modelId": "custom/hyperlocalise-fal-image", "quantity": 0})
	iris("iris_localise_translate", "", "", "0.01", map[string]any{"actorUserId": nil})

	byThread := aiUsage(t, f, "groupBy=thread&channel=iris")
	require.Equal(t, [][]any{
		{"thread_launch", "Launch film", float64(2), float64(1), "1.28000000"},
		{nil, nil, float64(1), float64(0), "0.01000000"},
	}, aiRows(byThread, "key", "label", "calls", "images", "chargeUsd"))
	totals := byThread["totals"].(map[string]any)
	// An image's units are not tokens.
	require.Equal(t, float64(3000), totals["inputTokens"])
	require.Equal(t, float64(0), totals["cacheAndReasoningTokens"])

	byMember := aiUsage(t, f, "groupBy=member&threadId=thread_launch")
	rows := aiRows(byMember, "key", "chargeUsd")
	require.Equal(t, [][]any{{f.scope.UserID, "1.28000000"}}, rows)
	label := byMember["rows"].([]any)[0].(map[string]any)["label"]
	require.NotEmpty(t, label)
	require.Equal(t, "Launch film", byMember["threadTitle"])
	require.Nil(t, byMember["memberName"])

	byArea := aiUsage(t, f, "groupBy=area&memberId="+f.scope.UserID)
	require.Equal(t, label, byArea["memberName"])
	require.Equal(t, [][]any{
		{"assistants_and_chat", "1.25000000"},
		{"images_and_video", "0.03000000"},
	}, aiRows(byArea, "key", "chargeUsd"))
}

// lara inserts the usage_outbox row the web app's recordLaraUsage writes for one language.
func (f reportingMoneyFixture) lara(work, locale string, characters int, amount any, references, createdAt string) {
	f.t.Helper()
	f.laraEngine("lara", "mt.lara.characters", work, locale, characters, amount, references, createdAt)
}

// laraEngine is lara for one of Lara's engines, such as Lara Think.
func (f reportingMoneyFixture) laraEngine(engine, lineItem, work, locale string, characters int, amount any, references, createdAt string) {
	f.t.Helper()
	f.exec(`insert into usage_outbox (operation_key, organization_id, payload, status, amount_usd, created_at)
        values ($1, $2, jsonb_build_object('lineItemId', $7::text, 'quantity', $3::text, 'unit', 'character',
            'modelId', 'lara/' || $8::text, 'credentialSource', 'CREDENTIAL_SOURCE_GATEWAY') || $4::jsonb, 'sent', $5::numeric, $6::timestamptz)`,
		work+":"+engine+":"+locale, f.scope.OrganizationID, fmt.Sprint(characters), references, amount, createdAt, lineItem, engine)
}

func TestReportingAiUsageKeepsLaraThinkApart(t *testing.T) {
	f := seedReportingMoney(t)
	job := f.job("job_think", f.scope.ProjectID, "succeeded", false, "Release")
	onJob := fmt.Sprintf(`{"jobId": "%s", "projectId": "%s"}`, job, f.scope.ProjectID)
	at := "2026-06-10T12:00:00Z"
	// One job that ran on both, as when the workspace's default changes while it runs.
	work := "job:" + job + ":run:" + uuid.NewString()
	f.lara(work, "fr-FR", 1000, "0.02", onJob, at)
	f.laraEngine("lara-think-low", "mt.lara_think.low.characters", work, "de-DE", 500, "0.05", onJob, at)
	f.laraEngine("lara-think-low", "mt.lara_think.low.characters", work, "ja-JP", 500, "0.05", onJob, at)

	laraOnly := "&provider=lara&projectId=" + f.scope.ProjectID
	require.ElementsMatch(t, [][]any{
		{"lara/lara", float64(1), float64(1000), "0.02000000"},
		{"lara/lara-think-low", float64(1), float64(1000), "0.10000000"},
	}, aiRows(aiUsage(t, f, "groupBy=model"+laraOnly), "key", "calls", "characters", "chargeUsd"))
	require.Equal(t, [][]any{{job, float64(2000)}}, aiRows(aiUsage(t, f, "groupBy=task"+laraOnly), "key", "characters"))
}

func TestReportingAiUsageAndCostsCountLaraByCharacters(t *testing.T) {
	f := seedReportingMoney(t)
	job := f.job("job_lara", f.scope.ProjectID, "succeeded", false, "Release")
	onJob := fmt.Sprintf(`{"jobId": "%s", "projectId": "%s"}`, job, f.scope.ProjectID)
	inProject := fmt.Sprintf(`{"projectId": "%s", "actorUserId": "%s"}`, f.scope.ProjectID, f.scope.UserID)
	at, before := "2026-06-10T12:00:00Z", "2026-06-03T12:00:00Z"
	call, earlierCall := uuid.NewString(), uuid.NewString()
	// One job in two languages is one run; billing has charged both.
	work := "job:" + job + ":run:" + uuid.NewString()
	f.lara(work, "fr-FR", 1000, "0.02", onJob, at)
	f.lara(work, "de-DE", 1000, "0.02", onJob, at)
	// Outside a task, with one language not charged yet.
	f.lara(call, "fr-FR", 300, "0.01", inProject, at)
	f.lara(call, "de-DE", 300, nil, inProject, at)
	f.lara(earlierCall, "fr-FR", 50, "0.01", inProject, before)
	// Another line item in the outbox is not Lara.
	f.exec(`insert into usage_outbox (operation_key, organization_id, payload, created_at)
        values ($1, $2, '{"lineItemId": "media.image", "quantity": "7"}', $3::timestamptz)`, "image:"+uuid.NewString(), f.scope.OrganizationID, at)
	// The job's AI review ran on an LLM.
	f.usage("ai_tokens", "translation_job_create", "", map[string]any{
		"jobId": job, "modelId": "anthropic/claude-opus", "credentialSource": "gateway", "amountUsd": "0.5", "quantity": 120,
		"dimensions": `{"input_tokens": 100, "output_tokens": 20}`,
	})

	byModel := aiUsage(t, f, "groupBy=model&rankBy=characters&projectId="+f.scope.ProjectID)
	require.Equal(t, [][]any{
		{"lara/lara", float64(2), float64(2600), float64(0), float64(0), "0.04000000", float64(1)},
		{"anthropic/claude-opus", float64(1), float64(0), float64(100), float64(0), "0.50000000", float64(0)},
	}, aiRows(byModel, "key", "calls", "characters", "inputTokens", "cacheAndReasoningTokens", "chargeUsd", "unrecordedCharges"))
	require.Equal(t, float64(2600), byModel["totals"].(map[string]any)["characters"])
	require.Equal(t, float64(50), byModel["previous"].(map[string]any)["characters"])
	var charted float64
	for _, point := range byModel["series"].(map[string]any)["points"].([]any) {
		charted += point.(map[string]any)["characters"].([]any)[0].(float64)
	}
	require.Equal(t, float64(2600), charted)

	require.Equal(t, [][]any{{"translation", float64(3)}}, aiRows(aiUsage(t, f, "groupBy=area&projectId="+f.scope.ProjectID), "key", "calls"))
	laraOnly := "&provider=lara&projectId=" + f.scope.ProjectID
	require.ElementsMatch(t, [][]any{{"translation_job_create", float64(2000)}, {"lara_translation", float64(600)}},
		aiRows(aiUsage(t, f, "groupBy=feature"+laraOnly), "key", "characters"))
	require.ElementsMatch(t, [][]any{{job, "Release", float64(2000)}, {nil, nil, float64(600)}},
		aiRows(aiUsage(t, f, "groupBy=task"+laraOnly), "key", "label", "characters"))
	require.ElementsMatch(t, [][]any{{f.scope.UserID, float64(600)}, {nil, float64(2000)}},
		aiRows(aiUsage(t, f, "groupBy=member"+laraOnly), "key", "characters"))
	require.Equal(t, [][]any{{"our_ai", float64(2600)}}, aiRows(aiUsage(t, f, "groupBy=key"+laraOnly), "key", "characters"))

	costs := reportingReadJSON(t, f.scope, "admin", "/reports/costs?"+reportingTestWeek+"&projectId="+f.scope.ProjectID)["costs"].(map[string]any)
	require.Equal(t, "0.54000000", costs["totals"].(map[string]any)["aiOnTasksUsd"])
	require.Equal(t, float64(1), costs["pendingAi"])
}

func TestReportingAiUsagePlacesLaraWorkOutsideJobsByWhereItRan(t *testing.T) {
	f := seedReportingMoney(t)
	at, inProject := "2026-06-10T12:00:00Z", fmt.Sprintf(`{"projectId": "%s"}`, f.scope.ProjectID)
	job := f.job("job_tms", f.scope.ProjectID, "succeeded", false, "Crowdin")
	var run string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `insert into agent_runs (organization_id, provider_kind, external_job_id, kind, hyperlocalise_job_id)
        values ($1, 'crowdin', '42', 'translate', $2) returning id`, f.scope.OrganizationID, job).Scan(&run))
	f.usage("agent_runs", "agent_run_create", "agent-run:"+run+":agent_runs", nil)
	f.lara("agent-run:"+run, "fr-FR", 40, "0.01", `{}`, at)
	f.lara("translate_string:"+f.scope.OrganizationID+":call_1", "fr-FR", 30, "0.01", inProject, at)
	f.lara("contentful-run:"+uuid.NewString()+":entry:title", "fr-FR", 20, "0.01", inProject, at)
	f.lara("editor-suggestion:"+uuid.NewString(), "fr-FR", 5, "0.01", inProject, at)

	usage := func(groupBy string) [][]any {
		return aiRows(aiUsage(t, f, "groupBy="+groupBy+"&rankBy=characters&projectId="+f.scope.ProjectID), "key", "characters")
	}
	require.Equal(t, [][]any{{"agent_run_create", float64(40)}, {"chat_translate_string", float64(30)}, {"contentful_field_translation", float64(20)}, {"content_editor_ai_suggestion", float64(5)}}, usage("feature"))
	require.Equal(t, [][]any{{"connected_tms", float64(40)}, {"app", float64(35)}, {"contentful", float64(20)}}, usage("channel"))
	require.Equal(t, [][]any{{"translation", float64(65)}, {"assistants_and_chat", float64(30)}}, usage("area"))
	require.Contains(t, usage("task"), []any{job, float64(40)})
}
