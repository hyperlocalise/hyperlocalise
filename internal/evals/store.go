package evals

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// DB is what the queries need; a pool and a transaction both satisfy it.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

type store struct{ pool *pgxpool.Pool }

// run is what working through a run needs to know about it.
type run struct {
	ID             string
	OrganizationID string
	// CreatedBy is empty once the person is gone.
	CreatedBy    string
	ProjectID    string
	TestSetID    string
	SourceLocale string
	TargetLocale string
	Status       string
	JudgeModel   string
	Context      RunContext
	Baseline     Version
	Candidate    Version
}

func (s store) loadRun(ctx context.Context, runID string) (run, bool, error) {
	var r run
	var rawContext []byte
	err := s.pool.QueryRow(ctx, `
select r.id::text, r.organization_id::text, coalesce(r.created_by_user_id::text, ''), r.project_id, r.test_set_id::text, s.source_locale, s.target_locale,
  r.status, r.judge_model, r.context,
  b.id::text, b.model, coalesce(b.base_prompt, ''), b.instructions, b.example_count,
  c.id::text, c.model, coalesce(c.base_prompt, ''), c.instructions, c.example_count
from eval_runs r
join eval_test_sets s on s.id = r.test_set_id
join eval_versions b on b.id = r.baseline_version_id
join eval_versions c on c.id = r.candidate_version_id
where r.id = $1::uuid`, runID).Scan(
		&r.ID, &r.OrganizationID, &r.CreatedBy, &r.ProjectID, &r.TestSetID, &r.SourceLocale, &r.TargetLocale,
		&r.Status, &r.JudgeModel, &rawContext,
		&r.Baseline.ID, &r.Baseline.Model, &r.Baseline.BasePrompt, &r.Baseline.Instructions, &r.Baseline.ExampleCount,
		&r.Candidate.ID, &r.Candidate.Model, &r.Candidate.BasePrompt, &r.Candidate.Instructions, &r.Candidate.ExampleCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return run{}, false, nil
	}
	if err != nil {
		return run{}, false, fmt.Errorf("read run: %w", err)
	}
	if err := json.Unmarshal(rawContext, &r.Context); err != nil {
		return run{}, false, fmt.Errorf("read run context: %w", err)
	}
	return r, true, nil
}

