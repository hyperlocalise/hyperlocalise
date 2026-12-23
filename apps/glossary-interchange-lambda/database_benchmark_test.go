package main

import (
	"fmt"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// "make bench-database" runs this. A row is one term, and every concept has two. A repeated
// import finds every concept in the glossary already.
func BenchmarkDatabaseGlossaryImport(b *testing.B) {
	testenv.QuietLogs(b)
	for _, rows := range []int{1_000, 10_000} {
		var csv strings.Builder
		csv.WriteString("conceptId,locale,term,primaryTerm,description\n")
		for i := range rows / 2 {
			fmt.Fprintf(&csv, "c%[1]d,en-US,Product %[1]d,Product %[1]d,Item %[1]d of the shop\nc%[1]d,fr-FR,Produit %[1]d,Product %[1]d,\n", i)
		}
		body := []byte(csv.String())
		for _, repeated := range []bool{false, true} {
			b.Run(fmt.Sprintf("rows=%d/repeated=%t", rows, repeated), func(b *testing.B) {
				f := newGlossaryFixture(b)
				f.pool, _ = testenv.PoolWithConnections(b, 2)
				if repeated {
					require.NoError(b, f.process(b, f.importRun(b, "csv", "merge", body, `{}`), "import"))
				}
				for b.Loop() {
					b.StopTimer()
					if !repeated {
						f.exec(b, `delete from glossary_concepts where glossary_id = $1`, f.glossaryID)
					}
					runID := f.importRun(b, "csv", "merge", body, `{}`)
					b.StartTimer()

					require.NoError(b, f.process(b, runID, "import"))

					b.StopTimer()
					require.Equal(b, "completed", f.state(b, runID).Status)
					require.Equal(b, rows/2, f.conceptCount(b))
					b.StartTimer()
				}
			})
		}
	}
}
