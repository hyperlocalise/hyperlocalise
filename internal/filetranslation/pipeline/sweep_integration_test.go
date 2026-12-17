package pipeline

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
		t.Skip("set DATABASE_URL to run file translation pipeline database tests")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func mustExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// seedRun makes a job with a run in runStatus, its job in jobStatus, owned by the run unless
// jobRunID says otherwise.
func seedRun(t *testing.T, pool *pgxpool.Pool, orgID, name, runStatus, jobStatus, jobRunID string) (jobID, runID string) {
	t.Helper()
	jobID = "job_sweep_" + name + "_" + strings.ReplaceAll(orgID[:8], "-", "")
	runID = "ftp_" + jobID
	if jobRunID == "" {
		jobRunID = runID
	}
	mustExec(t, pool, `insert into jobs (id, organization_id, kind, input_payload, status, workflow_run_id) values ($1, $2::uuid, 'translation', '{}', $3, $4)`, jobID, orgID, jobStatus, jobRunID)
	mustExec(t, pool, `insert into file_translation_runs (job_id, organization_id, workflow_run_id, status, model, source_locale, source_extension, chunks_total)
values ($1, $2::uuid, $3, $4, 'openai/test', 'en-US', '.json', 1)`, jobID, orgID, runID, runStatus)
	return jobID, runID
}

func seedChunk(t *testing.T, pool *pgxpool.Pool, jobID, sentAt, receivedAt string) string {
	t.Helper()
	var id string
	if err := pool.QueryRow(context.Background(), `
insert into file_translation_chunks (job_id, locale, status, ordinal, segment_count, prompt_input, sent_at, received_at)
values ($1, 'fr-FR', 'queued', 0, 1, '{}', `+sentAt+`, `+receivedAt+`) returning id::text`, jobID).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestSweepQueries(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	var orgID string
	if err := pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Sweep test') returning id::text`).Scan(&orgID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		mustExec(t, pool, `delete from jobs where organization_id = $1::uuid`, orgID)
		mustExec(t, pool, `delete from organizations where id = $1::uuid`, orgID)
	})

	active, _ := seedRun(t, pool, orgID, "active", RunTranslating, "running", "")
	unsent := seedChunk(t, pool, active, "null", "null")
	lost := seedChunk(t, pool, active, "now() - interval '2 hours'", "now() - interval '1 hour'")
	neverReceived := seedChunk(t, pool, active, "now() - interval '2 hours'", "null")       // send failed or went to the dead-letter queue
	seedChunk(t, pool, active, "now() - interval '1 minute'", "null")                       // waiting in the queue
	seedChunk(t, pool, active, "now() - interval '2 hours'", "now() - interval '1 minute'") // being translated

	stalled, _ := seedRun(t, pool, orgID, "stalled", RunTranslating, "running", "")
	mustExec(t, pool, `update file_translation_runs set last_progress_at = now() - interval '2 hours' where job_id = $1`, stalled)

	finishing, _ := seedRun(t, pool, orgID, "finishing", RunFinishing, "running", "")
	mustExec(t, pool, `update file_translation_runs set finish_requested_at = now() - interval '1 hour', finish_started_at = now() - interval '1 hour' where job_id = $1`, finishing)
	stuckFinish, _ := seedRun(t, pool, orgID, "oldfinish", RunFinishing, "running", "")
	mustExec(t, pool, `update file_translation_runs set finish_requested_at = now() - interval '1 hour', finish_started_at = now() - interval '4 hours' where job_id = $1`, stuckFinish)
	stuckPrepare, _ := seedRun(t, pool, orgID, "oldprepare", RunPreparing, "running", "")
	mustExec(t, pool, `update file_translation_runs set updated_at = now() - interval '2 hours' where job_id = $1`, stuckPrepare)

	cancelled, _ := seedRun(t, pool, orgID, "cancelled", RunTranslating, "cancelled", "")
	seedChunk(t, pool, cancelled, "null", "null")
	retried, _ := seedRun(t, pool, orgID, "retried", RunTranslating, "running", "ftp_newer")

	closed, err := CloseAbandonedRuns(ctx, pool)
	if err != nil || closed < 2 {
		t.Fatalf("close abandoned: %d %v", closed, err)
	}
	for _, jobID := range []string{cancelled, retried} {
		var status string
		if err := pool.QueryRow(ctx, `select status from file_translation_runs where job_id = $1`, jobID).Scan(&status); err != nil || status != RunCancelled {
			t.Fatalf("%s: %q %v", jobID, status, err)
		}
	}

	chunks, err := ChunksToResend(ctx, pool)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, chunk := range chunks {
		if chunk.OrganizationID == orgID {
			got[chunk.ChunkID] = true
		}
	}
	if len(got) != 3 || !got[unsent] || !got[lost] || !got[neverReceived] {
		t.Fatalf("expected only the unsent, lost and never received chunks, got %v", got)
	}
	again, err := ChunksToResend(ctx, pool)
	if err != nil {
		t.Fatal(err)
	}
	for _, chunk := range again {
		if chunk.OrganizationID == orgID {
			t.Fatalf("a resent chunk must wait before it is resent again: %+v", chunk)
		}
	}

	stalledRuns, err := StalledRuns(ctx, pool)
	if err != nil || !containsJob(stalledRuns, stalled) || containsJob(stalledRuns, active) {
		t.Fatalf("stalled: %+v %v", stalledRuns, err)
	}
	finishes, err := FinishesToResend(ctx, pool)
	if err != nil || !containsJob(finishes, finishing) || containsJob(finishes, stuckFinish) || containsJob(finishes, stalled) {
		t.Fatalf("finishes: %+v %v", finishes, err)
	}
	toFail, err := RunsToFail(ctx, pool)
	if err != nil || !containsJob(toFail, stuckFinish) || !containsJob(toFail, stuckPrepare) || containsJob(toFail, finishing) {
		t.Fatalf("to fail: %+v %v", toFail, err)
	}

	// RequestFinish moves a translating run once.
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	first, err := RequestFinish(ctx, tx, active, "ftp_"+active)
	if err != nil {
		t.Fatal(err)
	}
	second, err := RequestFinish(ctx, tx, active, "ftp_"+active)
	if err != nil || !first || second {
		t.Fatalf("request finish: %v %v %v", first, second, err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

func containsJob(refs []RunRef, jobID string) bool {
	for _, ref := range refs {
		if ref.JobID == jobID {
			return true
		}
	}
	return false
}
