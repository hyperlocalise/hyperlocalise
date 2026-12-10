package reporting

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Raw report data for customers who do their own calculations (HL-1008): rows of volume, MT
// usage and delivery for any period, bucketed by day, week (from any weekday) or month, and
// broken down by any combination of the details each report offers. Each report answers JSON or
// CSV. See docs/adr/2026-12-10-reports-raw-data-design.md.

const (
	// The most rows a raw report answers. A larger answer is refused, so a caller narrows the
	// period, takes a longer interval or fewer breakdowns, rather than getting a silent cut.
	reportingRawRowLimit = 50_000
	// How long before a period's first day AI usage is read for the engine a task used: a task
	// finished in the period may have been machine translated earlier.
	reportingMTUsageLookbackDays = 180
)

var (
	reportingRawIntervals = []string{"day", "week", "month", "period"}
	reportingFieldKey     = regexp.MustCompile(`^[a-z0-9_]{1,100}$`)
)

// reportingBreakdown is a detail rows can be broken down by: its public name, its SQL over the
// enriched rows (e), and what its ids name, if anything ("project", "task", "person", "vendor").
type reportingBreakdown struct {
	name, column, names string
}

// reportingRawQuery is the query the raw reports share.
type reportingRawQuery struct {
	from, to                                     string
	projectID, jobID, targetLocale, sourceLocale string
	interval, weekStart, clientField, format     string
	groupBy                                      []string
}

// rawQuery reads the shared query. groupBy is a comma-separated list of the report's
// breakdowns, each once; absent is the report's default, "" is none (rows by date alone).
func (q *reportingQuery) rawQuery(breakdowns []reportingBreakdown, defaultGroupBy []string) reportingRawQuery {
	var query reportingRawQuery
	query.from, query.to = q.dates()
	query.projectID, query.jobID, query.targetLocale = q.scope()
	query.sourceLocale = q.text("sourceLocale", 2, 35)
	query.interval = q.choice("interval", "day", reportingRawIntervals...)
	query.weekStart = q.weekStart()
	query.format = q.format()
	if key, ok := q.raw("clientField"); ok {
		if !reportingFieldKey.MatchString(key) {
			q.fail()
		}
		query.clientField = key
	}
	query.groupBy = defaultGroupBy
	if value, ok := q.raw("groupBy"); ok {
		query.groupBy = []string{}
		for _, name := range strings.Split(value, ",") {
			name = strings.TrimSpace(name)
			if name == "" {
				continue
			}
			known := slices.ContainsFunc(breakdowns, func(b reportingBreakdown) bool { return b.name == name })
			if !known || slices.Contains(query.groupBy, name) {
				q.fail()
				return query
			}
			query.groupBy = append(query.groupBy, name)
		}
	}
	// A client breakdown needs the project field that names the client.
	if slices.Contains(query.groupBy, "client") && query.clientField == "" {
		q.fail()
	}
	return query
}

// reportingChosenBreakdowns are the asked-for breakdowns, in the report's own order.
func reportingChosenBreakdowns(all []reportingBreakdown, groupBy []string) []reportingBreakdown {
	var chosen []reportingBreakdown
	for _, b := range all {
		if slices.Contains(groupBy, b.name) {
			chosen = append(chosen, b)
		}
	}
	return chosen
}

// reportingBucketSQL is the first day of the bar a day expression falls in.
func reportingBucketSQL(args *reportingArgs, day string, period reportingPeriod, interval string) string {
	switch interval {
	case "week":
		return reportingWeekSQL(day, period.WeekStart)
	case "month":
		return "date_trunc('month', " + day + "::timestamp)::date"
	case "period":
		return args.add(period.From) + "::date"
	default:
		return day + "::date"
	}
}

// reportingBucketOf is the first day of the bar a YYYY-MM-DD day falls in.
func reportingBucketOf(day string, period reportingPeriod, interval string) string {
	switch interval {
	case "week":
		return reportingWeekOf(day, period.WeekStart)
	case "month":
		return day[:8] + "01"
	case "period":
		return period.From
	default:
		return day
	}
}

// reportingTaskStepOfRowSQL is what a summary row's (s) task is for, as reportingWordTaskStepSQL
// names it, taking a deleted task's step from the row's own step.
const reportingTaskStepOfRowSQL = `case when s.job_id is null then 'no_task'
        when j.id is null then case when s.step = 'review' then 'proofread' else 'translate' end
        else ` + "%s" + ` end`

