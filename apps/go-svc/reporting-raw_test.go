package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// reportingRawFixture is a workspace with June work for the raw reports (HL-1008): Ada (the
// seeded admin) translated part of a task, a vendor team owns a post-edit task, and five tasks
// with due dates cover every delivery status. Today is 2026-06-15 12:00 UTC.
type reportingRawFixture struct {
	reportingMoneyFixture
	translate, postEdit, overdue, pending, failed string
	vendor                                        string
}

func seedReportingRaw(t *testing.T) reportingRawFixture {
	t.Helper()
	f := reportingRawFixture{reportingMoneyFixture: seedReportingMoney(t)}
	scope := f.scope
	f.exec(`update users set first_name = 'Ada', last_name = 'Lovelace' where id = $1`, scope.UserID)
	f.vendor = uuid.NewString()
	f.exec(`insert into teams (id, organization_id, slug, name, is_vendor) values ($1, $2, $3, 'Acme Vendors', true)`,
		f.vendor, scope.OrganizationID, "acme-"+scope.Slug)
	task := func(id, kind, status, step, due string, completed *string, locales string) string {
		job := mustReportingTask(t, scope, id, scope.ProjectID, kind, status, strings.ToUpper(id[:1])+id[1:], step)
		f.exec(`update jobs set due_at = $2::timestamptz, completed_at = $3::timestamptz,
                input_payload = jsonb_set(input_payload, '{targetLocales}', $4::jsonb) || '{"sourceLocale": "en-US"}'
            where id = $1`, job, due, completed, locales)
		return job
	}
	f.translate = task("task_a", "translation", "succeeded", "", "2026-06-05T00:00:00Z", some("2026-06-04T10:00:00Z"), `["fr-FR", "de-DE"]`)
	f.postEdit = task("task_b", "proofread", "succeeded", "edit", "2026-06-05T00:00:00Z", some("2026-06-06T00:00:00Z"), `["fr-FR"]`)
	f.failed = task("task_e", "proofread", "failed", "", "2026-06-08T00:00:00Z", nil, `["de-DE"]`)
	f.overdue = task("task_c", "proofread", "running", "", "2026-06-10T00:00:00Z", nil, `["de-DE"]`)
	f.pending = task("task_d", "proofread", "waiting_for_review", "", "2026-06-15T23:00:00Z", nil, `["fr-FR"]`)
	f.exec(`update jobs set owner_user_id = $2 where id = $1`, f.translate, scope.UserID)
	f.exec(`update jobs set owner_team_id = $2 where id = $1`, f.postEdit, f.vendor)
	// Thursday 4 June: 100 words of the translate task finished, 60 of them by Ada. Friday 5
	// June: 50 words of the post-edit task, machine output nobody touched.
	mustReportingSummary(t, scope, []reportingSummaryRow{
		{jobID: f.translate, targetLocale: "fr-FR", source: "ai", day: "2026-06-04", finished: 100, finishedByPerson: 60, characters: 500},
		{jobID: f.postEdit, targetLocale: "fr-FR", source: "ai", day: "2026-06-05", finished: 50, characters: 250},
	})
	f.exec(`update reporting_daily_by_task set finished_by_person_characters = 300 where job_id = $1`, f.translate)
	f.exec(`insert into reporting_daily_by_person (organization_id, project_id, job_id, actor_user_id, source_locale, target_locale,
            step, bucket, source, day, finished_words, finished_strings, finished_characters)
        values ($1, $2, $3, $4, 'en-US', 'fr-FR', 'translation', 'new', 'ai', '2026-06-04', 60, 1, 300)`,
		scope.OrganizationID, scope.ProjectID, f.translate, scope.UserID)
	return f
}

// rawReport asks for a raw report through the internal route the public API and MCP use.
func (f reportingRawFixture) rawReport(t *testing.T, kind string, query map[string]string, format string) *httptest.ResponseRecorder {
	t.Helper()
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test")
	payload, err := json.Marshal(map[string]any{
		"organizationId": f.scope.OrganizationID, "userId": f.scope.UserID, "query": query, "format": format,
	})
	require.NoError(t, err)
	api := reportingTestAPI(f.scope, "admin")
	return reportingRequest(t, api, f.scope.WorkOSUserID, http.MethodPost, "/internal/reports/"+kind, string(payload))
}

