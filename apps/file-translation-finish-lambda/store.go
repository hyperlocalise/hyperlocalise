package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// runState is a job's pipeline run with what finish needs of the job itself.
type runState struct {
	JobID          string
	RunID          string
	Status         string
	OrganizationID string
	Model          string
	SourceLocale   string
	// StringCount is how many strings the file has.
	StringCount int
	Plan        pipeline.RunPlan
	// The job as it is now. JobStatus is "" when the job is gone.
	JobStatus    string
	JobRunID     string
	JobProjectID string
}

// persistRow is one finished string of a locale.
type persistRow struct {
	Key        string
	SourceText string
	Text       string
	Status     string
	Origin     string
	Approved   bool
	Locked     bool
}

// renderRow is one string of a locale as the output file has it: the answer or reused text, or
// the source text for a string held for people.
type renderRow struct {
	Key        string
	Value      string
	SourceText string
	// Held is set when Value is the source text, because the string has no translation.
	Held bool
	// Lost is set for a held string that had a translation when the job started, and has none now.
	Lost bool
	// Approved is set when the translation counts as approved in the project.
	Approved bool
}

// outcomeEvent names a locale_completed or locale_failed event already recorded for a run.
type outcomeEvent struct {
	Type   string
	Locale string
}

// localeProgress is where a locale's strings ended.
type localeProgress struct {
	Total int
	// Kept are the strings that were translated before the job. They have no segment: the file gets
	// the translation the project has now.
	Kept int
	// Settled counts the strings that need nothing more from the job, with those in Held.
	Settled int
	// Held are the strings left for people.
	Held int
	// Reported is the settled count the job page last heard of.
	Reported int
	Failures joblifecycle.FailureCounts
}

// tokenCount is the model tokens a locale used.
type tokenCount struct {
	Input  int
	Output int
}

type finishStore interface {
	// Lock takes the job's finish lock for this invocation. It reports false when another
	// invocation holds it. unlock releases it.
	Lock(ctx context.Context, jobID string) (unlock func(), acquired bool, err error)
	LoadRun(ctx context.Context, jobID string) (runState, bool, error)
	MarkRun(ctx context.Context, jobID, runID, status string) error
	// LocaleProgress counts, of each locale's strings with a segment, those that are settled or held for people, and those that never got a
	// usable one by why.
	LocaleProgress(ctx context.Context, jobID string) (map[string]localeProgress, error)
	// FinishedStrings reads every finished string of a locale that the project did not take yet, in
	// file order.
	FinishedStrings(ctx context.Context, jobID, locale string) ([]persistRow, error)
	// UnsavedLocales are the locales with finished strings that were not offered to the project yet.
	UnsavedLocales(ctx context.Context, jobID string) ([]string, error)
	// UnsavedStrings reads up to limit of those strings of a locale.
	UnsavedStrings(ctx context.Context, jobID, locale string, limit int) ([]persistRow, error)
	// MarkSaved records that strings were offered to the project, and which of them it did not take.
	// It changes nothing once the job belongs to another run.
	MarkSaved(ctx context.Context, run runState, locale string, keys, notTaken []string) error
	// SavedCount counts the strings the project took while the job was translating.
	SavedCount(ctx context.Context, jobID string) (int, error)
	// RenderEntries reads every string of the file as a locale's file has it, in file order.
	RenderEntries(ctx context.Context, run runState, locale string) ([]renderRow, error)
	// TokenUsage sums the tokens the chunks of each locale used.
	TokenUsage(ctx context.Context, jobID string) (map[string]tokenCount, error)
	OutcomeEvents(ctx context.Context, jobID, runID string) ([]outcomeEvent, error)
}

type postgresStore struct {
	pool *pgxpool.Pool
	// lockPool holds finish locks. It is a direct connection when pool goes through PgBouncer;
	// nil uses pool.
	lockPool *pgxpool.Pool
}

