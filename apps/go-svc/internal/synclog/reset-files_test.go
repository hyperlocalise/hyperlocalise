package synclog

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// addFile adds a source file with keys, each translated into every locale.
func (f fixture) addFile(t *testing.T, path string, keys int) string {
	t.Helper()
	var id string
	require.NoError(t, f.Pool.QueryRow(t.Context(), `INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, $3, 'main') RETURNING id::text`, f.OrganizationID, f.ProjectID, path).Scan(&id))
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
		SELECT $1, $2, $3, $4 || n, 'Source', 'source' FROM generate_series(1, $5::int) n`, f.OrganizationID, f.ProjectID, id, path, keys)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
		SELECT k.organization_id, k.project_id, k.id, l, 'seed', 'approved', 'manual', 'human'
		FROM project_translation_keys k, unnest($2::text[]) l WHERE k.repository_source_file_id = $1`, id, locales)
	return id
}

// covered is what the project's newest reset marker names. Nil means any.
func (f fixture) covered(t *testing.T) (files, languages []string) {
	t.Helper()
	require.NoError(t, f.Pool.QueryRow(t.Context(), `SELECT reset_file_ids::text[], reset_locales FROM sync_changes
		WHERE project_id = $1 AND entity_kind = 'reset' ORDER BY seq DESC LIMIT 1`, f.ProjectID).Scan(&files, &languages))
	return files, languages
}

// A bulk write names the files and languages it changed, so that other editors keep what they have.
func TestResetMarkerNamesWhatChanged(t *testing.T) {
	const keysOf = `UPDATE project_translation_keys SET context = 'new' WHERE repository_source_file_id = $1`
	const frenchOf = `UPDATE project_translations t SET text = 'new' FROM project_translation_keys k
		WHERE k.id = t.translation_key_id AND k.repository_source_file_id = $1 AND t.target_locale = 'fr'`
	const lockSQL = `INSERT INTO project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
		VALUES ($1, $2, 'fr', $3, $4)`
	type write struct {
		sql  string
		args []any
	}
	for _, test := range []struct {
		name      string
		threshold string
		writes    func(f fixture, second string) []write
		files     func(f fixture, second string) []string
		languages []string
	}{
		{
			name: "source strings change every language of their file", threshold: "5",
			writes: func(f fixture, _ string) []write { return []write{{keysOf, []any{f.fileID}}} },
			files:  func(f fixture, _ string) []string { return []string{f.fileID} },
		},
		{
			name: "translations change one language", threshold: "5",
			writes:    func(f fixture, _ string) []write { return []write{{frenchOf, []any{f.fileID}}} },
			files:     func(f fixture, _ string) []string { return []string{f.fileID} },
			languages: []string{"fr"},
		},
		{
			// The first statement logs rows, which the marker then replaces.
			name: "rows from before the threshold", threshold: "15",
			writes: func(f fixture, second string) []write {
				return []write{{frenchOf, []any{f.fileID}}, {frenchOf, []any{second}}}
			},
			files:     func(f fixture, second string) []string { return []string{f.fileID, second} },
			languages: []string{"fr"},
		},
		{
			name: "rows from after the marker", threshold: "5",
			writes: func(f fixture, second string) []write {
				return []write{{frenchOf, []any{f.fileID}}, {keysOf, []any{second}}}
			},
			files: func(f fixture, second string) []string { return []string{f.fileID, second} },
		},
		{
			name: "strings that move to another file", threshold: "5",
			writes: func(f fixture, second string) []write {
				return []write{{`UPDATE project_translation_keys SET repository_source_file_id = $2 WHERE repository_source_file_id = $1`, []any{f.fileID, second}}}
			},
			files: func(f fixture, second string) []string { return []string{f.fileID, second} },
		},
		{
			// Their translations go with them, and find no key any more.
			name: "deleted strings", threshold: "5",
			writes: func(f fixture, _ string) []write {
				return []write{{`DELETE FROM project_translation_keys WHERE repository_source_file_id = $1`, []any{f.fileID}}}
			},
			files: func(f fixture, _ string) []string { return []string{f.fileID} },
		},
		{
			name: "segment locks have no file", threshold: "0",
			writes: func(f fixture, _ string) []write {
				return []write{{keysOf, []any{f.fileID}}, {lockSQL, []any{f.OrganizationID, f.ProjectID, f.keyIDs[0], f.UserID}}}
			},
			files: func(fixture, string) []string { return nil },
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			f := newFixture(t, 10)
			second := f.addFile(t, "second.json", 10)
			f.addFile(t, "untouched.json", 10)
			inTx(t, f, test.threshold, func(ctx context.Context, tx pgx.Tx) error {
				for _, write := range test.writes(f, second) {
					if _, err := tx.Exec(ctx, write.sql, write.args...); err != nil {
						return err
					}
				}
				return nil
			})
			files, languages := f.covered(t)
			require.ElementsMatch(t, test.files(f, second), files)
			require.Equal(t, test.languages, languages)
		})
	}
}

// A marker stays small: a write to very many files covers all of them.
func TestResetMarkerOfManyFilesCoversAll(t *testing.T) {
	f := newFixture(t, 0)
	inTx(t, f, "5", func(ctx context.Context, tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `WITH files AS (
				INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
				SELECT $1, $2, 'many/' || n, 'main' FROM generate_series(1, 201) n RETURNING id
			)
			INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
			SELECT $1, $2, id, 'key', 'Source', 'source' FROM files`, f.OrganizationID, f.ProjectID)
		return err
	})
	files, _ := f.covered(t)
	require.Nil(t, files)
}
