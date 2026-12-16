package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// chunkWork is what one chunk needs to be translated.
type chunkWork struct {
	JobID           string
	ChunkID         string
	Locale          string
	Round           int
	Status          string
	SystemPrompt    string
	WorkflowRunID   string
	RunStatus       string
	JobStatus       string
	JobWorkflowRun  string
	Model           string
	SourceLocale    string
	SourceExtension string
	ResumeURL       string
	SentAtUnixMilli int64
}

// pendingString is one string of a chunk that still needs an answer.
type pendingString struct {
	Key        string
	SourceText string
}

// chunkOutcome is what translating a chunk produced. Answers and rejected strings are written
// whatever happens; Final settles the chunk and fails every string still unanswered.
type chunkOutcome struct {
	JobID         string
	ChunkID       string
	Locale        string
	WorkflowRunID string
	Translated    map[string]string
	Failed        []string
	Final         bool
	InputTokens   int
	OutputTokens  int
}

// settleResult is what a settle wrote.
type settleResult struct {
	// Lease is false when the job no longer belongs to the message's workflow run, or is not
	// translating: nothing was written.
	Lease          bool
	Settled        bool
	ChunkFailed    bool
	ChunksSettled  int
	ChunksTotal    int
	NextChunkID    string
	ProgressEvents int
	ResumeURL      string
}

type chunkStore interface {
	LoadChunk(ctx context.Context, chunkID string) (chunkWork, bool, error)
	PendingStrings(ctx context.Context, work chunkWork) ([]pendingString, error)
	Settle(ctx context.Context, outcome chunkOutcome) (settleResult, error)
}

type postgresStore struct {
	pool *pgxpool.Pool
}

const loadChunkSQL = `
select c.job_id, c.id::text, c.locale, c.round, c.status, c.system_prompt,
       r.workflow_run_id, r.status, coalesce(j.status::text, ''), coalesce(j.workflow_run_id, ''),
       r.model, r.source_locale, r.source_extension, coalesce(r.resume_url, ''),
       coalesce((extract(epoch from c.sent_at) * 1000)::bigint, 0)
from file_translation_chunks c
join file_translation_runs r on r.job_id = c.job_id
left join jobs j on j.id = c.job_id
where c.id = $1::uuid`

func (s *postgresStore) LoadChunk(ctx context.Context, chunkID string) (chunkWork, bool, error) {
	var work chunkWork
	err := s.pool.QueryRow(ctx, loadChunkSQL, chunkID).Scan(
		&work.JobID, &work.ChunkID, &work.Locale, &work.Round, &work.Status, &work.SystemPrompt,
		&work.WorkflowRunID, &work.RunStatus, &work.JobStatus, &work.JobWorkflowRun,
		&work.Model, &work.SourceLocale, &work.SourceExtension, &work.ResumeURL, &work.SentAtUnixMilli,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return chunkWork{}, false, nil
	}
	if err != nil {
		return chunkWork{}, false, fmt.Errorf("load chunk: %w", err)
	}
	return work, true, nil
}

const pendingStringsSQL = `
select s.key, st.source_text
from file_translation_segments s
join file_translation_strings st on st.job_id = s.job_id and st.key = s.key
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.status = 'pending'
order by st.ordinal`

func (s *postgresStore) PendingStrings(ctx context.Context, work chunkWork) ([]pendingString, error) {
	rows, err := s.pool.Query(ctx, pendingStringsSQL, work.JobID, work.Locale, work.ChunkID)
	if err != nil {
		return nil, fmt.Errorf("load chunk strings: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (pendingString, error) {
		var item pendingString
		err := row.Scan(&item.Key, &item.SourceText)
		return item, err
	})
}

