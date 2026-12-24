package querylog

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

type recorder struct {
	sql  []string
	args [][]any
}

func (r *recorder) Exec(_ context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	r.sql = append(r.sql, sql)
	r.args = append(r.args, args)
	return pgconn.CommandTag{}, nil
}

func TestChangedLogsEachRow(t *testing.T) {
	var tx recorder
	project := Project{OrganizationID: "org", ID: "project", UserID: "user"}

	require.NoError(t, project.Changed(t.Context(), &tx, Query, "a", "b"))
	require.NoError(t, project.Deleted(t.Context(), &tx, Reply, "c"))

	require.Equal(t, []any{"org", "project", Query, false, "user", []string{"a", "b"}}, tx.args[0])
	require.Equal(t, []any{"org", "project", Reply, true, "user", []string{"c"}}, tx.args[1])
}

func TestChangedWritesNothingWithoutRows(t *testing.T) {
	var tx recorder
	require.NoError(t, Project{}.Changed(t.Context(), &tx, Query))
	require.Empty(t, tx.sql)
}

func TestManyChangesBecomeOneReset(t *testing.T) {
	var tx recorder
	ids := make([]string, resetThreshold+1)

	require.NoError(t, Project{OrganizationID: "org", ID: "project"}.Changed(t.Context(), &tx, Query, ids...))

	require.Len(t, tx.sql, 1)
	require.Contains(t, tx.sql[0], "'reset', 'queries'")
	require.Equal(t, []any{"org", "project", ""}, tx.args[0])
}
