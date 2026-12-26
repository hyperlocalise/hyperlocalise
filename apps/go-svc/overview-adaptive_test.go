package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func overviewGet[T any](t *testing.T, api *overviewAPI, scope *testenv.Scope, path, envelope string) T {
	t.Helper()
	rec := overviewRequest(api, scope, scope.OrgPath("/overview/"+path))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	var value T
	require.NoError(t, json.Unmarshal(body[envelope], &value))
	return value
}

type overviewRisksBody struct{ Native, Connected overviewRiskGroup }

// mustOverviewJob seeds a job; due and age are Postgres intervals from now, due may be empty.
func mustOverviewJob(t *testing.T, scope *testenv.Scope, projectID, kind, status, due, age string) string {
	t.Helper()
	id := "job_" + uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into jobs (id, organization_id, project_id, kind, status, input_payload, due_at, created_at, updated_at)
        values ($1, $2, $3, $4::job_kind, $5::job_status,
            '{"metadata":{"title":"Checkout"},"targetLocales":["ja-JP"]}'::jsonb,
            now() + nullif($6, '')::interval, now() - $7::interval, now() - $7::interval)`,
		id, scope.OrganizationID, projectID, kind, status, due, age)
	require.NoError(t, err)
	return id
}

func mustOverviewSyncJob(t *testing.T, scope *testenv.Scope, status, age string) string {
	t.Helper()
	id := mustOverviewJob(t, scope, scope.ProjectID, "sync", status, "", age)
	_, err := scope.Pool.Exec(t.Context(),
		`insert into sync_job_details (job_id, connector_kind, direction) values ($1, 'github', 'push')`, id)
	require.NoError(t, err)
	return id
}

func TestOverviewSummary(t *testing.T) {
	t.Run("a new workspace has done no setup step", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		api := &overviewAPI{pool: scope.Pool, membership: scope.Membership("admin")}
		summary := overviewGet[overviewSummary](t, api, scope, "summary", "summary")
		require.Equal(t, overviewSetup{IsNew: true}, summary.Setup)
		require.Zero(t, summary.ProjectCount)
		require.Empty(t, summary.ProjectIDs)
		require.Nil(t, summary.FailedAutomations)
	})

	t.Run("counts open work and the next delivery, not one already late", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "running", "3 days", "1 hour")
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "queued", "-1 day", "1 hour")
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "succeeded", "1 day", "1 hour")
		summary := overviewGet[overviewSummary](t, api, scope, "summary", "summary")
		require.Equal(t, 2, summary.Native.OpenJobCount)
		require.Equal(t, []string{scope.ProjectID}, summary.Native.ProjectIDs)
		require.NotNil(t, summary.Native.NextDueAt)
		require.Zero(t, summary.Connected.OpenJobCount)
		require.True(t, summary.Setup.HasProject)
		require.True(t, summary.Setup.HasContent)
		require.False(t, summary.Setup.HasTeammates)

		projects := overviewGet[[]overviewProjectItem](t, api, scope, "projects", "projects")
		require.Equal(t, summary.Native.NextDueAt, projects[0].NextDueAt)
	})

	t.Run("follows the first steps up to the first delivery", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		setup := func() overviewSetup {
			return overviewGet[overviewSummary](t, api, scope, "summary", "summary").Setup
		}
		exec := func(sql string, args ...any) {
			t.Helper()
			_, err := scope.Pool.Exec(t.Context(), sql, args...)
			require.NoError(t, err)
		}
		var syncID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into project_content_syncs (organization_id, project_id, sync_config)
            values ($1, $2, '{}'::jsonb) returning id`, scope.OrganizationID, scope.ProjectID).Scan(&syncID))
		runSync := func(status string) {
			t.Helper()
			exec(`insert into project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, started_at)
                values ($1, $2, $3, 'manual', $4, now())`, syncID, scope.OrganizationID, scope.ProjectID, status)
		}

		// A new project's own empty memory is not the team's work, and a failed job translated nothing.
		exec(`insert into memories (organization_id, name) values ($1, 'Default')`, scope.OrganizationID)
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "failed", "", "3 days")
		// This sync only brings the source content in, and a later one that fails sends nothing out.
		exec(`insert into project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, started_at)
            values ($1, $2, $3, 'manual', 'succeeded', now() - interval '2 days')`, syncID, scope.OrganizationID, scope.ProjectID)
		require.False(t, setup().HasLanguageAssets)
		require.False(t, setup().HasJob)
		require.False(t, setup().HasDelivery)

		exec(`insert into glossaries (organization_id, name, source_locale) values ($1, 'Terms', 'en-US')`, scope.OrganizationID)
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "succeeded", "", "1 day")
		require.True(t, setup().HasLanguageAssets)
		require.True(t, setup().HasJob)
		runSync("failed")
		require.False(t, setup().HasDelivery)
		runSync("succeeded")
		require.True(t, setup().HasDelivery)
	})

	t.Run("counts a download of several files as a delivery, not a pseudo one", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		for _, pseudo := range []bool{true, false} {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into project_translation_builds
                    (organization_id, project_id, status, locales, path_template, file_count, pseudo)
                values ($1, $2, 'finished', '["de-DE"]'::jsonb, '%locale%', 2, $3)`,
				scope.OrganizationID, scope.ProjectID, pseudo)
			require.NoError(t, err)
			require.Equal(t, !pseudo, overviewGet[overviewSummary](t, api, scope, "summary", "summary").Setup.HasDelivery)
		}
	})

	t.Run("counts an imported translation memory", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		var memoryID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`insert into memories (organization_id, name) values ($1, 'Website') returning id`, scope.OrganizationID).Scan(&memoryID))
		for _, status := range []string{"failed", "completed"} {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into memory_import_attempts (organization_id, memory_id, status, format) values ($1, $2, $3, 'tmx')`,
				scope.OrganizationID, memoryID, status)
			require.NoError(t, err)
			require.Equal(t, status == "completed",
				overviewGet[overviewSummary](t, api, scope, "summary", "summary").Setup.HasLanguageAssets)
		}
	})

	t.Run("a workspace stops being new", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		_, err := scope.Pool.Exec(t.Context(),
			`update organizations set created_at = now() - interval '61 days' where id = $1`, scope.OrganizationID)
		require.NoError(t, err)
		require.False(t, overviewGet[overviewSummary](t, api, scope, "summary", "summary").Setup.IsNew)
	})

	t.Run("counts an automation by its latest run", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", true)
		for _, statuses := range [][]string{{"failed", "succeeded"}, {"succeeded", "failed"}} {
			var automation string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                insert into workspace_automations (organization_id, name, instructions, status)
                values ($1, 'Nightly', '', 'active') returning id`, scope.OrganizationID).Scan(&automation))
			for i, status := range statuses {
				_, err := scope.Pool.Exec(t.Context(), `
                    insert into workspace_automation_runs (organization_id, automation_id, trigger_source, status, created_at)
                    values ($1, $2, 'manual', $3::workspace_automation_run_status, now() - interval '1 day' + $4 * interval '1 hour')`,
					scope.OrganizationID, automation, status, i)
				require.NoError(t, err)
			}
		}
		summary := overviewGet[overviewSummary](t, api, scope, "summary", "summary")
		require.NotNil(t, summary.FailedAutomations)
		require.Equal(t, 1, *summary.FailedAutomations)
	})
}

func TestOverviewRisks(t *testing.T) {
	t.Run("finds old unresolved work that recent activity hides", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		sync := mustOverviewSyncJob(t, scope, "failed", "60 days")
		overdue := mustOverviewJob(t, scope, scope.ProjectID, "translation", "queued", "-2 days", "50 days")
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "failed", "", "40 days")
		mustOverviewJob(t, scope, scope.ProjectID, "review", "waiting_for_review", "3 hours", "1 day")
		mustOverviewJob(t, scope, scope.ProjectID, "translation", "running", "5 days", "1 day")
		for range overviewRecentJobsLimit {
			mustOverviewJob(t, scope, scope.ProjectID, "translation", "succeeded", "", "1 minute")
		}

		risks := overviewGet[overviewRisksBody](t, api, scope, "risks", "risks")
		require.Equal(t, 4, risks.Native.Total)
		require.Len(t, risks.Native.Items, overviewRiskLimit)
		require.Equal(t, sync, risks.Native.Items[0].ID)
		require.Equal(t, overviewRiskDeliveryFailed, risks.Native.Items[0].Kind)
		late := risks.Native.Items[1]
		require.Equal(t, overdue, late.ID)
		require.Equal(t, overviewRiskOverdue, late.Kind)
		require.Equal(t, []string{"ja-JP"}, late.TargetLocales)
		require.Empty(t, late.Owners)
		require.False(t, late.AssignedToAgent)
		require.NotNil(t, late.DueAt)
		require.Equal(t, overviewRiskJobFailed, risks.Native.Items[2].Kind)
		require.Empty(t, risks.Connected.Items)
	})

	t.Run("names who has the work", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		id := mustOverviewJob(t, scope, scope.ProjectID, "translation", "queued", "-1 day", "1 day")
		_, err := scope.Pool.Exec(t.Context(), `update users set first_name = 'Ada', last_name = 'Lin' where id = $1`, scope.UserID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $1 where id = $2`, scope.UserID, id)
		require.NoError(t, err)
		risks := overviewGet[overviewRisksBody](t, api, scope, "risks", "risks")
		require.Equal(t, []string{"Ada Lin"}, risks.Native.Items[0].Owners)
	})

	t.Run("a sync that has worked since is not a risk", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		mustOverviewSyncJob(t, scope, "failed", "2 days")
		mustOverviewSyncJob(t, scope, "succeeded", "1 day")
		risks := overviewGet[overviewRisksBody](t, api, scope, "risks", "risks")
		require.Zero(t, risks.Native.Total)
		require.Empty(t, risks.Native.Items)
	})

	t.Run("shows a content sync until its latest run works", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		var syncID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into project_content_syncs (organization_id, project_id, sync_config) values ($1, $2, '{}') returning id`,
			scope.OrganizationID, scope.ProjectID).Scan(&syncID))
		run := func(status, age string) {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, created_at)
                values ($1, $2, $3, 'manual', $4, now() - $5::interval)`, syncID, scope.OrganizationID, scope.ProjectID, status, age)
			require.NoError(t, err)
		}
		run("failed", "2 days")
		risks := overviewGet[overviewRisksBody](t, api, scope, "risks", "risks")
		require.Equal(t, 1, risks.Native.Total)
		require.Equal(t, "content_sync", risks.Native.Items[0].Source)
		require.True(t, overviewGet[[]overviewProjectItem](t, api, scope, "projects", "projects")[0].DeliveryFailed)

		run("succeeded", "1 day")
		require.Zero(t, overviewGet[overviewRisksBody](t, api, scope, "risks", "risks").Native.Total)
		require.False(t, overviewGet[[]overviewProjectItem](t, api, scope, "projects", "projects")[0].DeliveryFailed)
	})

	t.Run("leaves out projects the reader cannot open", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "developer", false)
		_, err := scope.Pool.Exec(t.Context(), `delete from team_memberships where user_id = $1`, scope.UserID)
		require.NoError(t, err)
		hidden := newOrgProject(t, scope, "Hidden")
		teamID := scope.MustTeam(t, "private", "Private", "")
		mustSetProjectTeam(t, scope, hidden, teamID)
		mustOverviewJob(t, scope, hidden, "translation", "failed", "", "1 hour")
		require.Zero(t, overviewGet[overviewRisksBody](t, api, scope, "risks", "risks").Native.Total)
		require.NotContains(t, overviewGet[overviewSummary](t, api, scope, "summary", "summary").ProjectIDs, hidden)
	})
}

