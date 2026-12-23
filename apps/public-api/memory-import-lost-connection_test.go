package main

import (
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// A client sends the import again after an error, so half a file must not be there already.
func TestMemoryImportInARequestAfterALostConnection(t *testing.T) {
	const units = 2010
	var file strings.Builder
	file.WriteString("source_locale,target_locale,source_text,target_text,external_key\n")
	for i := range units {
		fmt.Fprintf(&file, "en,fr,Source %d,Cible,key-%d\n", i, i)
	}
	input := memoryImportInput{Format: "csv", Content: file.String()}
	for _, tc := range []struct {
		name      string
		statement string
		nth       int
		lose      func(*pgx.Conn)
		saved     int
	}{
		{"before the second batch", "insert into memory_entries", 2, testenv.LoseConnection, 0},
		{"before the commit", "commit", 1, testenv.LoseConnection, 0},
		// The client gets an error for an import that was saved. Sending it again adds nothing.
		{"after the commit", "commit", 1, testenv.LoseCommitReply, units},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newDBFixture(t)
			memoryID := uuid.NewString()
			f.exec(t, `insert into memories (id, organization_id, name, source, status) values ($1, $2, 'Product UI', 'native', 'active')`,
				memoryID, f.actor.OrganizationID)
			total := func() (entries, attempts int) {
				require.NoError(t, f.pool.QueryRow(t.Context(), `select
					(select count(*) from memory_entries where memory_id = $1),
					(select count(*) from memory_import_attempts where memory_id = $1)`, memoryID).Scan(&entries, &attempts))
				return entries, attempts
			}
			broken := *f.store
			broken.pool = testenv.PoolWithHook(t, tc.statement, tc.nth, tc.lose)

			_, err := broken.importMemoryEntries(t.Context(), f.actor, memoryID, input)
			require.Error(t, err)
			entries, attempts := total()
			require.Equal(t, tc.saved, entries)
			require.Equal(t, tc.saved > 0, attempts == 1)

			result, err := f.store.importMemoryEntries(t.Context(), f.actor, memoryID, input)
			require.NoError(t, err)
			require.Equal(t, units-tc.saved, result.Created)
			entries, _ = total()
			require.Equal(t, units, entries)
		})
	}
}
