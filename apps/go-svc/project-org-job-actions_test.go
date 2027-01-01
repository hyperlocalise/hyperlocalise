package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func orgJobRequest(jobID, query string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/?"+query, nil)
	req.SetPathValue("jobId", jobID)
	return req
}

// answerJobActions makes the web app answer every job action with one status and error code.
func answerJobActions(t *testing.T, status int, code string) {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(`{"error":"` + code + `","message":"refused"}`))
	}))
	t.Cleanup(server.Close)
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
}

func allowingAutumn(t *testing.T) *autumn.Client {
	t.Helper()
	client, err := autumn.NewClient(autumn.Config{SecretKey: "test", HTTPClient: alwaysAllowAutumn{}})
	require.NoError(t, err)
	return client
}

func orgActor(scope *testenv.Scope, role string) projectActor {
	return projectActor{role: role, userID: scope.UserID, organizationID: scope.OrganizationID}
}

func jobStatusOf(t *testing.T, scope *testenv.Scope, jobID string) string {
	t.Helper()
	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, jobID).Scan(&status))
	return status
}

func jobEventsOf(t *testing.T, scope *testenv.Scope, jobID string) []string {
	t.Helper()
	var types []string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select coalesce(array_agg(type::text order by created_at), '{}') from job_events where job_id = $1`, jobID).Scan(&types))
	return types
}

func giveJobToAgent(t *testing.T, scope *testenv.Scope, jobID string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update jobs set assignee_type = 'agent', owner_user_id = null where id = $1`, jobID)
	require.NoError(t, err)
}

func TestOrgJobLifecycleForbidsMembersAndBlankJobs(t *testing.T) {
	_, _, err := (&projectAPI{}).orgJobRetryHandler(orgJobRequest("job-1", ""), projectActor{role: "member"})
	requireForbidden(t, err)
	_, _, err = (&projectAPI{}).orgJobCancelHandler(orgJobRequest("  ", ""), projectActor{role: "admin"})
	requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
	_, _, err = (&projectAPI{}).orgJobMarkFailedHandler(orgJobRequest("job-1", ""), projectActor{role: "admin"})
	requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "projects_unavailable")
}

func TestActionJobIsMarkable(t *testing.T) {
	step, agent := "edit", "agent"
	open := actionJob{Status: "waiting_for_review", TaskStep: &step}
	require.True(t, open.isMarkable())
	for name, change := range map[string]func(*actionJob){
		"waiting for an earlier task": func(j *actionJob) { j.Status = "queued" },
		"finished":                    func(j *actionJob) { j.Status = "succeeded" },
		"no task for a person":        func(j *actionJob) { j.TaskStep = nil },
		"held by an agent":            func(j *actionJob) { j.AssigneeType = &agent },
		"from a TMS":                  func(j *actionJob) { j.External = true },
	} {
		job := open
		change(&job)
		require.False(t, job.isMarkable(), name)
	}
}

func TestMayManageJob(t *testing.T) {
	me, other := "user-1", "user-2"
	require.True(t, projectActor{role: "admin", userID: me}.mayManageJob(&other))
	require.True(t, projectActor{role: "translator", userID: me}.mayManageJob(&me))
	require.False(t, projectActor{role: "translator", userID: me}.mayManageJob(&other))
	require.False(t, projectActor{role: "translator", userID: me}.mayManageJob(nil))
	require.False(t, projectActor{role: "admin", userID: me, vendor: true}.mayManageJob(&me))
}

func TestWorkflowNotStarted(t *testing.T) {
	ctx := t.Context()
	for _, tc := range []struct {
		status     int
		code       string
		notStarted bool
	}{
		{http.StatusBadRequest, "unknown_job_action", true},
		{http.StatusServiceUnavailable, workflowQueueUnavailable, true},
		{http.StatusInternalServerError, "internal_error", false},
	} {
		answerJobActions(t, tc.status, tc.code)
		_, _, err := callJobWorkflow(ctx, projectActor{}, "translation_job_start", nil)
		require.Equal(t, tc.notStarted, workflowNotStarted(err), tc.code)
	}
}

