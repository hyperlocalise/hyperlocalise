package synclog

import (
	"context"
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// change is one row of sync_changes.
type change struct {
	Seq       int64
	Txid      uint64
	ProjectID *string
	Branch    *string
	Kind      string
	EntityID  *string
	KeyID     *string
	Locale    *string
	Version   *int64
	Deleted   bool
	Operation *string
}

func (c change) String() string {
	str := func(s *string) string {
		if s == nil {
			return "-"
		}
		return *s
	}
	version := "-"
	if c.Version != nil {
		version = fmt.Sprint(*c.Version)
	}
	return fmt.Sprintf("%s %s v%s branch=%s deleted=%t", c.Kind, str(c.EntityID), version, str(c.Branch), c.Deleted)
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

const changeColumns = `c.seq, c.txid::text::bigint, c.project_id, c.branch_name, c.entity_kind, c.entity_id::text,
	c.translation_key_id::text, c.target_locale, c.version, c.deleted, c.operation_id`

func scanChanges(rows pgx.Rows, extra ...any) ([]change, error) {
	defer rows.Close()
	var out []change
	for rows.Next() {
		var seq *int64
		var txid *uint64
		var kind *string
		var deleted *bool
		var c change
		dest := append(extra, &seq, &txid, &c.ProjectID, &c.Branch, &kind, &c.EntityID, &c.KeyID, &c.Locale, &c.Version, &deleted, &c.Operation)
		if err := rows.Scan(dest...); err != nil {
			return nil, err
		}
		if seq == nil {
			continue // the left join of an empty poll
		}
		c.Seq, c.Txid, c.Kind, c.Deleted = *seq, *txid, *kind, *deleted
		out = append(out, c)
	}
	return out, rows.Err()
}

// reader reads one project's changes, and its organization's reset markers, with a snapshot
// cursor: each poll returns the changes of every transaction that committed since the last one.
type reader struct {
	organizationID string
	projectID      string
	cursor         string
}

// newReader starts after everything committed so far.
func newReader(t *testing.T, db querier, organizationID, projectID string) *reader {
	t.Helper()
	r := &reader{organizationID: organizationID, projectID: projectID}
	require.NoError(t, db.QueryRow(t.Context(), `SELECT pg_current_snapshot()::text`).Scan(&r.cursor))
	return r
}

// poll must run as one statement or in a REPEATABLE READ transaction.
func (r *reader) poll(ctx context.Context, db querier) ([]change, error) {
	rows, err := db.Query(ctx, `WITH cur AS (SELECT pg_current_snapshot() AS s)
		SELECT cur.s::text, `+changeColumns+`
		FROM cur LEFT JOIN sync_changes c ON (c.project_id = $1 OR (c.project_id IS NULL AND c.organization_id = $2::uuid))
			AND c.txid >= pg_snapshot_xmin($3::pg_snapshot)
			AND pg_visible_in_snapshot(c.txid, cur.s)
			AND NOT pg_visible_in_snapshot(c.txid, $3::pg_snapshot)
		ORDER BY c.seq`, r.projectID, r.organizationID, r.cursor)
	if err != nil {
		return nil, err
	}
	var next string
	changes, err := scanChanges(rows, &next)
	if err == nil && next != "" {
		r.cursor = next
	}
	return changes, err
}

func (r *reader) mustPoll(t *testing.T, db querier) []change {
	t.Helper()
	changes, err := r.poll(t.Context(), db)
	require.NoError(t, err)
	return changes
}

// fixture is an organization with a native project, one source file on main and keys in it.
type fixture struct {
	*testenv.Scope
	fileID string
	keyIDs []string
}

var locales = []string{"fr", "de"}

func newFixture(t *testing.T, keys int) fixture {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	f := fixture{Scope: scope}
	ctx := t.Context()
	require.NoError(t, f.Pool.QueryRow(ctx, `INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, 'en.json', 'main') RETURNING id::text`, f.OrganizationID, f.ProjectID).Scan(&f.fileID))
	if keys > 0 {
		rows, err := f.Pool.Query(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
			SELECT $1, $2, $3, 'key_' || n, 'Source ' || n, 'source ' || n FROM generate_series(1, $4::int) n
			ORDER BY n RETURNING id::text`, f.OrganizationID, f.ProjectID, f.fileID, keys)
		require.NoError(t, err)
		f.keyIDs, err = pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
			SELECT k.organization_id, k.project_id, k.id, l, 'seed', 'approved', 'manual', 'human'
			FROM project_translation_keys k, unnest($2::text[]) l WHERE k.project_id = $1`, f.ProjectID, locales)
	}
	return f
}

func (f fixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.Pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (f fixture) reader(t *testing.T) *reader {
	t.Helper()
	return newReader(t, f.Pool, f.OrganizationID, f.ProjectID)
}

func (f fixture) translationID(t *testing.T, keyID, locale string) string {
	t.Helper()
	var id string
	require.NoError(t, f.Pool.QueryRow(t.Context(), `SELECT id::text FROM project_translations
		WHERE translation_key_id = $1 AND target_locale = $2`, keyID, locale).Scan(&id))
	return id
}

// summary renders changes as "kind entity vN branch=b deleted=d" lines for compact asserts.
func summary(changes []change) []string {
	out := make([]string, len(changes))
	for i, c := range changes {
		out[i] = c.String()
	}
	return out
}

func kinds(changes []change) map[string]int {
	out := map[string]int{}
	for _, c := range changes {
		key := c.Kind
		if c.Deleted {
			key += " deleted"
		}
		out[key]++
	}
	return out
}

func ptr[T any](v T) *T { return &v }
