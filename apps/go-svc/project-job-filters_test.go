package main

import (
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestParseJobPlanFilterRefusesWhatItCannotRead(t *testing.T) {
	for key, values := range map[string][]string{
		"locale":   {""},
		"assignee": {"someone"},
		"progress": {"", "half", "100"},
		"due":      {"today", "..", "2026-12-26", "2026-12-26..2026-12-27", "later..", "..later"},
	} {
		for _, value := range values {
			_, issues := parseJobPlanFilter(url.Values{key: {value}})
			require.Len(t, issues, 1, "%s=%s", key, value)
			require.Equal(t, []any{key}, issues[0].Path)
		}
	}
	_, issues := parseJobPlanFilter(url.Values{"locale": slices.Repeat([]string{"fr"}, maxJobFilterValues+1)})
	require.Len(t, issues, 1)
}

func TestJobsListPlanFilters(t *testing.T) {
	f := newProjectJobsFixture(t, "admin")
	ctx := t.Context()
	teammate := testenv.Seed(t, testenv.Options{Role: "translator"}).UserID
	now := time.Now().UTC().Truncate(time.Second)
	job := func(status, locales string, owner *string, dueIn time.Duration) string {
		id := mustProjectJob(t, f.scope, projectJobSeed{
			status: status, inputPayload: `{"targetLocales":` + locales + `}`, ownerUserID: owner,
		})
		if dueIn != 0 {
			_, err := f.scope.Pool.Exec(ctx, `update jobs set due_at = $2 where id = $1`, id, now.Add(dueIn))
			require.NoError(t, err)
		}
		return id
	}
	exec := func(sql string, args ...any) {
		_, err := f.scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}

	late := job("waiting_for_review", `["fr-FR"]`, &f.scope.UserID, -time.Hour)
	lateButDone := job("succeeded", `["de-DE","fr-FR"]`, &teammate, -time.Hour)
	soon := job("queued", `["ja-JP"]`, &teammate, 2*time.Hour)
	machine := job("running", `["fr-CA"]`, nil, 0)
	exec(`update jobs set assignee_type = 'agent' where id = $1`, machine)
	review := mustProjectJob(t, f.scope, projectJobSeed{kind: "review"})
	exec(`insert into review_job_details (job_id, criteria, target_locale, config) values ($1, 'tone', 'ja-JP', '{}')`, review)
	vendorTask := job("queued", `["es-ES"]`, nil, 0)
	teamID := uuid.NewString()
	exec(`insert into teams (id, organization_id, slug, name, is_vendor) values ($1, $2, $3, 'Vendors', true)`,
		teamID, f.scope.OrganizationID, "vendors-"+teamID[:8])
	exec(`insert into job_audience_entries (organization_id, job_id, kind, team_id) values ($1, $2, 'team', $3)`,
		f.scope.OrganizationID, vendorTask, teamID)
	all := []string{late, lateButDone, soon, machine, review, vendorTask}

	period := func(from, to string) string { return url.QueryEscape(from + ".." + to) }
	at := func(after time.Duration) string { return now.Add(after).Format(time.RFC3339) }
	for _, tc := range []struct {
		name, query string
		want        []string
	}{
		{"nothing", "", all},
		{"a language", "?locale=fr-FR", []string{late, lateButDone}},
		{"any of several languages, a review's own too", "?locale=de-DE&locale=ja-JP", []string{lateButDone, soon, review}},
		{"a language nobody has", "?locale=fr", nil},
		{"me", "?assignee=me", []string{late}},
		{"a person", "?assignee=" + teammate, []string{lateButDone, soon}},
		{"me or a person", "?assignee=me&assignee=" + teammate, []string{late, lateButDone, soon}},
		{"the agent", "?assignee=agent", []string{machine}},
		{"no one, without what a vendor team has", "?assignee=none", []string{review}},
		{"overdue, without finished work", "?due=overdue", []string{late}},
		{"no due date", "?due=none", []string{machine, review, vendorTask}},
		{"a period, whose end does not count", "?due=" + period(at(-time.Hour), at(2*time.Hour)), []string{late, lateButDone}},
		{"from a time on", "?due=" + period(at(0), ""), []string{soon}},
		{"until a time", "?due=" + period("", at(0)), []string{late, lateButDone}},
		{"overdue or in a period", "?due=overdue&due=" + period(at(0), at(3*time.Hour)), []string{late, soon}},
		{"every filter together", "?locale=fr-FR&assignee=me&due=overdue&status=waiting_for_review", []string{late}},
		{"filters that share no job", "?locale=ja-JP&assignee=me", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.ElementsMatch(t, tc.want, decodeProjectJobIDs(t, f.get(t, "/jobs"+tc.query)))
			require.ElementsMatch(t, tc.want, decodeProjectJobIDs(t, f.get(t, f.projectPath(f.scope.ProjectID, tc.query))))
		})
	}
	require.Equal(t, http.StatusBadRequest, f.get(t, "/jobs?due=today").Code)
}

func TestJobsListPlanFilterForVendors(t *testing.T) {
	filter := jobPlanFilter{locales: []string{"fr-FR"}, assignees: []string{jobAssigneeNone}}
	conditions, args := filter.conditions(projectActor{role: "translator", vendor: true}, nil, time.Now())
	require.Len(t, conditions, 1)
	require.Equal(t, []any{[]string{"fr-FR"}}, args)
}
