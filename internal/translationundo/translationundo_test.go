package translationundo

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type noQueue struct{}

func (noQueue) Publish(context.Context, string, string) error { return nil }

type fixture struct {
	*testing.T
	scope   *testenv.Scope
	jobID   string
	request Request
}

func newFixture(t *testing.T) fixture {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	f := fixture{T: t, scope: scope, jobID: "job_" + uuid.NewString()}
	f.exec(`insert into jobs (id, organization_id, project_id, kind, status, input_payload)
		values ($1, $2, $3, 'translation', 'succeeded', '{}')`, f.jobID, scope.OrganizationID, scope.ProjectID)
	f.request = Request{
		OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID,
		Actor: Actor{UserID: scope.UserID}, UndoneID: "job:" + f.jobID,
	}
	return f
}

func (f fixture) exec(sql string, args ...any) {
	f.Helper()
	_, err := f.scope.Pool.Exec(f.Context(), sql, args...)
	require.NoError(f, err)
}

func (f fixture) scan(sql string, args ...any) (value string) {
	f.Helper()
	require.NoError(f, f.scope.Pool.QueryRow(f.Context(), sql, args...).Scan(&value))
	return value
}

func (f fixture) key(name string) string {
	return f.scan(`insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
		values ($1, $2, $3, $3, $3) returning id::text`, f.scope.OrganizationID, f.scope.ProjectID, name)
}

// write saves a translation with its revision. An empty operation is a person's own edit.
func (f fixture) write(keyID, locale, text, status, operation string) {
	f.Helper()
	jobID := ""
	if operation == f.request.UndoneID {
		jobID = f.jobID
	}
	f.exec(`with saved as (
			insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, source_job_id)
			values ($1, $2, $3, $4, $5, $6, nullif($7, ''))
			on conflict (translation_key_id, target_locale) do update
				set text = excluded.text, status = excluded.status, source_job_id = excluded.source_job_id
			returning *
		)
		insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id,
			target_locale, text, status, provenance, origin, source_job_id, actor_kind, operation_id, created_at)
		select organization_id, project_id, id, translation_key_id, target_locale, text, status, provenance, origin,
			source_job_id, 'user', nullif($8, ''), clock_timestamp() from saved`,
		f.scope.OrganizationID, f.scope.ProjectID, keyID, locale, text, status, jobID, operation)
}

func (f fixture) job(keyID, locale, text string) {
	f.write(keyID, locale, text, "needs_review", f.request.UndoneID)
}

func (f fixture) lock(keyID, userID string) {
	f.exec(`insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
		values ($1, $2, 'fr', $3, nullif($4, '')::uuid)`, f.scope.OrganizationID, f.scope.ProjectID, keyID, userID)
}

func (f fixture) now(keyID, locale string) string {
	f.Helper()
	return f.scan(`select text || '|' || status::text from project_translations where translation_key_id = $1 and target_locale = $2`, keyID, locale)
}

func (f fixture) start() operations.Operation {
	f.Helper()
	operation, _, err := Start(f.Context(), f.scope.Pool, noQueue{}, f.request)
	require.NoError(f, err)
	require.Equal(f, operations.StatusQueued, operation.Status)
	return operation
}

func (f fixture) work(pool DB, id string) operations.Operation {
	f.Helper()
	worker := operations.Worker{Pool: f.scope.Pool, Handlers: map[string]operations.Handler{Type: Handler(pool)}}
	_, err := worker.Work(f.Context(), id)
	require.NoError(f, err)
	operation, err := operations.Get(f.Context(), f.scope.Pool, f.scope.OrganizationID, id)
	require.NoError(f, err)
	return operation
}

func (f fixture) result(operation operations.Operation) (result Result) {
	f.Helper()
	require.Equal(f, operations.StatusSucceeded, operation.Status, "%+v", operation.Failure)
	require.NoError(f, json.Unmarshal(operation.Result, &result))
	return result
}

