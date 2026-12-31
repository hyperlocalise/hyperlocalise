package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// chunkWork is what one chunk needs to be translated.
type chunkWork struct {
	JobID             string
	ChunkID           string
	Locale            string
	Status            string
	Prompt            promptctx.ChunkPrompt
	RetryFeedback     []string
	RunID             string
	RunStatus         string
	JobStatus         string
	JobRunID          string
	OrganizationID    string
	Model             string
	SourceLocale      string
	SourceExtension   string
	StrictTerminology bool
	// MemoryExamples is whether the model sees similar translations from the project's memories.
	MemoryExamples bool
	// Which project and file the chunk belongs to, for the logs. StoredFileID is the uploaded file,
	// SourceFileID the project file it is a version of. Each may be "".
	ProjectID    string
	StoredFileID string
	SourceFileID string
	// AIDisabledBy is set when AI was switched off after the run started.
	AIDisabledBy aipolicy.DisabledBy
}

// translation is the part of the work the shared translation needs.
func (w chunkWork) translation() chunktranslate.Work {
	return chunktranslate.Work{
		Locale: w.Locale, SourceLocale: w.SourceLocale, SourceExtension: w.SourceExtension, Model: w.Model,
		Prompt: w.Prompt, RetryFeedback: w.RetryFeedback, StrictTerminology: w.StrictTerminology,
	}
}

type (
	pendingString   = chunktranslate.PendingString
	segmentDecision = chunktranslate.Decision
	chunkResult     = chunktranslate.Result
	translateFunc   = chunktranslate.Func
)

// chunkOutcome is what translating a chunk produced. Decisions are written whatever happens;
// Final settles the chunk and fails every string still pending.
type chunkOutcome struct {
	JobID     string
	ChunkID   string
	Locale    string
	RunID     string
	Decisions []segmentDecision
	// Unanswered is why the model gave no answer for a string still pending, by key.
	Unanswered    map[string]string
	RetryFeedback []string
	Final         bool
	// Retry is the attempt the chunk waits for; nil when the outcome is final.
	Retry        *chunkRetry
	InputTokens  int
	OutputTokens int
}

// chunkRetry is the payload of a locale_retrying event (job-events-contract.ts).
type chunkRetry struct {
	// Cause is why most of the unanswered strings have no answer.
	Cause string `json:"cause"`
	// Attempt is the attempt that comes next: the first retry is attempt 2.
	Attempt       int       `json:"attempt"`
	MaxAttempts   int       `json:"maxAttempts"`
	NextAttemptAt time.Time `json:"nextAttemptAt"`
}

// settleResult is what a settle wrote.
type settleResult struct {
	// Lease is false when the job no longer belongs to the message's run, or is not translating:
	// nothing was written.
	Lease           bool
	Settled         bool
	ChunkFailed     bool
	ChunksSettled   int
	ChunksTotal     int
	ProgressEvents  int
	RetryEvents     int
	FinishRequested bool
	// SaveRequested is true when the job's project file can take strings finished since the last
	// time: a message to the finish Lambda saves them.
	SaveRequested  bool
	OrganizationID string
}

type chunkStore interface {
	LoadChunk(ctx context.Context, chunkID string) (chunkWork, bool, error)
	MarkReceived(ctx context.Context, chunkID string) error
	PendingStrings(ctx context.Context, work chunkWork) ([]pendingString, error)
	// Examples are approved translations similar to each string, in the order of items.
	Examples(ctx context.Context, work chunkWork, items []pendingString) ([][]promptctx.TranslationExample, error)
	// SaveExamples keeps the examples each string is translated with, so the editor can show them.
	SaveExamples(ctx context.Context, work chunkWork, items []pendingString) error
	// AIDisabledBy reads the switches again, before each call to the model.
	AIDisabledBy(ctx context.Context, work chunkWork) (aipolicy.DisabledBy, error)
	Settle(ctx context.Context, outcome chunkOutcome) (settleResult, error)
}

type postgresStore struct {
	pool *pgxpool.Pool
}

func (s *postgresStore) AIDisabledBy(ctx context.Context, work chunkWork) (aipolicy.DisabledBy, error) {
	return aipolicy.Read(ctx, s.pool, work.OrganizationID, work.ProjectID)
}

