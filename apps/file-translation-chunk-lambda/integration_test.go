package main

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	return testenv.NewPool(t)
}

type seededJob struct {
	jobID  string
	chunkA string
	chunkB string
	orgID  string
	runID  string
}

// seedJob makes a running job with two strings in fr-FR, one in each of chunks A and B.
func seedJob(t *testing.T, pool *pgxpool.Pool) seededJob {
	t.Helper()
	ctx := context.Background()
	var orgID string
	if err := pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Pipeline test') returning id::text`).Scan(&orgID); err != nil {
		t.Fatal(err)
	}
	jobID := "job_pipeline_" + strings.ReplaceAll(orgID[:8], "-", "")
	runID := "ftp_" + jobID
	mustExec(t, pool, `insert into jobs (id, organization_id, kind, input_payload, status, workflow_run_id) values ($1, $2::uuid, 'translation', '{}', 'running', $3)`, jobID, orgID, runID)
	mustExec(t, pool, `insert into file_translation_runs (job_id, organization_id, workflow_run_id, status, model, source_locale, source_extension, string_count, locale_count, chunks_total, progress_step)
values ($1, $2::uuid, $3, 'translating', 'openai/test', 'en-US', '.json', 2, 1, 2, 1)`, jobID, orgID, runID)
	mustExec(t, pool, `insert into file_translation_strings (job_id, key, ordinal, source_text) values ($1, 'a', 0, 'Hello'), ($1, 'b', 1, 'Goodbye')`, jobID)
	seeded := seededJob{jobID: jobID, orgID: orgID, runID: runID}
	for i, target := range []*string{&seeded.chunkA, &seeded.chunkB} {
		if err := pool.QueryRow(ctx, `insert into file_translation_chunks (job_id, locale, status, ordinal, segment_count, prompt_input, sent_at) values ($1, 'fr-FR', 'queued', $2, 1, '{"locale":"fr-FR","sourceTexts":["x"],"context":{"projectName":"Shop"}}', now()) returning id::text`, jobID, i).Scan(target); err != nil {
			t.Fatal(err)
		}
	}
	mustExec(t, pool, `insert into file_translation_segments (job_id, locale, key, status, chunk_id) values ($1, 'fr-FR', 'a', 'pending', $2::uuid), ($1, 'fr-FR', 'b', 'pending', $3::uuid)`, jobID, seeded.chunkA, seeded.chunkB)
	t.Cleanup(func() {
		mustExec(t, pool, `delete from jobs where id = $1`, jobID)
		mustExec(t, pool, `delete from organizations where id = $1::uuid`, orgID)
	})
	return seeded
}

func mustExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func accepted(key, text string) segmentDecision {
	return segmentDecision{Key: key, Status: "accepted", Text: text, Asked: 1}
}