func TestUndoPutsBackWhatTheJobChanged(t *testing.T) {
	f := newFixture(t)

	created := f.key("created")
	f.job(created, "fr", "Job")

	replaced := f.key("replaced")
	f.write(replaced, "fr", "Old", "approved", "")
	f.job(replaced, "fr", "Job")

	edited := f.key("edited")
	f.job(edited, "fr", "Job")
	f.write(edited, "fr", "Mine", "approved", "")

	lockedByPerson := f.key("locked by a person")
	f.job(lockedByPerson, "fr", "Job")
	f.lock(lockedByPerson, f.scope.UserID)

	// The job approves and locks the exact matches of a memory.
	lockedByJob := f.key("locked by the job")
	f.write(lockedByJob, "fr", "Job", "approved", f.request.UndoneID)
	f.lock(lockedByJob, "")

	// The job ran, someone edited, and a retry of the same job replaced the edit.
	retried := f.key("retried")
	f.job(retried, "fr", "Job")
	f.write(retried, "fr", "Mine", "needs_review", "")
	f.job(retried, "fr", "Job again")

	outdated := f.key("outdated")
	f.write(outdated, "fr", "Old", "approved", "")
	f.job(outdated, "fr", "Job")
	f.exec(`update project_translations set source_outdated = true where translation_key_id = $1`, outdated)

	operation := f.work(f.scope.Pool, f.start().ID)
	result := f.result(operation)
	require.Equal(t, Result{
		OperationID: "undo:" + operation.ID, RestoredCount: 5, SkippedChangedCount: 1, SkippedLockedCount: 1,
	}, result)

	require.Equal(t, "|draft", f.now(created, "fr"))
	require.Equal(t, "Old|approved", f.now(replaced, "fr"))
	require.Equal(t, "Mine|approved", f.now(edited, "fr"))
	require.Equal(t, "Job|needs_review", f.now(lockedByPerson, "fr"))
	require.Equal(t, "|draft", f.now(lockedByJob, "fr"))
	require.Equal(t, "Mine|needs_review", f.now(retried, "fr"))
	require.Equal(t, "Old|needs_review", f.now(outdated, "fr"))
	require.Equal(t, "true", f.scan(`select source_outdated::text from project_translations where translation_key_id = $1`, outdated))
	require.Equal(t, lockedByPerson, f.scan(`select string_agg(external_string_id, ',') from project_cat_segment_locks where project_id = $1`, f.scope.ProjectID))

	require.Equal(t, "5", f.scan(`select count(*)::text from project_translation_revisions where operation_id = $1 and actor_user_id = $2`,
		result.OperationID, f.scope.UserID))
	// One entry for the undo, not one for each string.
	require.Equal(t, f.jobID+"|5", f.scan(`select string_agg((payload->>'jobId') || '|' || (payload->>'restoredCount'), ',')
		from organization_activity_events where organization_id = $1 and event_type = 'translations_reverted'`, f.scope.OrganizationID))
}

// The job replaced a translation of the source text before. The old one is outdated again.
func TestUndoFlagsTranslationsOfAnEarlierSource(t *testing.T) {
	f := newFixture(t)
	change := func(keyID string) {
		f.exec(`update project_translation_keys set source_text = source_text || ' new' where id = $1`, keyID)
	}
	stale := f.key("stale")
	f.write(stale, "fr", "Old", "approved", "")
	change(stale)
	// Source writers send an approved translation back to review with a revision.
	f.write(stale, "fr", "Old", "needs_review", "")
	f.job(stale, "fr", "Job")

	confirmed := f.key("confirmed")
	f.write(confirmed, "fr", "Old", "needs_review", "")
	change(confirmed)
	f.write(confirmed, "fr", "Old", "approved", "")
	f.write(confirmed, "fr", "Old", "needs_review", "")
	f.job(confirmed, "fr", "Job")

	rewritten := f.key("rewritten")
	f.write(rewritten, "fr", "Old", "needs_review", "")
	change(rewritten)
	f.write(rewritten, "fr", "New", "needs_review", "")
	f.job(rewritten, "fr", "Job")

	created := f.key("created")
	change(created)
	f.job(created, "fr", "Job")

	require.Equal(t, 4, f.result(f.work(f.scope.Pool, f.start().ID)).RestoredCount)
	require.Equal(t, "Old|needs_review", f.now(stale, "fr"))
	require.Equal(t, "stale", f.scan(`select string_agg(k.key, ',') from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id
		where t.project_id = $1 and t.source_outdated`, f.scope.ProjectID))
}

// A second undo, after one that stopped part way, does not say that people changed the strings that
// the first one put back.
func TestUndoAgainDoesNotCountWhatIsUndone(t *testing.T) {
	f := newFixture(t)
	undone, left := f.key("undone"), f.key("left")
	f.job(undone, "fr", "Job")
	f.job(left, "de", "Job")
	f.request.TargetLocale = "fr"
	require.Equal(t, 1, f.result(f.work(f.scope.Pool, f.start().ID)).RestoredCount)

	f.request.TargetLocale = ""
	operation := f.work(f.scope.Pool, f.start().ID)
	require.Equal(t, Result{OperationID: "undo:" + operation.ID, RestoredCount: 1}, f.result(operation))
}

