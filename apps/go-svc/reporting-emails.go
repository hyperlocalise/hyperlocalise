package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/reporting"
	"github.com/jackc/pgx/v5"
)

// Reports by email: a person asks for one of the Reports page's reports every day, week or month
// and gets it at their own address. These routes keep the schedules. The web app's report-emails
// cron claims the ones that are due, reads each report as its owner (POST /internal/reports/{kind}),
// sends the email, and says how it went.

const (
	// An email comes at this hour of its owner's morning, or at reportEmailUTCHour if that is later:
	// Reports counts UTC days, so the last day must have ended and been counted.
	reportEmailLocalHour = 7
	reportEmailUTCHour   = 1

	reportEmailsPerPerson    = 20
	reportEmailViewMaxLength = 2_000

	// How long a claimed email is left to the run that claimed it, times the number of attempts.
	reportEmailLease = 10 * time.Minute
	// Failed attempts are repeated after 15 minutes, then 30, and so on; the last one gives up
	// until the next email is due.
	reportEmailMaxAttempts = 5
	reportEmailRetryPause  = 15 * time.Minute
	// The longest an email waits for the work of its days to be counted.
	reportEmailCountingWait = 3 * time.Hour

	reportEmailClaimLimit = 25
)

var (
	reportEmailReports     = []string{"activity", "words", "contributors", "time", "ai", "costs", "budgets"}
	reportEmailFrequencies = []string{"daily", "weekly", "monthly"}
)

type reportEmail struct {
	ID        string `json:"id"`
	Report    string `json:"report"`
	View      string `json:"view"`
	Frequency string `json:"frequency"`
	// 1 (Monday) to 7 (Sunday) for a weekly email, else null.
	Weekday    *int    `json:"weekday"`
	TimeZone   string  `json:"timeZone"`
	NextRunAt  string  `json:"nextRunAt"`
	LastSentAt *string `json:"lastSentAt"`
	// Why the last email that was due was not sent.
	LastError *string `json:"lastError"`
}

const reportEmailColumns = `id::text, report, view, frequency, weekday, time_zone, next_run_at, last_sent_at, last_error`

func scanReportEmail(row pgx.Row) (reportEmail, error) {
	var email reportEmail
	var nextRunAt time.Time
	var lastSentAt *time.Time
	err := row.Scan(&email.ID, &email.Report, &email.View, &email.Frequency, &email.Weekday, &email.TimeZone, &nextRunAt, &lastSentAt, &email.LastError)
	email.NextRunAt = formatKnowledgeMemoryTime(nextRunAt)
	if lastSentAt != nil {
		sent := formatKnowledgeMemoryTime(*lastSentAt)
		email.LastSentAt = &sent
	}
	return email, err
}

func (api *reportingAPI) registerEmails(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/reports/emails"
	route := func(pattern string, fn func(*http.Request, reportingActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle("billing:read", "report_costs_forbidden", fn))
	}
	route("GET "+base, api.listReportEmails)
	route("PUT "+base, api.saveReportEmail)
	route("DELETE "+base+"/{id}", api.deleteReportEmail)
}

func (api *reportingAPI) listReportEmails(r *http.Request, actor reportingActor) (any, int, error) {
	rows, err := api.Pool.Query(r.Context(), `
        select `+reportEmailColumns+` from reporting_emails
        where organization_id = $1 and user_id = $2 order by created_at, id`, actor.OrganizationID(), actor.UserID())
	if err != nil {
		return nil, 0, fmt.Errorf("list report emails: %w", err)
	}
	emails, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (reportEmail, error) { return scanReportEmail(row) })
	if err != nil {
		return nil, 0, fmt.Errorf("list report emails: %w", err)
	}
	return map[string]any{"reportEmails": emails}, http.StatusOK, nil
}

type reportEmailBody struct {
	Report    string `json:"report"`
	View      string `json:"view"`
	Frequency string `json:"frequency"`
	Weekday   *int   `json:"weekday"`
	TimeZone  string `json:"timeZone"`
}

