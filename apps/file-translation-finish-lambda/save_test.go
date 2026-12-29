package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// translating puts the job back to where its chunks still translate.
func (f *finishFixture) translating(t *testing.T) {
	t.Helper()
	f.exec(t, `update file_translation_runs set status = 'translating', finish_requested_at = null where job_id = $1`, f.jobID)
}

// settle gives a string its answer, as the chunk Lambda does.
func (f *finishFixture) settle(t *testing.T, locale, key, text string) {
	t.Helper()
	f.exec(t, `update file_translation_segments set status = 'accepted', text = $4, origin = 'model' where job_id = $1 and locale = $2 and key = $3`,
		f.jobID, locale, key, text)
}

func (f *finishFixture) readyToFinish(t *testing.T) {
	t.Helper()
	f.exec(t, `update file_translation_runs set status = 'finishing', finish_requested_at = now() where job_id = $1`, f.jobID)
}

func (f *finishFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err, sql)
}

// saved is what the project holds: "locale key text status" for each translation.
func (f *finishFixture) saved(t *testing.T) []string {
	t.Helper()
	rows, err := f.pool.Query(context.Background(), `
select concat_ws(' ', t.target_locale, k.key, t.text, t.status)
from project_translations t join project_translation_keys k on k.id = t.translation_key_id
where t.project_id = $1 order by 1`, f.projectID)
	require.NoError(t, err)
	saved, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return saved
}

// hookedResults runs before on each save to the project. Its error fails the save.
type hookedResults struct {
	resultStore
	before func(in projecttm.PersistInput) error
}

func (r *hookedResults) PersistProject(ctx context.Context, in projecttm.PersistInput) (projecttm.PersistResult, error) {
	if err := r.before(in); err != nil {
		return projecttm.PersistResult{}, err
	}
	return r.resultStore.PersistProject(ctx, in)
}

var halfTranslated = map[string][][3]string{
	"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "pending", ""}},
	"de-DE": {{"a", "pending", ""}, {"b", "pending", ""}},
}

func TestSavesFinishedStringsWhileTheJobTranslates(t *testing.T) {
	f := seedFinish(t, halfTranslated)
	ids := f.projectFile(t, "a", "b")
	f.analyse(t)
	f.translating(t)

	require.False(t, f.message("1"))
	require.Equal(t, []string{"fr-FR a Bonjour needs_review"}, f.saved(t))
	jobStatus, runStatus, _ := f.state(t)
	require.Equal(t, []string{"running", "translating"}, []string{jobStatus, runStatus})
	require.Zero(t, f.count(t, `select count(*) from stored_files where source_job_id = $1`, f.jobID))
	require.Zero(t, f.count(t, `select count(*) from job_events where job_id = $1`, f.jobID))

	// Another message with nothing new writes nothing.
	revisions := f.count(t, `select count(*) from project_translation_revisions where project_id = $1`, f.projectID)
	require.False(t, f.message("1"))
	require.Equal(t, revisions, f.count(t, `select count(*) from project_translation_revisions where project_id = $1`, f.projectID))

	// A reviewer edits and approves the string before the job ends.
	f.change(t, `update project_translations set text = 'Salut', status = 'approved', provenance = 'manual', updated_at = now()
        where translation_key_id = $1::uuid and target_locale = 'fr-FR'`, ids["a"])
	f.settle(t, "fr-FR", "b", "Au revoir")
	f.settle(t, "de-DE", "a", "Hallo")
	require.False(t, f.message("1"))
	want := []string{"de-DE a Hallo needs_review", "fr-FR a Salut approved", "fr-FR b Au revoir needs_review"}
	require.Equal(t, want, f.saved(t))

	f.settle(t, "de-DE", "b", "Tschüss")
	f.readyToFinish(t)
	require.False(t, f.message("1"))
	require.Equal(t, []string{want[0], "de-DE b Tschüss needs_review", want[1], want[2]}, f.saved(t))
	jobStatus, runStatus, outcome := f.state(t)
	require.Equal(t, []string{"succeeded", "done"}, []string{jobStatus, runStatus})
	require.Len(t, outcome["outputFiles"], 2)
	require.Equal(t, []string{"de-DE a ai", "de-DE b ai", "fr-FR a ai", "fr-FR b ai"}, f.reported(t), "each string is counted once")
	require.Equal(t, 1, f.autumn.tracks)
}