var loadChunkSQL = `
select c.job_id, c.id::text, c.locale, c.status, c.prompt_input, c.retry_feedback,
       r.workflow_run_id, r.status, coalesce(j.status::text, ''), coalesce(j.workflow_run_id, ''),
       r.organization_id::text, coalesce(nullif(r.plan->'localeModels'->>c.locale, ''), r.model), r.source_locale, r.source_extension, r.strict_terminology,
       coalesce((r.plan->'pretranslation'->>'memoryExamples')::boolean, false)
         and not coalesce((r.plan->>'ignoreTranslationMemory')::boolean, false),
       coalesce(j.project_id::text, ''), coalesce(r.plan->>'sourceFileId', ''), coalesce(r.plan->>'repositorySourceFileId', ''),
       coalesce(` + aipolicy.Level("o", "t", "p") + `, '')
from file_translation_chunks c
join file_translation_runs r on r.job_id = c.job_id
left join jobs j on j.id = c.job_id
left join organizations o on o.id = r.organization_id
left join projects p on p.id = j.project_id and p.organization_id = o.id
left join teams t on t.id = p.team_id
where c.id = $1::uuid`

func (s *postgresStore) LoadChunk(ctx context.Context, chunkID string) (chunkWork, bool, error) {
	var (
		work                   chunkWork
		promptRaw, feedbackRaw []byte
	)
	err := s.pool.QueryRow(ctx, loadChunkSQL, chunkID).Scan(
		&work.JobID, &work.ChunkID, &work.Locale, &work.Status, &promptRaw, &feedbackRaw,
		&work.RunID, &work.RunStatus, &work.JobStatus, &work.JobRunID,
		&work.OrganizationID, &work.Model, &work.SourceLocale, &work.SourceExtension, &work.StrictTerminology, &work.MemoryExamples,
		&work.ProjectID, &work.StoredFileID, &work.SourceFileID, &work.AIDisabledBy,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return chunkWork{}, false, nil
	}
	if err != nil {
		return chunkWork{}, false, fmt.Errorf("load chunk: %w", err)
	}
	if err := json.Unmarshal(promptRaw, &work.Prompt); err != nil {
		return chunkWork{}, false, fmt.Errorf("read chunk prompt: %w", err)
	}
	if len(feedbackRaw) > 0 {
		if err := json.Unmarshal(feedbackRaw, &work.RetryFeedback); err != nil {
			return chunkWork{}, false, fmt.Errorf("read chunk feedback: %w", err)
		}
	}
	return work, true, nil
}

func (s *postgresStore) MarkReceived(ctx context.Context, chunkID string) error {
	return pipeline.MarkChunkReceived(ctx, s.pool, chunkID)
}

// While a new job is translating, PostgreSQL has no statistics for it and expects each part of the
// job to be one row. A plain join then walks every string of the job to find the chunk's few. This
// starts from the chunk's index whatever the statistics say: only the chunk's ID is in the
// materialized part, and `offset 0` keeps the source text a lookup for each string found.
const pendingStringsSQL = `
with chunk_segments as materialized (
  select job_id, locale, key, status, attempts, glossary_retried
  from file_translation_segments
  where chunk_id = $3::uuid
)
select s.key, st.source_text, s.attempts, s.glossary_retried
from chunk_segments s
cross join lateral (
  select ordinal, source_text
  from file_translation_strings
  where job_id = s.job_id and key = s.key
  offset 0
) st
where s.job_id = $1 and s.locale = $2 and s.status = 'pending'
order by st.ordinal`

func (s *postgresStore) PendingStrings(ctx context.Context, work chunkWork) ([]pendingString, error) {
	rows, err := s.pool.Query(ctx, pendingStringsSQL, work.JobID, work.Locale, work.ChunkID)
	if err != nil {
		return nil, fmt.Errorf("load chunk strings: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (pendingString, error) {
		var item pendingString
		err := row.Scan(&item.Key, &item.SourceText, &item.Attempts, &item.GlossaryRetried)
		return item, err
	})
}

func (s *postgresStore) Examples(ctx context.Context, work chunkWork, items []pendingString) ([][]promptctx.TranslationExample, error) {
	texts := make([]string, len(items))
	for i, item := range items {
		texts[i] = item.SourceText
	}
	return projecttm.SimilarTranslations(ctx, s.pool, projecttm.ExampleSearch{
		ProjectID: work.ProjectID, SourceLocale: work.SourceLocale, TargetLocale: work.Locale,
		Texts: texts, Limit: projecttm.JobExamples,
	})
}

func (s *postgresStore) SaveExamples(ctx context.Context, work chunkWork, items []pendingString) error {
	type row struct {
		Key      string                         `json:"key"`
		Examples []promptctx.TranslationExample `json:"examples"`
	}
	rows := make([]row, 0, len(items))
	for _, item := range items {
		if len(item.Examples) > 0 {
			rows = append(rows, row{Key: item.Key, Examples: item.Examples})
		}
	}
	if len(rows) == 0 {
		return nil
	}
	payload, err := json.Marshal(rows)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `
update file_translation_segments s
set examples = u.examples
from jsonb_to_recordset($4::jsonb) as u(key text, examples jsonb)
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.key = u.key and s.status = 'pending'`,
		work.JobID, work.Locale, work.ChunkID, payload)
	return err
}

