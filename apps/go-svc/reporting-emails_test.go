package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func reportEmailTestSchedule(t *testing.T, frequency string, weekday int, zone string) reportEmailSchedule {
	t.Helper()
	location, err := time.LoadLocation(zone)
	require.NoError(t, err)
	schedule := reportEmailSchedule{frequency: frequency, location: location}
	if weekday > 0 {
		schedule.weekday = &weekday
	}
	return schedule
}

func TestReportEmailComesInTheMorningOnceItsLastDayHasEnded(t *testing.T) {
	// Monday 15 June 2026, noon UTC.
	for name, test := range map[string]struct {
		frequency string
		weekday   int
		zone      string
		next      string
		from, to  string
	}{
		"daily in UTC":                       {"daily", 0, "UTC", "2026-06-16T07:00:00Z", "2026-06-15", "2026-06-15"},
		"daily west of UTC, later today":     {"daily", 0, "America/Los_Angeles", "2026-06-15T14:00:00Z", "2026-06-14", "2026-06-14"},
		"daily east of UTC waits for UTC":    {"daily", 0, "Australia/Sydney", "2026-06-16T01:00:00Z", "2026-06-15", "2026-06-15"},
		"the furthest east":                  {"daily", 0, "Pacific/Kiritimati", "2026-06-16T01:00:00Z", "2026-06-15", "2026-06-15"},
		"the furthest west":                  {"daily", 0, "Pacific/Pago_Pago", "2026-06-15T18:00:00Z", "2026-06-14", "2026-06-14"},
		"weekly on the same weekday, passed": {"weekly", 1, "UTC", "2026-06-22T07:00:00Z", "2026-06-15", "2026-06-21"},
		"weekly on a Sunday":                 {"weekly", 7, "UTC", "2026-06-21T07:00:00Z", "2026-06-14", "2026-06-20"},
		"monthly":                            {"monthly", 0, "Australia/Sydney", "2026-07-01T01:00:00Z", "2026-06-01", "2026-06-30"},
	} {
		t.Run(name, func(t *testing.T) {
			next := reportEmailTestSchedule(t, test.frequency, test.weekday, test.zone).next(reportingTestToday)
			require.Equal(t, test.next, next.Format(time.RFC3339))
			from, to := reportEmailPeriod(test.frequency, next)
			require.Equal(t, []string{test.from, test.to}, []string{from, to})
		})
	}
}

// Every email starts on the day after the last one ended, whatever the zone and its clock changes.
func TestReportEmailsLeaveNoDayOutAndRepeatNone(t *testing.T) {
	for _, zone := range []string{"UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Australia/Lord_Howe", "America/New_York", "Asia/Kathmandu"} {
		for _, frequency := range []string{"daily", "weekly", "monthly"} {
			weekday := 0
			if frequency == "weekly" {
				weekday = 3
			}
			schedule := reportEmailTestSchedule(t, frequency, weekday, zone)
			at := schedule.next(time.Date(2027, 12, 20, 0, 30, 0, 0, time.UTC))
			for range 400 {
				_, to := reportEmailPeriod(frequency, at)
				at = schedule.next(at)
				from, _ := reportEmailPeriod(frequency, at)
				day, err := time.Parse(time.DateOnly, to)
				require.NoError(t, err)
				require.Equal(t, day.AddDate(0, 0, 1).Format(time.DateOnly), from, "%s %s %s", zone, frequency, at)
			}
		}
	}
}

func reportEmailsOf(t *testing.T, scope *testenv.Scope) []any {
	t.Helper()
	return reportingReadJSON(t, scope, "admin", "/reports/emails")["reportEmails"].([]any)
}

func saveTestReportEmail(t *testing.T, scope *testenv.Scope, body string) map[string]any {
	t.Helper()
	status, answer := reportingSend(t, scope, "admin", http.MethodPut, "/reports/emails", body)
	require.Equal(t, http.StatusOK, status, answer)
	return answer["reportEmail"].(map[string]any)
}

