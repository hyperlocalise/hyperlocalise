package reporting

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

// Volume and MT usage as raw rows (HL-1008). Both read the daily summary by task, so a string
// counts in each task that holds it, as Word counts grouped by task counts it.
//
// Volume: units finished (or arrived) by bar and any of its breakdowns. Finished work is split by
// who finished it: a person (reporting_daily_by_person, with the person and the task's vendor
// team) or no one (the rest of reporting_daily_by_task's finished units: memory, AI and imports
// nobody touched). weightedWords weighs each word by its task step, 1 unless `stepWeights` says.
//
// MT usage: characters and words machine translated (source ai), all characters translated, and
// finished words split by machine (finished with no person) and human, by bar, language pair,
// project and the MT engine (model) and profile (whose key: our AI or the workspace's own) the
// task's AI calls used most.

var (
	reportingVolumeBreakdowns = []reportingBreakdown{
		{name: "project", column: "e.project_id", names: "project"},
		{name: "client", column: "e.client"},
		{name: "projectOwner", column: "e.project_owner_id", names: "person"},
		{name: "task", column: "e.job_id", names: "task"},
		{name: "jobStatus", column: "e.job_status"},
		{name: "taskStep", column: "e.task_step"},
		{name: "step", column: "e.step"},
		{name: "sourceLocale", column: "e.source_locale"},
		{name: "targetLocale", column: "e.target_locale"},
		{name: "source", column: "e.source"},
		{name: "band", column: "e.bucket"},
		{name: "person", column: "e.person_id", names: "person"},
		{name: "vendor", column: "e.vendor_id", names: "vendor"},
	}
	// By default a volume row is the finest grain there is: every breakdown but the client,
	// which needs a field named.
	reportingVolumeDefaultGroupBy = []string{"project", "projectOwner", "task", "jobStatus", "taskStep", "step", "sourceLocale", "targetLocale", "source", "band", "person", "vendor"}
	reportingVolumeMeasures       = []string{"words", "characters", "charactersWithSpaces", "strings", "weightedWords"}

	reportingMTBreakdowns = []reportingBreakdown{
		{name: "project", column: "e.project_id", names: "project"},
		{name: "client", column: "e.client"},
		{name: "task", column: "e.job_id", names: "task"},
		{name: "taskStep", column: "e.task_step"},
		{name: "sourceLocale", column: "e.source_locale"},
		{name: "targetLocale", column: "e.target_locale"},
		{name: "engine", column: "e.engine"},
		{name: "profile", column: "e.profile"},
	}
	reportingMTDefaultGroupBy = []string{"project", "sourceLocale", "targetLocale", "engine", "profile"}
	reportingMTMeasures       = [][2]string{
		{"mtCharacters", "e.mt_characters"},
		{"mtCharactersWithSpaces", "e.mt_characters_with_spaces"},
		{"translatedCharacters", "e.characters"},
		{"translatedCharactersWithSpaces", "e.characters_with_spaces"},
		{"mtWords", "e.mt_words"},
		{"machineWords", "e.machine_words"},
		{"humanWords", "e.human_words"},
		{"finishedWords", "e.words"},
	}
)

// stepWeights reads `stepWeights`: task steps and the weight of their words, as
// "post_edit:1,translate:0.5". A step not named weighs 1.
func (q *reportingQuery) stepWeights() map[string]float64 {
	weights := map[string]float64{}
	value, ok := q.raw("stepWeights")
	if !ok {
		return weights
	}
	for _, pair := range strings.Split(value, ",") {
		step, raw, found := strings.Cut(strings.TrimSpace(pair), ":")
		weight, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
		_, seen := weights[step]
		if !found || err != nil || seen || !slices.Contains(reportingWordTaskSteps, step) || weight < 0 || weight > 100 {
			q.fail()
			return map[string]float64{}
		}
		weights[step] = weight
	}
	return weights
}

type reportingVolume struct {
	Period   reportingPeriod `json:"period"`
	Interval string          `json:"interval"`
	Mode     string          `json:"mode"`
	// "" when both steps are counted.
	Step        string             `json:"step"`
	GroupBy     []string           `json:"groupBy"`
	ClientField *string            `json:"clientField"`
	StepWeights map[string]float64 `json:"stepWeights"`
	Rows        []reportingRawRow  `json:"rows"`
	Totals      map[string]float64 `json:"totals"`
}