func TestOffersAStringTheProjectDidNotTakeOnceMoreAtTheEnd(t *testing.T) {
	f := seedFinish(t, halfTranslated)
	ids := f.projectFile(t, "a", "b")
	f.translating(t)
	f.change(t, `insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
        values ($1, $2, 'fr-FR', $3)`, f.orgID, f.projectID, ids["a"])
	require.False(t, f.message("1"))
	require.Empty(t, f.saved(t))

	f.change(t, `delete from project_cat_segment_locks where project_id = $1`, f.projectID)
	require.False(t, f.message("1"))
	require.Empty(t, f.saved(t), "not at every message")
	f.settle(t, "fr-FR", "b", "Au revoir")
	f.readyToFinish(t)
	require.False(t, f.message("1"))
	require.Equal(t, []string{"fr-FR a Bonjour needs_review", "fr-FR b Au revoir needs_review"}, f.saved(t))
}

func TestFinishesTheJobWhenItsLastChunkSettlesDuringASave(t *testing.T) {
	for name, saveErr := range map[string]error{"saved": nil, "the save fails": errors.New("database is away")} {
		t.Run(name, func(t *testing.T) {
			f := seedFinish(t, halfTranslated)
			f.projectFile(t, "a", "b")
			f.translating(t)
			// Another Lambda, with connections of its own.
			other := *f.handler
			other.store = &postgresStore{pool: f.pool, lockPool: testenv.NewPool(t)}
			calls := 0
			f.handler.results = &hookedResults{resultStore: f.handler.results, before: func(projecttm.PersistInput) error {
				if calls++; calls > 1 {
					return nil
				}
				f.settle(t, "fr-FR", "b", "Au revoir")
				f.settle(t, "de-DE", "a", "Hallo")
				f.settle(t, "de-DE", "b", "Tschüss")
				f.readyToFinish(t)
				// The finish message comes while the save holds the lock, so it is dropped.
				body := `{"version":1,"jobId":"` + f.jobID + `","runId":"` + f.runID + `"}`
				require.False(t, deliver(&other, finishRecord(body, "1")))
				_, runStatus, _ := f.state(t)
				require.Equal(t, "finishing", runStatus)
				return saveErr
			}}
			require.False(t, f.message("1"))
			jobStatus, runStatus, _ := f.state(t)
			require.Equal(t, []string{"succeeded", "done"}, []string{jobStatus, runStatus})
			require.Len(t, f.saved(t), 4)
			require.Equal(t, 1, f.autumn.tracks)
		})
	}
}

func TestAFailedSaveDoesNotFailTheJob(t *testing.T) {
	f := seedFinish(t, halfTranslated)
	f.projectFile(t, "a", "b")
	f.translating(t)
	fail := true
	f.handler.results = &hookedResults{resultStore: f.handler.results, before: func(projecttm.PersistInput) error {
		if fail {
			return errors.New("database is away")
		}
		return nil
	}}
	// Even on the last delivery the job goes on.
	require.False(t, f.message("2"))
	jobStatus, runStatus, _ := f.state(t)
	require.Equal(t, []string{"running", "translating"}, []string{jobStatus, runStatus})
	require.Empty(t, f.saved(t))
	fail = false
	require.False(t, f.message("1"))
	require.Equal(t, []string{"fr-FR a Bonjour needs_review"}, f.saved(t))
}

