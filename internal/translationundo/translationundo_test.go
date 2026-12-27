package translationundo

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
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

func TestUndoOneLanguage(t *testing.T) {
	f := newFixture(t)
	keyID := f.key("greeting")
	f.job(keyID, "fr", "Job")
	f.job(keyID, "de", "Job")
	f.request.TargetLocale = "fr"

	require.Equal(t, 1, f.result(f.work(f.scope.Pool, f.start().ID)).RestoredCount)
	require.Equal(t, "|draft", f.now(keyID, "fr"))
	require.Equal(t, "Job|needs_review", f.now(keyID, "de"))
}

func TestUndoRemovesOnlyTheJobsDraftsFromMemories(t *testing.T) {
	f := newFixture(t)
	memoryID := f.scope.MustMemory(t, uuid.NewString(), "Memory")
	undone, kept := f.key("undone"), f.key("kept")
	f.job(undone, "fr", "Job")
	f.job(kept, "fr", "Job")
	f.write(kept, "fr", "Mine", "approved", "")
	for _, entry := range []struct{ key, status string }{
		{f.jobID + ":fr:undone", "pending"},
		{f.jobID + ":fr:kept", "pending"},
		{"job_other:fr:undone", "pending"},
	} {
		f.exec(`insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, external_key, review_status, provenance)
			values ($1, 'en', 'fr', $2, $2, 'Job', $2, $3, 'file_job')`, memoryID, entry.key, entry.status)
	}

	f.result(f.work(f.scope.Pool, f.start().ID))
	require.Equal(t, f.jobID+":fr:kept,job_other:fr:undone", f.scan(
		`select string_agg(external_key, ',' order by external_key = 'job_other:fr:undone') from memory_entries where memory_id = $1`, memoryID))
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
