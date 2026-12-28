package main

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseJobs times the jobs list, its progress filter, and the numbers that the list shows
// for a page of jobs. The workspace has 100,000 strings in two languages and 2,000 jobs: nine in ten
// are on a file and the others on 200 chosen strings. 10,000 comments are open.
//
// Every job but the oldest is partly translated, so "progress=done" finds one job after it looked at
// all of them, which is the most work the filter can be. With "stored counts" the project's progress
// was read since its last change, as it is most of the time. With "changed files" every file changed
// after that, as after an import, and each job's strings are counted.
func BenchmarkDatabaseJobs(b *testing.B) {
	testenv.QuietLogs(b)
	const stringCount, jobCount, commentCount = 100_000, 2_000, 10_000
	_, scope := editorCatTestAPI(b, "admin")
	seedLargeProject(b, scope, stringCount)
	seedLargeProjectJobs(b, scope, jobCount, commentCount)
	pool, statements := testenv.PoolWithConnections(b, goSvcMaxDBConns)
	api := &projectAPI{pool: pool, membership: scope.Membership("admin")}

	page := url.Values{}
	rows, err := scope.Pool.Query(b.Context(), `
		select id from jobs where organization_id = $1 order by updated_at desc, id desc limit $2`, scope.OrganizationID, jobListMaxLimit)
	require.NoError(b, err)
	for rows.Next() {
		var id string
		require.NoError(b, rows.Scan(&id))
		page.Add("job", id)
	}
	require.NoError(b, rows.Err())

	run := func(b *testing.B) {
		for _, request := range []struct{ name, path string }{
			{"list", "/jobs?limit=100"},
			{"progress=translating", "/jobs?limit=100&progress=translating"},
			{"progress=done", "/jobs?limit=100&progress=done"},
			{"numbers", "/jobs/numbers?" + page.Encode()},
		} {
			b.Run(request.name, func(b *testing.B) {
				var count testenv.StatementCount
				for b.Loop() {
					count = statements.During(func() {
						rec := projectRequest(api, scope, scope.OrgPath(request.path))
						require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
					})
				}
				b.ReportMetric(float64(count.RoundTrips), "round-trips/op")
			})
		}
	}
	prefix := fmt.Sprintf("strings=%d/jobs=%d/", stringCount, jobCount)
	progressRequest(b, scope, scope.Pool, "/locale-progress")
	require.True(b, backgroundWork.Wait(b.Context()))
	b.Run(prefix+"stored counts", run)

	_, err = scope.Pool.Exec(b.Context(), `
		insert into translation_progress_marks (project_id, branch_name, file_id)
		select project_id, branch_name, id from repository_source_files where project_id = $1`, scope.ProjectID)
	require.NoError(b, err)
	b.Run(prefix+"changed files", run)
}

// seedLargeProjectJobs adds jobs to the project of seedLargeProject, the newest first in its files,
// and open comments spread over its strings. The oldest job is on one string that is approved.
func seedLargeProjectJobs(tb testing.TB, scope *testenv.Scope, jobCount, commentCount int) {
	tb.Helper()
	exec := func(sql string, args ...any) {
		tb.Helper()
		_, err := scope.Pool.Exec(tb.Context(), sql, args...)
		require.NoError(tb, err)
	}
	const jobID = `'job_' || $1::text || '_' || n`
	exec(`
		insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider,
			storage_key, storage_url, filename, content_type, byte_size, sha256)
		select 'file_' || id, $1, $2, 'source', 'repository_file', 'test', id, id, source_path, 'application/json', 10, 'deadbeef'
		from repository_source_files where project_id = $2`, scope.OrganizationID, scope.ProjectID)
	exec(`
		insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
		select id, $1, $2, source_path, 'file_' || id from repository_source_files where project_id = $2`,
		scope.OrganizationID, scope.ProjectID)
	exec(`
		with version as (
			select v.id, v.stored_file_id, row_number() over (order by v.source_path) - 1 as place, count(*) over () as files
			from repository_source_file_versions v where v.project_id = $2
		), job as (
			insert into jobs (id, organization_id, project_id, kind, status, input_payload, updated_at)
			select `+jobID+`, $1::uuid, $2, 'translation', 'running',
				jsonb_strip_nulls(jsonb_build_object('targetLocales', '["fr","de"]'::jsonb, 'sourceFileId', version.stored_file_id)),
				now() - n * interval '1 minute'
			from generate_series(1, $3::int) n
			left join version on n % 10 <> 0 and version.place = n % version.files
		)
		insert into translation_job_details (job_id, type, source_file_version_id)
		select `+jobID+`, (case when n % 10 = 0 then 'keys' else 'file' end)::translation_job_type, version.id
		from generate_series(1, $3::int) n
		left join version on n % 10 <> 0 and version.place = n % version.files`,
		scope.OrganizationID, scope.ProjectID, jobCount)
	exec(`
		insert into translation_job_keys (job_id, translation_key_id)
		select `+jobID+`, k.id
		from generate_series(10, $3::int, 10) n
		join project_translation_keys k on k.project_id = $2
			and k.position >= n * 20 and k.position < n * 20 + case when n = $3::int then 1 else 200 end`,
		scope.OrganizationID, scope.ProjectID, jobCount)
	exec(`
		insert into project_translation_comments (organization_id, project_id, translation_key_id, target_locale, text)
		select $1, $2, id, 'fr', 'Formal or not?' from project_translation_keys
		where project_id = $2 and position % (select greatest(1, count(*) / $3::int) from project_translation_keys where project_id = $2) = 0`,
		scope.OrganizationID, scope.ProjectID, commentCount)
	for _, table := range []string{"jobs", "translation_job_details", "translation_job_keys", "repository_source_file_versions", "project_translation_comments"} {
		exec("analyze " + table)
	}
}
