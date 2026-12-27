package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// failedFile is a project file whose translation jobs a test seeds; every job gets a new version.
type failedFile struct {
	scope *testenv.Scope
	id    string
}

func mustFailedFile(t *testing.T, scope *testenv.Scope) failedFile {
	t.Helper()
	return failedFile{scope: scope, id: mustEditorCatSourceFile(t, scope, "locales/"+uuid.NewString()+".json")}
}

// mustJob seeds a job that ended at age before now.
func (f failedFile) mustJob(t *testing.T, status, age string, locales ...string) string {
	t.Helper()
	id := mustOverviewJob(t, f.scope, f.scope.ProjectID, "translation", status, "", age)
	storedFileID := "file_" + uuid.NewString()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	exec(`insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider,
            storage_key, storage_url, filename, content_type, byte_size, sha256)
        values ($1, $2, $3, 'source', 'repository_file', 's3', $1, $1, 'app.json', 'application/json', 2, 'deadbeef')`,
		storedFileID, f.scope.OrganizationID, f.scope.ProjectID)
	exec(`with version as (
            insert into repository_source_file_versions
                (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
            values ($2, $3, $4, 'app.json', $5) returning id
        ) insert into translation_job_details (job_id, type, source_file_version_id) select $1, 'file', id from version`,
		id, f.id, f.scope.OrganizationID, f.scope.ProjectID, storedFileID)
	encoded, err := json.Marshal(map[string]any{"targetLocales": locales})
	require.NoError(t, err)
	exec(`update jobs set input_payload = $2::jsonb, completed_at = updated_at where id = $1`, id, string(encoded))
	return id
}

