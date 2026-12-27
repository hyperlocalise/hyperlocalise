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