func (f reportingRawFixture) rawJSON(t *testing.T, kind, key string, query map[string]string) map[string]any {
	t.Helper()
	rec := f.rawReport(t, kind, query, "json")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, kind, body["kind"])
	return body[key].(map[string]any)
}

func rawRows(report map[string]any) []map[string]any {
	var rows []map[string]any
	for _, row := range report["rows"].([]any) {
		rows = append(rows, row.(map[string]any))
	}
	return rows
}

func TestReportingVolumeSplitsFinishedWorkByPersonAndWeighsTaskSteps(t *testing.T) {
	f := seedReportingRaw(t)
	volume := f.rawJSON(t, "volume", "volume", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "taskStep,person,vendor",
		"stepWeights": "post_edit:1,translate:0.5",
	})
	rows := rawRows(volume)
	require.Len(t, rows, 3)
	// Steps in order, then no person before a person.
	require.Equal(t, "post_edit", rows[0]["taskStep"])
	require.Nil(t, rows[0]["person"])
	require.Equal(t, f.vendor, rows[0]["vendor"])
	require.Equal(t, "Acme Vendors", rows[0]["vendorName"])
	require.Equal(t, float64(50), rows[0]["words"])
	require.Equal(t, float64(50), rows[0]["weightedWords"])

	require.Equal(t, "translate", rows[1]["taskStep"])
	require.Nil(t, rows[1]["person"])
	require.Equal(t, float64(40), rows[1]["words"], "what no person finished")
	require.Equal(t, float64(20), rows[1]["weightedWords"])

	require.Equal(t, f.scope.UserID, rows[2]["person"])
	require.Equal(t, "Ada Lovelace", rows[2]["personName"])
	require.Equal(t, float64(60), rows[2]["words"])
	require.Equal(t, float64(30), rows[2]["weightedWords"])
	for _, row := range rows {
		require.Equal(t, "2026-06-01", row["start"])
	}
	totals := volume["totals"].(map[string]any)
	require.Equal(t, float64(150), totals["words"])
	require.Equal(t, float64(100), totals["weightedWords"])
}

func TestReportingVolumeWeeksStartOnTheAskedDay(t *testing.T) {
	f := seedReportingRaw(t)
	weeks := func(weekStart string) map[string]float64 {
		query := map[string]string{"from": "2026-06-01", "to": "2026-06-30", "interval": "week", "groupBy": ""}
		if weekStart != "" {
			query["weekStart"] = weekStart
		}
		volume := f.rawJSON(t, "volume", "volume", query)
		found := map[string]float64{}
		for _, row := range rawRows(volume) {
			found[row["start"].(string)] = row["words"].(float64)
		}
		return found
	}
	require.Equal(t, map[string]float64{"2026-06-01": 150}, weeks(""), "Monday weeks by default")
	// Weeks ending Thursday: Thursday 4 June closes the week from Friday 29 May.
	require.Equal(t, map[string]float64{"2026-05-29": 100, "2026-06-05": 50}, weeks("friday"))
}

func TestReportingVolumeNamesTheClientFromAProjectField(t *testing.T) {
	f := seedReportingRaw(t)
	field := uuid.NewString()
	option := uuid.NewString()
	f.exec(`insert into custom_fields (id, organization_id, key, name, type) values ($1, $2, 'client', 'Client', 'single_select')`,
		field, f.scope.OrganizationID)
	f.exec(`insert into custom_field_options (id, field_id, value) values ($1, $2, 'Acme Corp')`, option, field)
	f.exec(`insert into project_custom_field_values (project_id, field_id, value) values ($1, $2, to_jsonb($3::text))`,
		f.scope.ProjectID, field, option)

	volume := f.rawJSON(t, "volume", "volume", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "month", "groupBy": "client", "clientField": "client",
	})
	rows := rawRows(volume)
	require.Len(t, rows, 1)
	require.Equal(t, "Acme Corp", rows[0]["client"])
	require.Equal(t, "2026-06-01", rows[0]["start"])
	require.Equal(t, float64(150), rows[0]["words"])

	rec := f.rawReport(t, "volume", map[string]string{"groupBy": "client", "clientField": "missing"}, "json")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_client_field")
	rec = f.rawReport(t, "volume", map[string]string{"groupBy": "client"}, "json")
	require.Equal(t, http.StatusBadRequest, rec.Code, "a client breakdown names its field")
	rec = f.rawReport(t, "volume", map[string]string{"groupBy": "project,project"}, "json")
	require.Equal(t, http.StatusBadRequest, rec.Code, "each breakdown once")
	rec = f.rawReport(t, "volume", map[string]string{"stepWeights": "review:2"}, "json")
	require.Equal(t, http.StatusBadRequest, rec.Code, "weights are by task step")
}

