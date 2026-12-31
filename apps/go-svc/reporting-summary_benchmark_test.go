package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseReportingSummaryStrings times the first step of the Reports refresh, which copies
// every analysis of the changed strings to a temporary table. The web app runs it, so the SQL here is
// a copy of analysesOfTakenStrings in apps/hyperlocalise-web/src/lib/reporting/summary.ts: change both.
//
// The project has 2.4 million analyses: 290 for each of 8,000 strings and 12 for each of 8,000 others.
// "lookup" is the query in use. "join" is the plain join it replaced, with the plan PostgreSQL picks
// here, and "merge-join" is that join with the plan production picked. The time is spent in
// PostgreSQL, so it needs a migrated database named by DATABASE_URL and is skipped without one.
func BenchmarkDatabaseReportingSummaryStrings(b *testing.B) {
	const (
		stringsPerKind = 8_000
		manyAnalyses   = 290
		fewAnalyses    = 12
		columns        = `a.id, a.job_id, t.segment_no, a.source_revision, a.source_locale, a.target_locale,
			a.step, a.bucket, a.billable, a.is_current, a.words, a.characters, a.characters_with_spaces,
			a.created_at`
		join = `select ` + columns + `
			from reporting_summary_taken t join reporting_analyses a on a.segment_id = t.segment_id
			where a.organization_id = $1 and a.project_id = $2`
		lookup = `select ` + columns + `
			from reporting_summary_taken t
			cross join lateral (
				select * from reporting_analyses
				where organization_id = $1 and project_id = $2 and segment_id = t.segment_id
				offset 0
			) a`
	)
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		b.Skip("set DATABASE_URL to run go-svc database benchmarks")
	}
	ctx := b.Context()
	// One connection, as the temporary tables and settings belong to it.
	conn, err := pgx.Connect(ctx, url)
	require.NoError(b, err)
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := conn.Exec(ctx, sql, args...)
		require.NoError(b, err)
	}

	suffix := uuid.NewString()
	userID, organizationID, projectID := uuid.NewString(), uuid.NewString(), "project_"+suffix
	b.Cleanup(func() {
		cleanup := context.Background()
		_, _ = conn.Exec(cleanup, `delete from reporting_analyses where organization_id = $1`, organizationID)
		_, _ = conn.Exec(cleanup, `delete from organizations where id = $1`, organizationID)
		_, _ = conn.Exec(cleanup, `delete from users where id = $1`, userID)
		_ = conn.Close(cleanup)
	})
	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		userID, "user_"+suffix, suffix+"@example.com")
	exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status)
		values ($1, $2, $3, $4, 'active')`,
		organizationID, "org_"+suffix, "Acme "+suffix, "org-"+suffix[:8])
	exec(`insert into projects (id, organization_id, created_by_user_id, name, identifier, source)
		values ($1, $2, $3, 'Docs', 'DOCS', 'native')`, projectID, organizationID, userID)
	// Round by round, as jobs write them, so a string's analyses are spread over the table.
	exec(`insert into reporting_analyses (organization_id, project_id, job_id, segment_id, source_revision,
			source_locale, target_locale, words, characters, characters_with_spaces, bucket)
		select $1, $2, 'job_' || round / 29, md5('string ' || n)::uuid::text,
			encode(sha256(('text ' || n)::bytea), 'hex'), 'en-US', 'locale-' || round % 29, 5, 20, 24, 'new'
		from generate_series(1, $3::int) round, generate_series(1, 2 * $4::int) n
		where n <= $4 or round <= $5`,
		organizationID, projectID, manyAnalyses, stringsPerKind, fewAnalyses)
	// As autovacuum leaves a table that has settled.
	exec(`vacuum (analyze) reporting_analyses`)
	exec(`set work_mem = '32MB'`)

	for _, batch := range []struct{ strings, analyses, first int }{
		{2_000, fewAnalyses, stringsPerKind + 1},
		{5_000, manyAnalyses, 1},
	} {
		b.Run(fmt.Sprintf("strings=%d/analyses=%d", batch.strings, batch.analyses), func(b *testing.B) {
			exec(`create temp table reporting_summary_taken (
				segment_id text primary key, segment_no integer generated always as identity)`)
			defer exec(`drop table reporting_summary_taken`)
			exec(`insert into reporting_summary_taken (segment_id)
				select md5('string ' || n)::uuid::text from generate_series($1::int, $2::int) n`,
				batch.first, batch.first+batch.strings-1)
			exec(`analyze reporting_summary_taken`)
			for _, query := range []struct{ name, sql, avoid string }{
				{"merge-join", join, "enable_hashjoin, enable_nestloop, enable_seqscan"},
				{"join", join, ""},
				{"lookup", lookup, ""},
			} {
				b.Run(query.name, func(b *testing.B) {
					for setting := range strings.SplitSeq(query.avoid, ", ") {
						if setting != "" {
							exec(`set ` + setting + ` = off`)
							defer exec(`reset ` + setting)
						}
					}
					for b.Loop() {
						tag, err := conn.Exec(ctx, `create temp table reporting_summary_analyses as `+query.sql,
							pgx.QueryExecModeExec, organizationID, projectID)
						if err != nil {
							b.Fatal(err)
						}
						b.StopTimer()
						require.Equal(b, int64(batch.strings*batch.analyses), tag.RowsAffected())
						exec(`drop table reporting_summary_analyses`)
						b.StartTimer()
					}
				})
			}
		})
	}
}

// BenchmarkDatabaseReportingStatusCheck times the check that every Reports refresh starts with: it
// finds the tasks whose summary rows do not match whether they are open, and marks their strings.
// The web app runs it, so the SQL here is a copy of markMismatchedTasksStrings in
// apps/hyperlocalise-web/src/lib/reporting/summary.ts: change both.
//
// The project has 2 million analyses, of 2,000 tasks with 100 strings in 10 languages each. A tenth
// of each task's strings are unfinished, and one task in 100 is open. "none" is the usual run, where
// every task matches. "one-task" is a run after one task ended without a mark. It needs a migrated
// database named by DATABASE_URL and is skipped without one.
func BenchmarkDatabaseReportingStatusCheck(b *testing.B) {
	const (
		tasks          = 2_000
		stringsPerTask = 100
		languages      = 10
		find           = `
			select distinct d.organization_id, d.project_id, d.job_id
			from reporting_daily_by_task d
			left join jobs j on j.id = d.job_id
			where d.arrived_strings > d.arrived_done_strings
				and d.job_id is not null
				and case
					when coalesce(j.status in ('queued', 'running', 'waiting_for_review'), false)
						then d.abandoned_strings > 0
					else d.arrived_strings > d.arrived_done_strings + d.abandoned_strings
				end
				and not exists (
					select 1 from reporting_summary_projects p
					where p.project_id = d.project_id and p.rebuilding
				)`
		mark = `
			insert into reporting_summary_strings (organization_id, project_id, segment_id)
			select distinct a.organization_id, a.project_id, a.segment_id
			from unnest($1::uuid[], $2::text[], $3::text[]) as task (organization_id, project_id, job_id)
			join reporting_analyses a on a.organization_id = task.organization_id
				and a.job_id = task.job_id and a.project_id = task.project_id and a.is_current
			where not exists (
				select 1 from reporting_summary_strings m
				where m.organization_id = a.organization_id and m.project_id = a.project_id
					and m.segment_id = a.segment_id
			)`
	)
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		b.Skip("set DATABASE_URL to run go-svc database benchmarks")
	}
	ctx := b.Context()
	conn, err := pgx.Connect(ctx, url)
	require.NoError(b, err)
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := conn.Exec(ctx, sql, args...)
		require.NoError(b, err)
	}

	suffix := uuid.NewString()
	userID, organizationID, projectID := uuid.NewString(), uuid.NewString(), "project_"+suffix
	b.Cleanup(func() {
		cleanup := context.Background()
		_, _ = conn.Exec(cleanup, `delete from reporting_analyses where organization_id = $1`, organizationID)
		_, _ = conn.Exec(cleanup, `delete from organizations where id = $1`, organizationID)
		_, _ = conn.Exec(cleanup, `delete from users where id = $1`, userID)
		_ = conn.Close(cleanup)
	})
	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		userID, "user_"+suffix, suffix+"@example.com")
	exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status)
		values ($1, $2, $3, $4, 'active')`,
		organizationID, "org_"+suffix, "Acme "+suffix, "org-"+suffix[:8])
	exec(`insert into projects (id, organization_id, created_by_user_id, name, identifier, source)
		values ($1, $2, $3, 'Docs', 'DOCS', 'native')`, projectID, organizationID, userID)
	exec(`insert into jobs (id, organization_id, project_id, created_by_user_id, kind, status, input_payload)
		select $4 || n, $1, $2, $3::uuid, 'translation',
			(case when n % 100 = 0 then 'waiting_for_review' else 'succeeded' end)::job_status, '{}'
		from generate_series(1, $5::int) n`, organizationID, projectID, userID, "job_"+suffix+"_", tasks)
	// Ten tasks hold each string, as a project's strings go through several tasks.
	exec(`insert into reporting_analyses (organization_id, project_id, job_id, segment_id, source_revision,
			source_locale, target_locale, words, characters, characters_with_spaces, bucket)
		select $1, $2, $3 || task, md5('string ' || (task % ($4::int / 10)) * $5::int + n)::uuid::text,
			encode(sha256(('text ' || n)::bytea), 'hex'), 'en-US', 'locale-' || locale, 5, 20, 24, 'new'
		from generate_series(1, $4::int) task, generate_series(1, $6::int) locale,
			generate_series(1, $5::int) n`,
		organizationID, projectID, "job_"+suffix+"_", tasks, stringsPerTask, languages)
	exec(`insert into reporting_daily_by_task (organization_id, project_id, job_id, source_locale,
			target_locale, step, bucket, payable, day, arrived_strings, arrived_done_strings, abandoned_strings)
		select $1, $2, $3 || task, 'en-US', 'locale-' || locale, 'translation', 'new', false,
			current_date, $5::int, $5::int * 9 / 10, case when task % 100 = 0 then 0 else $5::int / 10 end
		from generate_series(1, $4::int) task, generate_series(1, $6::int) locale`,
		organizationID, projectID, "job_"+suffix+"_", tasks, stringsPerTask, languages)
	exec(`vacuum (analyze) jobs, reporting_analyses, reporting_daily_by_task, reporting_summary_strings`)

	check := func(tx pgx.Tx) (int64, error) {
		// Sent without a prepared statement, as the web app sends its queries.
		rows, err := tx.Query(ctx, find, pgx.QueryExecModeExec)
		if err != nil {
			return 0, err
		}
		var organizations, projects, jobs []string
		var organization, project, job string
		if _, err := pgx.ForEachRow(rows, []any{&organization, &project, &job}, func() error {
			organizations, projects, jobs = append(organizations, organization), append(projects, project), append(jobs, job)
			return nil
		}); err != nil || len(jobs) == 0 {
			return 0, err
		}
		tag, err := tx.Exec(ctx, mark, pgx.QueryExecModeExec, organizations, projects, jobs)
		return tag.RowsAffected(), err
	}
	for _, run := range []struct {
		name, change string
		marks        int64
	}{
		{"none", "", 0},
		{"one-task", `update jobs set status = 'failed' where id = $1`, stringsPerTask},
	} {
		b.Run("mismatched="+run.name, func(b *testing.B) {
			for b.Loop() {
				b.StopTimer()
				// Undone each time, so every operation finds the same mismatch.
				tx, err := conn.Begin(ctx)
				require.NoError(b, err)
				if run.change != "" {
					_, err = tx.Exec(ctx, run.change, "job_"+suffix+"_100")
					require.NoError(b, err)
				}
				b.StartTimer()
				marks, err := check(tx)
				b.StopTimer()
				require.NoError(b, err)
				require.Equal(b, run.marks, marks)
				require.NoError(b, tx.Rollback(ctx))
				b.StartTimer()
			}
		})
	}
}