// A retry of the job translates again what an undo put back, as often as it is undone. What a person
// saved between two runs of the job stays.
func TestRetryAfterUndoTranslatesAgain(t *testing.T) {
	f := newFixture(t)
	const sourcePath = "locales/en.json"
	fileID := f.scan(`insert into repository_source_files (organization_id, project_id, source_path)
		values ($1, $2, $3) returning id::text`, f.scope.OrganizationID, f.scope.ProjectID, sourcePath)
	old, created, edited := f.key("old"), f.key("created"), f.key("edited")
	f.exec(`update project_translation_keys set repository_source_file_id = $2 where project_id = $1`, f.scope.ProjectID, fileID)

	f.write(old, "fr", "Old", "needs_review", "")
	f.exec(`update project_translation_revisions set created_at = now() - interval '2 hours' where project_id = $1`, f.scope.ProjectID)
	f.exec(`update jobs set created_at = now() - interval '1 hour' where id = $1`, f.jobID)
	f.job(old, "fr", "Job")
	f.job(created, "fr", "Job")
	f.job(edited, "fr", "Job")
	f.write(edited, "fr", "Edited", "draft", "")
	f.job(edited, "fr", "Job")

	for _, text := range []string{"Second run", "Third run"} {
		f.result(f.work(f.scope.Pool, f.start().ID))
		require.Equal(t, []string{"Old|needs_review", "|draft", "Edited|draft"},
			[]string{f.now(old, "fr"), f.now(created, "fr"), f.now(edited, "fr")})

		saved, err := projecttm.PersistProjectTranslations(t.Context(), f.scope.Pool, projecttm.PersistInput{
			OrganizationID: f.scope.OrganizationID, ProjectID: f.scope.ProjectID, JobID: f.jobID,
			SourcePath: sourcePath, TargetLocale: "fr",
			Targets: []projecttm.KeyText{{Key: "old", Text: text}, {Key: "created", Text: text}, {Key: "edited", Text: text}},
		})
		require.NoError(t, err)
		require.Equal(t, 2, saved.SavedCount)
		require.Equal(t, []string{text + "|needs_review", text + "|needs_review", "Edited|draft"},
			[]string{f.now(old, "fr"), f.now(created, "fr"), f.now(edited, "fr")})
	}
}

func TestUndoOneLanguage(t *testing.T) {
	f := newFixture(t)
	keyID := f.key("greeting")
	f.job(keyID, "fr", "Job")
	f.job(keyID, "de", "Job")
	f.request.TargetLocale = "fr"

	require.Equal(t, 1, f.result(f.work(f.scope.Pool, f.start().ID)).RestoredCount)
	require.Equal(t, "|draft", f.now(keyID, "fr"))
	require.Equal(t, "Job|needs_review", f.now(keyID, "de"))
	require.Equal(t, "fr 1 0", f.scan(`
		select concat_ws(' ', locale, payload->>'restoredCount', payload->>'skippedCount') from job_events where job_id = $1 and type = 'job_undone'`, f.jobID))
}

func TestUndoRemovesOnlyTheJobsDraftsFromMemories(t *testing.T) {
	f := newFixture(t)
	memoryID := f.scope.MustMemory(t, uuid.NewString(), "Memory")
	undone, kept := f.key("undone"), f.key("kept")
	f.job(undone, "fr", "Job")
	corrected := f.key("corrected")
	f.job(kept, "fr", "Job")
	f.job(corrected, "fr", "Job")
	f.write(kept, "fr", "Mine", "approved", "")
	for _, entry := range []struct{ key, status string }{
		{f.jobID + ":fr:undone", "pending"},
		{f.jobID + ":fr:kept", "pending"},
		{f.jobID + ":fr:corrected", "pending"},
		{"job_other:fr:undone", "pending"},
	} {
		f.exec(`insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, external_key, review_status, provenance)
			values ($1, 'en', 'fr', $2, $2, 'Job', $2, $3, 'file_job')`, memoryID, entry.key, entry.status)
	}
	// Someone corrected the draft in the memory, and it still waits for review.
	f.exec(`with edited as (
			update memory_entries set target_text = 'Better', version = version + 1
			where memory_id = $1 and external_key = $2 returning *
		)
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version)
		select id, memory_id, 'updated', 'user', $3, version from edited`, memoryID, f.jobID+":fr:corrected", f.scope.UserID)

	f.result(f.work(f.scope.Pool, f.start().ID))
	require.Equal(t, f.jobID+":fr:corrected,"+f.jobID+":fr:kept,job_other:fr:undone", f.scan(
		`select string_agg(external_key, ',' order by external_key = 'job_other:fr:undone', external_key) from memory_entries where memory_id = $1`, memoryID))
	require.Equal(t, "1", f.scan(`select count(*)::text from memory_entry_events where memory_id = $1 and event_type = 'deleted'`, memoryID))
}

