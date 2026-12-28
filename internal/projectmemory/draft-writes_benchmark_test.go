package projectmemory

import (
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// Each operation is a later job saving 2,000 finished strings of a file whose 20,000 strings are
// already drafts in the memory. A repeated job finds nearly all of them unchanged.
func BenchmarkDatabaseMemorySaveDrafts(b *testing.B) {
	const (
		stored = 20_000
		saved  = 2_000
	)
	for _, changedPercent := range []int{0, 3, 100} {
		b.Run(fmt.Sprintf("changed=%d%%", changedPercent), func(b *testing.B) {
			scope := testenv.Seed(b, testenv.Options{Role: "admin"})
			memoryID := scope.MustMemory(b, uuid.NewString(), "Benchmark")
			_, err := UpsertPending(b.Context(), scope.Pool, memoryID, "en-US", ProvenanceFileJob, draftEntries("job_0", stored, 0))
			require.NoError(b, err)
			_, err = scope.Pool.Exec(b.Context(), `vacuum analyze memory_entries`)
			require.NoError(b, err)
			for job := 1; b.Loop(); job++ {
				entries := draftEntries(fmt.Sprintf("job_%d", job), saved, saved*changedPercent/100)
				_, err := UpsertPending(b.Context(), scope.Pool, memoryID, "en-US", ProvenanceFileJob, entries)
				require.NoError(b, err)
			}
			b.ReportMetric(float64(b.Elapsed().Milliseconds())/float64(b.N*saved/PendingWriteBatchSize), "ms/batch")
		})
	}
}

// draftEntries are a job's finished strings. The translations of the first changed ones name the
// job, so each job changes them.
func draftEntries(jobID string, count, changed int) []Entry {
	entries := make([]Entry, count)
	for i := range entries {
		key := fmt.Sprintf("checkout.step.%d", i)
		target := fmt.Sprintf("Enregistrez les modifications du projet %d avant de continuer", i)
		if i < changed {
			target += " " + jobID
		}
		entries[i] = Entry{
			TargetLocale: "fr-FR",
			SourceText:   fmt.Sprintf("Save the changes to project %d before you continue", i),
			TargetText:   target,
			ExternalKey:  jobID + ":fr-FR:" + key,
			SegmentKey:   key,
			Metadata: map[string]any{
				"projectId": "proj_benchmark", "sourcePath": "locales/en/app.json", "sourceFileHash": jobID, "jobId": jobID,
			},
		}
	}
	return entries
}