func TestReportingVolumeCSVIsOneRowPerBreakdown(t *testing.T) {
	f := seedReportingRaw(t)
	rec := f.rawReport(t, "volume", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "project,targetLocale",
	}, "csv")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, `attachment; filename="volume.csv"`, rec.Header().Get("Content-Disposition"))
	lines := strings.Split(rec.Body.String(), "\r\n")
	require.Equal(t, []string{
		`"start","project","projectName","targetLocale","words","characters","charactersWithSpaces","strings","weightedWords"`,
		`"2026-06-01","` + f.scope.ProjectID + `","Docs","fr-FR","150","750","0","2","150"`,
	}, lines)
}

func TestReportingMTUsageSplitsMachineAndHumanWordsByEngine(t *testing.T) {
	f := seedReportingRaw(t)
	call := func(model, key string) {
		f.usage("ai_tokens", "translation_job_create", "", map[string]any{
			"jobId": f.translate, "modelId": model, "credentialSource": key, "createdAt": "2026-06-04T09:00:00Z",
		})
	}
	call("openai/gpt-5", "gateway")
	call("openai/gpt-5", "gateway")
	call("anthropic/claude-opus", "byok")

	usage := f.rawJSON(t, "mt-usage", "mtUsage", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "engine,profile",
	})
	rows := rawRows(usage)
	require.Len(t, rows, 2)
	// The post-edit task's AI calls were not recorded: no engine.
	require.Nil(t, rows[0]["engine"])
	require.Equal(t, float64(250), rows[0]["mtCharacters"])
	require.Equal(t, float64(50), rows[0]["machineWords"])
	require.Equal(t, float64(0), rows[0]["humanWords"])

	require.Equal(t, "openai/gpt-5", rows[1]["engine"], "the model the task's calls used most")
	require.Equal(t, "our_ai", rows[1]["profile"])
	require.Equal(t, float64(500), rows[1]["mtCharacters"])
	require.Equal(t, float64(500), rows[1]["translatedCharacters"])
	require.Equal(t, float64(100), rows[1]["mtWords"])
	require.Equal(t, float64(40), rows[1]["machineWords"])
	require.Equal(t, float64(60), rows[1]["humanWords"])

	totals := usage["totals"].(map[string]any)
	require.Equal(t, float64(750), totals["mtCharacters"])
	require.Equal(t, float64(90), totals["machineWords"])
	require.Equal(t, float64(60), totals["humanWords"])
}

func TestReportingMTUsageNamesLaraForATaskItTranslated(t *testing.T) {
	f := seedReportingRaw(t)
	at := "2026-06-04T09:00:00Z"
	// The AI review made more calls than the translation.
	for range 3 {
		f.usage("ai_tokens", "translation_job_create", "", map[string]any{
			"jobId": f.translate, "modelId": "anthropic/claude-opus", "credentialSource": "gateway", "createdAt": at,
		})
	}
	f.lara("job:"+f.translate+":run:"+uuid.NewString(), "fr-FR", 500, nil, `{"jobId": "`+f.translate+`"}`, at)

	rows := rawRows(f.rawJSON(t, "mt-usage", "mtUsage", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "engine,profile",
	}))
	require.Len(t, rows, 2)
	require.Equal(t, "lara/lara", rows[1]["engine"])
	require.Equal(t, "our_ai", rows[1]["profile"])
	require.Equal(t, float64(500), rows[1]["mtCharacters"])
}