func TestReportEmailsAreSavedChangedAndStopped(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	require.Empty(t, reportEmailsOf(t, scope))

	saved := saveTestReportEmail(t, scope, `{"report":"words","view":"step=review","frequency":"weekly","weekday":1,"timeZone":"Australia/Sydney"}`)
	id := saved["id"].(string)
	require.Equal(t, map[string]any{
		"id": id, "report": "words", "view": "step=review", "frequency": "weekly", "weekday": float64(1),
		"timeZone": "Australia/Sydney", "nextRunAt": "2026-06-22T01:00:00.000Z", "lastSentAt": nil, "lastError": nil,
	}, saved)

	// The same report and filters again changes when it comes; other filters are another email.
	changed := saveTestReportEmail(t, scope, `{"report":"words","view":"step=review","frequency":"daily","timeZone":"UTC"}`)
	require.Equal(t, id, changed["id"])
	require.Nil(t, changed["weekday"])
	saveTestReportEmail(t, scope, `{"report":"words","view":"","frequency":"monthly","timeZone":"UTC"}`)
	require.Len(t, reportEmailsOf(t, scope), 2)

	status, _ := reportingSend(t, scope, "admin", http.MethodDelete, "/reports/emails/"+id, "")
	require.Equal(t, http.StatusNoContent, status)
	status, answer := reportingSend(t, scope, "admin", http.MethodDelete, "/reports/emails/"+id, "")
	require.Equal(t, http.StatusNotFound, status)
	require.Equal(t, "report_email_not_found", answer["error"])
	require.Len(t, reportEmailsOf(t, scope), 1)
}

func TestReportEmailsBelongToOnePerson(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	other := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	id := saveTestReportEmail(t, scope, `{"report":"costs","view":"","frequency":"daily","timeZone":"UTC"}`)["id"].(string)
	// The same workspace, but someone else's email.
	_, err := scope.Pool.Exec(t.Context(), `update reporting_emails set user_id = $1 where id = $2`, other.UserID, id)
	require.NoError(t, err)
	require.Empty(t, reportEmailsOf(t, scope))
	status, _ := reportingSend(t, scope, "admin", http.MethodDelete, "/reports/emails/"+id, "")
	require.Equal(t, http.StatusNotFound, status)
}

func TestReportEmailsRefuseWrongInputOtherRolesAndTooMany(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	for _, body := range []string{
		`{}`,
		`{"report":"estimate","view":"","frequency":"daily","timeZone":"UTC"}`,
		`{"report":"words","view":"","frequency":"hourly","timeZone":"UTC"}`,
		`{"report":"words","view":"","frequency":"weekly","timeZone":"UTC"}`,
		`{"report":"words","view":"","frequency":"weekly","weekday":8,"timeZone":"UTC"}`,
		`{"report":"words","view":"","frequency":"daily","weekday":1,"timeZone":"UTC"}`,
		`{"report":"words","view":"","frequency":"daily","timeZone":""}`,
		`{"report":"words","view":"","frequency":"daily","timeZone":"Mars/Olympus"}`,
		`{"report":"words","view":"%zz","frequency":"daily","timeZone":"UTC"}`,
	} {
		status, answer := reportingSend(t, scope, "admin", http.MethodPut, "/reports/emails", body)
		require.Equal(t, http.StatusBadRequest, status, body)
		require.Equal(t, "invalid_report_email_payload", answer["error"])
	}

	status, answer := reportingSend(t, scope, "translator", http.MethodPut, "/reports/emails", `{"report":"time","view":"","frequency":"daily","timeZone":"UTC"}`)
	require.Equal(t, http.StatusForbidden, status)
	require.Equal(t, "report_costs_forbidden", answer["error"])

	for i := range reportEmailsPerPerson {
		saveTestReportEmail(t, scope, fmt.Sprintf(`{"report":"words","view":"task=%d","frequency":"daily","timeZone":"UTC"}`, i))
	}
	status, answer = reportingSend(t, scope, "admin", http.MethodPut, "/reports/emails", `{"report":"words","view":"","frequency":"daily","timeZone":"UTC"}`)
	require.Equal(t, http.StatusConflict, status)
	require.Equal(t, "report_email_limit_reached", answer["error"])
	// One they already have can still be changed.
	saveTestReportEmail(t, scope, `{"report":"words","view":"task=0","frequency":"monthly","timeZone":"UTC"}`)
}

type reportEmailCron struct {
	t     *testing.T
	scope *testenv.Scope
	api   *reportingAPI
}