type reportingVolumeInput struct {
	scope   reportingScope
	period  reportingPeriod
	query   reportingRawQuery
	mode    string
	step    string
	weights map[string]float64
}

// reportingRawEnrichSQL is CTEs adding to summary rows (s, in a CTE named base) what their task
// and project say: the task step, the task's state, its vendor team, the project's owner (the
// member who made it) and, when asked for, its client. The client is read once per project, not
// once per summary row.
func reportingRawEnrichSQL(args *reportingArgs, organizationID, clientField string, projectIDs []string, withClient bool, extraColumns, extraJoins string) string {
	clients, client, clientJoin := "", "null::text", ""
	if withClient {
		clients = fmt.Sprintf(`clients as (
            select p.id as project_id, %s as client from projects p where p.id = any(%s::text[])
        ), `, reportingClientSQL(args, organizationID, clientField, "p.id"), args.add(projectIDs))
		client, clientJoin = "c.client", "\n            left join clients c on c.project_id = s.project_id"
	}
	return fmt.Sprintf(`%senriched as (
            select s.*, %s as task_step, j.status::text as job_status,
                case when vt.is_vendor then j.owner_team_id::text end as vendor_id,
                p.created_by_user_id::text as project_owner_id,
                %s as client%s
            from base s
            left join jobs j on j.id = s.job_id
            left join teams vt on vt.id = j.owner_team_id
            left join projects p on p.id = s.project_id%s%s
        )`,
		clients, fmt.Sprintf(reportingTaskStepOfRowSQL, reportingTaskStepSQL("j")), client, extraColumns, clientJoin, extraJoins)
}

func queryReportingVolume(ctx context.Context, db DB, in reportingVolumeInput) (reportingVolume, error) {
	volume := reportingVolume{
		Period: in.period, Interval: in.query.interval, Mode: in.mode, Step: in.step, GroupBy: in.query.groupBy,
		StepWeights: in.weights, Rows: []reportingRawRow{}, Totals: map[string]float64{},
	}
	if in.query.clientField != "" {
		volume.ClientField = &in.query.clientField
	}
	measures := [][2]string{
		{"words", "e.words"},
		{"characters", "e.characters"},
		{"charactersWithSpaces", "e.characters_with_spaces"},
		{"strings", "e.strings"},
	}
	projectIDs := in.scope.scopedProjectIDs()
	if len(projectIDs) == 0 {
		volume.Totals = reportingRawTotals(nil, append(measures, [2]string{"weightedWords"}))
		return volume, nil
	}
	if err := checkReportingClientField(ctx, db, in.scope.organizationID, in.query.clientField); err != nil {
		return volume, err
	}
	var args reportingArgs
	stepFilter := func() string {
		if in.step == "" {
			return ""
		}
		return " and s.step = " + args.add(in.step)
	}
	columns := func(prefix, minus string) string {
		var parts []string
		for _, pair := range [][2]string{{"words", "words"}, {"characters", "characters"}, {"characters_with_spaces", "characters_with_spaces"}, {"strings", "strings"}} {
			part := "s." + prefix + "_" + pair[0]
			if minus != "" {
				part += " - s." + minus + "_" + pair[0]
			}
			parts = append(parts, "("+part+") as "+pair[1])
		}
		return strings.Join(parts, ", ")
	}
	// Where finished text came from; rows recorded before that was known say unknown. Arrivals
	// have no source.
	keys := "s.day, s.project_id, s.job_id, s.source_locale, s.target_locale, s.step, s.bucket, coalesce(nullif(s.source, ''), 'unknown') as source"
	var base string
	if in.mode == "arrived" {
		keys = "s.day, s.project_id, s.job_id, s.source_locale, s.target_locale, s.step, s.bucket, null::text as source"
		base = fmt.Sprintf(`select %s, null::text as person_id, %s from reporting_daily_by_task s where %s%s`,
			keys, columns("arrived", ""), reportingRawSummaryFilters(&args, in.scope, projectIDs, in.query.sourceLocale, in.period), stepFilter())
	} else {
		// What no person finished, then what each person finished: together, every finished unit.
		base = fmt.Sprintf(`select %s, null::text as person_id, %s from reporting_daily_by_task s where %s%s
            union all
            select %s, s.actor_user_id::text, %s from reporting_daily_by_person s where %s%s`,
			keys, columns("finished", "finished_by_person"), reportingRawSummaryFilters(&args, in.scope, projectIDs, in.query.sourceLocale, in.period), stepFilter(),
			keys, columns("finished", ""), reportingRawSummaryFilters(&args, in.scope, projectIDs, in.query.sourceLocale, in.period), stepFilter())
	}
	enriched := reportingRawEnrichSQL(&args, in.scope.organizationID, in.query.clientField, projectIDs,
		slices.Contains(in.query.groupBy, "client"), "", "")
	weight := "1"
	if len(in.weights) > 0 {
		var cases []string
		for _, step := range reportingWordTaskSteps {
			if w, ok := in.weights[step]; ok {
				cases = append(cases, fmt.Sprintf("when '%s' then %s::float8", step, args.add(w)))
			}
		}
		weight = "case e.task_step " + strings.Join(cases, " ") + " else 1 end"
	}
	measures = append(measures, [2]string{"weightedWords", "e.words * " + weight})
	breakdowns := reportingChosenBreakdowns(reportingVolumeBreakdowns, in.query.groupBy)
	start := reportingBucketSQL(&args, "e.day", in.period, in.query.interval)
	rows, err := queryReportingRawRows(ctx, db, args, "base as ("+base+"), "+enriched, start, breakdowns, measures,
		"sum(e.strings) <> 0 or sum(e.words) <> 0")
	if err != nil {
		return volume, err
	}
	if err := nameReportingRawRows(ctx, db, rows, breakdowns); err != nil {
		return volume, err
	}
	volume.Rows = rows
	volume.Totals = reportingRawTotals(rows, measures)
	return volume, nil
}