func TestOverviewPersonal(t *testing.T) {
	api, scope := overviewTestAPI(t, "translator", false)
	teamID := scope.MustTeam(t, "translators", "Translators", "member")
	mustSetProjectTeam(t, scope, scope.ProjectID, teamID)
	done := mustOverviewJob(t, scope, scope.ProjectID, "translation", "succeeded", "", "1 hour")
	mustOverviewJob(t, scope, scope.ProjectID, "translation", "succeeded", "", "1 hour")
	_, err := scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $1, completed_at = now() where id = $2`, scope.UserID, done)
	require.NoError(t, err)

	other := mustSecondUser(t, scope)
	waiting, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Fee or payment?", "open", "", &other)
	answered, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "Plan names?", "open", "", &other)
	mustOrgIssueFull(t, scope, scope.ProjectID, 3, "Closed", "resolved", "", &other)
	mustOrgIssueFull(t, scope, scope.ProjectID, 4, "Mine to answer", "open", "", &scope.UserID)
	comment := func(author, age string) {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into issue_sheet_comments (organization_id, project_id, issue_id, path, author_user_id, body, created_at)
            values ($1, $2, $3, $4, $5, 'Reply', now() + $6::interval)`,
			scope.OrganizationID, scope.ProjectID, answered, uuid.NewString(), author, age)
		require.NoError(t, err)
	}
	comment(other, "1 minute")
	// The agent's context does not answer the person's question, so the query still waits.
	_, err = scope.Pool.Exec(t.Context(), `
        insert into issue_sheet_comments (organization_id, project_id, issue_id, path, author_kind, body, created_at)
        values ($1, $2, $3, $4, 'agent', 'Context', now() + interval '1 minute')`,
		scope.OrganizationID, scope.ProjectID, waiting, uuid.NewString())
	require.NoError(t, err)

	personal := overviewGet[overviewPersonal](t, api, scope, "personal", "personal")
	require.Equal(t, 1, personal.JobsCompleted.Count)
	require.Nil(t, personal.WordsTranslated, "a workspace that records no words has no word count")
	require.Equal(t, 1, personal.WaitingCount)
	require.Equal(t, waiting, personal.Waiting[0].ID)
	require.NotNil(t, personal.Waiting[0].AskedName)

	// A follow-up question waits again.
	comment(scope.UserID, "2 minutes")
	require.Equal(t, 2, overviewGet[overviewPersonal](t, api, scope, "personal", "personal").WaitingCount)

	_, err = scope.Pool.Exec(t.Context(), `insert into reporting_workspaces (organization_id, started_at) values ($1, now())`, scope.OrganizationID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into reporting_daily_by_person (organization_id, project_id, actor_user_id, source_locale, target_locale, step, bucket, source, day, finished_words)
        values ($1, $2, $3, 'en', 'de', 'translation', 'new', 'person', (now() at time zone 'utc')::date, 120)`,
		scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	personal = overviewGet[overviewPersonal](t, api, scope, "personal", "personal")
	require.NotNil(t, personal.WordsTranslated)
	require.Equal(t, 120, personal.WordsTranslated.Count)
}

func TestOverviewWorkload(t *testing.T) {
	f := newTaskFixture(t, "translator")
	api := &overviewAPI{pool: f.scope.Pool, membership: f.scope.Membership("translator")}
	other := mustSecondUser(t, f.scope)
	_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_keys set source_word_count = 4 where id = $1`, f.keyID)
	require.NoError(t, err)
	translate := f.mustTask(t, taskSeed{kind: "translation", step: "translate", locales: `["fr","de"]`})
	uncounted := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
	_, err = f.scope.Pool.Exec(t.Context(), `update project_translation_keys set source_word_count = null where id = $1`, f.otherKey)
	require.NoError(t, err)
	notMine := f.mustTask(t, taskSeed{owner: &other})
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "needs_review")

	workload := overviewGet[[]overviewWorkload](t, api, f.scope,
		"workload?job="+translate+"&job="+uncounted+"&job="+notMine, "workload")
	byJob := map[string]overviewWorkload{}
	for _, item := range workload {
		byJob[item.JobID] = item
	}
	require.Len(t, byJob, 2, "another person's task is left out")
	four, zero := 4, 0
	require.Equal(t, 1, byJob[translate].UntranslatedStrings)
	require.Equal(t, &four, byJob[translate].UntranslatedWords)
	require.Equal(t, 1, byJob[translate].AwaitingReviewStrings)
	require.Equal(t, &four, byJob[translate].AwaitingReviewWords)
	require.Equal(t, 1, byJob[uncounted].UntranslatedStrings)
	require.Nil(t, byJob[uncounted].UntranslatedWords)
	require.Equal(t, &zero, byJob[uncounted].AwaitingReviewWords)

	require.Empty(t, overviewGet[[]overviewWorkload](t, api, f.scope, "workload", "workload"))
}
