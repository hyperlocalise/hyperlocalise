package main

import (
	"context"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseOverviewMetrics times the dashboard metrics for a workspace of 30 projects with 10,000
// translations each, 9 in 10 of them updated in the last week as in production. A second workspace
// holds half as many, so the table is not all one workspace. The time is spent in PostgreSQL, so it
// needs a migrated database named by DATABASE_URL and is skipped without one.
func BenchmarkDatabaseOverviewMetrics(b *testing.B) {
	const (
		projects          = 30
		otherProjects     = 15
		stringsPerProject = 1_000
		locales           = 10
	)
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		b.Skip("set DATABASE_URL to run go-svc database benchmarks")
	}
	ctx := b.Context()
	pool, err := pgxpool.New(ctx, url)
	require.NoError(b, err)
	b.Cleanup(pool.Close)
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(b, err)
	}

	seed := func(projects int) overviewActor {
		b.Helper()
		suffix := uuid.NewString()
		actor := overviewActor{userID: uuid.NewString(), organizationID: uuid.NewString(), role: "admin"}
		b.Cleanup(func() {
			cleanup := context.Background()
			_, _ = pool.Exec(cleanup, `delete from organizations where id = $1`, actor.organizationID)
			_, _ = pool.Exec(cleanup, `delete from users where id = $1`, actor.userID)
		})
		exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
			actor.userID, "user_"+suffix, suffix+"@example.com")
		exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status)
			values ($1, $2, $3, $4, 'active')`,
			actor.organizationID, "org_"+suffix, "Acme "+suffix, "org-"+suffix[:8])
		exec(`insert into projects (id, organization_id, created_by_user_id, name, identifier, source)
			select 'project_' || $3::text || '_' || n, $1, $2, 'Project ' || n, 'P' || n, 'native'
			from generate_series(1, $4::int) n`,
			actor.organizationID, actor.userID, suffix, projects)
		exec(`insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
			select $1, p.id, 'key.' || n, 'Source text ' || n, 'source text ' || n
			from projects p, generate_series(1, $2::int) n
			where p.organization_id = $1`,
			actor.organizationID, stringsPerProject)
		// Half an hour short of six days, so every recent translation lands in the chart.
		exec(`insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, updated_at)
			select $1, k.project_id, k.id,
				(array['de-DE','es-ES','fr-FR','it-IT','ja-JP','ko-KR','nl-NL','pl-PL','pt-BR','vi-VN'])[n],
				'Translated text ' || md5(k.id::text || n),
				case when random() < 0.9
					then now() - random() * interval '143 hours 30 minutes'
					else now() - interval '30 days' - random() * interval '300 days' end
			from project_translation_keys k, generate_series(1, $2::int) n
			where k.organization_id = $1`,
			actor.organizationID, locales)
		return actor
	}
	seed(otherProjects)
	actor := seed(projects)
	// As autovacuum leaves tables that have settled.
	exec(`vacuum (analyze) projects, project_translations`)

	var recent int
	require.NoError(b, pool.QueryRow(ctx, `
		select count(*) from project_translations where organization_id = $1 and updated_at >= $2`,
		actor.organizationID, overviewSince(time.Now())).Scan(&recent))

	api := &overviewAPI{pool: pool}
	request := httptest.NewRequest("GET", "/", nil).WithContext(ctx)
	var response any
	b.ReportAllocs()
	for b.Loop() {
		if response, _, err = api.metricsHandler(request, actor); err != nil {
			b.Fatal(err)
		}
	}
	b.StopTimer()
	translations := response.(map[string]any)["metrics"].(map[string]any)["translations"].(overviewMetricSeries)
	require.Equal(b, recent, translations.Count)
}