func (c reportEmailCron) at(value string) reportEmailCron {
	now, err := time.Parse(time.RFC3339, value)
	require.NoError(c.t, err)
	c.api.Now = func() time.Time { return now }
	return c
}

func (c reportEmailCron) send(path, body string) map[string]any {
	c.t.Helper()
	rec := reportingRequest(c.t, c.api, c.scope.WorkOSUserID, http.MethodPost, "/internal/report-emails/"+path, body)
	require.Equal(c.t, http.StatusOK, rec.Code, rec.Body.String())
	var answer map[string]any
	require.NoError(c.t, json.Unmarshal(rec.Body.Bytes(), &answer))
	return answer
}

// claim is this workspace's due emails: the database is shared with other tests.
func (c reportEmailCron) claim() []map[string]any {
	c.t.Helper()
	claimed := []map[string]any{}
	for _, item := range c.send("claim", "")["reportEmails"].([]any) {
		if email := item.(map[string]any); email["organizationId"] == c.scope.OrganizationID {
			claimed = append(claimed, email)
		}
	}
	return claimed
}

func (c reportEmailCron) finish(id, runAt, outcome, failure string) bool {
	c.t.Helper()
	body := fmt.Sprintf(`{"runAt":%q,"outcome":%q,"error":%q}`, runAt, outcome, failure)
	return c.send(id+"/finish", body)["finished"].(bool)
}

func seedReportEmailCron(t *testing.T, view string) (reportEmailCron, string) {
	t.Helper()
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	saved := saveTestReportEmail(t, scope, fmt.Sprintf(`{"report":"words","view":%q,"frequency":"weekly","weekday":1,"timeZone":"UTC"}`, view))
	return reportEmailCron{t: t, scope: scope, api: reportingTestAPI(scope, "admin")}, saved["id"].(string)
}

const reportEmailTestRun = "2026-06-22T07:00:00Z"

func TestReportEmailIsClaimedOnceAndMovesToTheNextWeek(t *testing.T) {
	cron, id := seedReportEmailCron(t, "step=review")
	require.Empty(t, cron.at("2026-06-22T06:59:59Z").claim())

	claimed := cron.at("2026-06-22T07:05:00Z").claim()
	require.Len(t, claimed, 1)
	var email string
	require.NoError(t, cron.scope.Pool.QueryRow(t.Context(), `select email from users where id = $1`, cron.scope.UserID).Scan(&email))
	require.Equal(t, email, claimed[0]["email"])
	require.Equal(t, cron.scope.Slug, claimed[0]["organizationSlug"])
	require.Equal(t, "2026-06-15", claimed[0]["from"])
	require.Equal(t, "2026-06-21", claimed[0]["to"])
	require.Equal(t, reportEmailTestRun, claimed[0]["runAt"])
	require.Nil(t, claimed[0]["projectName"])
	require.Empty(t, cron.claim(), "another run has it")

	require.True(t, cron.finish(id, reportEmailTestRun, "sent", ""))
	saved := reportEmailsOf(t, cron.scope)[0].(map[string]any)
	require.Equal(t, "2026-06-29T07:00:00.000Z", saved["nextRunAt"])
	require.Equal(t, "2026-06-22T07:05:00.000Z", saved["lastSentAt"])
	require.Nil(t, saved["lastError"])
	require.False(t, cron.finish(id, reportEmailTestRun, "sent", ""), "it was finished already")
}

func TestReportEmailIsClaimedAgainWhenItsRunNeverFinished(t *testing.T) {
	cron, _ := seedReportEmailCron(t, "")
	require.Len(t, cron.at("2026-06-22T07:05:00Z").claim(), 1)
	require.Empty(t, cron.at("2026-06-22T07:14:00Z").claim())
	again := cron.at("2026-06-22T07:15:00Z").claim()
	require.Len(t, again, 1)
	require.Equal(t, reportEmailTestRun, again[0]["runAt"])
}

