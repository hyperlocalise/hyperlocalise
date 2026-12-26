package reporting

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"
)

// Delivery (HL-1008): native tasks for people with a due date, each with whether it was
// delivered on time, and counts by bar and the breakdowns asked for. Each task counts on its
// own, so a translate task and the proofread task after it are two deliveries. A task for
// several languages counts once in each language when broken down by target language.

// Delivery statuses. A task finished by its due date is on time; finished after it, late; still
// open past it, overdue; still open before it, pending. A failed or cancelled task, or one with
// no due date, has none.
const (
	DeliveryOnTime  = "on_time"
	DeliveryLate    = "late"
	DeliveryOverdue = "overdue"
	DeliveryPending = "pending"
)

// DeliveryStatus is a task's delivery against its due date, nil when it has none. completedAt
// is when it finished; a succeeded task without one is taken as finished at updatedAt.
func DeliveryStatus(status string, dueAt, completedAt, updatedAt *time.Time, now time.Time) *string {
	if dueAt == nil {
		return nil
	}
	var delivery string
	switch status {
	case "failed", "cancelled":
		return nil
	case "succeeded":
		finished := completedAt
		if finished == nil {
			finished = updatedAt
		}
		delivery = DeliveryOnTime
		if finished != nil && finished.After(*dueAt) {
			delivery = DeliveryLate
		}
	default:
		delivery = DeliveryPending
		if now.After(*dueAt) {
			delivery = DeliveryOverdue
		}
	}
	return &delivery
}

var (
	reportingDeliveryBreakdowns = []reportingBreakdown{
		{name: "project", names: "project"},
		{name: "client"},
		{name: "projectOwner", names: "person"},
		{name: "taskStep"},
		{name: "sourceLocale"},
		{name: "targetLocale"},
		{name: "person", names: "person"},
		{name: "vendor", names: "vendor"},
	}
	reportingDeliveryDefaultGroupBy = []string{"targetLocale"}
	reportingDeliveryDates          = []string{"due", "completed"}
	reportingDeliveryTables         = []string{"jobs", "groups"}
	reportingDeliveryCounts         = []string{"onTime", "late", "overdue", "pending"}
)

type reportingDeliveryJob struct {
	JobID     string  `json:"jobId"`
	Title     *string `json:"title"`
	ProjectID string  `json:"projectId"`
	// Null when the project was renamed away or deleted since.
	ProjectName      *string  `json:"projectName"`
	Client           *string  `json:"client"`
	ProjectOwnerID   *string  `json:"projectOwnerId"`
	ProjectOwnerName *string  `json:"projectOwnerName"`
	Kind             string   `json:"kind"`
	TaskStep         string   `json:"taskStep"`
	Status           string   `json:"status"`
	SourceLocale     *string  `json:"sourceLocale"`
	TargetLocales    []string `json:"targetLocales"`
	// The person who owns the task, and the vendor team it was given to.
	PersonID    *string   `json:"personId"`
	PersonName  *string   `json:"personName"`
	VendorID    *string   `json:"vendorId"`
	VendorName  *string   `json:"vendorName"`
	DueAt       time.Time `json:"dueAt"`
	CompletedAt *string   `json:"completedAt"`
	// Null for a failed or cancelled task.
	Delivery *string `json:"delivery"`
	// How many hours after its due date a late task finished, or an overdue one is now.
	HoursLate *float64 `json:"hoursLate"`
}

type reportingDelivery struct {
	Period      reportingPeriod        `json:"period"`
	Interval    string                 `json:"interval"`
	DateBy      string                 `json:"dateBy"`
	GroupBy     []string               `json:"groupBy"`
	ClientField *string                `json:"clientField"`
	Groups      []reportingRawRow      `json:"groups"`
	Totals      reportingRawRow        `json:"totals"`
	Jobs        []reportingDeliveryJob `json:"jobs"`
}

type reportingDeliveryInput struct {
	scope  reportingScope
	period reportingPeriod
	query  reportingRawQuery
	dateBy string
	now    time.Time
}