// Settle writes a chunk's answers and, when the outcome is final, settles the chunk in one
// transaction under the run's row lock: the counts it reads and the progress events it writes
// are then in the order the chunks settled.
func (s *postgresStore) Settle(ctx context.Context, outcome chunkOutcome) (settleResult, error) {
	var result settleResult
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var (
			runID, runStatus, organizationID, resumeURL string
			progressStep, stringCount                   int
			reportedRaw                                 []byte
			jobStatus, jobRunID                         string
		)
		err := tx.QueryRow(ctx, `
select r.workflow_run_id, r.status, r.organization_id::text, coalesce(r.resume_url, ''),
       r.progress_step, r.string_count, r.progress_reported,
       coalesce(j.status::text, ''), coalesce(j.workflow_run_id, '')
from file_translation_runs r
left join jobs j on j.id = r.job_id
where r.job_id = $1
for update of r`, outcome.JobID).Scan(
			&runID, &runStatus, &organizationID, &resumeURL, &progressStep, &stringCount, &reportedRaw,
			&jobStatus, &jobRunID,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock run: %w", err)
		}
		if !holdsLease(runID, runStatus, jobStatus, jobRunID, outcome.WorkflowRunID) {
			return nil
		}
		result.Lease = true
		result.ResumeURL = resumeURL

		if len(outcome.Translated) > 0 {
			keys := make([]string, 0, len(outcome.Translated))
			texts := make([]string, 0, len(outcome.Translated))
			for key, text := range outcome.Translated {
				keys = append(keys, key)
				texts = append(texts, text)
			}
			if _, err := tx.Exec(ctx, `
update file_translation_segments s
set status = 'translated', origin = 'model', text = u.text, attempts = s.attempts + 1, updated_at = now()
from unnest($4::text[], $5::text[]) as u(key, text)
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.key = u.key and s.status = 'pending'`,
				outcome.JobID, outcome.Locale, outcome.ChunkID, keys, texts); err != nil {
				return fmt.Errorf("write answers: %w", err)
			}
		}
		if len(outcome.Failed) > 0 {
			if _, err := tx.Exec(ctx, `
update file_translation_segments
set status = 'failed', attempts = attempts + 1, updated_at = now()
where job_id = $1 and locale = $2 and chunk_id = $3::uuid and key = any($4::text[]) and status = 'pending'`,
				outcome.JobID, outcome.Locale, outcome.ChunkID, outcome.Failed); err != nil {
				return fmt.Errorf("fail rejected strings: %w", err)
			}
		}
		if !outcome.Final {
			return nil
		}

		// Whatever is still pending on the last try fails: the model never answered it.
		if _, err := tx.Exec(ctx, `
update file_translation_segments
set status = 'failed', attempts = attempts + 1, updated_at = now()
where job_id = $1 and locale = $2 and chunk_id = $3::uuid and status = 'pending'`,
			outcome.JobID, outcome.Locale, outcome.ChunkID); err != nil {
			return fmt.Errorf("fail unanswered strings: %w", err)
		}

		var translatedCount, failedCount int
		if err := tx.QueryRow(ctx, `
select count(*) filter (where status = 'translated'), count(*) filter (where status = 'failed')
from file_translation_segments
where job_id = $1 and locale = $2 and chunk_id = $3::uuid`,
			outcome.JobID, outcome.Locale, outcome.ChunkID).Scan(&translatedCount, &failedCount); err != nil {
			return fmt.Errorf("count chunk outcome: %w", err)
		}
		chunkStatus := "done"
		if translatedCount == 0 && failedCount > 0 {
			chunkStatus = "failed"
		}
		tag, err := tx.Exec(ctx, `
update file_translation_chunks
set status = $2, translated_count = $3, failed_count = $4,
    input_tokens = input_tokens + $5, output_tokens = output_tokens + $6, completed_at = now()
where id = $1::uuid and status in ('queued', 'sent')`,
			outcome.ChunkID, chunkStatus, translatedCount, failedCount, outcome.InputTokens, outcome.OutputTokens)
		if err != nil {
			return fmt.Errorf("settle chunk: %w", err)
		}
		if tag.RowsAffected() == 0 {
			// Another delivery settled it first: count nothing twice.
			return nil
		}
		result.Settled = true
		result.ChunkFailed = chunkStatus == "failed"

		failedIncrement := 0
		if result.ChunkFailed {
			failedIncrement = 1
		}
		if err := tx.QueryRow(ctx, `
update file_translation_runs
set chunks_settled = chunks_settled + 1, chunks_failed = chunks_failed + $2,
    last_progress_at = now(), updated_at = now()
where job_id = $1
returning chunks_settled, chunks_total`, outcome.JobID, failedIncrement).Scan(&result.ChunksSettled, &result.ChunksTotal); err != nil {
			return fmt.Errorf("count settled chunk: %w", err)
		}

		events, err := writeLocaleProgress(ctx, tx, progressInput{
			JobID:          outcome.JobID,
			OrganizationID: organizationID,
			WorkflowRunID:  runID,
			Locale:         outcome.Locale,
			StringCount:    stringCount,
			ProgressStep:   progressStep,
			ReportedRaw:    reportedRaw,
		})
		if err != nil {
			return err
		}
		result.ProgressEvents = events

		// Keep the window full: send the next chunk in file order in this chunk's place.
		err = tx.QueryRow(ctx, `
update file_translation_chunks
set status = 'sent', sent_at = now()
where id = (
  select id from file_translation_chunks
  where job_id = $1 and status = 'queued'
  order by round, ordinal
  limit 1
  for update skip locked
)
returning id::text`, outcome.JobID).Scan(&result.NextChunkID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("claim next chunk: %w", err)
		}
		return nil
	})
	return result, err
}