func TestSavesNothingForAJobThatStopped(t *testing.T) {
	for name, stop := range map[string]string{
		"cancelled": `update jobs set status = 'cancelled' where id = $1`,
		"failed":    `update jobs set status = 'failed' where id = $1`,
		"retried":   `update jobs set workflow_run_id = 'ftp_other' where id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			f := seedFinish(t, halfTranslated)
			f.projectFile(t, "a", "b")
			f.translating(t)
			f.exec(t, stop, f.jobID)
			require.False(t, f.message("1"))
			require.Empty(t, f.saved(t))
		})
	}
}

func TestStopsSavingWhenTheJobIsCancelled(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	f.projectFile(t, "a", "b")
	f.translating(t)
	f.handler.results = &hookedResults{resultStore: f.handler.results, before: func(in projecttm.PersistInput) error {
		require.Equal(t, "de-DE", in.TargetLocale)
		f.exec(t, `update jobs set status = 'cancelled' where id = $1`, f.jobID)
		return nil
	}}
	require.False(t, f.message("1"))
	require.Equal(t, []string{"de-DE a Hallo needs_review"}, f.saved(t), "the batch under way is the last one")
}

func TestMarkSavedLeavesAnotherRunsStringsAlone(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	store := &postgresStore{pool: f.pool}
	run := runState{JobID: f.jobID, RunID: "ftp_before"}
	require.NoError(t, store.MarkSaved(t.Context(), run, "fr-FR", []string{"a", "b"}, nil))
	locales, err := store.UnsavedLocales(t.Context(), f.jobID)
	require.NoError(t, err)
	require.Equal(t, []string{"de-DE", "fr-FR"}, locales)

	run.RunID = f.runID
	require.NoError(t, store.MarkSaved(t.Context(), run, "fr-FR", []string{"a", "b"}, []string{"b"}))
	locales, err = store.UnsavedLocales(t.Context(), f.jobID)
	require.NoError(t, err)
	require.Equal(t, []string{"de-DE"}, locales)
	saved, err := store.SavedCount(t.Context(), f.jobID)
	require.NoError(t, err)
	require.Equal(t, 1, saved)
	left, err := store.FinishedStrings(t.Context(), f.jobID, "fr-FR")
	require.NoError(t, err)
	require.Equal(t, []persistRow{{Key: "b", SourceText: "Goodbye", Text: "Au revoir", Status: "prefilled", Origin: "model"}}, left)
}

func TestUnsavedStringsAreFoundThroughTheirIndex(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	tx, err := f.pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	// Without statistics for the job, as while it is translating.
	_, err = tx.Exec(t.Context(), `set local enable_seqscan = off`)
	require.NoError(t, err)
	rows, err := tx.Query(t.Context(), "explain "+unsavedStringsSQL, f.jobID, "fr-FR", 10)
	require.NoError(t, err)
	plan, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Contains(t, strings.Join(plan, "\n"), "idx_file_translation_segments_unsaved")
}

func TestAJobWhoseStringsAreNotInTheProjectStillFails(t *testing.T) {
	for name, deleteFile := range map[string]bool{"the keys are missing": false, "the file is missing": true} {
		t.Run(name, func(t *testing.T) {
			f := seedFinish(t, bothTranslated)
			f.projectFile(t)
			if deleteFile {
				f.change(t, `delete from repository_source_files where project_id = $1`, f.projectID)
			}
			f.translating(t)
			require.False(t, f.message("1"))
			jobStatus, _, _ := f.state(t)
			require.Equal(t, "running", jobStatus)
			f.readyToFinish(t)
			require.False(t, f.message("1"))
			jobStatus, _, outcome := f.state(t)
			require.Equal(t, "failed", jobStatus)
			require.Equal(t, joblifecycle.CodeProjectWriteBackFailed, outcome["code"])
		})
	}
}

func TestAJobSavedInFullBeforeItsEndSucceeds(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.RepositorySourcePath = "locales/en.json"
	h.store.persist, h.store.saved = nil, 3
	require.False(t, deliver(h.handler, finishRecord(finishBody, "1")))
	require.Empty(t, h.results.project)
	require.Len(t, h.jobs.completed, 1)
}

func TestSavesNothingEarlyForAFileOutsideAProject(t *testing.T) {
	h := newHarness()
	h.store.run.Status = pipeline.RunTranslating
	require.False(t, deliver(h.handler, finishRecord(finishBody, "1")))
	require.Empty(t, h.results.project)
	require.Empty(t, h.results.capture)
	require.Empty(t, h.jobs.completed)
}

func TestLanguagesTakeTurnsUntilTheTimeIsUp(t *testing.T) {
	h := newHarness()
	h.store.run.Status = pipeline.RunTranslating
	h.store.run.Plan.RepositorySourcePath = "locales/en.json"
	h.store.unsaved = map[string][]persistRow{}
	for _, locale := range []string{"de-DE", "fr-FR"} {
		for i := range 2*persistBatchSize + 1 {
			h.store.unsaved[locale] = append(h.store.unsaved[locale], persistRow{Key: fmt.Sprint(i), SourceText: "Hello", Text: "Hi", Status: "accepted", Origin: "model"})
		}
	}
	now := time.Now()
	h.handler.now = func() time.Time { return now }
	h.handler.results = &hookedResults{resultStore: h.results, before: func(projecttm.PersistInput) error {
		now = now.Add(saveBudget / 3)
		return nil
	}}
	batches := func() (got []string) {
		for _, batch := range h.results.project {
			got = append(got, fmt.Sprint(batch.TargetLocale, " ", len(batch.Targets)))
		}
		return got
	}
	require.False(t, deliver(h.handler, finishRecord(finishBody, "1")))
	require.Equal(t, []string{"de-DE 500", "fr-FR 500", "de-DE 500"}, batches())
	require.False(t, deliver(h.handler, finishRecord(finishBody, "1")))
	require.Equal(t, []string{"de-DE 500", "fr-FR 500", "de-DE 500", "de-DE 1", "fr-FR 500", "fr-FR 1"}, batches(), "the next message goes on")
	require.Empty(t, h.store.unsaved)
}