// Lock takes a session advisory lock on a connection held until unlock, so two deliveries of the
// same finish message never work at once. A Lambda that dies drops its connection and the lock
// with it.
func (s *postgresStore) Lock(ctx context.Context, jobID string) (func(), bool, error) {
	lockPool := s.lockPool
	if lockPool == nil {
		lockPool = s.pool
	}
	conn, err := lockPool.Acquire(ctx)
	if err != nil {
		return nil, false, fmt.Errorf("acquire lock connection: %w", err)
	}
	key := pipeline.FinishLockPrefix + jobID
	var acquired bool
	if err := conn.QueryRow(ctx, `select pg_try_advisory_lock(hashtextextended($1, 0))`, key).Scan(&acquired); err != nil {
		conn.Release()
		return nil, false, fmt.Errorf("take finish lock: %w", err)
	}
	if !acquired {
		conn.Release()
		return nil, false, nil
	}
	unlock := func() {
		unlockCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		var released bool
		if err := conn.QueryRow(unlockCtx, `select pg_advisory_unlock(hashtextextended($1, 0))`, key).Scan(&released); err != nil || !released {
			// Closing the session drops whatever lock it still holds.
			_ = conn.Conn().Close(unlockCtx)
		}
		conn.Release()
	}
	return unlock, true, nil
}

const loadRunSQL = `
select r.job_id, r.workflow_run_id, r.status, r.organization_id::text, r.model, r.source_locale, r.string_count, r.plan,
       coalesce(j.status::text, ''), coalesce(j.workflow_run_id, ''), coalesce(j.project_id, '')
from file_translation_runs r
left join jobs j on j.id = r.job_id
where r.job_id = $1`

func (s *postgresStore) LoadRun(ctx context.Context, jobID string) (runState, bool, error) {
	var (
		run     runState
		planRaw []byte
	)
	err := s.pool.QueryRow(ctx, loadRunSQL, jobID).Scan(
		&run.JobID, &run.RunID, &run.Status, &run.OrganizationID, &run.Model, &run.SourceLocale, &run.StringCount, &planRaw,
		&run.JobStatus, &run.JobRunID, &run.JobProjectID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return runState{}, false, nil
	}
	if err != nil {
		return runState{}, false, fmt.Errorf("load run: %w", err)
	}
	if err := json.Unmarshal(planRaw, &run.Plan); err != nil {
		return runState{}, false, fmt.Errorf("read run plan: %w", err)
	}
	return run, true, nil
}

func (s *postgresStore) MarkRun(ctx context.Context, jobID, runID, status string) error {
	return pipeline.MarkRun(ctx, s.pool, jobID, runID, status)
}

// A string still pending at finish was never answered: like a failed one, it fails its locale
// (pipelineLocaleSummaries).
// localeProgressSQL has one row for each locale and failure code: code is null for strings that did
// not fail. A pending string was never settled, so its code is its last model error, if any.
const localeProgressSQL = `
select s.locale,
       case when s.status in ('failed', 'pending') then coalesce(s.failure_code, $2) end as code,
       count(*)::int,
       (count(*) filter (where s.status = 'held'))::int,
       max(coalesce((r.progress_reported->>s.locale)::int, 0))
from file_translation_segments s
join file_translation_runs r on r.job_id = s.job_id
where s.job_id = $1
group by 1, 2`