// commitPlan saves what prepare worked out and splits the test set into chunks. ok is false when
// the run is no longer being prepared.
func (s store) commitPlan(ctx context.Context, r run, promptVersion string) (chunkIDs []string, ok bool, err error) {
	rawContext, err := json.Marshal(r.Context)
	if err != nil {
		return nil, false, err
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
update eval_runs r
set status = 'running', context = $2::jsonb, prompt_version = $3, last_progress_at = now(),
  chunks_total = (select ceil(s.string_count::numeric / $4)::int from eval_test_sets s where s.id = r.test_set_id)
where r.id = $1::uuid and r.status = 'preparing'`, r.ID, string(rawContext), promptVersion, ChunkSize)
		if err != nil {
			return fmt.Errorf("start run: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		ok = true
		rows, err := tx.Query(ctx, `
insert into eval_chunks (run_id, ordinal)
select r.id, n from eval_runs r cross join generate_series(0, r.chunks_total - 1) n
where r.id = $1::uuid
returning id::text`, r.ID)
		if err != nil {
			return fmt.Errorf("plan chunks: %w", err)
		}
		chunkIDs, err = pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return fmt.Errorf("plan chunks: %w", err)
		}
		return nil
	})
	return chunkIDs, ok, err
}

// testString is a string of the test set with what earlier deliveries of its chunk saved.
type testString struct {
	ID, Key, SourceExtension, SourceText, ReferenceText string
	result
}

// result is what is known about a string so far.
type result struct {
	Baseline  *Answer
	Candidate *Answer
	// The winner the judge named when the baseline, or the candidate, was shown first.
	JudgeBaselineFirst  string
	JudgeCandidateFirst string
	// Problem and Reason say what the judge found wrong with the losing translation. Until there is
	// a winner they are those of the first verdict.
	Problem, Reason string
	Winner          string
	DecidedBy       string
	FailureCode     string
	// ReferenceFromAI means that the approved text is an AI draft nobody changed.
	ReferenceFromAI bool
	// ReferenceLength is how many characters the approved text has. Only endRun reads it.
	ReferenceLength int
}

// settled reports whether the string needs no more work.
func (r result) settled() bool { return r.Winner != "" || r.FailureCode != "" }

// receiveChunk marks a chunk as being worked on and reads its strings. found is false when the
// chunk is settled or is not the run's.
func (s store) receiveChunk(ctx context.Context, runID, chunkID string) (strings []testString, usage ChunkUsage, found bool, err error) {
	var ordinal int
	var rawUsage []byte
	err = s.pool.QueryRow(ctx, `
update eval_chunks set active_at = now()
where id = $2::uuid and run_id = $1::uuid and status = 'queued'
returning ordinal, usage`, runID, chunkID).Scan(&ordinal, &rawUsage)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, usage, false, nil
	}
	if err != nil {
		return nil, usage, false, fmt.Errorf("receive chunk: %w", err)
	}
	// On its own: saveChunk locks the run before the chunk.
	if _, err := s.pool.Exec(ctx, `update eval_runs set last_progress_at = now() where id = $1::uuid`, runID); err != nil {
		return nil, usage, false, fmt.Errorf("receive chunk: %w", err)
	}
	if err := json.Unmarshal(rawUsage, &usage); err != nil {
		return nil, usage, false, fmt.Errorf("read chunk usage: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
select t.id::text, t.key, t.source_extension, t.source_text, t.reference_text,
  e.baseline, e.candidate, coalesce(e.judge_baseline_first, ''), coalesce(e.judge_candidate_first, ''),
  coalesce(e.problem, ''), coalesce(e.reason, ''),
  coalesce(e.winner, ''), coalesce(e.decided_by, ''), coalesce(e.failure_code, ''), `+referenceFromAI+`
from eval_runs r
join eval_test_strings t on t.test_set_id = r.test_set_id and t.ordinal >= $2 and t.ordinal < $3
left join eval_results e on e.run_id = r.id and e.test_string_id = t.id
where r.id = $1::uuid
order by t.ordinal`, runID, ordinal*ChunkSize, (ordinal+1)*ChunkSize)
	if err != nil {
		return nil, usage, false, fmt.Errorf("read strings: %w", err)
	}
	strings, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (testString, error) {
		var t testString
		err := row.Scan(&t.ID, &t.Key, &t.SourceExtension, &t.SourceText, &t.ReferenceText,
			&t.Baseline, &t.Candidate, &t.JudgeBaselineFirst, &t.JudgeCandidateFirst, &t.Problem, &t.Reason,
			&t.Winner, &t.DecidedBy, &t.FailureCode, &t.ReferenceFromAI)
		return t, err
	})
	if err != nil {
		return nil, usage, false, fmt.Errorf("read strings: %w", err)
	}
	return strings, usage, true, nil
}

// codeCancelled stops a chunk whose run has ended.
const codeCancelled = "run_ended"

// reserveCall counts a model call before it is made. It refuses one with a StopError when AI is
// off, the run has ended or its calls are used up.
func (s store) reserveCall(ctx context.Context, r run) error {
	disabledBy, err := aipolicy.Read(ctx, s.pool, r.OrganizationID, r.ProjectID)
	if err != nil {
		return err
	}
	if disabledBy != aipolicy.On {
		return chunktranslate.ErrAIDisabled
	}
	tag, err := s.pool.Exec(ctx, `
update eval_runs set calls_used = calls_used + 1
where id = $1::uuid and status = 'running' and calls_used < call_limit`, r.ID)
	if err != nil {
		return fmt.Errorf("reserve call: %w", err)
	}
	if tag.RowsAffected() > 0 {
		return nil
	}
	var status string
	if err := s.pool.QueryRow(ctx, `select status from eval_runs where id = $1::uuid`, r.ID).Scan(&status); err != nil {
		return fmt.Errorf("read run status: %w", err)
	}
	if status != RunRunning {
		return &chunktranslate.StopError{Code: codeCancelled}
	}
	return &chunktranslate.StopError{Code: CodeCallLimit}
}

// saved says what saving a chunk did.
type saved struct {
	// Saved is false when the run has ended or another delivery settled the chunk.
	Saved bool
	// Summary is set when this chunk was the run's last.
	Summary *Summary
}