func TestMarkJobDoneOpenQueriesGate(t *testing.T) {
	f := newTaskFixture(t, "translator")
	task := f.mustTask(t, taskSeed{})
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
	for i, query := range []struct{ locale, status string }{
		{"fr", "open"}, {"fr", "in_progress"}, {"fr", "resolved"}, {"de", "open"},
	} {
		id, _ := mustIssueSheetIssue(t, f.scope, i+1, "Query")
		_, err := f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set status = $2, target_locale = $3 where id = $1`,
			id, query.status, query.locale)
		require.NoError(t, err)
	}
	// A query about a string in every language counts too. One about no string and no language doesn't.
	everyLanguage, _ := mustIssueSheetIssue(t, f.scope, 5, "Query")
	mustIssueSheetIssue(t, f.scope, 6, "Query")
	_, err := f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set translation_key_id = $2, target_locale = null where id = $1`,
		everyLanguage, f.keyID)
	require.NoError(t, err)
	actor := orgActor(f.scope, "translator")

	_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
	requireWorkflowFailure(t, err, http.StatusConflict, "open_queries")
	requireFailureCount(t, err, 3)
	require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, task))

	_, status, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, "acknowledgeOpenQueries=true"), actor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, "succeeded", jobStatusOf(t, f.scope, task))
	require.Equal(t, []string{"job_marked_done"}, jobEventsOf(t, f.scope, task))
}

func TestMarkJobDoneMustFixGate(t *testing.T) {
	f := newTaskFixture(t, "admin")
	task := f.mustTask(t, taskSeed{})
	ctx := t.Context()
	_, err := f.scope.Pool.Exec(ctx, `update projects set qa_check_policy =
        '{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false}}'::jsonb where id = $1`, f.scope.ProjectID)
	require.NoError(t, err)
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
	// Two scans left the same finding open: it counts once.
	for range 2 {
		runID := uuid.NewString()
		_, err = f.scope.Pool.Exec(ctx, `
            insert into translation_qa_runs (id, organization_id, project_id, trigger, status, summary)
            values ($1, $2, $3, 'manual', 'succeeded', '{}'::jsonb)`, runID, f.scope.OrganizationID, f.scope.ProjectID)
		require.NoError(t, err)
		_, err = f.scope.Pool.Exec(ctx, `
            insert into translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
                check_type, severity, category, message, related_tokens, source_text, target_text, status)
            values ($1, $2, $3, $4, 'greeting', 'fr', 'placeholder_mismatch', 'error', 'accuracy', 'Missing', '[]'::jsonb, 'Hello', 'Bonjour', 'open')`,
			runID, f.scope.OrganizationID, f.scope.ProjectID, f.keyID)
		require.NoError(t, err)
	}
	actor := orgActor(f.scope, "admin")

	// Nothing acknowledges a must-fix finding away, whatever the role.
	_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, "acknowledgeOpenQueries=true"), actor)
	requireWorkflowFailure(t, err, http.StatusConflict, "qa_must_fix_findings")
	requireFailureCount(t, err, 1)

	// Editing the translation leaves the finding to the next scan.
	_, err = f.scope.Pool.Exec(ctx, `update project_translations set text = 'Bonjour !' where translation_key_id = $1`, f.keyID)
	require.NoError(t, err)
	_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
	require.NoError(t, err)
}