// reportingDeliveryCountsOf adds counts and the on-time rate: on time over on time, late and
// overdue; null when none of those.
func reportingDeliveryCountsOf(row reportingRawRow, counts map[string]float64) {
	for _, name := range reportingDeliveryCounts {
		row[name] = counts[name]
	}
	var rate *float64
	if decided := counts["onTime"] + counts["late"] + counts["overdue"]; decided > 0 {
		value := counts["onTime"] / decided
		rate = &value
	}
	row["onTimeRate"] = rate
}

func queryReportingDelivery(ctx context.Context, db DB, in reportingDeliveryInput) (reportingDelivery, error) {
	delivery := reportingDelivery{
		Period: in.period, Interval: in.query.interval, DateBy: in.dateBy, GroupBy: in.query.groupBy,
		Groups: []reportingRawRow{}, Totals: reportingRawRow{}, Jobs: []reportingDeliveryJob{},
	}
	reportingDeliveryCountsOf(delivery.Totals, map[string]float64{})
	if in.query.clientField != "" {
		delivery.ClientField = &in.query.clientField
	}
	projectIDs := in.scope.scopedProjectIDs()
	if len(projectIDs) == 0 {
		return delivery, nil
	}
	if err := checkReportingClientField(ctx, db, in.scope.organizationID, in.query.clientField); err != nil {
		return delivery, err
	}
	var args reportingArgs
	dated := "j.due_at"
	if in.dateBy == "completed" {
		dated = "coalesce(j.completed_at, case when j.status = 'succeeded' then j.updated_at end)"
	}
	where := fmt.Sprintf(`j.organization_id = %s and j.project_id = any(%s::text[]) and j.due_at is not null
        and j.kind in ('translation', 'review', 'proofread')
        and coalesce(j.assignee_type::text, 'user') <> 'agent'
        and not exists (select 1 from external_job_details x where x.job_id = j.id)
        and %s >= %s and %s < %s`,
		args.add(in.scope.organizationID), args.add(projectIDs),
		dated, reportingDayStart(args.add(in.period.From)), dated, reportingDayEnd(args.add(in.period.To)))
	if len(in.scope.jobIDs) > 0 {
		where += " and j.id = any(" + args.add(in.scope.jobIDs) + "::text[])"
	}
	if in.query.sourceLocale != "" {
		where += " and j.input_payload ->> 'sourceLocale' = " + args.add(in.query.sourceLocale)
	}
	locales := "coalesce(loc.locales, '{}'::text[])"
	if in.scope.targetLocale != "" {
		where += " and " + args.add(in.scope.targetLocale) + " = any(" + locales + ")"
	}
	client := reportingClientSQL(&args, in.scope.organizationID, in.query.clientField, "j.project_id")
	result, err := db.Query(ctx, fmt.Sprintf(`
        select j.id, %s, j.project_id, j.kind::text, %s, j.status::text, j.input_payload ->> 'sourceLocale', %s,
            j.owner_user_id::text, case when vt.is_vendor then j.owner_team_id::text end,
            p.created_by_user_id::text, %s, j.due_at, j.completed_at, j.updated_at
        from jobs j
        join projects p on p.id = j.project_id
        left join teams vt on vt.id = j.owner_team_id
        left join lateral (
            select array_agg(distinct l order by l) as locales from (
                select jsonb_array_elements_text(case when jsonb_typeof(j.input_payload -> 'targetLocales') = 'array'
                    then j.input_payload -> 'targetLocales' else '[]'::jsonb end) as l
                union all select nullif(j.input_payload ->> 'targetLocale', '')
                union all select rd.target_locale from review_job_details rd where rd.job_id = j.id
            ) t where l is not null and l <> ''
        ) loc on true
        where %s
        order by j.due_at, j.id
        limit %d`,
		reportingTaskTitleSQL("j"), reportingTaskStepSQL("j"), locales, client, where, reportingRawRowLimit+1), args...)
	if err != nil {
		return delivery, fmt.Errorf("read delivery: %w", err)
	}
	defer result.Close()
	ids := map[string][]string{}
	for result.Next() {
		var job reportingDeliveryJob
		var completedAt *time.Time
		var updatedAt time.Time
		if err := result.Scan(&job.JobID, &job.Title, &job.ProjectID, &job.Kind, &job.TaskStep, &job.Status, &job.SourceLocale,
			&job.TargetLocales, &job.PersonID, &job.VendorID, &job.ProjectOwnerID, &job.Client,
			&job.DueAt, &completedAt, &updatedAt); err != nil {
			return delivery, fmt.Errorf("scan delivery: %w", err)
		}
		job.Delivery = DeliveryStatus(job.Status, &job.DueAt, completedAt, &updatedAt, in.now)
		if job.Status == "succeeded" && completedAt == nil {
			completedAt = &updatedAt
		}
		if completedAt != nil {
			formatted := formatReportingTime(*completedAt)
			job.CompletedAt = &formatted
		}
		if job.Delivery != nil && (*job.Delivery == DeliveryLate || *job.Delivery == DeliveryOverdue) {
			end := in.now
			if *job.Delivery == DeliveryLate {
				end = *completedAt
			}
			hours := math.Round(end.Sub(job.DueAt).Hours()*100) / 100
			job.HoursLate = &hours
		}
		ids["project"] = append(ids["project"], job.ProjectID)
		for kind, id := range map[string]*string{"person": job.PersonID, "vendor": job.VendorID} {
			if id != nil {
				ids[kind] = append(ids[kind], *id)
			}
		}
		if job.ProjectOwnerID != nil {
			ids["person"] = append(ids["person"], *job.ProjectOwnerID)
		}
		delivery.Jobs = append(delivery.Jobs, job)
	}
	if err := result.Err(); err != nil {
		return delivery, fmt.Errorf("read delivery: %w", err)
	}
	if len(delivery.Jobs) > reportingRawRowLimit {
		return delivery, reportingRawTooLarge()
	}
	names, err := readReportingNames(ctx, db, ids)
	if err != nil {
		return delivery, err
	}
	for i := range delivery.Jobs {
		job := &delivery.Jobs[i]
		job.ProjectName = names.of("project", &job.ProjectID)
		job.PersonName = names.of("person", job.PersonID)
		job.VendorName = names.of("vendor", job.VendorID)
		job.ProjectOwnerName = names.of("person", job.ProjectOwnerID)
	}
	delivery.Groups = groupReportingDelivery(delivery.Jobs, in, delivery.Totals)
	return delivery, nil
}