type decisionRow struct {
	Key             string  `json:"key"`
	Status          string  `json:"status"`
	Text            *string `json:"text"`
	FromSource      bool    `json:"from_source"`
	GlossaryRetried bool    `json:"glossary_retried"`
	FailureCode     string  `json:"failure_code"`
	Asked           int     `json:"asked"`
}

// Settle writes a chunk's decisions and, when the outcome is final, settles the chunk in one
// transaction under the run's row lock: the counts it reads and the progress events it writes
// are then in the order the chunks settled. The chunk that settles the job's last chunk asks for
// the job to finish in the same transaction.
func (s *postgresStore) Settle(ctx context.Context, outcome chunkOutcome) (settleResult, error) {
	var result settleResult
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var (
			runID, runStatus, organizationID string
			progressStep, stringCount        int
			reportedRaw                      []byte
			jobStatus, jobRunID              string
			projectFile                      bool
		)
		err := tx.QueryRow(ctx, `
select r.workflow_run_id, r.status, r.organization_id::text,
       r.progress_step, r.string_count, r.progress_reported,
       coalesce(j.status::text, ''), coalesce(j.workflow_run_id, ''),
       coalesce(r.plan->>'repositorySourcePath', '') <> ''
from file_translation_runs r
left join jobs j on j.id = r.job_id
where r.job_id = $1
for update of r`, outcome.JobID).Scan(
			&runID, &runStatus, &organizationID, &progressStep, &stringCount, &reportedRaw,
			&jobStatus, &jobRunID, &projectFile,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock run: %w", err)
		}
		if !pipeline.HoldsLease(runID, runStatus, jobStatus, jobRunID, outcome.RunID, pipeline.RunTranslating) {
			return nil
		}
		result.Lease = true
		result.OrganizationID = organizationID

		if len(outcome.Decisions) > 0 {
			rows := make([]decisionRow, 0, len(outcome.Decisions))
			for _, decision := range outcome.Decisions {
				row := decisionRow{
					Key: decision.Key, Status: decision.Status, FromSource: decision.FromSource,
					GlossaryRetried: decision.GlossaryRetried, FailureCode: decision.FailureCode,
				}
				row.Asked = decision.Asked
				if decision.Text != "" || decision.Status == "accepted" || decision.Status == "review" {
					text := decision.Text
					row.Text = &text
				}
				rows = append(rows, row)
			}
			payload, err := json.Marshal(rows)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
update file_translation_segments s
set status = u.status,
    text = coalesce(u.text, s.text),
    origin = case when u.text is null then s.origin when u.from_source then 'source' else 'model' end,
    glossary_retried = u.glossary_retried,
    attempts = s.attempts + u.asked,
    failure_code = nullif(u.failure_code, ''),
    updated_at = now()
from jsonb_to_recordset($4::jsonb)
  as u(key text, status text, text text, from_source boolean, glossary_retried boolean, failure_code text, asked int)
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.key = u.key and s.status = 'pending'`,
				outcome.JobID, outcome.Locale, outcome.ChunkID, payload); err != nil {
				return fmt.Errorf("write answers: %w", err)
			}
		}
		if len(outcome.Unanswered) > 0 {
			codes, err := json.Marshal(outcome.Unanswered)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
update file_translation_segments s
set failure_code = u.value, updated_at = now()
from jsonb_each_text($4::jsonb) as u(key, value)
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.key = u.key and s.status = 'pending'`,
				outcome.JobID, outcome.Locale, outcome.ChunkID, codes); err != nil {
				return fmt.Errorf("write failure codes: %w", err)
			}
		}
		if outcome.RetryFeedback != nil {
			feedback, err := json.Marshal(outcome.RetryFeedback)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `update file_translation_chunks set retry_feedback = $2::jsonb where id = $1::uuid`,
				outcome.ChunkID, feedback); err != nil {
				return fmt.Errorf("save retry feedback: %w", err)
			}
		}
		if _, err := tx.Exec(ctx, `
update file_translation_chunks
set input_tokens = input_tokens + $2, output_tokens = output_tokens + $3
where id = $1::uuid`, outcome.ChunkID, outcome.InputTokens, outcome.OutputTokens); err != nil {
			return fmt.Errorf("count chunk tokens: %w", err)
		}
		if !outcome.Final {
			result.RetryEvents, err = writeLocaleRetry(ctx, tx, outcome, organizationID)
			return err
		}

		// Whatever is still pending on the last try fails: the model never answered it.
		if _, err := tx.Exec(ctx, `
update file_translation_segments
set status = 'failed', updated_at = now()
where job_id = $1 and locale = $2 and chunk_id = $3::uuid and status = 'pending'`,
			outcome.JobID, outcome.Locale, outcome.ChunkID); err != nil {
			return fmt.Errorf("fail unanswered strings: %w", err)
		}

		var translatedCount, failedCount int
		if err := tx.QueryRow(ctx, `
select count(*) filter (where status in ('accepted', 'review', 'held')), count(*) filter (where status = 'failed')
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
set status = $2, translated_count = $3, failed_count = $4, completed_at = now()
where id = $1::uuid and status = 'queued'`,
			outcome.ChunkID, chunkStatus, translatedCount, failedCount)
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
			RunID:          runID,
			Locale:         outcome.Locale,
			StringCount:    stringCount,
			ProgressStep:   progressStep,
			ReportedRaw:    reportedRaw,
		})
		if err != nil {
			return err
		}
		result.ProgressEvents = events

		if result.ChunksSettled >= result.ChunksTotal {
			requested, err := pipeline.RequestFinish(ctx, tx, outcome.JobID, runID)
			if err != nil {
				return err
			}
			result.FinishRequested = requested
		}
		// As often as the job page hears of progress, so that a job asks a few hundred times at most.
		result.SaveRequested = projectFile && events > 0 && !result.FinishRequested
		return nil
	})
	return result, err
}