func TestSettleWritesAnswersOnceAndRequestsFinishOnTheLastChunk(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	work, found, err := store.LoadChunk(ctx, job.chunkA)
	if err != nil || !found || work.Locale != "fr-FR" || work.RunID != job.runID || work.JobStatus != "running" || work.Prompt.Context.ProjectName != "Shop" || work.OrganizationID != job.orgID {
		t.Fatalf("load chunk: %+v %v %v", work, found, err)
	}
	if err := store.MarkReceived(ctx, job.chunkA); err != nil {
		t.Fatal(err)
	}
	items, err := store.PendingStrings(ctx, work)
	if err != nil || len(items) != 1 || items[0].Key != "a" || items[0].SourceText != "Hello" {
		t.Fatalf("pending strings: %+v %v", items, err)
	}

	outcome := chunkOutcome{JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", RunID: job.runID, Decisions: []segmentDecision{accepted("a", "Bonjour")}, Final: true, InputTokens: 10, OutputTokens: 3}
	first, err := store.Settle(ctx, outcome)
	if err != nil {
		t.Fatal(err)
	}
	if !first.Lease || !first.Settled || first.ChunksSettled != 1 || first.ChunksTotal != 2 || first.ProgressEvents != 1 || first.FinishRequested {
		t.Fatalf("first settle: %+v", first)
	}

	// A second delivery of the same chunk changes nothing and counts nothing.
	outcome.Decisions = []segmentDecision{accepted("a", "Salut")}
	second, err := store.Settle(ctx, outcome)
	if err != nil {
		t.Fatal(err)
	}
	if second.Settled || second.FinishRequested {
		t.Fatalf("second settle: %+v", second)
	}
	var text, status, origin string
	var attempts int
	if err := pool.QueryRow(ctx, `select text, status, origin, attempts from file_translation_segments where job_id = $1 and key = 'a'`, job.jobID).Scan(&text, &status, &origin, &attempts); err != nil {
		t.Fatal(err)
	}
	if text != "Bonjour" || status != "accepted" || origin != "model" || attempts != 1 {
		t.Fatalf("segment changed after settling: %q %q %q %d", text, status, origin, attempts)
	}

	var events int
	var payload string
	if err := pool.QueryRow(ctx, `select count(*), max(payload::text) from job_events where job_id = $1 and type = 'locale_progress' and workflow_run_id = $2 and locale = 'fr-FR'`, job.jobID, job.runID).Scan(&events, &payload); err != nil {
		t.Fatal(err)
	}
	if events != 1 || !strings.Contains(payload, `"translatedCount": 1`) || !strings.Contains(payload, `"totalCount": 2`) {
		t.Fatalf("progress events: %d %s", events, payload)
	}

	// The last chunk asks for the finish in the same transaction.
	last, err := store.Settle(ctx, chunkOutcome{
		JobID: job.jobID, ChunkID: job.chunkB, Locale: "fr-FR", RunID: job.runID,
		Decisions: []segmentDecision{{Key: "b", Status: "held", Text: "Goodbye", FromSource: true, GlossaryRetried: true, Asked: 2}}, Final: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !last.Settled || !last.FinishRequested || last.OrganizationID != job.orgID {
		t.Fatalf("last settle: %+v", last)
	}
	// The page still hears that the last string is settled, but not that it was translated.
	if err := pool.QueryRow(ctx, `select payload::text from job_events where job_id = $1 and type = 'locale_progress' order by created_at desc limit 1`, job.jobID).Scan(&payload); err != nil {
		t.Fatal(err)
	}
	if payload != `{"heldCount": 1, "totalCount": 2, "translatedCount": 1}` {
		t.Fatalf("last progress: %s", payload)
	}
	var runStatus string
	var requested bool
	if err := pool.QueryRow(ctx, `select status, finish_requested_at is not null from file_translation_runs where job_id = $1`, job.jobID).Scan(&runStatus, &requested); err != nil || runStatus != "finishing" || !requested {
		t.Fatalf("run: %q %v %v", runStatus, requested, err)
	}
	if err := pool.QueryRow(ctx, `select origin from file_translation_segments where job_id = $1 and key = 'b'`, job.jobID).Scan(&origin); err != nil || origin != "source" {
		t.Fatalf("held origin: %q %v", origin, err)
	}
}

func TestSettleAsksToSaveOnlyWhatAProjectCanTake(t *testing.T) {
	pool := integrationPool(t)
	for plan, want := range map[string]bool{`{}`: false, `{"repositorySourcePath":"en.json"}`: true} {
		job := seedJob(t, pool)
		store := &postgresStore{pool: pool}
		mustExec(t, pool, `update file_translation_runs set plan = $2::jsonb where job_id = $1`, job.jobID, plan)
		settle := func(chunkID string, decisions ...segmentDecision) settleResult {
			t.Helper()
			result, err := store.Settle(context.Background(), chunkOutcome{JobID: job.jobID, ChunkID: chunkID, Locale: "fr-FR", RunID: job.runID, Decisions: decisions, Final: true})
			if err != nil {
				t.Fatal(err)
			}
			return result
		}
		if got := settle(job.chunkA, accepted("a", "Bonjour")); got.SaveRequested != want || got.FinishRequested {
			t.Fatalf("plan %s: %+v", plan, got)
		}
		// The last chunk asks for the finish, which saves the rest.
		if got := settle(job.chunkB, accepted("b", "Au revoir")); got.SaveRequested || !got.FinishRequested {
			t.Fatalf("plan %s, last chunk: %+v", plan, got)
		}
	}
}

// Strings that were translated before the job have no segment. They count as translated.
func TestSettleCountsTheStringsThatWereAlreadyTranslated(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	mustExec(t, pool, `update file_translation_runs set string_count = 10 where job_id = $1`, job.jobID)
	mustExec(t, pool, `insert into file_translation_segments (job_id, locale, key, status) values ($1, 'fr-FR', 'c', 'held')`, job.jobID)
	store := &postgresStore{pool: pool}
	for _, chunk := range []struct{ id, key string }{{job.chunkA, "a"}, {job.chunkB, "b"}} {
		_, err := store.Settle(context.Background(), chunkOutcome{
			JobID: job.jobID, ChunkID: chunk.id, Locale: "fr-FR", RunID: job.runID, Final: true, Decisions: []segmentDecision{accepted(chunk.key, "Bonjour")},
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	var progress string
	if err := pool.QueryRow(context.Background(), `select string_agg(payload->>'translatedCount' || '+' || (payload->>'heldCount') || '/' || (payload->>'totalCount'), ' ' order by payload->>'translatedCount')
from job_events where job_id = $1 and type = 'locale_progress'`, job.jobID).Scan(&progress); err != nil {
		t.Fatal(err)
	}
	if progress != "8+1/10 9+1/10" {
		t.Fatalf("progress = %q", progress)
	}
}

func TestSettleKeepsRetryFeedbackForTheNextDelivery(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	if _, err := store.Settle(ctx, chunkOutcome{
		JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", RunID: job.runID,
		Decisions:     []segmentDecision{{Key: "a", Status: "pending", GlossaryRetried: true, Asked: 1}},
		RetryFeedback: []string{"Use panier"},
	}); err != nil {
		t.Fatal(err)
	}
	work, _, err := store.LoadChunk(ctx, job.chunkA)
	if err != nil || len(work.RetryFeedback) != 1 || work.RetryFeedback[0] != "Use panier" {
		t.Fatalf("feedback: %+v %v", work.RetryFeedback, err)
	}
	items, err := store.PendingStrings(ctx, work)
	if err != nil || len(items) != 1 || items[0].Attempts != 1 || !items[0].GlossaryRetried {
		t.Fatalf("pending after retry: %+v %v", items, err)
	}
}

func TestSettleFailsWhatIsLeftOnTheLastDelivery(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	// An earlier delivery answered nothing; this final one gives up.
	if _, err := store.Settle(ctx, chunkOutcome{
		JobID: job.jobID, ChunkID: job.chunkB, Locale: "fr-FR", RunID: job.runID, Final: false,
		Unanswered: map[string]string{"b": "model_rate_limited"},
	}); err != nil {
		t.Fatal(err)
	}
	result, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkB, Locale: "fr-FR", RunID: job.runID, Final: true})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Settled || !result.ChunkFailed || result.ProgressEvents != 0 {
		t.Fatalf("final settle: %+v", result)
	}
	var status, code string
	var failed int
	if err := pool.QueryRow(ctx, `select status, failure_code from file_translation_segments where job_id = $1 and key = 'b'`, job.jobID).Scan(&status, &code); err != nil || status != "failed" || code != "model_rate_limited" {
		t.Fatalf("segment: %q %q %v", status, code, err)
	}
	if err := pool.QueryRow(ctx, `select chunks_failed from file_translation_runs where job_id = $1`, job.jobID).Scan(&failed); err != nil || failed != 1 {
		t.Fatalf("failed chunks: %d %v", failed, err)
	}
}

func TestSettleKeepsAFailureOnlyWhileItHolds(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()
	code := func(key string) string {
		t.Helper()
		var got string
		if err := pool.QueryRow(ctx, `select coalesce(failure_code, '') from file_translation_segments where job_id = $1 and key = $2`, job.jobID, key).Scan(&got); err != nil {
			t.Fatal(err)
		}
		return got
	}
	settle := func(outcome chunkOutcome) {
		t.Helper()
		outcome.JobID, outcome.Locale, outcome.RunID = job.jobID, "fr-FR", job.runID
		if _, err := store.Settle(ctx, outcome); err != nil {
			t.Fatal(err)
		}
	}

	settle(chunkOutcome{ChunkID: job.chunkA, Unanswered: map[string]string{"a": "model_timeout"}})
	if got := code("a"); got != "model_timeout" {
		t.Fatalf("after an unanswered delivery: %q", got)
	}
	settle(chunkOutcome{ChunkID: job.chunkA, Decisions: []segmentDecision{accepted("a", "Bonjour")}, Final: true})
	if got := code("a"); got != "" {
		t.Fatalf("an answered string has no failure, got %q", got)
	}
	settle(chunkOutcome{ChunkID: job.chunkB, Decisions: []segmentDecision{{Key: "b", Status: "failed", FailureCode: "validation_failed", Asked: 1}}, Final: true})
	if got := code("b"); got != "validation_failed" {
		t.Fatalf("a failed string keeps its reason, got %q", got)
	}
}

func TestSettleWritesNothingForAnotherRun(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	mustExec(t, pool, `update jobs set status = 'cancelled' where id = $1`, job.jobID)
	result, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", RunID: job.runID, Decisions: []segmentDecision{accepted("a", "Bonjour")}, Final: true})
	if err != nil {
		t.Fatal(err)
	}
	if result.Lease || result.Settled {
		t.Fatalf("a cancelled job must not be written: %+v", result)
	}
	var status string
	if err := pool.QueryRow(ctx, `select status from file_translation_segments where job_id = $1 and key = 'a'`, job.jobID).Scan(&status); err != nil || status != "pending" {
		t.Fatalf("segment: %q %v", status, err)
	}
}

func TestSettleRecordsARetryOncePerLocaleAndAttempt(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()
	due := time.Date(2026, 12, 23, 10, 2, 0, 500, time.UTC)
	settle := func(chunkID, key string, attempt int, due time.Time) int {
		t.Helper()
		result, err := store.Settle(ctx, chunkOutcome{
			JobID: job.jobID, ChunkID: chunkID, Locale: "fr-FR", RunID: job.runID,
			Unanswered: map[string]string{key: "model_rate_limited"},
			Retry:      &chunkRetry{Cause: "model_rate_limited", Attempt: attempt, MaxAttempts: 3, NextAttemptAt: due},
		})
		if err != nil {
			t.Fatal(err)
		}
		return result.RetryEvents
	}

	if got := settle(job.chunkA, "a", 2, due); got != 1 {
		t.Fatalf("first chunk: %d events", got)
	}
	if got := settle(job.chunkB, "b", 2, due.Add(time.Minute)); got != 0 {
		t.Fatalf("second chunk of the same attempt: %d events", got)
	}
	if got := settle(job.chunkB, "b", 3, due.Add(time.Hour)); got != 1 {
		t.Fatalf("next attempt: %d events", got)
	}
	var matching int
	if err := pool.QueryRow(ctx, `
select count(*) from job_events
where job_id = $1 and workflow_run_id = $2 and type = 'locale_retrying' and locale = 'fr-FR'
  and payload = '{"cause":"model_rate_limited","attempt":2,"maxAttempts":3,"nextAttemptAt":"2026-12-23T10:02:00Z"}'::jsonb`,
		job.jobID, job.runID).Scan(&matching); err != nil || matching != 1 {
		t.Fatalf("attempt 2 events: %d %v", matching, err)
	}

	// A chunk that another delivery settled does not wait for anything.
	if _, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", RunID: job.runID, Decisions: []segmentDecision{accepted("a", "Bonjour")}, Final: true}); err != nil {
		t.Fatal(err)
	}
	if got := settle(job.chunkA, "a", 4, due); got != 0 {
		t.Fatalf("settled chunk: %d events", got)
	}
}

func TestLoadChunkUsesTheModelOfItsLanguage(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	for plan, want := range map[string]string{
		`{}`: "openai/test",
		`{"localeModels":{"de-DE":"anthropic/claude-sonnet-4.6"}}`: "openai/test",
		`{"localeModels":{"fr-FR":"anthropic/claude-sonnet-4.6"}}`: "anthropic/claude-sonnet-4.6",
	} {
		mustExec(t, pool, `update file_translation_runs set plan = $2::jsonb where job_id = $1`, job.jobID, plan)
		work, found, err := store.LoadChunk(context.Background(), job.chunkA)
		if err != nil || !found || work.Model != want {
			t.Fatalf("plan %s: model %q, found %v, err %v; want %q", plan, work.Model, found, err, want)
		}
	}
}

func TestChunkFindsExamplesOnlyWhenItsProjectAsksForThem(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()
	projectID := "proj_" + job.jobID
	mustExec(t, pool, `insert into projects (id, organization_id, name, source_locale) values ($1, $2::uuid, 'Shop', 'en-US')`, projectID, job.orgID)
	mustExec(t, pool, `update jobs set project_id = $2 where id = $1`, job.jobID, projectID)
	mustExec(t, pool, `with m as (insert into memories (organization_id, name) values ($1::uuid, 'Memory') returning id),
		a as (insert into project_memories (organization_id, project_id, memory_id, priority, writable) select $1::uuid, $2, id, 0, true from m)
		insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text)
		select id, 'en-US', 'fr-FR', 'Hello you', 'hello you', 'Bonjour toi' from m`, job.orgID, projectID)

	for plan, want := range map[string]bool{
		`{}`: false,
		`{"pretranslation":{"memoryExamples":false}}`:                               false,
		`{"pretranslation":{"memoryExamples":true}}`:                                true,
		`{"pretranslation":{"memoryExamples":true},"ignoreTranslationMemory":true}`: false,
	} {
		mustExec(t, pool, `update file_translation_runs set plan = $2::jsonb where job_id = $1`, job.jobID, plan)
		work, found, err := store.LoadChunk(ctx, job.chunkA)
		if err != nil || !found || work.MemoryExamples != want {
			t.Fatalf("plan %s: %v %v %v", plan, work.MemoryExamples, found, err)
		}
		examples, err := store.Examples(ctx, work, []pendingString{{Key: "a", SourceText: "Hello"}})
		if err != nil || len(examples) != 1 || len(examples[0]) != 1 || examples[0][0].Target != "Bonjour toi" {
			t.Fatalf("examples: %+v %v", examples, err)
		}
	}

	work, _, err := store.LoadChunk(ctx, job.chunkA)
	if err != nil {
		t.Fatal(err)
	}
	items, err := store.PendingStrings(ctx, work)
	if err != nil || len(items) == 0 {
		t.Fatalf("pending strings: %+v %v", items, err)
	}
	items[0].Examples = []promptctx.TranslationExample{{Source: "Hello you", Target: "Bonjour toi", Score: 82}}
	if err := store.SaveExamples(ctx, work, items); err != nil {
		t.Fatal(err)
	}
	var kept, others string
	if err := pool.QueryRow(ctx, `select
		(select examples::text from file_translation_segments where job_id = $1 and locale = $2 and key = $3),
		(select count(examples)::text from file_translation_segments where job_id = $1)`,
		job.jobID, work.Locale, items[0].Key).Scan(&kept, &others); err != nil {
		t.Fatal(err)
	}
	if kept != `[{"score": 82, "source": "Hello you", "target": "Bonjour toi"}]` || others != "1" {
		t.Fatalf("kept %s on %s strings", kept, others)
	}
}