func TestMarkJobDoneUntranslatedGate(t *testing.T) {
	t.Run("a translator can't finish a task with strings left, nor skip the check", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		task := f.mustTask(t, taskSeed{})
		actor := orgActor(f.scope, "translator")

		_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
		requireWorkflowFailure(t, err, http.StatusConflict, "untranslated_strings")
		requireFailureCount(t, err, 1)

		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, "completeWithUntranslated=true"), actor)
		requireWorkflowFailure(t, err, http.StatusForbidden, "untranslated_override_forbidden")
		require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, task))

		// A blank translation still counts as left.
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "  ", "draft")
		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
		requireWorkflowFailure(t, err, http.StatusConflict, "untranslated_strings")

		_, err = f.scope.Pool.Exec(t.Context(), `update project_translations set text = 'Bonjour' where translation_key_id = $1`, f.keyID)
		require.NoError(t, err)
		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "succeeded", jobStatusOf(t, f.scope, task))
	})

	t.Run("a manager completes it anyway and the history says how many were left", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		task := f.mustTask(t, taskSeed{})
		actor := orgActor(f.scope, "admin")

		_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), actor)
		requireWorkflowFailure(t, err, http.StatusConflict, "untranslated_strings")

		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, "completeWithUntranslated=true"), actor)
		require.NoError(t, err)
		require.Equal(t, "succeeded", jobStatusOf(t, f.scope, task))
		var left int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select (payload->>'untranslatedCount')::int from job_events where job_id = $1 and type = 'job_marked_done'`, task).Scan(&left))
		require.Equal(t, 1, left)
	})
}

func requireFailureCount(t *testing.T, err error, count int) {
	t.Helper()
	var failure *projectError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, map[string]any{"count": count}, failure.details)
}

func TestMarkJobDoneAccess(t *testing.T) {
	t.Run("a translator finishes only their own task", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		someone := mustJobPerson(t, f.scope)
		mine, theirs := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{owner: &someone})
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
		actor := orgActor(f.scope, "translator")
		_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(mine, ""), actor)
		require.NoError(t, err)
		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(theirs, ""), actor)
		require.Error(t, err)
		require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, theirs))
	})

	t.Run("a vendor finishes an open task they own and is told nothing else about it", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		vendor := orgActor(f.scope, "reviewer")
		vendor.vendor = true
		task := f.mustTask(t, taskSeed{step: "edit"})
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set workflow_run_id = 'run_secret' where id = $1`, task)
		require.NoError(t, err)
		body, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), vendor)
		require.NoError(t, err)
		job, ok := body.(map[string]any)["job"].(jobWithProjectRecord)
		require.True(t, ok)
		require.Equal(t, "succeeded", job.Status)
		require.Nil(t, job.WorkflowRunID)

		_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, ""), vendor)
		requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")

		other := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		_, _, err = f.jobs.orgJobCancelHandler(orgJobRequest(other, ""), vendor)
		requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
	})

	t.Run("a waiting or TMS job cannot be finished", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		earlier := f.mustTask(t, taskSeed{})
		waiting := f.mustTask(t, taskSeed{status: "queued", after: &earlier})
		mirrored := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		mustExternalJobDetails(t, f.scope, mirrored, "synced", "[]")
		for _, id := range []string{waiting, mirrored} {
			_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(id, ""), orgActor(f.scope, "admin"))
			requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
		}
	})

	t.Run("a job of another workspace is hidden", func(t *testing.T) {
		f, foreign := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
		_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(foreign.mustTask(t, taskSeed{}), ""), orgActor(f.scope, "admin"))
		requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
	})
}

func TestCancelJob(t *testing.T) {
	f := newTaskFixture(t, "admin")
	actor := orgActor(f.scope, "admin")
	chain := func() (first, second, third string) {
		first = f.mustTask(t, taskSeed{step: "translate", kind: "translation"})
		second = f.mustTask(t, taskSeed{step: "edit", status: "queued", after: &first})
		third = f.mustTask(t, taskSeed{status: "queued", after: &second})
		return first, second, third
	}

	first, second, third := chain()
	body, _, err := f.jobs.orgJobCancelHandler(orgJobRequest(first, ""), actor)
	require.NoError(t, err)
	require.Empty(t, body.(map[string]any)["cancelledLaterJobIds"])
	require.Equal(t, "cancelled", jobStatusOf(t, f.scope, first))
	require.Equal(t, "queued", jobStatusOf(t, f.scope, second))
	_, _, err = f.jobs.orgJobCancelHandler(orgJobRequest(first, ""), actor)
	requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")

	_, _, err = f.jobs.orgJobCancelHandler(orgJobRequest(second, "cascade=true"), actor)
	require.NoError(t, err)
	require.Equal(t, "cancelled", jobStatusOf(t, f.scope, third))

	first, second, third = chain()
	body, _, err = f.jobs.orgJobCancelHandler(orgJobRequest(first, "cascade=true"), actor)
	require.NoError(t, err)
	require.ElementsMatch(t, []string{second, third}, body.(map[string]any)["cancelledLaterJobIds"])
	for _, id := range []string{first, second, third} {
		require.Equal(t, "cancelled", jobStatusOf(t, f.scope, id))
		require.Equal(t, []string{"job_cancelled"}, jobEventsOf(t, f.scope, id))
	}
}