func (body reportEmailBody) schedule() (reportEmailSchedule, bool) {
	valid := slices.Contains(reportEmailReports, body.Report) &&
		slices.Contains(reportEmailFrequencies, body.Frequency) &&
		len(body.View) <= reportEmailViewMaxLength && utf8.ValidString(body.View) && !strings.ContainsRune(body.View, 0) &&
		body.TimeZone != "" && validTimezone(body.TimeZone) == nil && len(body.TimeZone) <= userAppearanceTimezoneMaxLength
	if _, err := url.ParseQuery(body.View); err != nil {
		valid = false
	}
	if body.Frequency == "weekly" {
		valid = valid && body.Weekday != nil && *body.Weekday >= 1 && *body.Weekday <= 7
	} else {
		valid = valid && body.Weekday == nil
	}
	if !valid {
		return reportEmailSchedule{}, false
	}
	location, err := time.LoadLocation(body.TimeZone)
	return reportEmailSchedule{frequency: body.Frequency, weekday: body.Weekday, location: location}, err == nil
}

// saveReportEmail starts an email for a report with its filters, or changes when the person gets
// the one they already have for it.
func (api *reportingAPI) saveReportEmail(r *http.Request, actor reportingActor) (any, int, error) {
	var body reportEmailBody
	if err := decodeSingleJSON(r.Body, &body); err != nil {
		return nil, 0, reportingFailure(400, "invalid_report_email_payload", "Report email payload is invalid")
	}
	schedule, ok := body.schedule()
	if !ok {
		return nil, 0, reportingFailure(400, "invalid_report_email_payload", "Report email payload is invalid")
	}
	ctx := r.Context()
	tx, err := api.Pool.Begin(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("begin report email: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// One save at a time for a person, so that two at once cannot both pass the limit.
	if _, err := tx.Exec(ctx, `select 1 from users where id = $1 for no key update`, actor.UserID()); err != nil {
		return nil, 0, fmt.Errorf("lock report emails: %w", err)
	}
	var others int
	if err := tx.QueryRow(ctx, `
        select count(*) from reporting_emails
        where organization_id = $1 and user_id = $2 and not (report = $3 and view = $4)`,
		actor.OrganizationID(), actor.UserID(), body.Report, body.View).Scan(&others); err != nil {
		return nil, 0, fmt.Errorf("count report emails: %w", err)
	}
	if others >= reportEmailsPerPerson {
		return nil, 0, reportingFailure(409, "report_email_limit_reached", fmt.Sprintf("You can get at most %d reports by email", reportEmailsPerPerson))
	}
	saved, err := scanReportEmail(tx.QueryRow(ctx, `
        insert into reporting_emails (organization_id, user_id, report, view, frequency, weekday, time_zone, next_run_at, try_after)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $8)
        on conflict (organization_id, user_id, report, view) do update set
            frequency = excluded.frequency, weekday = excluded.weekday, time_zone = excluded.time_zone,
            next_run_at = excluded.next_run_at, try_after = excluded.try_after,
            attempts = 0, last_error = null, updated_at = now()
        returning `+reportEmailColumns,
		actor.OrganizationID(), actor.UserID(), body.Report, body.View, body.Frequency, body.Weekday, body.TimeZone, schedule.next(api.Now())))
	if err != nil {
		return nil, 0, fmt.Errorf("save report email: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit report email: %w", err)
	}
	return map[string]any{"reportEmail": saved}, http.StatusOK, nil
}

func (api *reportingAPI) deleteReportEmail(r *http.Request, actor reportingActor) (any, int, error) {
	id := r.PathValue("id")
	if uuid.Validate(id) != nil {
		return nil, 0, reportingFailure(404, "report_email_not_found", "Report email not found")
	}
	deleted, err := api.Pool.Exec(r.Context(), `
        delete from reporting_emails where id = $1 and organization_id = $2 and user_id = $3`,
		id, actor.OrganizationID(), actor.UserID())
	if err != nil {
		return nil, 0, fmt.Errorf("delete report email: %w", err)
	}
	if deleted.RowsAffected() == 0 {
		return nil, 0, reportingFailure(404, "report_email_not_found", "Report email not found")
	}
	return nil, http.StatusNoContent, nil
}

// reportEmailSchedule is when a person gets an email. Every email's UTC day is the day it comes
// on in the person's own zone, so reportEmailPeriod needs nothing but its time.
type reportEmailSchedule struct {
	frequency string
	weekday   *int
	location  *time.Location
}

func (s reportEmailSchedule) on(day time.Time) bool {
	switch s.frequency {
	case "weekly":
		return s.weekday != nil && day.Weekday() == time.Weekday(*s.weekday%7)
	case "monthly":
		return day.Day() == 1
	default:
		return true
	}
}

// next is the first email after a moment: every day, on one weekday, or on the first of the month.
func (s reportEmailSchedule) next(after time.Time) time.Time {
	local := after.In(s.location)
	// A day early, as the UTC hour can put yesterday's email after midnight here. No two emails
	// are more than a month apart.
	for offset := -1; ; offset++ {
		year, month, date := time.Date(local.Year(), local.Month(), local.Day()+offset, 0, 0, 0, 0, time.UTC).Date()
		if !s.on(time.Date(year, month, date, 0, 0, 0, 0, time.UTC)) {
			continue
		}
		at := time.Date(year, month, date, reportEmailLocalHour, 0, 0, 0, s.location).UTC()
		if counted := time.Date(year, month, date, reportEmailUTCHour, 0, 0, 0, time.UTC); counted.After(at) {
			at = counted
		}
		if at.After(after) {
			return at
		}
	}
}

// reportEmailPeriod is the days an email covers, both included: the day before it, the seven days
// before it, or the month before it.
func reportEmailPeriod(frequency string, runAt time.Time) (from, to string) {
	day := runAt.UTC()
	first := day.AddDate(0, 0, -1)
	switch frequency {
	case "weekly":
		first = day.AddDate(0, 0, -7)
	case "monthly":
		first = time.Date(day.Year(), day.Month()-1, 1, 0, 0, 0, 0, time.UTC)
	}
	return first.Format(time.DateOnly), day.AddDate(0, 0, -1).Format(time.DateOnly)
}

// The cron's routes, for the web app's server only.

func (api *reportingAPI) registerInternalEmails(mux *http.ServeMux) {
	route := func(pattern string, fn func(*http.Request) (any, error)) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			if api.Pool == nil {
				writeReportingError(w, r, "availability", reportingFailure(503, "reports_unavailable", "Reports service unavailable"))
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), reportingRequestTimeout)
			defer cancel()
			r = r.WithContext(ctx)
			r.Body = http.MaxBytesReader(w, r.Body, workspaceBodyLimit)
			value, err := fn(r)
			if err != nil {
				writeReportingError(w, r, "handle", err)
				return
			}
			reporting.WriteJSON(ctx, w, http.StatusOK, value)
		})
	}
	route("POST /internal/report-emails/claim", api.claimReportEmails)
	route("POST /internal/report-emails/{id}/finish", api.finishReportEmail)
}