// A try that stops part way keeps its finished parts, and the next one goes on and counts them.
func TestUndoGoesOnAfterALostConnection(t *testing.T) {
	f := newFixture(t)
	f.exec(`with keys as (
			insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
			select $1, $2, 'k' || n, 'k' || n, 'k' || n from generate_series(1, $3::int) n returning id
		), saved as (
			insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, source_job_id)
			select $1, $2, id, 'fr', 'Job', 'needs_review', $4 from keys returning *
		)
		insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id,
			target_locale, text, status, provenance, origin, source_job_id, actor_kind, operation_id)
		select organization_id, project_id, id, translation_key_id, target_locale, text, status, provenance, origin,
			source_job_id, 'agent', 'job:' || source_job_id from saved`,
		f.scope.OrganizationID, f.scope.ProjectID, 2*pageSize+1, f.jobID)
	started := f.start()

	lost := testenv.PoolWithHook(t, "commit", 2, testenv.LoseConnection)
	require.Equal(t, operations.StatusQueued, f.work(lost, started.ID).Status)
	left := `select count(*)::text from project_translations where project_id = $1 and text = 'Job'`
	require.Equal(t, "501", f.scan(left, f.scope.ProjectID))

	require.Equal(t, 2*pageSize+1, f.result(f.work(f.scope.Pool, started.ID)).RestoredCount)
	require.Equal(t, "0", f.scan(left, f.scope.ProjectID))
	require.Equal(t, "1001", f.scan(`select count(*)::text from project_translation_revisions where operation_id = $1`, "undo:"+started.ID))
}

func TestUndoRefusals(t *testing.T) {
	f := newFixture(t)
	refused := func(code string) {
		t.Helper()
		_, _, err := Start(t.Context(), f.scope.Pool, noQueue{}, f.request)
		var failure *operations.Failure
		require.ErrorAs(t, err, &failure)
		require.Equal(t, code, failure.Code)
	}
	refused(CodeNothingToUndo)

	keyID := f.key("greeting")
	f.job(keyID, "fr", "Job")
	started := f.start()
	f.exec(`update jobs set status = 'running' where id = $1`, f.jobID)
	refused(CodeJobActive)
	// A retry that starts between the request and the work.
	done := f.work(f.scope.Pool, started.ID)
	require.Equal(t, CodeJobActive, done.Failure.Code)
	require.Equal(t, "Job|needs_review", f.now(keyID, "fr"))
	f.exec(`update jobs set status = 'failed' where id = $1`, f.jobID)

	// The last step of a cancelled file job is still saving.
	saving, err := f.scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	_, err = saving.Exec(t.Context(), `select pg_advisory_xact_lock(hashtextextended($1, 0))`, "file_translation_finish:"+f.jobID)
	require.NoError(t, err)
	refused(CodeJobActive)
	require.NoError(t, saving.Rollback(t.Context()))

	f.exec(`update project_branches set is_protected = true where project_id = $1 and name = 'main'`, f.scope.ProjectID)
	refused(CodeProtectedBranch)
}

// Without a queue the work is done in the request, and a repeated request answers with it.
func TestUndoWithoutAQueue(t *testing.T) {
	f := newFixture(t)
	keyID := f.key("greeting")
	f.job(keyID, "fr", "Job")
	f.request.IdempotencyKey = "once"
	first, replayed, err := Start(t.Context(), f.scope.Pool, nil, f.request)
	require.NoError(t, err)
	require.False(t, replayed)
	require.Equal(t, 1, f.result(first).RestoredCount)
	require.Equal(t, "|draft", f.now(keyID, "fr"))

	again, replayed, err := Start(t.Context(), f.scope.Pool, nil, f.request)
	require.NoError(t, err)
	require.True(t, replayed)
	require.Equal(t, first.ID, again.ID)
}