// groupReportingDelivery counts tasks by bar and breakdown, in the order first met (by due
// date), and adds every task once to the totals.
func groupReportingDelivery(jobs []reportingDeliveryJob, in reportingDeliveryInput, totals reportingRawRow) []reportingRawRow {
	breakdowns := reportingChosenBreakdowns(reportingDeliveryBreakdowns, in.query.groupBy)
	byTarget := false
	for _, b := range breakdowns {
		byTarget = byTarget || b.name == "targetLocale"
	}
	type group struct {
		row    reportingRawRow
		counts map[string]float64
	}
	groups := map[string]*group{}
	var order []string
	totalCounts := map[string]float64{}
	count := func(counts map[string]float64, delivery *string) {
		if delivery == nil {
			return
		}
		name := map[string]string{DeliveryOnTime: "onTime", DeliveryLate: "late", DeliveryOverdue: "overdue", DeliveryPending: "pending"}[*delivery]
		counts[name]++
	}
	for _, job := range jobs {
		count(totalCounts, job.Delivery)
		day := job.DueAt.UTC().Format(time.DateOnly)
		if in.dateBy == "completed" && job.CompletedAt != nil {
			day = (*job.CompletedAt)[:10]
		}
		start := reportingBucketOf(day, in.period, in.query.interval)
		targets := []*string{nil}
		if byTarget {
			targets = targets[:0]
			for i := range job.TargetLocales {
				targets = append(targets, &job.TargetLocales[i])
			}
			if len(targets) == 0 {
				targets = []*string{nil}
			}
		}
		for _, target := range targets {
			values := map[string]*string{
				"project": &job.ProjectID, "client": job.Client, "projectOwner": job.ProjectOwnerID,
				"taskStep": &job.TaskStep, "sourceLocale": job.SourceLocale, "targetLocale": target,
				"person": job.PersonID, "vendor": job.VendorID,
			}
			names := map[string]*string{
				"project": job.ProjectName, "projectOwner": job.ProjectOwnerName, "person": job.PersonName, "vendor": job.VendorName,
			}
			keyParts := []string{start}
			for _, b := range breakdowns {
				keyParts = append(keyParts, reportingOptionalNull(values[b.name]))
			}
			key := strings.Join(keyParts, "\x00")
			g, ok := groups[key]
			if !ok {
				row := reportingRawRow{"start": start}
				for _, b := range breakdowns {
					row[b.name] = values[b.name]
					if b.names != "" {
						row[b.name+"Name"] = names[b.name]
					}
				}
				g = &group{row: row, counts: map[string]float64{}}
				groups[key] = g
				order = append(order, key)
			}
			count(g.counts, job.Delivery)
		}
	}
	reportingDeliveryCountsOf(totals, totalCounts)
	rows := make([]reportingRawRow, 0, len(order))
	for _, key := range order {
		g := groups[key]
		reportingDeliveryCountsOf(g.row, g.counts)
		rows = append(rows, g.row)
	}
	return rows
}

