package main

import (
	"context"
	"encoding/json"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const (
	readinessBenchmarkFiles = 22
	readinessBenchmarkKeys  = 980 // per listed file
	// The project next to the listed one has many small files. Averaged over all files, PostgreSQL
	// then expects about 20 strings in each listed file instead of 980, as it does in production.
	readinessBenchmarkOtherFiles = 2000
	readinessBenchmarkOtherKeys  = 10
)

var readinessBenchmarkLocales = []string{
	"ar-SA", "de-DE", "es-ES", "fr-FR", "id-ID", "it-IT", "ja-JP", "ko-KR", "pl-PL", "pt-BR", "th-TH", "vi-VN", "zh-CN",
}

// BenchmarkDatabaseFileLists times the two file lists on a page of 22 files with 21,560 strings in
// 13 languages. It needs DATABASE_URL, a migrated local database that nothing else is using: the
// setup locks the translation tables. The rows are added in one transaction that is rolled back, so
// nothing stays behind. To compare with another query, run it again with that version of
// project-file-readiness.go.
func BenchmarkDatabaseFileLists(b *testing.B) {
	databaseURL := strings.TrimSpace(os.Getenv(testenv.EnvDatabaseURL))
	if databaseURL == "" {
		b.Skipf("set %s to run this benchmark", testenv.EnvDatabaseURL)
	}
	ctx := b.Context()
	conn, err := pgx.Connect(ctx, databaseURL)
	require.NoError(b, err)
	// Closing the connection rolls the transaction back.
	b.Cleanup(func() { _ = conn.Close(context.Background()) })
	tx, err := conn.Begin(ctx)
	require.NoError(b, err)
	actor, projectID := seedReadinessBenchmark(b, tx)
	api := &projectAPI{pool: tx}

	check := func(b *testing.B, raw json.RawMessage) {
		b.Helper()
		var files []struct {
			LocaleReadiness map[string]string `json:"localeReadiness"`
		}
		require.NoError(b, json.Unmarshal(raw, &files))
		require.Len(b, files, readinessBenchmarkFiles)
		for _, file := range files {
			require.Len(b, file.LocaleReadiness, len(readinessBenchmarkLocales))
			for locale, readiness := range file.LocaleReadiness {
				want := "ready"
				if locale == "vi-VN" {
					want = "needs_review"
				}
				require.Equal(b, want, readiness, locale)
			}
		}
	}

	b.Run("project", func(b *testing.B) {
		query, err := parseProjectFilesQuery(nil)
		require.NoError(b, err)
		var files json.RawMessage
		for b.Loop() {
			files, err = api.files(b.Context(), actor, projectID, query)
			require.NoError(b, err)
		}
		check(b, files)
	})
	b.Run("project without readiness", func(b *testing.B) {
		query, err := parseProjectFilesQuery(url.Values{"readiness": {"false"}})
		require.NoError(b, err)
		var raw json.RawMessage
		for b.Loop() {
			raw, err = api.files(b.Context(), actor, projectID, query)
			require.NoError(b, err)
		}
		var files []map[string]any
		require.NoError(b, json.Unmarshal(raw, &files))
		require.Len(b, files, readinessBenchmarkFiles)
		require.NotContains(b, files[0], "localeReadiness")
	})
	b.Run("workspace", func(b *testing.B) {
		query, err := parseWorkspaceFilesQuery(map[string][]string{"projectId": {projectID}})
		require.NoError(b, err)
		var files json.RawMessage
		for b.Loop() {
			files, err = api.workspaceFiles(b.Context(), actor, query)
			require.NoError(b, err)
		}
		check(b, files)
	})
}

// addFileVersionsSQL gives every file of project $1 an uploaded version. Lists leave out files
// that have none.
const addFileVersionsSQL = `
	with stored as (
		insert into stored_files (
			id, organization_id, project_id, role, source_kind,
			storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
		)
		select f.id::text, f.organization_id, f.project_id, 'source', 'repository_file',
			'test', f.id::text, f.id::text, f.source_path, 'application/json', 2, 'deadbeef'
		from repository_source_files f
		where f.project_id = $1
		returning id
	)
	insert into repository_source_file_versions (
		repository_source_file_id, organization_id, project_id, source_path, stored_file_id
	)
	select f.id, f.organization_id, f.project_id, f.source_path, stored.id
	from repository_source_files f
	join stored on stored.id = f.id::text`

// seedReadinessBenchmark adds a project with the listed files and one with many small files. Every
// string is translated and approved in every language, except that Vietnamese is all drafts.
func seedReadinessBenchmark(b *testing.B, tx pgx.Tx) (projectActor, string) {
	b.Helper()
	actor := projectActor{userID: uuid.NewString(), organizationID: uuid.NewString(), role: "admin"}
	listed, other := "project_"+uuid.NewString(), "project_"+uuid.NewString()
	exec := func(statement string, args ...any) {
		b.Helper()
		_, err := tx.Exec(b.Context(), statement, args...)
		require.NoError(b, err)
	}
	// The change log triggers only slow the setup down. The rollback turns them back on.
	exec(`alter table project_translation_keys disable trigger user`)
	exec(`alter table project_translations disable trigger user`)

	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		actor.userID, "user_"+actor.userID, actor.userID+"@example.com")
	exec(`
		insert into organizations (id, workos_organization_id, name, slug, lifecycle_status)
		values ($1, $2, 'Benchmark', $3, 'active')`,
		actor.organizationID, "org_"+actor.organizationID, "org-"+actor.organizationID)
	exec(`
		insert into projects (id, organization_id, created_by_user_id, name, identifier, source, target_locales)
		select p.id, $1, $2, p.identifier, p.identifier, 'native', to_jsonb($3::text[])
		from (values ($4::text, 'LISTED'), ($5::text, 'OTHER')) p(id, identifier)`,
		actor.organizationID, actor.userID, readinessBenchmarkLocales, listed, other)
	exec(`
		insert into repository_source_files (organization_id, project_id, source_path)
		select $1, p.id, 'file-' || n || '.json'
		from (values ($2::text, $3::int), ($4::text, $5::int)) p(id, files)
		cross join lateral generate_series(1, p.files) n`,
		actor.organizationID, listed, readinessBenchmarkFiles, other, readinessBenchmarkOtherFiles)
	exec(addFileVersionsSQL, listed)
	exec(`
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text
		)
		select f.organization_id, f.project_id, f.id, 'key-' || n, 'Source text ' || n, 'source text ' || n
		from repository_source_files f
		cross join lateral generate_series(1, case when f.project_id = $1 then $2::int else $3::int end) n
		where f.organization_id = $4`,
		listed, readinessBenchmarkKeys, readinessBenchmarkOtherKeys, actor.organizationID)
	exec(`
		insert into project_translations (
			organization_id, project_id, translation_key_id, target_locale, text, status
		)
		select k.organization_id, k.project_id, k.id, locale, 'Translation',
			case when locale = 'vi-VN' then 'draft' else 'approved' end::project_translation_status
		from project_translation_keys k
		cross join unnest($1::text[]) locale
		where k.organization_id = $2`,
		readinessBenchmarkLocales, actor.organizationID)
	for _, table := range []string{
		"projects", "repository_source_files", "stored_files", "repository_source_file_versions",
		"project_translation_keys", "project_translations",
	} {
		exec("analyze " + table)
	}
	return actor, listed
}