// writeLocaleRetry records that a locale waits for another attempt, once per attempt: a large
// job's chunks often fail together, and the job page reads a limited number of events. The first
// chunk to wait is the first to be tried again, so its time stands for the locale. The caller
// holds the run's row lock, so two chunks cannot both be first.
func writeLocaleRetry(ctx context.Context, tx pgx.Tx, outcome chunkOutcome, organizationID string) (int, error) {
	if outcome.Retry == nil {
		return 0, nil
	}
	retry := *outcome.Retry
	retry.NextAttemptAt = retry.NextAttemptAt.UTC().Truncate(time.Second)
	payload, err := json.Marshal(retry)
	if err != nil {
		return 0, err
	}
	tag, err := tx.Exec(ctx, `
insert into job_events (job_id, organization_id, workflow_run_id, type, locale, payload)
select $1, $2::uuid, $3, $4, $5, $6::jsonb
where exists (select 1 from file_translation_chunks where id = $7::uuid and status = 'queued')
  and not exists (
    select 1 from job_events
    where job_id = $1 and workflow_run_id = $3 and type = $4 and locale = $5
      and payload->'attempt' = $6::jsonb->'attempt'
  )`,
		outcome.JobID, organizationID, outcome.RunID, joblifecycle.EventLocaleRetrying, outcome.Locale, payload, outcome.ChunkID)
	if err != nil {
		return 0, fmt.Errorf("record locale retry: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

type progressInput struct {
	JobID          string
	OrganizationID string
	RunID          string
	Locale         string
	StringCount    int
	ProgressStep   int
	ReportedRaw    []byte
}

// writeLocaleProgress records a locale_progress event when the locale's settled count has moved
// at least one progress step since the last one, or reached every string. Strings held for people
// are settled, but the event does not count them as translated. A string without a segment was
// translated before the job, so it is settled too. The caller holds the
// run's row lock, so counts never go backwards between events.
func writeLocaleProgress(ctx context.Context, tx pgx.Tx, input progressInput) (int, error) {
	var unsettled, held int
	if err := tx.QueryRow(ctx, `
select count(*) filter (where status <> 'held'), count(*) filter (where status = 'held') from file_translation_segments
where job_id = $1 and locale = $2 and status in ('pending', 'failed', 'held')`,
		input.JobID, input.Locale).Scan(&unsettled, &held); err != nil {
		return 0, fmt.Errorf("count locale progress: %w", err)
	}
	settled := input.StringCount - unsettled
	reported := map[string]int{}
	if len(input.ReportedRaw) > 0 {
		_ = json.Unmarshal(input.ReportedRaw, &reported)
	}
	if !shouldReportProgress(settled, reported[input.Locale], input.ProgressStep, input.StringCount) {
		return 0, nil
	}
	payload, err := json.Marshal(joblifecycle.LocaleProgress{
		TranslatedCount: settled - held, HeldCount: held, TotalCount: input.StringCount,
	})
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `
insert into job_events (job_id, organization_id, workflow_run_id, type, locale, payload)
values ($1, $2::uuid, $3, 'locale_progress', $4, $5::jsonb)`,
		input.JobID, input.OrganizationID, input.RunID, input.Locale, payload); err != nil {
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