func TestReportEmailIsTriedAgainAndThenLeftForTheNextWeek(t *testing.T) {
	cron, id := seedReportEmailCron(t, "")
	now := time.Date(2026, 6, 22, 7, 0, 0, 0, time.UTC)
	for attempt := 1; attempt <= reportEmailMaxAttempts; attempt++ {
		cron = cron.at(now.Format(time.RFC3339))
		require.Len(t, cron.claim(), 1, "attempt %d", attempt)
		require.True(t, cron.finish(id, reportEmailTestRun, "retry", "email_send_failed"))
		require.Empty(t, cron.claim())
		now = now.Add(time.Duration(attempt) * reportEmailRetryPause)
	}
	saved := reportEmailsOf(t, cron.scope)[0].(map[string]any)
	require.Equal(t, "2026-06-29T07:00:00.000Z", saved["nextRunAt"])
	require.Equal(t, "email_send_failed", saved["lastError"])
	require.Nil(t, saved["lastSentAt"])
}

func TestReportEmailWaitsForItsWorkToBeCountedButNotForLong(t *testing.T) {
	cron, _ := seedReportEmailCron(t, "")
	mark := func(at string) {
		_, err := cron.scope.Pool.Exec(t.Context(), `
            insert into reporting_summary_strings (organization_id, project_id, segment_id, marked_at) values ($1, $2, 'segment', $3::timestamptz)`,
			cron.scope.OrganizationID, cron.scope.ProjectID, at)
		require.NoError(t, err)
	}
	mark("2026-06-22T06:50:00Z")
	require.Empty(t, cron.at("2026-06-22T07:05:00Z").claim())
	require.Len(t, cron.at("2026-06-22T10:00:00Z").claim(), 1, "three hours is the longest it waits")

	// Work marked since then is not from its days.
	cron, _ = seedReportEmailCron(t, "")
	mark("2026-06-22T07:01:00Z")
	require.Len(t, cron.at("2026-06-22T07:05:00Z").claim(), 1)
}

func TestReportEmailNamesItsProjectWhileItExists(t *testing.T) {
	cron, id := seedReportEmailCron(t, "")
	view := func(projectID string) any {
		_, err := cron.scope.Pool.Exec(t.Context(), `update reporting_emails set view = $1, try_after = next_run_at where id = $2`, "project="+projectID, id)
		require.NoError(t, err)
		return cron.at("2026-06-22T07:05:00Z").claim()[0]["projectName"]
	}
	require.NotNil(t, view(cron.scope.ProjectID))
	require.Nil(t, view("proj_gone"))
}

func TestReportEmailCarriesThePersonsWeekStart(t *testing.T) {
	cron, id := seedReportEmailCron(t, "")
	claimed := func() any {
		_, err := cron.scope.Pool.Exec(t.Context(), `update reporting_emails set try_after = next_run_at where id = $1`, id)
		require.NoError(t, err)
		return cron.at("2026-06-22T07:05:00Z").claim()[0]["weekStart"]
	}
	require.Equal(t, "auto", claimed(), "a person who has saved no preferences")

	_, err := cron.scope.Pool.Exec(t.Context(), `
        insert into user_preferences (user_id, theme, locale, timezone, hour_cycle, week_start)
        select user_id, 'light', 'en', 'UTC', 'h12', 'sunday' from reporting_emails where id = $1`, id)
	require.NoError(t, err)
	require.Equal(t, "sunday", claimed())
}

func TestReportEmailStopsForPeopleWhoLeftAndArchivedWorkspaces(t *testing.T) {
	cron, _ := seedReportEmailCron(t, "")
	_, err := cron.scope.Pool.Exec(t.Context(), `delete from organization_memberships where organization_id = $1`, cron.scope.OrganizationID)
	require.NoError(t, err)
	require.Empty(t, cron.at("2026-06-22T07:05:00Z").claim())

	cron, _ = seedReportEmailCron(t, "")
	_, err = cron.scope.Pool.Exec(t.Context(), `update organizations set lifecycle_status = 'archived' where id = $1`, cron.scope.OrganizationID)
	require.NoError(t, err)
	require.Empty(t, cron.at("2026-06-22T07:05:00Z").claim())
}

func TestReportEmailCronRoutesNeedTheServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	api := newReportingAPI()
	mux := http.NewServeMux()
	api.registerInternal(mux)
	for _, path := range []string{"claim", "6f1f3c1e-7c1b-4d8e-9f3f-0a4f6f1c2b3d/finish"} {
		status, _ := reportingSendRaw(t, mux, http.MethodPost, "/internal/report-emails/"+path, "{}")
		require.Equal(t, http.StatusUnauthorized, status)
	}
}