// saveChunk writes the chunk's results so far. A settled chunk is final, and the run's last one
// also writes the run's result.
func (s store) saveChunk(ctx context.Context, runID, chunkID string, strings []testString, usage ChunkUsage, settled bool) (saved, error) {
	var out saved
	rawUsage, err := json.Marshal(usage)
	if err != nil {
		return out, err
	}
	status := "queued"
	if settled {
		status = "done"
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// The run's row orders the chunks that settle at the same time.
		var total, done int
		err := tx.QueryRow(ctx, `
select chunks_total, chunks_settled from eval_runs where id = $1::uuid and status = 'running' for update`, runID).Scan(&total, &done)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock run: %w", err)
		}
		tag, err := tx.Exec(ctx, `
update eval_chunks set status = $3, usage = $4::jsonb
where id = $2::uuid and run_id = $1::uuid and status = 'queued'`, runID, chunkID, status, string(rawUsage))
		if err != nil {
			return fmt.Errorf("save chunk: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		if err := writeResults(ctx, tx, runID, chunkID, strings); err != nil {
			return err
		}
		out.Saved = true
		if settled {
			done++
		}
		if _, err := tx.Exec(ctx, `
update eval_runs set chunks_settled = $2, last_progress_at = now() where id = $1::uuid`, runID, done); err != nil {
			return fmt.Errorf("save progress: %w", err)
		}
		if settled && done >= total {
			summary, err := endRun(ctx, tx, runID, RunDone, "")
			out.Summary = &summary
			return err
		}
		return nil
	})
	return out, err
}

func writeResults(ctx context.Context, tx pgx.Tx, runID, chunkID string, strings []testString) error {
	n := len(strings)
	ids, first, second := make([]string, n), make([]string, n), make([]string, n)
	problems, reasons := make([]string, n), make([]string, n)
	winners, deciders, codes := make([]string, n), make([]string, n), make([]string, n)
	baselines, candidates := make([]*string, n), make([]*string, n)
	for i, t := range strings {
		ids[i], first[i], second[i] = t.ID, t.JudgeBaselineFirst, t.JudgeCandidateFirst
		problems[i], reasons[i] = t.Problem, t.Reason
		winners[i], deciders[i], codes[i] = t.Winner, t.DecidedBy, t.FailureCode
		var err error
		if baselines[i], err = answerJSON(t.Baseline); err != nil {
			return err
		}
		if candidates[i], err = answerJSON(t.Candidate); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `
insert into eval_results (run_id, test_string_id, chunk_id, baseline, candidate, judge_baseline_first, judge_candidate_first, winner, decided_by, failure_code, problem, reason)
select $1::uuid, id, $2::uuid, baseline::jsonb, candidate::jsonb, nullif(judge_first, ''), nullif(judge_second, ''), nullif(winner, ''), nullif(decided_by, ''), nullif(failure_code, ''), nullif(problem, ''), nullif(reason, '')
from unnest($3::uuid[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::text[])
  as r(id, baseline, candidate, judge_first, judge_second, winner, decided_by, failure_code, problem, reason)
on conflict (run_id, test_string_id) do update set
  baseline = excluded.baseline, candidate = excluded.candidate,
  judge_baseline_first = excluded.judge_baseline_first, judge_candidate_first = excluded.judge_candidate_first,
  winner = excluded.winner, decided_by = excluded.decided_by, failure_code = excluded.failure_code,
  problem = excluded.problem, reason = excluded.reason`,
		runID, chunkID, ids, baselines, candidates, first, second, winners, deciders, codes, problems, reasons); err != nil {
		return fmt.Errorf("save results: %w", err)
	}
	return nil
}

func answerJSON(answer *Answer) (*string, error) {
	if answer == nil {
		return nil, nil
	}
	raw, err := json.Marshal(answer)
	text := string(raw)
	return &text, err
}