func TestCancelJobNeedsAManagerOrItsCreator(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "default", "Default", "member"))
	api, actor := &projectAPI{pool: scope.Pool}, orgActor(scope, "translator")
	someone := mustJobPerson(t, scope)
	mine := mustProjectJob(t, scope, projectJobSeed{createdByUserID: &scope.UserID})
	theirs := mustProjectJob(t, scope, projectJobSeed{createdByUserID: &someone})
	_, _, err := api.orgJobCancelHandler(orgJobRequest(mine, ""), actor)
	require.NoError(t, err)
	_, _, err = api.orgJobCancelHandler(orgJobRequest(theirs, ""), actor)
	requireForbidden(t, err)
	require.Equal(t, "queued", jobStatusOf(t, scope, theirs))
}

func TestRetryAndMarkFailedNeedAManagerOrTheJobsCreator(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "default", "Default", "member"))
	api, actor := &projectAPI{pool: scope.Pool, autumn: allowingAutumn(t)}, orgActor(scope, "translator")
	someone := mustJobPerson(t, scope)

	t.Run("retry", func(t *testing.T) {
		captureJobActions(t, nil)
		theirs := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file", createdByUserID: &someone})
		_, _, err := api.orgJobRetryHandler(orgJobRequest(theirs, ""), actor)
		requireForbidden(t, err)
		require.Equal(t, "failed", jobStatusOf(t, scope, theirs))
		require.Empty(t, jobEventsOf(t, scope, theirs))

		mine := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file", createdByUserID: &scope.UserID})
		_, _, err = api.orgJobRetryHandler(orgJobRequest(mine, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "queued", jobStatusOf(t, scope, mine))
	})

	t.Run("mark failed", func(t *testing.T) {
		theirs := mustProjectJob(t, scope, projectJobSeed{status: "running", jobType: "file", createdByUserID: &someone})
		giveJobToAgent(t, scope, theirs)
		_, _, err := api.orgJobMarkFailedHandler(orgJobRequest(theirs, ""), actor)
		requireForbidden(t, err)
		require.Equal(t, "running", jobStatusOf(t, scope, theirs))
		require.Empty(t, jobEventsOf(t, scope, theirs))

		mine := mustProjectJob(t, scope, projectJobSeed{status: "running", jobType: "file", createdByUserID: &scope.UserID})
		giveJobToAgent(t, scope, mine)
		_, _, err = api.orgJobMarkFailedHandler(orgJobRequest(mine, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "failed", jobStatusOf(t, scope, mine))
	})
}

func TestMarkJobFailedIsForAgentJobs(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api, actor := &projectAPI{pool: scope.Pool}, orgActor(scope, "admin")
	person := mustProjectJob(t, scope, projectJobSeed{ownerUserID: &scope.UserID})
	_, _, err := api.orgJobMarkFailedHandler(orgJobRequest(person, ""), actor)
	requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")

	agent := mustProjectJob(t, scope, projectJobSeed{status: "running", jobType: "file"})
	giveJobToAgent(t, scope, agent)
	_, _, err = api.orgJobMarkFailedHandler(orgJobRequest(agent, ""), actor)
	require.NoError(t, err)
	require.Equal(t, "failed", jobStatusOf(t, scope, agent))
	require.Equal(t, []string{"job_marked_failed"}, jobEventsOf(t, scope, agent))
}

func TestRetryJob(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, autumn: allowingAutumn(t)}
	actor := orgActor(scope, "admin")
	failedJob := func() string {
		return mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file"})
	}

	t.Run("queues the job and asks the web app to start it", func(t *testing.T) {
		calls, job := captureJobActions(t, nil), failedJob()
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "queued", jobStatusOf(t, scope, job))
		require.Len(t, calls.all(), 1)
		require.Equal(t, "translation_job_start", calls.all()[0]["action"])
		payload := jobActionPayload(t, calls.all()[0])
		require.Equal(t, job, payload["jobId"])
		require.Equal(t, scope.ProjectID, payload["projectId"])
		require.Equal(t, false, payload["created"])
		require.NotContains(t, payload, "targetLocales")
	})

	const threeLanguages = `{"targetLocales":["fr-FR","de-DE","es-ES"]}`
	localeEvent := func(job, eventType, locale string) {
		_, err := scope.Pool.Exec(t.Context(), `insert into job_events (job_id, organization_id, workflow_run_id, type, locale)
            values ($1, $2, 'run_1', $3, $4)`, job, scope.OrganizationID, eventType, locale)
		require.NoError(t, err)
	}
	retriedPayload := func(job string) string {
		var payload string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select payload::text from job_events where job_id = $1 and type = 'job_retried'`, job).Scan(&payload))
		return payload
	}

	t.Run("retries only the languages that did not finish", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		job := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file", inputPayload: threeLanguages})
		localeEvent(job, "locale_completed", "fr-FR")
		// German finished once, then failed when the whole job ran again.
		localeEvent(job, "locale_completed", "de-DE")
		localeEvent(job, "locale_failed", "de-DE")
		body, _, err := api.orgJobRetryHandler(orgJobRequest(job, "scope=remaining"), actor)
		require.NoError(t, err)
		require.Equal(t, []string{"de-DE", "es-ES"}, body.(map[string]any)["retriedLocales"])
		require.Len(t, calls.all(), 1)
		require.Equal(t, []any{"de-DE", "es-ES"}, jobActionPayload(t, calls.all()[0])["targetLocales"])
		require.JSONEq(t, `{"targetLocales":["de-DE","es-ES"]}`, retriedPayload(job))
	})

	t.Run("runs every language again without a scope", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		job := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file", inputPayload: threeLanguages})
		localeEvent(job, "locale_completed", "fr-FR")
		body, _, err := api.orgJobRetryHandler(orgJobRequest(job, ""), actor)
		require.NoError(t, err)
		require.Equal(t, []string{"fr-FR", "de-DE", "es-ES"}, body.(map[string]any)["retriedLocales"])
		require.NotContains(t, jobActionPayload(t, calls.all()[0]), "targetLocales")
		require.JSONEq(t, `{}`, retriedPayload(job))
	})

	t.Run("refuses the remaining languages when all finished, and an unknown scope", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		job := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file", inputPayload: `{"targetLocales":["fr-FR"]}`})
		localeEvent(job, "locale_completed", "fr-FR")
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, "scope=remaining"), actor)
		requireWorkflowFailure(t, err, http.StatusConflict, "job_languages_finished")
		_, _, err = api.orgJobRetryHandler(orgJobRequest(job, "scope=some"), actor)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_retry_scope")
		require.Equal(t, "failed", jobStatusOf(t, scope, job))
		require.Empty(t, calls.all())
	})

	// partialJob succeeded in French and left German.
	partialJob := func(jobType, outcome string) string {
		job := mustProjectJob(t, scope, projectJobSeed{status: "succeeded", jobType: jobType, inputPayload: `{"targetLocales":["fr-FR","de-DE"]}`})
		fileID := "file_" + job
		_, err := scope.Pool.Exec(t.Context(), `insert into stored_files (id, organization_id, project_id, role, source_kind, source_job_id,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
            values ($1, $2, $3, 'output', 'job_output', $4, 'vercel_blob', $1, $1, 'messages.fr-FR.json', 'application/json', 2, 'x')`,
			fileID, scope.OrganizationID, scope.ProjectID, job)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `insert into job_events (job_id, organization_id, workflow_run_id, type, locale, payload)
            values ($1, $2, 'run_1', 'locale_completed', 'fr-FR', jsonb_build_object('fileId', $3::text))`, job, scope.OrganizationID, fileID)
		require.NoError(t, err)
		localeEvent(job, "locale_failed", "de-DE")
		_, err = scope.Pool.Exec(t.Context(), `update jobs set outcome_payload = $2::jsonb where id = $1`, job, outcome)
		require.NoError(t, err)
		return job
	}
	const germanLeft = `{"outputFiles":[],"failedLocales":["de-DE"]}`

	t.Run("retries the languages a succeeded file job left", func(t *testing.T) {
		calls, job := captureJobActions(t, nil), partialJob("file", germanLeft)
		body, _, err := api.orgJobRetryHandler(orgJobRequest(job, "scope=remaining"), actor)
		require.NoError(t, err)
		require.Equal(t, []string{"de-DE"}, body.(map[string]any)["retriedLocales"])
		require.Equal(t, "queued", jobStatusOf(t, scope, job))
		require.Equal(t, []any{"de-DE"}, jobActionPayload(t, calls.all()[0])["targetLocales"])
		require.JSONEq(t, `{"targetLocales":["de-DE"],"previousStatus":"succeeded"}`, retriedPayload(job))

		// Its workflow never began. Starting it again leaves French alone, also if that fails.
		body, _, err = api.orgJobRetryHandler(orgJobRequest(job, ""), actor)
		require.NoError(t, err)
		require.Equal(t, []string{"de-DE"}, body.(map[string]any)["retriedLocales"])
		var kept int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from job_events
            where job_id = $1 and type = 'job_retried' and payload->>'previousStatus' = 'succeeded'`, job).Scan(&kept))
		require.Equal(t, 2, kept)
	})

	t.Run("keeps the files a succeeded job had when its retry is cancelled", func(t *testing.T) {
		captureJobActions(t, nil)
		job := partialJob("file", germanLeft)
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, "scope=remaining"), actor)
		require.NoError(t, err)
		_, _, err = api.orgJobCancelHandler(orgJobRequest(job, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "cancelled", jobStatusOf(t, scope, job))
		var outcome, kind string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select j.outcome_payload::text, d.outcome_kind::text
            from jobs j join translation_job_details d on d.job_id = j.id where j.id = $1`, job).Scan(&outcome, &kind))
		require.JSONEq(t, `{"code":"cancelled_by_user","message":"Cancelled by user",
            "outputFiles":[{"fileId":"file_`+job+`","locale":"fr-FR","filename":"messages.fr-FR.json"}]}`, outcome)
		require.Equal(t, "file_result", kind)
	})

	t.Run("refuses a succeeded job with nothing of its own to retry", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		for _, refused := range []struct{ job, query string }{
			{partialJob("file", germanLeft), ""},
			{partialJob("keys", germanLeft), "scope=remaining"},
			{partialJob("file", `{"outputFiles":[]}`), "scope=remaining"},
			{partialJob("file", `{"failedLocales":[]}`), "scope=remaining"},
			{partialJob("file", `{"failedLocales":["de-DE"],"followUpJobId":"job_next"}`), "scope=remaining"},
		} {
			_, _, err := api.orgJobRetryHandler(orgJobRequest(refused.job, refused.query), actor)
			requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
			require.Equal(t, "succeeded", jobStatusOf(t, scope, refused.job))
		}
		require.Empty(t, calls.all())
	})

	t.Run("gives a succeeded job its languages back when its workflow did not start", func(t *testing.T) {
		answerJobActions(t, http.StatusServiceUnavailable, workflowQueueUnavailable)
		job := partialJob("file", germanLeft)
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, "scope=remaining"), actor)
		requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "job_queue_unavailable")
		require.Equal(t, "succeeded", jobStatusOf(t, scope, job))
		var outcome string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select outcome_payload::text from jobs where id = $1`, job).Scan(&outcome))
		require.JSONEq(t, `{"outputFiles":[{"fileId":"file_`+job+`","locale":"fr-FR","filename":"messages.fr-FR.json"}],
            "failedLocales":["de-DE"],"code":"queue_unavailable","message":"translation job queue unavailable"}`, outcome)
	})

	t.Run("fails the job again when its workflow did not start", func(t *testing.T) {
		answerJobActions(t, http.StatusServiceUnavailable, workflowQueueUnavailable)
		job := failedJob()
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, ""), actor)
		requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "job_queue_unavailable")
		require.Equal(t, "failed", jobStatusOf(t, scope, job))
	})

	t.Run("leaves the job queued when the answer was lost", func(t *testing.T) {
		answerJobActions(t, http.StatusInternalServerError, "internal_error")
		job := failedJob()
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, ""), actor)
		require.NoError(t, err)
		require.Equal(t, "queued", jobStatusOf(t, scope, job))
	})

	t.Run("refuses a running job, a task and a plan without AI", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		running := mustProjectJob(t, scope, projectJobSeed{status: "running", jobType: "file"})
		task := mustProjectJob(t, scope, projectJobSeed{kind: "proofread", status: "failed"})
		for _, id := range []string{running, task} {
			_, _, err := api.orgJobRetryHandler(orgJobRequest(id, ""), actor)
			requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
		}
		client, err := autumn.NewClient(autumn.Config{SecretKey: "test", HTTPClient: alwaysDenyAutumn{}})
		require.NoError(t, err)
		job := failedJob()
		_, _, err = (&projectAPI{pool: scope.Pool, autumn: client}).orgJobRetryHandler(orgJobRequest(job, ""), actor)
		requireWorkflowFailure(t, err, http.StatusForbidden, "ai_features_required")
		require.Equal(t, "failed", jobStatusOf(t, scope, job))
		require.Empty(t, calls.all())
	})
}

