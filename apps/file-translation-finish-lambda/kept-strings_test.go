package main

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/stretchr/testify/require"
)

// keepB makes "b" a string that was translated in French before the job, which gave it no segment.
func keepB(t *testing.T, status string) (*finishFixture, string) {
	t.Helper()
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "accepted", "Tschüss"}},
	})
	b := f.projectFile(t, "a", "b")["b"]
	f.change(t, `insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, updated_at)
        values ($1, $2, $3, 'fr-FR', 'Au revoir', $4::project_translation_status, 'manual', now() - interval '1 day')`, f.orgID, f.projectID, b, status)
	return f, b
}

func (f *finishFixture) output(t *testing.T, locale string) string {
	t.Helper()
	files := f.handler.files.(*storedFiles).service
	record, err := files.Load(context.Background(), f.orgID, storedfile.JobOutputID(f.jobID, f.runID, locale))
	require.NoError(t, err)
	content, err := files.ReadAll(context.Background(), record, 0)
	require.NoError(t, err)
	return string(content)
}

func (f *finishFixture) heldCount(t *testing.T, locale string) int {
	t.Helper()
	return f.count(t, `select coalesce((payload->>'heldCount')::int, 0) from job_events where job_id = $1 and type = 'locale_completed' and locale = $2`, f.jobID, locale)
}

func TestFinishWritesTheTranslationsTheJobLeftAlone(t *testing.T) {
	f, b := keepB(t, "needs_review")
	require.False(t, f.message("1"))
	jobStatus, _, _ := f.state(t)
	require.Equal(t, "succeeded", jobStatus)
	require.JSONEq(t, `{"a":"Bonjour","b":"Au revoir"}`, f.output(t, "fr-FR"))
	require.JSONEq(t, `{"a":"Hallo","b":"Tschüss"}`, f.output(t, "de-DE"))
	require.Zero(t, f.heldCount(t, "fr-FR"))
	// The project's translation is still the person's, and the memory gets nothing from it.
	require.Equal(t, 1, f.count(t, `select count(*) from project_translations where translation_key_id = $1 and target_locale = 'fr-FR'
        and provenance = 'manual' and source_job_id is null and updated_at < now() - interval '1 hour'`, b))
	require.Zero(t, f.count(t, `select count(*) from memory_entries e join project_memories m on m.memory_id = e.memory_id
        where m.project_id = $1 and e.target_text = 'Au revoir'`, f.projectID))
}

func TestFinishFollowsWhatPeopleDidToATranslationMeanwhile(t *testing.T) {
	for name, tc := range map[string]struct {
		change string
		want   string
		held   int
	}{
		"edited":           {`update project_translations set text = 'Salut' where translation_key_id = $1 and target_locale = 'fr-FR'`, "Salut", 0},
		"rejected":         {`update project_translations set status = 'rejected' where translation_key_id = $1 and target_locale = 'fr-FR'`, "Goodbye", 1},
		"cleared":          {`delete from project_translations where translation_key_id = $1 and target_locale = 'fr-FR'`, "Goodbye", 1},
		"string removed":   {`delete from project_translation_keys where id = $1`, "Goodbye", 1},
		"hidden, no draft": {`with gone as (delete from project_translations where translation_key_id = $1 and target_locale = 'fr-FR') update project_translation_keys set is_hidden = true where id = $1`, "Goodbye", 0},
	} {
		t.Run(name, func(t *testing.T) {
			f, b := keepB(t, "needs_review")
			f.change(t, tc.change, b)
			require.False(t, f.message("1"))
			jobStatus, _, _ := f.state(t)
			require.Equal(t, "succeeded", jobStatus)
			require.JSONEq(t, `{"a":"Bonjour","b":"`+tc.want+`"}`, f.output(t, "fr-FR"))
			require.Equal(t, tc.held, f.heldCount(t, "fr-FR"))
		})
	}
}

// The only new string is not in the project under its key, but the rest of the file is, so its
// settings are right.
func TestFinishSucceedsWhenOnlyTheNewStringIsNotInTheProject(t *testing.T) {
	f, _ := keepB(t, "approved")
	f.exec(t, `update file_translation_runs set plan = jsonb_set(plan, '{targetLocales}', '["fr-FR"]') where job_id = $1`, f.jobID)
	f.exec(t, `delete from file_translation_segments where job_id = $1 and locale = 'de-DE'`, f.jobID)
	f.change(t, `delete from project_translation_keys where project_id = $1 and key = 'a'`, f.projectID)
	require.False(t, f.message("1"))
	jobStatus, _, _ := f.state(t)
	require.Equal(t, "succeeded", jobStatus)
	require.JSONEq(t, `{"a":"Bonjour","b":"Au revoir"}`, f.output(t, "fr-FR"))
}

func TestFinishOfALanguageWithNothingToTranslate(t *testing.T) {
	f, _ := keepB(t, "approved")
	f.change(t, `insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance)
        select $1, $2, id, 'fr-FR', 'Bonjour', 'approved', 'manual' from project_translation_keys where project_id = $2 and key = 'a'`, f.orgID, f.projectID)
	f.exec(t, `delete from file_translation_segments where job_id = $1 and locale = 'fr-FR'`, f.jobID)
	require.False(t, f.message("1"))
	jobStatus, _, outcome := f.state(t)
	require.Equal(t, "succeeded", jobStatus)
	require.Nil(t, outcome["failedLocales"])
	require.JSONEq(t, `{"a":"Bonjour","b":"Au revoir"}`, f.output(t, "fr-FR"))
}

// The strings that were translated before the job count in the limit of an incomplete file.
func TestFinishCountsKeptStringsInAFailedLanguage(t *testing.T) {
	h := newHarness()
	h.store.run.StringCount = 100
	h.store.progress = map[string]localeProgress{"de-DE": failedStrings(2, "no_answer", 1), "fr-FR": {Total: 100, Settled: 100}}
	require.False(t, deliver(h.handler, finishRecord(finishBody, "1")))
	require.Len(t, h.jobs.completed, 1)
	require.Len(t, h.jobs.completed[0].IncompleteFiles, 1)
	require.Equal(t, 1, h.jobs.completed[0].IncompleteFiles[0].FailedCount)
	require.Equal(t, 100, h.jobs.completed[0].IncompleteFiles[0].TotalCount)
}