// reportingClientSQL is the client a project names in its client field: the option's text for a
// select (several joined by ", "), else the value as text; null when the project has no value.
func reportingClientSQL(args *reportingArgs, organizationID, clientField, projectID string) string {
	if clientField == "" {
		return "null::text"
	}
	return fmt.Sprintf(`(select case f.type
            when 'single_select' then (select o.value from custom_field_options o where o.field_id = f.id and o.id::text = v.value #>> '{}')
            when 'multi_select' then (select string_agg(o.value, ', ' order by o.position, o.value) from custom_field_options o
                where o.field_id = f.id and jsonb_typeof(v.value) = 'array' and o.id::text in (select jsonb_array_elements_text(v.value)))
            else v.value #>> '{}' end
        from project_custom_field_values v join custom_fields f on f.id = v.field_id
        where v.project_id = %s and f.organization_id = %s and f.key = %s)`,
		projectID, args.add(organizationID), args.add(clientField))
}

// checkReportingClientField refuses a client field the workspace does not have.
func checkReportingClientField(ctx context.Context, db DB, organizationID, clientField string) error {
	if clientField == "" {
		return nil
	}
	var exists bool
	if err := db.QueryRow(ctx, `select exists (select 1 from custom_fields where organization_id = $1 and key = $2)`,
		organizationID, clientField).Scan(&exists); err != nil {
		return fmt.Errorf("read client field: %w", err)
	}
	if !exists {
		return reportingFailure(http.StatusBadRequest, "invalid_client_field", "The workspace has no project field with that key")
	}
	return nil
}

// reportingRawTooLarge refuses an answer of more rows than a raw report gives.
func reportingRawTooLarge() error {
	return reportingFailure(http.StatusUnprocessableEntity, "report_too_large",
		"The report has more than "+strconv.Itoa(reportingRawRowLimit)+" rows; choose fewer days, a longer interval or fewer breakdowns")
}

// reportingRawRow is one row of a raw report: the bar's first day, each breakdown's value (null
// for none) and, for those that name something, its name; then the measures.
type reportingRawRow map[string]any

// queryReportingRawRows groups the enriched rows (a statement's CTEs ending in `enriched e`) by
// bar and breakdown and sums the measures, rows with nothing in them left out.
func queryReportingRawRows(ctx context.Context, db DB, args reportingArgs, ctes, start string, breakdowns []reportingBreakdown, measures [][2]string, having string) ([]reportingRawRow, error) {
	selects := []string{start + "::text as start"}
	for _, b := range breakdowns {
		selects = append(selects, b.column+"::text")
	}
	order := make([]string, 0, len(selects))
	for i := range selects {
		order = append(order, strconv.Itoa(i+1)+" nulls first")
	}
	for _, m := range measures {
		selects = append(selects, "coalesce(sum("+m[1]+"), 0)::float8")
	}
	statement := fmt.Sprintf(`with %s
        select %s from enriched e
        group by %s
        having %s
        order by %s
        limit %d`,
		ctes, strings.Join(selects, ", "), reportingGroupPositions(len(breakdowns)+1),
		having, strings.Join(order, ", "), reportingRawRowLimit+1)
	result, err := db.Query(ctx, statement, args...)
	if err != nil {
		return nil, fmt.Errorf("read raw report: %w", err)
	}
	defer result.Close()
	rows := []reportingRawRow{}
	for result.Next() {
		var startDay string
		keys := make([]*string, len(breakdowns))
		values := make([]float64, len(measures))
		dest := []any{&startDay}
		for i := range keys {
			dest = append(dest, &keys[i])
		}
		for i := range values {
			dest = append(dest, &values[i])
		}
		if err := result.Scan(dest...); err != nil {
			return nil, fmt.Errorf("scan raw report: %w", err)
		}
		row := reportingRawRow{"start": startDay}
		for i, b := range breakdowns {
			row[b.name] = keys[i]
		}
		for i, m := range measures {
			row[m[0]] = values[i]
		}
		rows = append(rows, row)
	}
	if err := result.Err(); err != nil {
		return nil, fmt.Errorf("read raw report: %w", err)
	}
	if len(rows) > reportingRawRowLimit {
		return nil, reportingRawTooLarge()
	}
	return rows, nil
}

// reportingGroupPositions is "1, 2, ..., n" for a group by.
func reportingGroupPositions(n int) string {
	positions := make([]string, n)
	for i := range positions {
		positions[i] = strconv.Itoa(i + 1)
	}
	return strings.Join(positions, ", ")
}

// nameReportingRawRows adds a name beside each breakdown that names something: a project's
// name, a task's title, a person's name or a vendor team's name, under "<breakdown>Name".
func nameReportingRawRows(ctx context.Context, db DB, rows []reportingRawRow, breakdowns []reportingBreakdown) error {
	ids := map[string][]string{}
	for _, b := range breakdowns {
		if b.names == "" {
			continue
		}
		for _, row := range rows {
			if id, _ := row[b.name].(*string); id != nil {
				ids[b.names] = append(ids[b.names], *id)
			}
		}
	}
	names, err := readReportingNames(ctx, db, ids)
	if err != nil {
		return err
	}
	for _, b := range breakdowns {
		if b.names == "" {
			continue
		}
		for _, row := range rows {
			var name *string
			if id, _ := row[b.name].(*string); id != nil {
				name = names.of(b.names, id)
			}
			row[b.name+"Name"] = name
		}
	}
	return nil
}

