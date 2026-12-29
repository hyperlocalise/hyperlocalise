package projectmemory

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// storedDraft is what one unit of the memory holds.
type storedDraft struct {
	SourceText, TargetText, Provenance, ReviewStatus, ExternalKey, JobID string
	Version                                                              int
	UpdatedAt                                                            time.Time
}

func loadDraft(t *testing.T, scope *testenv.Scope, memoryID, segmentKey string) storedDraft {
	t.Helper()
	var d storedDraft
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		select source_text, target_text, provenance, review_status, external_key, metadata->>'jobId', version, updated_at
		from memory_entries where memory_id = $1 and metadata->>'segmentKey' = $2`, memoryID, segmentKey).
		Scan(&d.SourceText, &d.TargetText, &d.Provenance, &d.ReviewStatus, &d.ExternalKey, &d.JobID, &d.Version, &d.UpdatedAt))
	return d
}

func draftOf(jobID, key, source, target string) Entry {
	return Entry{
		TargetLocale: "fr-FR", SourceText: source, TargetText: target, SegmentKey: key,
		ExternalKey: jobID + ":fr-FR:" + key, Metadata: map[string]any{"jobId": jobID},
	}
}

func TestUpsertPendingLeavesUnchangedUnitsAlone(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	memoryID := scope.MustMemory(t, uuid.NewString(), "Drafts")
	save := func(entries ...Entry) int {
		t.Helper()
		written, err := UpsertPending(t.Context(), scope.Pool, memoryID, "en-US", ProvenanceFileJob, entries)
		require.NoError(t, err)
		return written
	}
	set := func(key, column, value string) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set `+column+` = $3 where memory_id = $1 and metadata->>'segmentKey' = $2`, memoryID, key, value)
		require.NoError(t, err)
	}
	keys := []string{"same", "target", "source", "rejected", "origin", "approved"}
	first := make([]Entry, len(keys))
	for i, key := range keys {
		first[i] = draftOf("job_1", key, "Save "+key, "Enregistrer "+key)
	}
	require.Equal(t, len(keys), save(first...))
	set("rejected", "review_status", "rejected")
	set("origin", "provenance", "manual")
	set("approved", "review_status", "approved")
	before := map[string]storedDraft{}
	for _, key := range keys {
		before[key] = loadDraft(t, scope, memoryID, key)
	}

	written := save(
		draftOf("job_2", "same", "Save same", "Enregistrer same"),
		draftOf("job_2", "target", "Save target", "Sauvegarder target"),
		// Only the spacing differs, so it is still the same unit.
		draftOf("job_2", "source", "Save  source", "Enregistrer source"),
		draftOf("job_2", "rejected", "Save rejected", "Enregistrer rejected"),
		draftOf("job_2", "origin", "Save origin", "Enregistrer origin"),
		draftOf("job_2", "approved", "Save approved", "Sauvegarder approved"),
		draftOf("job_2", "new", "Save new", "Enregistrer new"),
	)
	require.Equal(t, 5, written, "every unit but the unchanged and the approved one")

	require.Equal(t, before["same"], loadDraft(t, scope, memoryID, "same"))
	require.Equal(t, before["approved"], loadDraft(t, scope, memoryID, "approved"))
	for key, want := range map[string][2]string{
		"target":   {"Save target", "Sauvegarder target"},
		"source":   {"Save  source", "Enregistrer source"},
		"rejected": {"Save rejected", "Enregistrer rejected"},
		"origin":   {"Save origin", "Enregistrer origin"},
	} {
		got := loadDraft(t, scope, memoryID, key)
		require.Equal(t, want, [2]string{got.SourceText, got.TargetText}, key)
		require.Equal(t, ProvenanceFileJob, got.Provenance, key)
		require.Equal(t, "pending", got.ReviewStatus, key)
		require.Equal(t, "job_2:fr-FR:"+key, got.ExternalKey, key)
		require.Equal(t, "job_2", got.JobID, key)
		require.Equal(t, before[key].Version+1, got.Version, key)
		require.True(t, got.UpdatedAt.After(before[key].UpdatedAt), key)
	}
	require.Equal(t, 1, loadDraft(t, scope, memoryID, "new").Version)
}
