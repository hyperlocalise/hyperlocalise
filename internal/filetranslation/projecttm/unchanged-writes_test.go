package projecttm

import (
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// storedTranslation is what one string of the project holds in French.
type storedTranslation struct {
	Text, Status, Provenance, Origin string
	JobID                            *string
	Version                          int
	UpdatedAt                        time.Time
}

func TestPersistLeavesUnchangedTranslationsAlone(t *testing.T) {
	pool := integrationPool(t)
	keys := []string{"same", "memory", "text", "origin", "typed", "orphan", "approved"}
	sources := map[string]string{"new": "New"}
	for _, key := range keys {
		sources[key] = "Save " + key
	}
	s := seedProject(t, pool, sources)
	addJob := func(jobID, createdAt string) {
		t.Helper()
		mustExec(t, pool, `insert into jobs (id, organization_id, kind, input_payload, status, created_at) values ($1, $2::uuid, 'translation', '{}', 'running', now() + $3::interval)`, jobID, s.orgID, createdAt)
		t.Cleanup(func() { mustExec(t, pool, `delete from jobs where id = $1`, jobID) })
	}
	first, second := s.jobID+"_1", s.jobID+"_2"
	addJob(first, "0")
	// The second job starts after everything below was saved.
	addJob(second, "1 hour")
	save := func(jobID string, targets []KeyText, memory ...string) PersistResult {
		t.Helper()
		result, err := PersistProjectTranslations(t.Context(), pool, PersistInput{
			OrganizationID: s.orgID, ProjectID: s.projectID, JobID: jobID, SourcePath: sourcePath,
			TargetLocale: "fr-FR", Targets: targets, MemoryKeys: memory,
		})
		require.NoError(t, err)
		return result
	}
	set := func(key, assignment string) {
		t.Helper()
		mustExec(t, pool, `with tagged as (select set_config('sync.actor_kind', 'system', true))
			update project_translations set `+assignment+` from tagged where translation_key_id = $1`, s.keyIDs[key])
	}
	load := func() map[string]storedTranslation {
		t.Helper()
		stored := map[string]storedTranslation{}
		for key, id := range s.keyIDs {
			rows, err := pool.Query(t.Context(), `
				select text, status::text, provenance::text, origin::text, source_job_id, version, updated_at
				from project_translations where translation_key_id = $1`, id)
			require.NoError(t, err)
			found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[storedTranslation])
			require.NoError(t, err)
			if len(found) > 0 {
				stored[key] = found[0]
			}
		}
		return stored
	}
	logged := func() (rows int) {
		t.Helper()
		require.NoError(t, pool.QueryRow(t.Context(), `select count(*) from sync_changes where project_id = $1`, s.projectID).Scan(&rows))
		return rows
	}

	targets := make([]KeyText, len(keys))
	for i, key := range keys {
		targets[i] = KeyText{Key: key, Text: "Enregistrer " + key}
	}
	require.Equal(t, len(keys), save(first, targets, "memory").SavedCount)
	set("typed", "provenance = 'manual'")
	set("orphan", "source_job_id = null")
	set("approved", "status = 'approved'")
	before, loggedBefore := load(), logged()

	targets[2].Text = "Sauvegarder text"
	targets = append(targets, KeyText{Key: "new", Text: "Nouveau"})
	result := save(second, targets, "memory", "origin")
	after := load()

	for _, key := range []string{"same", "memory", "approved"} {
		require.Equal(t, before[key], after[key], key)
	}
	written := []string{"text", "origin", "typed", "orphan", "new"}
	for _, key := range written {
		require.Equal(t, second, *after[key].JobID, key)
		require.Equal(t, "translation_job", after[key].Provenance, key)
	}
	require.Equal(t, "Sauvegarder text", after["text"].Text)
	require.Equal(t, "memory", after["origin"].Origin)
	require.Equal(t, loggedBefore+len(written), logged(), "only written strings reach the editor's change log")
	require.Equal(t, 2, result.SavedCount, "a new text and a new string")
	require.Equal(t, len(keys)+1, result.MatchedKeyCount)
	require.Equal(t, []string{"approved"}, result.UnsavedKeys, "Reports still count the strings that were left alone")

	// A second delivery of the job writes nothing, and still counts every string.
	again := save(second, targets, "memory", "origin")
	require.Equal(t, after, load())
	require.Equal(t, []string{"approved"}, again.UnsavedKeys)
}