// reportingNames are names by kind ("project", "task", "person", "vendor") and id.
type reportingNames map[string]map[string]string

func (n reportingNames) of(kind string, id *string) *string {
	if id == nil {
		return nil
	}
	if name, ok := n[kind][*id]; ok {
		return &name
	}
	return nil
}

// readReportingNames reads the names of the projects, tasks, people and vendor teams given.
func readReportingNames(ctx context.Context, db DB, ids map[string][]string) (reportingNames, error) {
	statements := map[string]string{
		"project": "select id, name from projects where id = any($1::text[])",
		"task":    "select j.id, " + reportingTaskTitleSQL("j") + " from jobs j where j.id = any($1::text[])",
		"person": `select u.id::text, coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email)
            from users u where u.id::text = any($1::text[])`,
		"vendor": "select id::text, name from teams where id::text = any($1::text[])",
	}
	names := reportingNames{}
	for _, kind := range []string{"project", "task", "person", "vendor"} {
		names[kind] = map[string]string{}
		list := slices.Compact(slices.Sorted(slices.Values(ids[kind])))
		if len(list) == 0 {
			continue
		}
		if err := func() error {
			result, err := db.Query(ctx, statements[kind], list)
			if err != nil {
				return fmt.Errorf("read report names: %w", err)
			}
			defer result.Close()
			for result.Next() {
				var id string
				var name *string
				if err := result.Scan(&id, &name); err != nil {
					return fmt.Errorf("scan report name: %w", err)
				}
				if name != nil {
					names[kind][id] = *name
				}
			}
			return result.Err()
		}(); err != nil {
			return nil, err
		}
	}
	return names, nil
}

// reportingRawTotals sums each measure over the rows.
func reportingRawTotals(rows []reportingRawRow, measures [][2]string) map[string]float64 {
	totals := map[string]float64{}
	for _, m := range measures {
		totals[m[0]] = 0
	}
	for _, row := range rows {
		for _, m := range measures {
			totals[m[0]] += row[m[0]].(float64)
		}
	}
	return totals
}

// reportingRawCSV is a raw report's rows: the bar's first day, each breakdown (and its name
// beside it), then each measure.
func reportingRawCSV(filename string, rows []reportingRawRow, breakdowns []reportingBreakdown, measures []string) reportingCSV {
	return reportingCSV{filename: filename, write: func(w *reportingCSVWriter) error {
		header := []string{"start"}
		for _, b := range breakdowns {
			header = append(header, b.name)
			if b.names != "" {
				header = append(header, b.name+"Name")
			}
		}
		header = append(header, measures...)
		if err := w.row(header...); err != nil {
			return err
		}
		for _, row := range rows {
			cells := []string{row["start"].(string)}
			for _, b := range breakdowns {
				cells = append(cells, reportingRawText(row[b.name]))
				if b.names != "" {
					cells = append(cells, reportingRawText(row[b.name+"Name"]))
				}
			}
			for _, m := range measures {
				cells = append(cells, reportingRawNumber(row[m]))
			}
			if err := w.row(cells...); err != nil {
				return err
			}
		}
		return nil
	}}
}

// reportingRawNumber writes a measure, "" for a null one (an on-time rate with nothing decided).
func reportingRawNumber(value any) string {
	switch v := value.(type) {
	case float64:
		return reportingNumber(v)
	case *float64:
		if v == nil {
			return ""
		}
		return reportingNumber(*v)
	default:
		return ""
	}
}

func reportingRawText(value any) string {
	switch v := value.(type) {
	case *string:
		return reportingOptional(v)
	case string:
		return v
	default:
		return ""
	}
}

// reportingRawSummaryFilters narrows a daily summary table (s) to the scope, languages and period.
func reportingRawSummaryFilters(args *reportingArgs, scope reportingScope, projectIDs []string, sourceLocale string, period reportingPeriod) string {
	where := fmt.Sprintf("s.organization_id = %s and s.project_id = any(%s::text[]) and s.day between %s and %s",
		args.add(scope.organizationID), args.add(projectIDs), args.add(period.From), args.add(period.To))
	if len(scope.jobIDs) > 0 {
		where += " and s.job_id = any(" + args.add(scope.jobIDs) + "::text[])"
	}
	if scope.targetLocale != "" {
		where += " and s.target_locale = " + args.add(scope.targetLocale)
	}
	if sourceLocale != "" {
		where += " and s.source_locale = " + args.add(sourceLocale)
	}
	return where
}