// Delivery is the delivery report: tasks with a due date and whether each was on time, counted
// by bar and the breakdowns asked for. A download is the tasks, or the counts with table=groups.
func (api *API) Delivery(r *http.Request, actor Actor) (any, int, error) {
	q := readReportingQuery(r)
	query := q.rawQuery(reportingDeliveryBreakdowns, reportingDeliveryDefaultGroupBy)
	dateBy := q.choice("dateBy", "due", reportingDeliveryDates...)
	table := q.choice("table", "jobs", reportingDeliveryTables...)
	if err := q.err(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var delivery reportingDelivery
	err := api.read(ctx, func(db DB) error {
		view, err := api.context(ctx, db, actor)
		if err != nil {
			return err
		}
		// Tasks finish by today, but fall due after it too.
		period := view.period(query.from, query.to)
		if dateBy == "due" {
			period = view.duePeriod(query.from, query.to)
		}
		delivery, err = queryReportingDelivery(ctx, db, reportingDeliveryInput{
			scope:  view.scope(query.projectID, query.jobID, query.targetLocale),
			period: period.withWeekStart(query.weekStart),
			query:  query, dateBy: dateBy, now: api.Now().UTC(),
		})
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	if query.format == "csv" {
		if table == "groups" {
			return reportingRawCSV("delivery-groups.csv", delivery.Groups,
				reportingChosenBreakdowns(reportingDeliveryBreakdowns, delivery.GroupBy), append(append([]string{}, reportingDeliveryCounts...), "onTimeRate")), http.StatusOK, nil
		}
		return reportingDeliveryJobsCSV(delivery), http.StatusOK, nil
	}
	return map[string]any{"delivery": delivery}, http.StatusOK, nil
}

// reportingDeliveryJobsCSV is one row per task, the overdue list a customer reports on.
func reportingDeliveryJobsCSV(delivery reportingDelivery) reportingCSV {
	return reportingCSV{filename: "delivery.csv", write: func(w *reportingCSVWriter) error {
		if err := w.row("jobId", "title", "projectId", "projectName", "client", "projectOwnerName", "kind", "taskStep", "status",
			"sourceLocale", "targetLocales", "personName", "vendorName", "dueAt", "completedAt", "delivery", "hoursLate"); err != nil {
			return err
		}
		for _, job := range delivery.Jobs {
			hours := ""
			if job.HoursLate != nil {
				hours = reportingNumber(*job.HoursLate)
			}
			if err := w.row(job.JobID, reportingOptional(job.Title), job.ProjectID, reportingOptional(job.ProjectName),
				reportingOptional(job.Client), reportingOptional(job.ProjectOwnerName), job.Kind, job.TaskStep, job.Status,
				reportingOptional(job.SourceLocale), strings.Join(job.TargetLocales, " "), reportingOptional(job.PersonName),
				reportingOptional(job.VendorName), formatReportingTime(job.DueAt), reportingOptional(job.CompletedAt),
				reportingOptional(job.Delivery), hours); err != nil {
				return err
			}
		}
		return nil
	}}
}