type dueReportEmail struct {
	ID               string `json:"id"`
	OrganizationID   string `json:"organizationId"`
	OrganizationSlug string `json:"organizationSlug"`
	OrganizationName string `json:"organizationName"`
	UserID           string `json:"userId"`
	Email            string `json:"email"`
	Report           string `json:"report"`
	View             string `json:"view"`
	Frequency        string `json:"frequency"`
	From             string `json:"from"`
	To               string `json:"to"`
	// Names this email, whatever the number of attempts.
	RunAt string `json:"runAt"`
	// The first day of the week the person chose, "auto" without a choice.
	WeekStart string `json:"weekStart"`
	// The project the view is filtered to; null without one, or when it no longer exists.
	ProjectName *string `json:"projectName"`
}

// claimReportEmails hands out emails that are due, each to one caller at a time. Emails of people
// who left the workspace, and of archived workspaces, are not handed out.
func (api *reportingAPI) claimReportEmails(r *http.Request) (any, error) {
	ctx := r.Context()
	now := api.Now()
	rows, err := api.Pool.Query(ctx, `
        with due as (
            select e.id from reporting_emails e
            join organizations o on o.id = e.organization_id and o.lifecycle_status = 'active' and o.slug is not null
            join organization_memberships m on m.organization_id = e.organization_id and m.user_id = e.user_id
            where e.try_after <= $1
                -- Work from its days still waits to be counted: a little later its figures are right.
                and (e.next_run_at <= $1::timestamptz - make_interval(secs => $2) or not exists (
                    select 1 from reporting_summary_strings s
                    where s.organization_id = e.organization_id and s.marked_at <= e.next_run_at
                    union all
                    select 1 from reporting_summary_projects p
                    where p.organization_id = e.organization_id and p.rebuilding
                ))
            order by e.try_after
            limit $3
            for update of e skip locked
        )
        update reporting_emails e
        set attempts = e.attempts + 1, try_after = $1::timestamptz + make_interval(secs => $4 * (e.attempts + 1))
        from due, organizations o, users u
        where e.id = due.id and o.id = e.organization_id and u.id = e.user_id
        returning e.id::text, o.id::text, o.slug, o.name, u.id::text, u.email, e.report, e.view, e.frequency, e.next_run_at,
            coalesce((select p.week_start from user_preferences p where p.user_id = e.user_id), $5)`,
		now, reportEmailCountingWait.Seconds(), reportEmailClaimLimit, reportEmailLease.Seconds(), defaultUserWeekStart)
	if err != nil {
		return nil, fmt.Errorf("claim report emails: %w", err)
	}
	emails, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (dueReportEmail, error) {
		var email dueReportEmail
		var runAt time.Time
		err := row.Scan(&email.ID, &email.OrganizationID, &email.OrganizationSlug, &email.OrganizationName,
			&email.UserID, &email.Email, &email.Report, &email.View, &email.Frequency, &runAt, &email.WeekStart)
		email.From, email.To = reportEmailPeriod(email.Frequency, runAt)
		email.RunAt = runAt.UTC().Format(time.RFC3339)
		return email, err
	})
	if err != nil {
		return nil, fmt.Errorf("claim report emails: %w", err)
	}
	if err := api.nameReportEmailProjects(ctx, emails); err != nil {
		return nil, err
	}
	return map[string]any{"reportEmails": emails}, nil
}