func TestReportingDeliveryCountsEachTaskAgainstItsDueDate(t *testing.T) {
	f := seedReportingRaw(t)
	delivery := f.rawJSON(t, "delivery", "delivery", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period",
	})
	jobs := map[string]map[string]any{}
	for _, job := range delivery["jobs"].([]any) {
		item := job.(map[string]any)
		jobs[item["jobId"].(string)] = item
	}
	require.Len(t, jobs, 5)
	require.Equal(t, "on_time", jobs[f.translate]["delivery"])
	require.Equal(t, "Ada Lovelace", jobs[f.translate]["personName"])
	require.Equal(t, []any{"de-DE", "fr-FR"}, jobs[f.translate]["targetLocales"])
	require.Equal(t, "late", jobs[f.postEdit]["delivery"])
	require.Equal(t, "post_edit", jobs[f.postEdit]["taskStep"])
	require.Equal(t, "Acme Vendors", jobs[f.postEdit]["vendorName"])
	require.Equal(t, float64(24), jobs[f.postEdit]["hoursLate"])
	require.Equal(t, "overdue", jobs[f.overdue]["delivery"])
	require.Equal(t, float64(132), jobs[f.overdue]["hoursLate"])
	require.Equal(t, "pending", jobs[f.pending]["delivery"])
	require.Nil(t, jobs[f.failed]["delivery"], "a failed task is no delivery")

	totals := delivery["totals"].(map[string]any)
	require.Equal(t, float64(1), totals["onTime"])
	require.Equal(t, float64(1), totals["late"])
	require.Equal(t, float64(1), totals["overdue"])
	require.Equal(t, float64(1), totals["pending"])
	require.InDelta(t, 1.0/3, totals["onTimeRate"], 1e-9)

	groups := map[string]map[string]any{}
	for _, group := range delivery["groups"].([]any) {
		item := group.(map[string]any)
		groups[item["targetLocale"].(string)] = item
	}
	require.Equal(t, float64(1), groups["de-DE"]["onTime"])
	require.Equal(t, float64(1), groups["de-DE"]["overdue"])
	require.InDelta(t, 0.5, groups["de-DE"]["onTimeRate"], 1e-9)
	require.Equal(t, float64(1), groups["fr-FR"]["onTime"])
	require.Equal(t, float64(1), groups["fr-FR"]["late"])
	require.Equal(t, float64(1), groups["fr-FR"]["pending"])

	rec := f.rawReport(t, "delivery", map[string]string{"from": "2026-06-01", "to": "2026-06-30", "targetLocale": "fr-FR"}, "csv")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	lines := strings.Split(rec.Body.String(), "\r\n")
	require.Len(t, lines, 4, "the header and the three French tasks")
	require.True(t, strings.HasPrefix(lines[0], `"jobId","title","projectId","projectName","client"`), lines[0])

	rec = f.rawReport(t, "delivery", map[string]string{"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "table": "groups"}, "csv")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"start","targetLocale","onTime","late","overdue","pending","onTimeRate"`)
	require.Contains(t, rec.Body.String(), `"2026-06-01","de-DE","1","0","1","0","0.5"`)
}

func TestReportingDeliveryCountsTasksDueAfterToday(t *testing.T) {
	f := seedReportingRaw(t)
	// Today is 15 June: these are due later in the month, and after the last day asked for.
	due := func(id, at string) string {
		job := mustReportingTask(t, f.scope, id, f.scope.ProjectID, "proofread", "waiting_for_review", id, "")
		f.exec(`update jobs set due_at = $2::timestamptz where id = $1`, job, at)
		return job
	}
	ahead := due("task_f", "2026-06-30T23:00:00Z")
	due("task_g", "2026-07-01T00:00:00Z")
	read := func(query map[string]string) (string, []string, any) {
		query["from"], query["interval"] = "2026-06-11", "period"
		delivery := f.rawJSON(t, "delivery", "delivery", query)
		ids := []string{}
		for _, job := range delivery["jobs"].([]any) {
			ids = append(ids, job.(map[string]any)["jobId"].(string))
		}
		return delivery["period"].(map[string]any)["to"].(string), ids, delivery["totals"].(map[string]any)["pending"]
	}

	to, ids, pending := read(map[string]string{"to": "2026-06-30"})
	require.Equal(t, "2026-06-30", to)
	require.Equal(t, []string{f.pending, ahead}, ids)
	require.Equal(t, float64(2), pending)

	// Without a last day the report ends today, and nothing has finished after today.
	to, ids, _ = read(map[string]string{})
	require.Equal(t, "2026-06-15", to)
	require.Equal(t, []string{f.pending}, ids)
	to, ids, _ = read(map[string]string{"to": "2026-06-30", "dateBy": "completed"})
	require.Equal(t, "2026-06-15", to)
	require.Empty(t, ids)
}

func TestReportingWordsGroupedByWeekHonourWeekStart(t *testing.T) {
	f := seedReportingRaw(t)
	query := url.Values{"from": {"2026-06-01"}, "to": {"2026-06-30"}, "mode": {"finished"}, "groupBy": {"week"}, "weekStart": {"friday"}}
	counts := reportingReadJSON(t, f.scope, "admin", "/reports/words?"+query.Encode())["wordCounts"].(map[string]any)
	weeks := map[string]float64{}
	for _, row := range counts["rows"].([]any) {
		item := row.(map[string]any)
		weeks[item["week"].(string)] += item["total"].(float64)
	}
	require.Equal(t, map[string]float64{"2026-05-29": 100, "2026-06-05": 50}, weeks)
	require.Equal(t, "friday", counts["period"].(map[string]any)["weekStart"])
}

func TestReportingActivityWeeklyChartHonoursWeekStart(t *testing.T) {
	f := seedReportingRaw(t)
	// Over 45 days, so the chart is weekly.
	query := url.Values{"from": {"2026-04-01"}, "to": {"2026-06-15"}, "weekStart": {"friday"}}
	activity := reportingReadJSON(t, f.scope, "admin", "/reports/activity?"+query.Encode())["activity"].(map[string]any)
	series := activity["series"].([]any)
	require.NotEmpty(t, series)
	finished := map[string]float64{}
	for _, point := range series {
		item := point.(map[string]any)
		start := item["start"].(string)
		day, err := time.Parse(time.DateOnly, start)
		require.NoError(t, err)
		require.Equal(t, time.Friday, day.Weekday(), start)
		finished[start] = item["ai"].(float64)
	}
	require.Equal(t, float64(100), finished["2026-05-29"])
	require.Equal(t, float64(50), finished["2026-06-05"])
}

func TestReportingVolumeSourcesAndArrivals(t *testing.T) {
	f := seedReportingRaw(t)
	// A person's row recorded before Reports knew where text came from.
	f.exec(`update reporting_daily_by_person set source = '' where job_id = $1`, f.translate)
	volume := f.rawJSON(t, "volume", "volume", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "source",
	})
	sources := map[string]float64{}
	for _, row := range rawRows(volume) {
		sources[*reportingTestText(row["source"])] = row["words"].(float64)
	}
	require.Equal(t, map[string]float64{"ai": 90, "unknown": 60}, sources)

	f.exec(`update reporting_daily_by_task set arrived_words = 30, arrived_strings = 1 where job_id = $1`, f.postEdit)
	arrived := f.rawJSON(t, "volume", "volume", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "source,person", "mode": "arrived",
	})
	rows := rawRows(arrived)
	require.Len(t, rows, 1)
	require.Nil(t, rows[0]["source"], "arrivals have no source")
	require.Nil(t, rows[0]["person"])
	require.Equal(t, float64(30), rows[0]["words"])
}

func TestReportingMTUsageWithoutEngineBreakdownLeavesEnginesOut(t *testing.T) {
	f := seedReportingRaw(t)
	f.usage("ai_tokens", "translation_job_create", "", map[string]any{
		"jobId": f.translate, "modelId": "openai/gpt-5", "credentialSource": "gateway", "createdAt": "2026-06-04T09:00:00Z",
	})
	usage := f.rawJSON(t, "mt-usage", "mtUsage", map[string]string{
		"from": "2026-06-01", "to": "2026-06-30", "interval": "period", "groupBy": "targetLocale",
	})
	rows := rawRows(usage)
	require.Len(t, rows, 1)
	require.Equal(t, "fr-FR", rows[0]["targetLocale"])
	require.NotContains(t, rows[0], "engine")
	require.Equal(t, float64(750), rows[0]["mtCharacters"])
}

func reportingTestText(value any) *string {
	if text, ok := value.(string); ok {
		return &text
	}
	return nil
}