func mustJobPerson(t *testing.T, scope *testenv.Scope) string {
	t.Helper()
	id := mustSecondUser(t, scope)
	_, err := scope.Pool.Exec(t.Context(), `
        insert into organization_memberships (organization_id, user_id, workos_membership_id, role)
        values ($1, $2, $3, 'translator')`, scope.OrganizationID, id, "om_"+id)
	require.NoError(t, err)
	return id
}

func TestReopenJob(t *testing.T) {
	// A done translate task, and the proofread step after it in the given status.
	chain := func(t *testing.T, f taskFixture, nextStatus string) (task, next string) {
		t.Helper()
		task = f.mustTask(t, taskSeed{step: "translate", kind: "translation", status: "succeeded"})
		next = f.mustTask(t, taskSeed{status: nextStatus, after: &task})
		return task, next
	}

	t.Run("a manager reopens a done task, and the opened step after it waits again", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		actor := orgActor(f.scope, "admin")
		task, next := chain(t, f, "waiting_for_review")

		body, status, err := f.jobs.orgJobReopenHandler(orgJobRequest(task, ""), actor)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, []string{next}, body.(map[string]any)["requeuedLaterJobIds"])
		require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, task))
		require.Equal(t, "queued", jobStatusOf(t, f.scope, next))
		require.Equal(t, []string{"job_reopened"}, jobEventsOf(t, f.scope, task))
		var completed *string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select completed_at::text from jobs where id = $1`, task).Scan(&completed))
		require.Nil(t, completed)

		// Open again: there is nothing to reopen.
		_, _, err = f.jobs.orgJobReopenHandler(orgJobRequest(task, ""), actor)
		requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
	})

	t.Run("a step still waiting stays as it is", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		task, next := chain(t, f, "queued")
		body, _, err := f.jobs.orgJobReopenHandler(orgJobRequest(task, ""), orgActor(f.scope, "admin"))
		require.NoError(t, err)
		require.Empty(t, body.(map[string]any)["requeuedLaterJobIds"])
		require.Equal(t, "queued", jobStatusOf(t, f.scope, next))
	})

	t.Run("a step after it that finished or was cancelled stops the reopen", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		for _, nextStatus := range []string{"succeeded", "cancelled"} {
			task, next := chain(t, f, nextStatus)
			_, _, err := f.jobs.orgJobReopenHandler(orgJobRequest(task, ""), orgActor(f.scope, "admin"))
			requireWorkflowFailure(t, err, http.StatusConflict, "later_step_finished")
			require.Equal(t, "succeeded", jobStatusOf(t, f.scope, task))
			require.Equal(t, nextStatus, jobStatusOf(t, f.scope, next))
			require.Empty(t, jobEventsOf(t, f.scope, task))
		}
	})

	t.Run("another open task given the same strings since stops the reopen", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		done := f.mustTask(t, taskSeed{status: "succeeded"})
		someone := mustJobPerson(t, f.scope)
		since := f.mustTask(t, taskSeed{owner: &someone})
		_, _, err := f.jobs.orgJobReopenHandler(orgJobRequest(done, ""), orgActor(f.scope, "admin"))
		requireWorkflowFailure(t, err, http.StatusConflict, "strings_in_active_task")
		require.Equal(t, "succeeded", jobStatusOf(t, f.scope, done))
		require.Empty(t, jobEventsOf(t, f.scope, done))

		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set status = 'cancelled' where id = $1`, since)
		require.NoError(t, err)
		_, _, err = f.jobs.orgJobReopenHandler(orgJobRequest(done, ""), orgActor(f.scope, "admin"))
		require.NoError(t, err)
	})

	t.Run("a translator can't reopen their own task", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		// On the project's team, so the job is theirs to see and the refusal is about the role.
		mustSetProjectTeam(t, f.scope, f.scope.ProjectID, f.scope.MustTeam(t, "default", "Default", "member"))
		task := f.mustTask(t, taskSeed{step: "translate", kind: "translation", status: "succeeded"})
		_, _, err := f.jobs.orgJobReopenHandler(orgJobRequest(task, ""), orgActor(f.scope, "translator"))
		requireForbidden(t, err)
		require.Equal(t, "succeeded", jobStatusOf(t, f.scope, task))
	})

	t.Run("an open, an agent's or a TMS job can't be reopened", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		open := f.mustTask(t, taskSeed{})
		agent := f.mustTask(t, taskSeed{status: "succeeded"})
		giveJobToAgent(t, f.scope, agent)
		mirrored := f.mustTask(t, taskSeed{status: "succeeded", storedFileID: f.otherStoredFile})
		mustExternalJobDetails(t, f.scope, mirrored, "synced", "[]")
		for _, id := range []string{open, agent, mirrored} {
			_, _, err := f.jobs.orgJobReopenHandler(orgJobRequest(id, ""), orgActor(f.scope, "admin"))
			requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
		}
	})
}