// endRun works out the run's result from what was saved and ends it.
func endRun(ctx context.Context, tx pgx.Tx, runID, status, failureCode string) (Summary, error) {
	var total int
	if err := tx.QueryRow(ctx, `
select s.string_count from eval_runs r join eval_test_sets s on s.id = r.test_set_id where r.id = $1::uuid`, runID).Scan(&total); err != nil {
		return Summary{}, fmt.Errorf("count strings: %w", err)
	}
	var usage ChunkUsage
	rows, err := tx.Query(ctx, `select usage from eval_chunks where run_id = $1::uuid`, runID)
	if err != nil {
		return Summary{}, fmt.Errorf("read usage: %w", err)
	}
	var chunk ChunkUsage
	if _, err := pgx.ForEachRow(rows, []any{&chunk}, func() error {
		usage = usage.plus(chunk)
		chunk = ChunkUsage{}
		return nil
	}); err != nil {
		return Summary{}, fmt.Errorf("read usage: %w", err)
	}
	rows, err = tx.Query(ctx, `
select coalesce(e.winner, ''), coalesce(e.failure_code, ''), coalesce(e.problem, ''), e.baseline, e.candidate, `+referenceFromAI+`, char_length(t.reference_text)
from eval_results e join eval_test_strings t on t.id = e.test_string_id
where e.run_id = $1::uuid`, runID)
	if err != nil {
		return Summary{}, fmt.Errorf("read results: %w", err)
	}
	results, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (result, error) {
		var r result
		err := row.Scan(&r.Winner, &r.FailureCode, &r.Problem, &r.Baseline, &r.Candidate, &r.ReferenceFromAI, &r.ReferenceLength)
		return r, err
	})
	if err != nil {
		return Summary{}, fmt.Errorf("read results: %w", err)
	}
	summary := summarize(total, results, usage)
	raw, err := json.Marshal(summary)
	if err != nil {
		return Summary{}, err
	}
	if _, err := tx.Exec(ctx, `
update eval_runs set status = $2, failure_code = nullif($3, ''), summary = $4::jsonb, completed_at = now()
where id = $1::uuid`, runID, status, failureCode, string(raw)); err != nil {
		return Summary{}, fmt.Errorf("end run: %w", err)
	}
	return summary, nil
}

// failPreparing fails a run that could not be prepared.
func (s store) failPreparing(ctx context.Context, runID, code string) error {
	_, err := s.pool.Exec(ctx, `
update eval_runs set status = 'failed', failure_code = $2, completed_at = now()
where id = $1::uuid and status = 'preparing'`, runID, code)
	return err
}

// The sweeper's waits. They are longer than the queue's visibility timeout (30 minutes), so that a
// message that will still be delivered is not doubled.
const (
	chunkLostAfter    = "45 minutes"
	prepareLostAfter  = "2 hours"
	runStalledAfter   = "24 hours"
	maxSwept          = 200
	validationFailure = joblifecycle.CauseValidationFailed
)

// lostChunks claims the chunks nothing is working on any more.
func (s store) lostChunks(ctx context.Context) ([]Message, error) {
	rows, err := s.pool.Query(ctx, `
update eval_chunks set active_at = now()
where id in (
  select c.id from eval_runs r
  join eval_chunks c on c.run_id = r.id and c.status = 'queued'
  where r.status = 'running' and r.last_progress_at < now() - $1::interval
    and (c.active_at is null or c.active_at < now() - $1::interval)
  order by r.last_progress_at, c.ordinal
  limit $2
)
returning run_id::text, id::text`, chunkLostAfter, maxSwept)
	if err != nil {
		return nil, fmt.Errorf("find lost chunks: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Message, error) {
		message := Message{Kind: KindChunk}
		return message, row.Scan(&message.RunID, &message.ChunkID)
	})
}

// failUnprepared fails the runs whose preparation was lost.
func (s store) failUnprepared(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx, `
update eval_runs set status = 'failed', failure_code = $1, completed_at = now()
where status = 'preparing' and started_at is not null and last_progress_at < now() - $2::interval`, CodePrepareTimedOut, prepareLostAfter)
	if err != nil {
		return 0, fmt.Errorf("fail unprepared runs: %w", err)
	}
	return tag.RowsAffected(), nil
}

// failStalled ends the runs that take too long, with the result of what was compared.
func (s store) failStalled(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `
select id::text from eval_runs where status = 'running' and started_at < now() - $1::interval limit $2`, runStalledAfter, maxSwept)
	if err != nil {
		return 0, fmt.Errorf("find stalled runs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return 0, fmt.Errorf("find stalled runs: %w", err)
	}
	failed := 0
	for _, id := range ids {
		if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			var locked bool
			err := tx.QueryRow(ctx, `select true from eval_runs where id = $1::uuid and status = 'running' for update`, id).Scan(&locked)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			if _, err := endRun(ctx, tx, id, RunFailed, CodeStalled); err != nil {
				return err
			}
			failed++
			return nil
		}); err != nil {
			return failed, fmt.Errorf("end stalled run: %w", err)
		}
	}
	return failed, nil
}