func (s *postgresStore) LocaleProgress(ctx context.Context, jobID string) (map[string]localeProgress, error) {
	rows, err := s.pool.Query(ctx, localeProgressSQL, jobID, joblifecycle.CauseNoAnswer)
	if err != nil {
		return nil, fmt.Errorf("count locale progress: %w", err)
	}
	locales := map[string]localeProgress{}
	var (
		locale                string
		code                  *string
		count, held, reported int
	)
	_, err = pgx.ForEachRow(rows, []any{&locale, &code, &count, &held, &reported}, func() error {
		progress := locales[locale]
		progress.Total += count
		progress.Held += held
		progress.Reported = reported
		if code == nil {
			progress.Settled += count
		} else {
			if progress.Failures == nil {
				progress.Failures = joblifecycle.FailureCounts{}
			}
			progress.Failures[*code] += count
		}
		locales[locale] = progress
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("count locale progress: %w", err)
	}
	return locales, nil
}

// finishedStringsSQL has no limit on purpose: the order comes from file_translation_strings, so a
// query for one batch would read and sort the whole locale again. "offset 0" is there for the same
// reason as in renderEntriesSQL.
const finishedStringsSQL = `
select s.key, st.source_text, coalesce(s.text, ''), s.status, coalesce(s.origin, ''), s.approved, s.locked
from file_translation_segments s
cross join lateral (
  select ordinal, source_text from file_translation_strings where job_id = s.job_id and key = s.key offset 0
) st
where s.job_id = $1 and s.locale = $2 and s.status in ('prefilled', 'accepted', 'review')
  and s.project_saved is not true
order by st.ordinal`

// unsavedStringsSQL finds the strings through idx_file_translation_segments_unsaved whatever the
// statistics say: PostgreSQL has none yet for a job that is translating (see pendingStringsSQL of
// the chunk Lambda).
const unsavedStringsSQL = `
with unsaved as materialized (
  select job_id, key, text, status, origin, approved, locked
  from file_translation_segments
  where job_id = $1 and locale = $2 and project_saved is null and status in ('prefilled', 'accepted', 'review')
  limit $3
)
select s.key, st.source_text, coalesce(s.text, ''), s.status, coalesce(s.origin, ''), s.approved, s.locked
from unsaved s
cross join lateral (
  select ordinal, source_text from file_translation_strings where job_id = s.job_id and key = s.key offset 0
) st
order by st.ordinal`

func (s *postgresStore) UnsavedStrings(ctx context.Context, jobID, locale string, limit int) ([]persistRow, error) {
	rows, err := s.pool.Query(ctx, unsavedStringsSQL, jobID, locale, limit)
	if err != nil {
		return nil, fmt.Errorf("load unsaved strings: %w", err)
	}
	return collectFinishedStrings(rows)
}

func (s *postgresStore) UnsavedLocales(ctx context.Context, jobID string) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
select distinct locale from file_translation_segments
where job_id = $1 and project_saved is null and status in ('prefilled', 'accepted', 'review')
order by locale`, jobID)
	if err != nil {
		return nil, fmt.Errorf("list unsaved locales: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (s *postgresStore) MarkSaved(ctx context.Context, run runState, locale string, keys, notTaken []string) error {
	_, err := s.pool.Exec(ctx, `
update file_translation_segments s
set project_saved = not (s.key = any($5::text[]))
where s.job_id = $1 and s.locale = $2 and s.key = any($4::text[])
  and exists (select 1 from file_translation_runs r where r.job_id = $1 and r.workflow_run_id = $3)`,
		run.JobID, locale, run.RunID, keys, notTaken)
	if err != nil {
		return fmt.Errorf("mark saved strings: %w", err)
	}
	return nil
}

func (s *postgresStore) SavedCount(ctx context.Context, jobID string) (int, error) {
	var count int
	if err := s.pool.QueryRow(ctx, `select count(*) from file_translation_segments where job_id = $1 and project_saved`, jobID).Scan(&count); err != nil {
		return 0, fmt.Errorf("count saved strings: %w", err)
	}
	return count, nil
}

func (s *postgresStore) FinishedStrings(ctx context.Context, jobID, locale string) ([]persistRow, error) {
	rows, err := s.pool.Query(ctx, finishedStringsSQL, jobID, locale)
	if err != nil {
		return nil, fmt.Errorf("load finished strings: %w", err)
	}
	return collectFinishedStrings(rows)
}

func collectFinishedStrings(rows pgx.Rows) ([]persistRow, error) {
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (persistRow, error) {
		var r persistRow
		err := row.Scan(&r.Key, &r.SourceText, &r.Text, &r.Status, &r.Origin, &r.Approved, &r.Locked)
		return r, err
	})
}

// renderEntriesSQL has answers and reused text, and the source text for strings held for people. The
// strings without a segment come back as not planned. "offset 0" looks each segment up by its key:
// PostgreSQL may have no statistics of the job yet.
const renderEntriesSQL = `
select st.key, st.source_text,
       case when s.status in ('prefilled', 'accepted', 'review') then s.text end,
       coalesce(s.approved or s.project_approved, false),
       s.key is not null
from file_translation_strings st
left join lateral (
  select key, status, text, approved, project_approved
  from file_translation_segments where job_id = st.job_id and locale = $2 and key = st.key
  offset 0
) s on true
where st.job_id = $1
order by st.ordinal`

// RenderEntries takes a string without a segment from the project: it was translated before the job,
// so the job did not copy it. A hidden string without a translation keeps its source text and is not
// held.
func (s *postgresStore) RenderEntries(ctx context.Context, run runState, locale string) ([]renderRow, error) {
	rows, err := s.pool.Query(ctx, renderEntriesSQL, run.JobID, locale)
	if err != nil {
		return nil, fmt.Errorf("load render entries: %w", err)
	}
	var kept []int
	entries := make([]renderRow, 0, run.StringCount)
	var (
		row     renderRow
		text    *string
		planned bool
	)
	if _, err := pgx.ForEachRow(rows, []any{&row.Key, &row.SourceText, &text, &row.Approved, &planned}, func() error {
		row.Held, row.Value = text == nil, row.SourceText
		if text != nil {
			row.Value = *text
		}
		if !planned {
			kept = append(kept, len(entries))
		}
		entries = append(entries, row)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("load render entries: %w", err)
	}
	if len(kept) == 0 {
		return entries, nil
	}
	saved, err := projecttm.LoadSavedTranslations(ctx, s.pool, projecttm.SavedInput{
		OrganizationID: run.OrganizationID,
		ProjectID:      projectIDOf(run),
		JobID:          run.JobID,
		SourcePath:     run.Plan.RepositorySourcePath,
		TargetLocale:   locale,
	})
	if err != nil {
		return nil, fmt.Errorf("load the project's translations: %w", err)
	}
	for _, i := range kept {
		entry := &entries[i]
		translation, ok := saved[entry.Key]
		switch {
		case ok && translation.Text != nil:
			entry.Value, entry.Approved, entry.Held = *translation.Text, translation.Approved, false
		case ok && translation.Hidden:
			entry.Held = false
		default:
			entry.Lost = true
		}
	}
	return entries, nil
}

func (s *postgresStore) TokenUsage(ctx context.Context, jobID string) (map[string]tokenCount, error) {
	rows, err := s.pool.Query(ctx, `
select locale, coalesce(sum(input_tokens), 0)::bigint, coalesce(sum(output_tokens), 0)::bigint
from file_translation_chunks where job_id = $1 group by locale`, jobID)
	if err != nil {
		return nil, fmt.Errorf("sum chunk tokens: %w", err)
	}
	usage := map[string]tokenCount{}
	var (
		locale string
		count  tokenCount
	)
	if _, err := pgx.ForEachRow(rows, []any{&locale, &count.Input, &count.Output}, func() error {
		usage[locale] = count
		return nil
	}); err != nil {
		return nil, fmt.Errorf("sum chunk tokens: %w", err)
	}
	return usage, nil
}

func (s *postgresStore) OutcomeEvents(ctx context.Context, jobID, runID string) ([]outcomeEvent, error) {
	rows, err := s.pool.Query(ctx, `
select type, coalesce(locale, '') from job_events
where job_id = $1 and workflow_run_id = $2 and type in ('locale_completed', 'locale_failed')`, jobID, runID)
	if err != nil {
		return nil, fmt.Errorf("read locale outcome events: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (outcomeEvent, error) {
		var event outcomeEvent
		err := row.Scan(&event.Type, &event.Locale)
		return event, err
	})
}