func reportEmailProjectID(view string) string {
	values, err := url.ParseQuery(view)
	if err != nil {
		return ""
	}
	return values.Get("project")
}

func (api *reportingAPI) nameReportEmailProjects(ctx context.Context, emails []dueReportEmail) error {
	ids := []string{}
	for _, email := range emails {
		if id := reportEmailProjectID(email.View); id != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := api.Pool.Query(ctx, `select id, organization_id::text, name from projects where id = any($1::text[])`, ids)
	if err != nil {
		return fmt.Errorf("name report email projects: %w", err)
	}
	defer rows.Close()
	names := map[[2]string]string{}
	for rows.Next() {
		var id, organizationID, name string
		if err := rows.Scan(&id, &organizationID, &name); err != nil {
			return fmt.Errorf("name report email projects: %w", err)
		}
		names[[2]string{organizationID, id}] = name
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("name report email projects: %w", err)
	}
	for i := range emails {
		if name, ok := names[[2]string{emails[i].OrganizationID, reportEmailProjectID(emails[i].View)}]; ok {
			emails[i].ProjectName = &name
		}
	}
	return nil
}

type finishReportEmailBody struct {
	RunAt string `json:"runAt"`
	// "sent"; "retry" when trying again may work; "skipped" when it will not, until the next one.
	Outcome string `json:"outcome"`
	Error   string `json:"error"`
}

// finishReportEmail records how sending an email went and sets when the next one is due. It
// changes nothing when the person stopped or changed the email meanwhile.
func (api *reportingAPI) finishReportEmail(r *http.Request) (any, error) {
	var body finishReportEmailBody
	err := decodeSingleJSON(r.Body, &body)
	runAt, timeErr := time.Parse(time.RFC3339, body.RunAt)
	id := r.PathValue("id")
	if err != nil || timeErr != nil || uuid.Validate(id) != nil || !slices.Contains([]string{"sent", "retry", "skipped"}, body.Outcome) ||
		(body.Outcome != "sent") != (body.Error != "") {
		return nil, reportingFailure(400, "invalid_payload", "Request payload is invalid")
	}
	ctx := r.Context()
	now := api.Now()
	tx, err := api.Pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin report email result: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var schedule reportEmailSchedule
	var timeZone string
	var attempts int
	err = tx.QueryRow(ctx, `
        select frequency, weekday, time_zone, attempts from reporting_emails
        where id = $1 and next_run_at = $2 for update`, id, runAt).
		Scan(&schedule.frequency, &schedule.weekday, &timeZone, &attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"finished": false}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read report email: %w", err)
	}
	if body.Outcome == "retry" && attempts < reportEmailMaxAttempts {
		_, err = tx.Exec(ctx, `update reporting_emails set try_after = $2 where id = $1`,
			id, now.Add(time.Duration(attempts)*reportEmailRetryPause))
	} else {
		if schedule.location, err = time.LoadLocation(timeZone); err != nil {
			return nil, fmt.Errorf("load report email time zone: %w", err)
		}
		var sentAt *time.Time
		var lastError *string
		if body.Outcome == "sent" {
			sentAt = &now
		} else {
			lastError = &body.Error
		}
		_, err = tx.Exec(ctx, `
            update reporting_emails set next_run_at = $2, try_after = $2, attempts = 0,
                last_sent_at = coalesce($3, last_sent_at), last_error = $4
            where id = $1`, id, schedule.next(now), sentAt, lastError)
	}
	if err != nil {
		return nil, fmt.Errorf("finish report email: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit report email result: %w", err)
	}
	return map[string]any{"finished": true}, nil
}
