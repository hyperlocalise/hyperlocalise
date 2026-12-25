package languagelog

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

func TestChangesCarryTheTopicOfWhatTheyBelongTo(t *testing.T) {
	var tx recorder
	log := Log{OrganizationID: "org", UserID: "user"}

	require.NoError(t, log.Concepts(t.Context(), &tx, "g", "a", "b"))
	require.NoError(t, log.Dictionary(t.Context(), &tx, "d"))

	require.Equal(t, []any{"org", "glossary:g", Concept, "user", []string{"a", "b"}}, tx.args[0])
	require.Equal(t, []any{"org", "dictionary:d", Words, "user", []string{"d"}}, tx.args[1])
}

func TestNoConceptsWriteNothing(t *testing.T) {
	var tx recorder
	require.NoError(t, Log{}.Concepts(t.Context(), &tx, "g"))
	require.Empty(t, tx.sql)
}

func TestManyConceptsBecomeOneReset(t *testing.T) {
	var tx recorder
	require.NoError(t, Log{OrganizationID: "org"}.Concepts(t.Context(), &tx, "g", make([]string, resetThreshold+1)...))
	require.Len(t, tx.sql, 1)
	require.Contains(t, tx.sql[0], "'reset', 'language'")
	require.Equal(t, []any{"org", "", "glossary:g", ""}, tx.args[0])
}

func TestProjectsAreLoggedOnceEach(t *testing.T) {
	var tx recorder
	require.NoError(t, Log{OrganizationID: "org"}.Projects(t.Context(), &tx, "b", "a", "b"))
	require.Equal(t, [][]any{{"org", "a", "", ""}, {"org", "b", "", ""}}, tx.args)
}