// The page of an open task says what Mark done would stop on, with the same counts.
func TestJobPageShowsWhatMarkDoneChecks(t *testing.T) {
	f := newTaskFixture(t, "admin")
	task := f.mustTask(t, taskSeed{})
	query, _ := mustIssueSheetIssue(t, f.scope, 1, "Query")
	_, err := f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set target_locale = 'fr' where id = $1`, query)
	require.NoError(t, err)
	actor := orgActor(f.scope, "admin")
	page := func(jobID string) jobWithProjectRecord {
		body, _, err := f.jobs.orgJobDetailHandler(orgJobRequest(jobID, ""), actor)
		require.NoError(t, err)
		return body.(map[string]jobWithProjectRecord)["job"]
	}

	require.Equal(t, &jobDoneChecks{UntranslatedStrings: 1, OpenQueries: 1}, page(task).DoneChecks)
	_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(task, "acknowledgeOpenQueries=true&completeWithUntranslated=true"), actor)
	require.NoError(t, err)
	require.Nil(t, page(task).DoneChecks, "nobody marks a finished task done")
}

// The page of a job names the unfinished jobs that come after it, and who has them.
func TestJobPageNamesTheNextJobs(t *testing.T) {
	f := newTaskFixture(t, "admin")
	task, next, done := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})
	ctx := t.Context()
	_, err := f.scope.Pool.Exec(ctx, `update jobs set after_job_id = $2,
        status = case when id = $1 then 'queued' else 'succeeded' end::job_status, owner_user_id = $4,
        input_payload = jsonb_set(input_payload, '{metadata}', coalesce(input_payload->'metadata', '{}') || '{"title":"Proofread checkout"}')
        where id in ($1, $3)`, next, task, done, f.scope.UserID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(ctx, `update users set first_name = 'Ana', last_name = 'Ruiz' where id = $1`, f.scope.UserID)
	require.NoError(t, err)

	body, _, err := f.jobs.orgJobDetailHandler(orgJobRequest(task, ""), orgActor(f.scope, "admin"))
	require.NoError(t, err)
	jobs := body.(map[string]jobWithProjectRecord)["job"].NextJobs
	require.Len(t, jobs, 1)
	require.Equal(t, next, jobs[0].ID)
	require.Equal(t, "Proofread checkout", *jobs[0].Title)
	require.Equal(t, "queued", jobs[0].Status)
	require.Equal(t, "Ana Ruiz", *jobs[0].OwnerName)
}