func mustLocaleEvent(t *testing.T, scope *testenv.Scope, jobID, eventType, locale, age string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into job_events (job_id, organization_id, type, locale, payload, created_at)
        values ($1, $2, $3, $4, '{}'::jsonb, now() - $5::interval)`, jobID, scope.OrganizationID, eventType, locale, age)
	require.NoError(t, err)
}

func riskIDs(t *testing.T, api *overviewAPI, scope *testenv.Scope) []string {
	t.Helper()
	ids := []string{}
	for _, item := range overviewGet[overviewRisksBody](t, api, scope, "risks", "risks").Native.Items {
		ids = append(ids, item.ID)
	}
	return ids
}

// unsettledIDs is riskIDs after checking that the job lists agree on which failures are settled.
func unsettledIDs(t *testing.T, api *overviewAPI, scope *testenv.Scope) []string {
	t.Helper()
	ids := riskIDs(t, api, scope)
	jobs := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	list := func(query string) []jobWithProjectRecord {
		rec := projectMutationRequest(jobs, scope, http.MethodGet, scope.OrgPath("/jobs"+query), nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct{ Jobs []jobWithProjectRecord }
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Jobs
	}
	triage, unsettled := []string{}, []string{}
	for _, job := range list("?triage=true") {
		triage = append(triage, job.ID)
	}
	for _, job := range list("?status=failed") {
		if !job.FailureSettled {
			unsettled = append(unsettled, job.ID)
		}
	}
	require.ElementsMatch(t, ids, triage)
	require.ElementsMatch(t, ids, unsettled)
	projects := overviewGet[[]overviewProjectItem](t, api, scope, "projects", "projects")
	require.Equal(t, len(ids), projects[0].FailedCount)
	return ids
}

func TestFailedTranslationSettlesOnceLaterJobsFinishIt(t *testing.T) {
	t.Run("a later job on the same file with every language", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		file.mustJob(t, "failed", "3 days", "de", "fr")
		file.mustJob(t, "succeeded", "1 day", "fr", "de", "es")
		require.Empty(t, unsettledIDs(t, api, scope))
	})

	t.Run("not while a language is missing", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		failed := file.mustJob(t, "failed", "3 days", "de", "fr")
		file.mustJob(t, "succeeded", "1 day", "de")
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
		file.mustJob(t, "succeeded", "1 hour", "fr")
		require.Empty(t, unsettledIDs(t, api, scope), "several later jobs together cover it")
	})

	t.Run("not through another file or an earlier job", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		file.mustJob(t, "succeeded", "5 days", "de")
		failed := file.mustJob(t, "failed", "3 days", "de")
		mustFailedFile(t, scope).mustJob(t, "succeeded", "1 day", "de")
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
	})

	t.Run("counts the languages a job finished before it failed", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		file.mustJob(t, "failed", "3 days", "de", "fr")
		partial := file.mustJob(t, "failed", "2 days", "de", "fr")
		mustLocaleEvent(t, scope, partial, "locale_completed", "de", "49 hours")
		mustLocaleEvent(t, scope, partial, "locale_failed", "fr", "49 hours")
		require.Len(t, unsettledIDs(t, api, scope), 2)
		file.mustJob(t, "succeeded", "1 day", "fr")
		require.Empty(t, unsettledIDs(t, api, scope))
	})

	t.Run("not through a language that a succeeded job lists as failed", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		failed := file.mustJob(t, "failed", "3 days", "de", "fr")
		later := file.mustJob(t, "succeeded", "1 day", "de", "fr")
		_, err := scope.Pool.Exec(t.Context(), `update jobs set outcome_payload = '{"failedLocales":["fr"]}'::jsonb where id = $1`, later)
		require.NoError(t, err)
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
	})

	t.Run("shows a job that failed again after the later one", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		failed := file.mustJob(t, "failed", "3 days", "de")
		file.mustJob(t, "succeeded", "1 day", "de")
		_, err := scope.Pool.Exec(t.Context(), `update jobs set completed_at = now() where id = $1`, failed)
		require.NoError(t, err)
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
	})

	t.Run("counts each failed job of a file on its own", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		file.mustJob(t, "failed", "5 days", "de")
		file.mustJob(t, "succeeded", "4 days", "de")
		later := file.mustJob(t, "failed", "3 days", "de")
		require.Equal(t, []string{later}, unsettledIDs(t, api, scope))
	})

	t.Run("not through a job of the same age", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		file := mustFailedFile(t, scope)
		failed := file.mustJob(t, "failed", "3 days", "de")
		same := file.mustJob(t, "succeeded", "1 day", "de")
		_, err := scope.Pool.Exec(t.Context(),
			`update jobs set created_at = (select created_at from jobs where id = $1) where id = $2`, failed, same)
		require.NoError(t, err)
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
	})

	t.Run("shows a failure whose own languages all finished", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		failed := mustFailedFile(t, scope).mustJob(t, "failed", "1 day", "de")
		mustLocaleEvent(t, scope, failed, "locale_completed", "de", "25 hours")
		require.Equal(t, []string{failed}, unsettledIDs(t, api, scope))
	})
}

func setFailuresDismissed(t *testing.T, api *projectAPI, scope *testenv.Scope, dismissed bool, ids ...string) []bulkJobResult {
	t.Helper()
	rec := projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/jobs/failures/dismissed"),
		map[string]any{"jobIds": ids, "dismissed": dismissed})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct{ Jobs []bulkJobResult }
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Jobs
}

func TestDismissJobFailures(t *testing.T) {
	t.Run("takes a failure off the lists, keeps the job, and brings it back", func(t *testing.T) {
		overview, scope := overviewTestAPI(t, "admin", false)
		jobs := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
		failed := mustOverviewJob(t, scope, scope.ProjectID, "research", "failed", "", "1 day")
		require.True(t, overviewGet[overviewRisksBody](t, overview, scope, "risks", "risks").Native.Items[0].CanDismiss)

		triage := func(query string) []jobWithProjectRecord {
			rec := projectMutationRequest(jobs, scope, http.MethodGet, scope.OrgPath("/jobs"+query), nil)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct{ Jobs []jobWithProjectRecord }
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			return body.Jobs
		}
		require.Len(t, triage("?triage=true"), 1)
		require.Equal(t, []bulkJobResult{{ID: failed, Outcome: "updated"}}, setFailuresDismissed(t, jobs, scope, true, failed))
		require.Empty(t, riskIDs(t, overview, scope))
		require.Empty(t, triage("?triage=true"))
		listed := triage("?status=failed")
		require.Len(t, listed, 1, "the job keeps its status")
		require.True(t, listed[0].FailureSettled)
		var by string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select failure_dismissed_by_user_id::text from jobs where id = $1`, failed).Scan(&by))
		require.Equal(t, scope.UserID, by)

		setFailuresDismissed(t, jobs, scope, false, failed)
		require.Equal(t, []string{failed}, riskIDs(t, overview, scope))
	})

	t.Run("a retry clears it", func(t *testing.T) {
		captureJobActions(t, nil)
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), autumn: allowingAutumn(t)}
		job := mustProjectJob(t, scope, projectJobSeed{status: "failed", jobType: "file"})
		setFailuresDismissed(t, api, scope, true, job)
		_, _, err := api.orgJobRetryHandler(orgJobRequest(job, ""), orgActor(scope, "admin"))
		require.NoError(t, err)
		var cleared bool
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select failure_dismissed_at is null and failure_dismissed_by_user_id is null from jobs where id = $1`, job).Scan(&cleared))
		require.True(t, cleared)
	})

	t.Run("refuses what the person may not dismiss, job by job", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
		mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "default", "Default", "member"))
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("translator")}
		someone := mustJobPerson(t, scope)
		theirs := mustProjectJob(t, scope, projectJobSeed{status: "failed", createdByUserID: &someone})
		mine := mustProjectJob(t, scope, projectJobSeed{status: "failed", createdByUserID: &scope.UserID})
		running := mustProjectJob(t, scope, projectJobSeed{status: "running", createdByUserID: &scope.UserID})
		require.Equal(t, []bulkJobResult{
			{ID: theirs, Outcome: "failed", Error: "forbidden"},
			{ID: mine, Outcome: "updated"},
			{ID: running, Outcome: "failed", Error: "job_action_unavailable"},
			{ID: "job_missing", Outcome: "failed", Error: "job_not_found"},
		}, setFailuresDismissed(t, api, scope, true, theirs, mine, running, "job_missing"))
	})

	t.Run("needs a manager grant from someone outside the project's team", func(t *testing.T) {
		overview, scope := overviewTestAPI(t, "developer", false)
		jobs := &projectAPI{pool: scope.Pool, membership: scope.Membership("developer")}
		mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "owners", "Owners", ""))
		job := mustProjectJob(t, scope, projectJobSeed{status: "failed", createdByUserID: &scope.UserID})
		canDismiss := func() bool {
			items := overviewGet[overviewRisksBody](t, overview, scope, "risks", "risks").Native.Items
			require.Len(t, items, 1)
			return items[0].CanDismiss
		}
		_, err := scope.Pool.Exec(t.Context(), `
            insert into project_access_grants (organization_id, project_id, user_id, role, locales)
            values ($1, $2, $3, 'viewer', '{}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
		require.NoError(t, err)
		require.False(t, canDismiss())
		require.Equal(t, []bulkJobResult{{ID: job, Outcome: "failed", Error: "forbidden"}}, setFailuresDismissed(t, jobs, scope, true, job))

		_, err = scope.Pool.Exec(t.Context(), `update project_access_grants set role = 'manager' where user_id = $1`, scope.UserID)
		require.NoError(t, err)
		require.True(t, canDismiss())
		require.Equal(t, []bulkJobResult{{ID: job, Outcome: "updated"}}, setFailuresDismissed(t, jobs, scope, true, job))
	})

	t.Run("refuses a request without jobs or a choice", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
		for _, body := range []map[string]any{{"jobIds": []string{}, "dismissed": true}, {"jobIds": []string{"job_1"}}} {
			rec := projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/jobs/failures/dismissed"), body)
			require.Equal(t, http.StatusBadRequest, rec.Code)
		}
	})
}
