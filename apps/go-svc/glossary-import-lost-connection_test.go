package main

import (
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// An import sent inside a request saves everything or nothing. The person sends it again after an
// error, so half a file must not be there already.
func TestGlossaryImportInARequestAfterALostConnection(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	const batches = 2
	concepts := make([]glossaryImportConcept, batches*glossaryImportBatchSize+10)
	for i := range concepts {
		source := fmt.Sprintf("Term %d", i)
		concepts[i] = glossaryImportConcept{
			ID: fmt.Sprintf("c%d", i), PrimaryTerm: source,
			Terms: []glossaryImportTerm{{Locale: "en-US", Term: source}, {Locale: "fr-FR", Term: "Terme " + source}},
		}
	}
	actor := glossaryActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: "admin"}
	for _, tc := range []struct {
		name      string
		mode      string
		statement string
		nth       int
		lose      func(*pgx.Conn)
		saved     bool
	}{
		{"before the second batch", "merge", "insert into glossary_concepts", 2, testenv.LoseConnection, false},
		{"after a replace removed the old concepts", "replace", "insert into glossary_concepts", 1, testenv.LoseConnection, false},
		{"before the commit", "merge", "commit", 1, testenv.LoseConnection, false},
		// The person sees an error for an import that was saved. Sending it again adds nothing.
		{"after the commit", "merge", "commit", 1, testenv.LoseCommitReply, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			glossary := glossaryRecord{ID: scope.MustGlossary(t, "", "Product terms", "en-US"), SourceLocale: "en-US"}
			run := func(pool *pgxpool.Pool, mode string, concepts []glossaryImportConcept) (map[string]int, error) {
				_, counts, _, _, err := (&glossaryAPI{pool: pool}).applyGlossaryImport(t.Context(), actor, glossary, glossaryImportPayload{}, mode, concepts, nil)
				return counts, err
			}
			total := func() (concepts, terms, runs int) {
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select
					(select count(*) from glossary_concepts where glossary_id = $1),
					(select count(*) from glossary_terms where glossary_id = $1),
					(select count(*) from glossary_import_runs where glossary_id = $1)`, glossary.ID).Scan(&concepts, &terms, &runs))
				return concepts, terms, runs
			}
			old := []glossaryImportConcept{{ID: "old", PrimaryTerm: "Old", Terms: []glossaryImportTerm{{Locale: "en-US", Term: "Old"}}}}
			_, err := run(scope.Pool, "create", old)
			require.NoError(t, err)

			_, err = run(testenv.PoolWithHook(t, tc.statement, tc.nth, tc.lose), tc.mode, concepts)
			require.Error(t, err)
			savedConcepts, savedTerms, runs := total()
			if tc.saved {
				require.Equal(t, []int{1 + len(concepts), 1 + 2*len(concepts), 2}, []int{savedConcepts, savedTerms, runs})
			} else {
				require.Equal(t, []int{1, 1, 1}, []int{savedConcepts, savedTerms, runs})
			}

			counts, err := run(scope.Pool, tc.mode, concepts)
			require.NoError(t, err)
			want := 1 + len(concepts)
			if tc.mode == "replace" {
				want = len(concepts)
			}
			savedConcepts, savedTerms, _ = total()
			require.Equal(t, []int{want, want + len(concepts)}, []int{savedConcepts, savedTerms})
			if tc.saved {
				require.Zero(t, counts["conceptsCreated"])
			} else {
				require.Equal(t, len(concepts), counts["conceptsCreated"])
			}
		})
	}
}