// Volume is the raw volume report: units finished or arrived, by bar and the breakdowns asked for.
func (api *API) Volume(r *http.Request, actor Actor) (any, int, error) {
	q := readReportingQuery(r)
	query := q.rawQuery(reportingVolumeBreakdowns, reportingVolumeDefaultGroupBy)
	mode := q.choice("mode", "finished", reportingWordModes...)
	step := q.choice("step", "", reportingStepOptions...)
	weights := q.stepWeights()
	if err := q.err(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var volume reportingVolume
	err := api.read(ctx, func(db DB) error {
		view, err := api.context(ctx, db, actor)
		if err != nil {
			return err
		}
		volume, err = queryReportingVolume(ctx, db, reportingVolumeInput{
			scope:  view.scope(query.projectID, query.jobID, query.targetLocale),
			period: view.period(query.from, query.to).withWeekStart(query.weekStart),
			query:  query, mode: mode, step: step, weights: weights,
		})
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	if query.format == "csv" {
		return reportingRawCSV("volume.csv", volume.Rows, reportingChosenBreakdowns(reportingVolumeBreakdowns, volume.GroupBy), reportingVolumeMeasures), http.StatusOK, nil
	}
	return map[string]any{"volume": volume}, http.StatusOK, nil
}

type reportingMTUsage struct {
	Period      reportingPeriod    `json:"period"`
	Interval    string             `json:"interval"`
	Step        string             `json:"step"`
	GroupBy     []string           `json:"groupBy"`
	ClientField *string            `json:"clientField"`
	Rows        []reportingRawRow  `json:"rows"`
	Totals      map[string]float64 `json:"totals"`
}

type reportingMTUsageInput struct {
	scope  reportingScope
	period reportingPeriod
	query  reportingRawQuery
	step   string
}

func queryReportingMTUsage(ctx context.Context, db DB, in reportingMTUsageInput) (reportingMTUsage, error) {
	usage := reportingMTUsage{
		Period: in.period, Interval: in.query.interval, Step: in.step, GroupBy: in.query.groupBy,
		Rows: []reportingRawRow{}, Totals: reportingRawTotals(nil, reportingMTMeasures),
	}
	if in.query.clientField != "" {
		usage.ClientField = &in.query.clientField
	}
	projectIDs := in.scope.scopedProjectIDs()
	if len(projectIDs) == 0 {
		return usage, nil
	}
	if err := checkReportingClientField(ctx, db, in.scope.organizationID, in.query.clientField); err != nil {
		return usage, err
	}
	var args reportingArgs
	base := fmt.Sprintf(`select s.organization_id, s.day, s.project_id, s.job_id, s.source_locale, s.target_locale, s.step,
            case when s.source = 'ai' then s.finished_characters else 0 end as mt_characters,
            case when s.source = 'ai' then s.finished_characters_with_spaces else 0 end as mt_characters_with_spaces,
            case when s.source = 'ai' then s.finished_words else 0 end as mt_words,
            s.finished_characters as characters, s.finished_characters_with_spaces as characters_with_spaces,
            s.finished_words - s.finished_by_person_words as machine_words,
            s.finished_by_person_words as human_words, s.finished_words as words
        from reporting_daily_by_task s where %s and s.step = %s and s.finished_strings > 0`,
		reportingRawSummaryFilters(&args, in.scope, projectIDs, in.query.sourceLocale, in.period), args.add(in.step))
	// Each task's engine and profile: the model and key its AI calls used most, ties to the
	// first model by name. A task Lara translated names Lara, whatever its reviews used.
	// AI usage is read from a while before the period on. Reading AI usage
	// is the costly part, so it is only read when rows are broken down by engine or profile.
	ctes := "base as (" + base + "), "
	extraColumns, extraJoins := ", null::text as engine, null::text as profile", ""
	if slices.Contains(in.query.groupBy, "engine") || slices.Contains(in.query.groupBy, "profile") {
		org := args.add(in.scope.organizationID)
		usageWhere := fmt.Sprintf(`u.model_id is not null
            and u.created_at >= %s - interval '%d days' and u.created_at < %s
            and t.id in (select distinct job_id from base where job_id is not null)`,
			reportingDayStart(args.add(in.period.From)), reportingMTUsageLookbackDays, reportingDayEnd(args.add(in.period.To)))
		ctes += fmt.Sprintf(`engines as (
            select distinct on (u.job_id) u.job_id, u.model_id as engine,
                case u.credential_source when 'gateway' then 'our_ai' when 'byok' then 'own_key' else 'not_recorded' end as profile
            from (%s) u
            where u.job_id is not null
            group by 1, 2, 3
            order by u.job_id, sum(u.characters) > 0 desc, count(*) desc, 2, 3
        ), `, reportingAttributedUsageSQL(org, usageWhere))
		extraColumns, extraJoins = ", mt.engine, mt.profile", "\n            left join engines mt on mt.job_id = s.job_id"
	}
	enriched := reportingRawEnrichSQL(&args, in.scope.organizationID, in.query.clientField, projectIDs,
		slices.Contains(in.query.groupBy, "client"), extraColumns, extraJoins)
	breakdowns := reportingChosenBreakdowns(reportingMTBreakdowns, in.query.groupBy)
	start := reportingBucketSQL(&args, "e.day", in.period, in.query.interval)
	rows, err := queryReportingRawRows(ctx, db, args, ctes+enriched, start, breakdowns, reportingMTMeasures,
		"sum(e.words) <> 0 or sum(e.characters) <> 0")
	if err != nil {
		return usage, err
	}
	if err := nameReportingRawRows(ctx, db, rows, breakdowns); err != nil {
		return usage, err
	}
	usage.Rows = rows
	usage.Totals = reportingRawTotals(rows, reportingMTMeasures)
	return usage, nil
}

// MTUsage is the raw MT usage report: machine-translated characters and words, all translated
// characters and finished words by machine and human, by bar and the breakdowns asked for.
func (api *API) MTUsage(r *http.Request, actor Actor) (any, int, error) {
	q := readReportingQuery(r)
	query := q.rawQuery(reportingMTBreakdowns, reportingMTDefaultGroupBy)
	step := q.step("translation")
	if err := q.err(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var usage reportingMTUsage
	err := api.read(ctx, func(db DB) error {
		view, err := api.context(ctx, db, actor)
		if err != nil {
			return err
		}
		usage, err = queryReportingMTUsage(ctx, db, reportingMTUsageInput{
			scope:  view.scope(query.projectID, query.jobID, query.targetLocale),
			period: view.period(query.from, query.to).withWeekStart(query.weekStart),
			query:  query, step: step,
		})
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	if query.format == "csv" {
		names := make([]string, len(reportingMTMeasures))
		for i, m := range reportingMTMeasures {
			names[i] = m[0]
		}
		return reportingRawCSV("mt-usage.csv", usage.Rows, reportingChosenBreakdowns(reportingMTBreakdowns, usage.GroupBy), names), http.StatusOK, nil
	}
	return map[string]any{"mtUsage": usage}, http.StatusOK, nil
}
