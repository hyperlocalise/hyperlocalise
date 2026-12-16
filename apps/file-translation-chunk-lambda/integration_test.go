package main

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		t.Skip("set DATABASE_URL to run file translation chunk database tests")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

type seededJob struct {
	jobID  string
	chunkA string
	chunkB string
	chunkC string
	orgID  string
	runID  string
}

// seedJob makes a running job with two strings in fr-FR, split over chunks A and B, and a third
// queued chunk C so settling a chunk sends the next one.
func seedJob(t *testing.T, pool *pgxpool.Pool) seededJob {
	t.Helper()
	ctx := context.Background()
	var orgID string
	if err := pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Pipeline test') returning id::text`).Scan(&orgID); err != nil {
		t.Fatal(err)
	}
	jobID := "job_pipeline_" + strings.ReplaceAll(orgID[:8], "-", "")
	runID := "wrun_" + jobID
	mustExec(t, pool, `insert into jobs (id, organization_id, kind, input_payload, status, workflow_run_id) values ($1, $2::uuid, 'translation', '{}', 'running', $3)`, jobID, orgID, runID)
	mustExec(t, pool, `insert into file_translation_runs (job_id, organization_id, workflow_run_id, model, source_locale, source_extension, "window", string_count, locale_count, chunks_total, progress_step)
values ($1, $2::uuid, $3, 'openai/test', 'en-US', '.json', 2, 2, 1, 3, 1)`, jobID, orgID, runID)
	mustExec(t, pool, `insert into file_translation_strings (job_id, key, ordinal, source_text) values ($1, 'a', 0, 'Hello'), ($1, 'b', 1, 'Goodbye')`, jobID)
	seeded := seededJob{jobID: jobID, orgID: orgID, runID: runID}
	for i, target := range []*string{&seeded.chunkA, &seeded.chunkB, &seeded.chunkC} {
		status := "sent"
		if i == 2 {
			status = "queued"
		}
		if err := pool.QueryRow(ctx, `insert into file_translation_chunks (job_id, locale, round, status, ordinal, segment_count, system_prompt) values ($1, 'fr-FR', 1, $2, $3, 1, 'p') returning id::text`, jobID, status, i).Scan(target); err != nil {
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

func TestSettleWritesAnswersOnceAndKeepsTheWindowFull(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	work, found, err := store.LoadChunk(ctx, job.chunkA)
	if err != nil || !found || work.Locale != "fr-FR" || work.WorkflowRunID != job.runID || work.JobStatus != "running" {
		t.Fatalf("load chunk: %+v %v %v", work, found, err)
	}
	items, err := store.PendingStrings(ctx, work)
	if err != nil || len(items) != 1 || items[0].Key != "a" || items[0].SourceText != "Hello" {
		t.Fatalf("pending strings: %+v %v", items, err)
	}

	outcome := chunkOutcome{JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", WorkflowRunID: job.runID, Translated: map[string]string{"a": "Bonjour"}, Final: true, InputTokens: 10, OutputTokens: 3}
	first, err := store.Settle(ctx, outcome)
	if err != nil {
		t.Fatal(err)
	}
	if !first.Lease || !first.Settled || first.ChunksSettled != 1 || first.ChunksTotal != 3 || first.NextChunkID != job.chunkC || first.ProgressEvents != 1 {
		t.Fatalf("first settle: %+v", first)
	}

	// A second delivery of the same chunk changes nothing and counts nothing.
	outcome.Translated = map[string]string{"a": "Salut"}
	second, err := store.Settle(ctx, outcome)
	if err != nil {
		t.Fatal(err)
	}
	if second.Settled || second.NextChunkID != "" {
		t.Fatalf("second settle: %+v", second)
	}
	var text, status string
	if err := pool.QueryRow(ctx, `select text, status from file_translation_segments where job_id = $1 and key = 'a'`, job.jobID).Scan(&text, &status); err != nil {
		t.Fatal(err)
	}
	if text != "Bonjour" || status != "translated" {
		t.Fatalf("segment changed after settling: %q %q", text, status)
	}
	var settled int
	var chunkCStatus string
	if err := pool.QueryRow(ctx, `select chunks_settled from file_translation_runs where job_id = $1`, job.jobID).Scan(&settled); err != nil || settled != 1 {
		t.Fatalf("settled count: %d %v", settled, err)
	}
	if err := pool.QueryRow(ctx, `select status from file_translation_chunks where id = $1::uuid`, job.chunkC).Scan(&chunkCStatus); err != nil || chunkCStatus != "sent" {
		t.Fatalf("next chunk: %q %v", chunkCStatus, err)
	}

	var events int
	var payload string
	if err := pool.QueryRow(ctx, `select count(*), max(payload::text) from job_events where job_id = $1 and type = 'locale_progress' and workflow_run_id = $2 and locale = 'fr-FR'`, job.jobID, job.runID).Scan(&events, &payload); err != nil {
		t.Fatal(err)
	}
	if events != 1 || !strings.Contains(payload, `"translatedCount": 1`) || !strings.Contains(payload, `"totalCount": 2`) {
		t.Fatalf("progress events: %d %s", events, payload)
	}
}

func TestSettleFailsWhatIsLeftOnTheLastDelivery(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	// An earlier delivery answered nothing; this final one gives up.
	if _, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkB, Locale: "fr-FR", WorkflowRunID: job.runID, Final: false}); err != nil {
		t.Fatal(err)
	}
	result, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkB, Locale: "fr-FR", WorkflowRunID: job.runID, Final: true})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Settled || !result.ChunkFailed || result.ProgressEvents != 0 {
		t.Fatalf("final settle: %+v", result)
	}
	var status string
	var failed int
	if err := pool.QueryRow(ctx, `select status from file_translation_segments where job_id = $1 and key = 'b'`, job.jobID).Scan(&status); err != nil || status != "failed" {
		t.Fatalf("segment: %q %v", status, err)
	}
	if err := pool.QueryRow(ctx, `select chunks_failed from file_translation_runs where job_id = $1`, job.jobID).Scan(&failed); err != nil || failed != 1 {
		t.Fatalf("failed chunks: %d %v", failed, err)
	}
}

func TestSettleWritesNothingForAnotherRun(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	store := &postgresStore{pool: pool}
	ctx := context.Background()

	mustExec(t, pool, `update jobs set status = 'cancelled' where id = $1`, job.jobID)
	result, err := store.Settle(ctx, chunkOutcome{JobID: job.jobID, ChunkID: job.chunkA, Locale: "fr-FR", WorkflowRunID: job.runID, Translated: map[string]string{"a": "Bonjour"}, Final: true})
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