// holdsLease reports whether a message still speaks for the job: the run and the job both belong
// to its workflow run, the job is running and the run is translating.
func holdsLease(runID, runStatus, jobStatus, jobRunID, messageRunID string) bool {
	if runID != messageRunID || runStatus != "translating" {
		return false
	}
	if jobStatus != "running" {
		return false
	}
	return jobRunID == "" || jobRunID == messageRunID
}

type progressInput struct {
	JobID          string
	OrganizationID string
	WorkflowRunID  string
	Locale         string
	StringCount    int
	ProgressStep   int
	ReportedRaw    []byte
}

// writeLocaleProgress records a locale_progress event when the locale's settled count has moved
// at least one progress step since the last one, or reached every string. The caller holds the
// run's row lock, so counts never go backwards between events.
func writeLocaleProgress(ctx context.Context, tx pgx.Tx, input progressInput) (int, error) {
	var settled int
	if err := tx.QueryRow(ctx, `
select count(*) from file_translation_segments
where job_id = $1 and locale = $2 and status in ('prefilled', 'translated', 'accepted', 'review')`,
		input.JobID, input.Locale).Scan(&settled); err != nil {
		return 0, fmt.Errorf("count locale progress: %w", err)
	}
	reported := map[string]int{}
	if len(input.ReportedRaw) > 0 {
		_ = json.Unmarshal(input.ReportedRaw, &reported)
	}
	if !shouldReportProgress(settled, reported[input.Locale], input.ProgressStep, input.StringCount) {
		return 0, nil
	}
	payload, err := json.Marshal(map[string]int{"translatedCount": settled, "totalCount": input.StringCount})
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `
insert into job_events (job_id, organization_id, workflow_run_id, type, locale, payload)
values ($1, $2::uuid, $3, 'locale_progress', $4, $5::jsonb)`,
		input.JobID, input.OrganizationID, input.WorkflowRunID, input.Locale, payload); err != nil {
		return 0, fmt.Errorf("record locale progress: %w", err)
	}
	if _, err := tx.Exec(ctx, `
update file_translation_runs
set progress_reported = progress_reported || jsonb_build_object($2::text, $3::int)
where job_id = $1`, input.JobID, input.Locale, settled); err != nil {
		return 0, fmt.Errorf("remember locale progress: %w", err)
	}
	return 1, nil
}

func shouldReportProgress(settled, lastReported, step, total int) bool {
	if settled <= lastReported {
		return false
	}
	if step < 1 {
		step = 1
	}
	return settled == total || settled-lastReported >= step
}
