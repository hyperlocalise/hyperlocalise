package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// insertBatchSize is how many rows one insert statement writes.
const insertBatchSize = 5_000

var (
	// errLeaseLost means the run no longer holds its job, or is past preparing: another run
	// took the job, it was cancelled, or another delivery finished preparing it.
	errLeaseLost = errors.New("prepare lease lost")
	// errRunStarted means the run already moved past preparing.
	errRunStarted = errors.New("run already past preparing")
	// errIncompletePrepare means the strings and segments do not add up at commit, as when two
	// deliveries of the message overlapped. The message is delivered again.
	errIncompletePrepare = errors.New("prepared segments are incomplete")
)

type postgresStore struct {
	pool *pgxpool.Pool
}

// runStatus reads the status of runID's row, if the job's run row is runID's.
func (s *postgresStore) runStatus(ctx context.Context, jobID, runID string) (string, bool, error) {
	var status string
	err := s.pool.QueryRow(ctx, `select status from file_translation_runs where job_id = $1 and workflow_run_id = $2`,
		jobID, runID).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("read run status: %w", err)
	}
	return status, true, nil
}

// jobProject reads a translation job's project.
func (s *postgresStore) jobProject(ctx context.Context, jobID string) (string, bool, error) {
	var projectID *string
	err := s.pool.QueryRow(ctx, `select project_id from jobs where id = $1 and kind = 'translation'`, jobID).Scan(&projectID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (projectID == nil || *projectID == "")) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("read job project: %w", err)
	}
	return *projectID, true, nil
}

type runStart struct {
	JobID          string
	OrganizationID string
	RunID          string
	Model          string
	SourceLocale   string
}

// startRun creates the job's run row in status preparing. A row of an older run of the job is
// replaced; a row of this run still preparing (a redelivery) starts over, its strings,
// segments, chunks and the events it recorded removed. It returns errRunStarted when this run
// is already past preparing.
func (s *postgresStore) startRun(ctx context.Context, start runStart) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var runID, status string
		err := tx.QueryRow(ctx, `select workflow_run_id, status from file_translation_runs where job_id = $1 for update`,
			start.JobID).Scan(&runID, &status)
		found := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("lock run: %w", err)
		}
		if found && runID == start.RunID && status != pipeline.RunPreparing {
			return errRunStarted
		}
		if err := clearJobPipeline(ctx, tx, start.JobID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from file_translation_runs where job_id = $1`, start.JobID); err != nil {
			return fmt.Errorf("delete run: %w", err)
		}
		if found && runID == start.RunID {
			// A redelivery starts over: the events of the attempt before are recorded again.
			if _, err := tx.Exec(ctx, `delete from job_events where job_id = $1 and workflow_run_id = $2`,
				start.JobID, start.RunID); err != nil {
				return fmt.Errorf("delete run events: %w", err)
			}
		}
		if _, err := tx.Exec(ctx, `
insert into file_translation_runs (job_id, organization_id, workflow_run_id, status, model, source_locale, source_extension)
values ($1, $2::uuid, $3, 'preparing', $4, $5, '')`,
			start.JobID, start.OrganizationID, start.RunID, start.Model, start.SourceLocale); err != nil {
			return fmt.Errorf("create run: %w", err)
		}
		return nil
	})
}

func clearJobPipeline(ctx context.Context, tx pgx.Tx, jobID string) error {
	for _, table := range []string{"file_translation_chunks", "file_translation_segments", "file_translation_strings"} {
		if _, err := tx.Exec(ctx, `delete from `+table+` where job_id = $1`, jobID); err != nil {
			return fmt.Errorf("clear %s: %w", table, err)
		}
	}
	return nil
}

// lockPreparingRun locks the job's run row and reports whether runID still holds the job while
// preparing it.
func lockPreparingRun(ctx context.Context, tx pgx.Tx, jobID, runID string) (string, error) {
	var rowRunID, runStatus, jobStatus, jobRunID, organizationID string
	err := tx.QueryRow(ctx, `
select r.workflow_run_id, r.status, coalesce(j.status::text, ''), coalesce(j.workflow_run_id, ''), r.organization_id::text
from file_translation_runs r
left join jobs j on j.id = r.job_id
where r.job_id = $1
for update of r`, jobID).Scan(&rowRunID, &runStatus, &jobStatus, &jobRunID, &organizationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errLeaseLost
	}
	if err != nil {
		return "", fmt.Errorf("lock run: %w", err)
	}
	if !pipeline.HoldsLease(rowRunID, runStatus, jobStatus, jobRunID, runID, pipeline.RunPreparing) {
		return "", errLeaseLost
	}
	return organizationID, nil
}

type stringsWrite struct {
	JobID           string
	RunID           string
	Entries         []projecttm.SourceEntry
	LocaleCount     int
	SourceExtension string
}

// writeStrings stores the file's strings in file order and the run's counts, replacing whatever
// an overlapping delivery wrote.
func (s *postgresStore) writeStrings(ctx context.Context, input stringsWrite) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := lockPreparingRun(ctx, tx, input.JobID, input.RunID); err != nil {
			return err
		}
		if err := clearJobPipeline(ctx, tx, input.JobID); err != nil {
			return err
		}
		for offset := 0; offset < len(input.Entries); offset += insertBatchSize {
			batch := input.Entries[offset:min(offset+insertBatchSize, len(input.Entries))]
			keys := make([]string, len(batch))
			ordinals := make([]int32, len(batch))
			texts := make([]string, len(batch))
			for i, entry := range batch {
				keys[i], ordinals[i], texts[i] = entry.Key, int32(offset+i), entry.SourceText
			}
			if _, err := tx.Exec(ctx, `
insert into file_translation_strings (job_id, key, ordinal, source_text)
select $1, u.key, u.ordinal, u.source_text from unnest($2::text[], $3::int[], $4::text[]) as u(key, ordinal, source_text)`,
				input.JobID, keys, ordinals, texts); err != nil {
				return fmt.Errorf("insert strings: %w", err)
			}
		}
		if _, err := tx.Exec(ctx, `
update file_translation_runs
set string_count = $2, locale_count = $3, source_extension = $4, progress_step = $5, updated_at = now()
where job_id = $1`,
			input.JobID, len(input.Entries), input.LocaleCount, input.SourceExtension,
			progressStep(len(input.Entries), input.LocaleCount)); err != nil {
			return fmt.Errorf("count strings: %w", err)
		}
		return nil
	})
}

// writeLocaleSegments stores one locale's strings that need work, replacing any an earlier attempt
// wrote (writePipelineLocaleSegments). It also keeps the run's updated_at fresh, so the sweeper
// does not take a long prepare for a stuck one.
func (s *postgresStore) writeLocaleSegments(ctx context.Context, jobID, runID, locale string, rows []segmentRow) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := lockPreparingRun(ctx, tx, jobID, runID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from file_translation_segments where job_id = $1 and locale = $2`, jobID, locale); err != nil {
			return fmt.Errorf("clear segments: %w", err)
		}
		for offset := 0; offset < len(rows); offset += insertBatchSize {
			batch := rows[offset:min(offset+insertBatchSize, len(rows))]
			var (
				keys, statuses               = make([]string, len(batch)), make([]string, len(batch))
				origins, texts               = make([]*string, len(batch)), make([]*string, len(batch))
				scores                       = make([]*int32, len(batch))
				approved, locked, glossaries = make([]bool, len(batch)), make([]bool, len(batch)), make([]bool, len(batch))
			)
			for i, row := range batch {
				keys[i], statuses[i], texts[i] = row.Key, row.Status, row.Text
				if row.Origin != "" {
					origin := row.Origin
					origins[i] = &origin
				}
				if row.TMScore != nil {
					score := int32(*row.TMScore)
					scores[i] = &score
				}
				approved[i], locked[i], glossaries[i] = row.Approved, row.Locked, row.GlossaryRetried
			}
			if _, err := tx.Exec(ctx, `
insert into file_translation_segments
  (job_id, locale, key, status, origin, text, tm_score, approved, locked, glossary_retried)
select $1, $2, u.key, u.status, u.origin, u.text, u.tm_score, u.approved, u.locked, u.glossary_retried
from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::int[], $8::bool[], $9::bool[], $10::bool[])
  as u(key, status, origin, text, tm_score, approved, locked, glossary_retried)`,
				jobID, locale, keys, statuses, origins, texts, scores, approved, locked, glossaries); err != nil {
				return fmt.Errorf("insert segments: %w", err)
			}
		}
		if _, err := tx.Exec(ctx, `update file_translation_runs set updated_at = now() where job_id = $1`, jobID); err != nil {
			return fmt.Errorf("touch run: %w", err)
		}
		return nil
	})
}

// localeSummary is what one prepared locale contributes to the job's events.
type localeSummary struct {
	Locale string
	// SegmentCount is how many strings need work. The others are KeptCount: they have no segment.
	SegmentCount int
	KeptCount    int
	// ReusedCount and SettledCount include the kept strings.
	ReusedCount  int
	PendingCount int
	HeldCount    int
	SettledCount int
}

type commitInput struct {
	JobID       string
	RunID       string
	Plan        pipeline.RunPlan
	StringCount int
	// PreparedLocales are the locales whose segments were written, in target order.
	PreparedLocales   []localeSummary
	StrictTerminology bool
	Context           promptctx.SandboxContext
	Instructions      string
	Patterns          []string
	FeedbackByLocale  map[string][]string
}

type commitResult struct {
	OrganizationID string
	// ChunkIDs in the order they are sent.
	ChunkIDs        []string
	FinishRequested bool
	PendingCount    int
}

// commitPlan plans the chunks of every locale's pending strings, stores each chunk's prompt
// input, records the reuse and progress events and moves the run to translating, in one
// transaction under the run's lock. A run with no chunk asks for the job to finish at once.
func (s *postgresStore) commitPlan(ctx context.Context, lifecycle *joblifecycle.Store, input commitInput) (commitResult, error) {
	var result commitResult
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		result = commitResult{}
		organizationID, err := lockPreparingRun(ctx, tx, input.JobID, input.RunID)
		if err != nil {
			return err
		}
		result.OrganizationID = organizationID

		var stringCount, segmentCount int
		if err := tx.QueryRow(ctx, `
select (select count(*) from file_translation_strings where job_id = $1),
       (select count(*) from file_translation_segments where job_id = $1)`, input.JobID).Scan(&stringCount, &segmentCount); err != nil {
			return fmt.Errorf("count prepared rows: %w", err)
		}
		wantSegments := 0
		for _, locale := range input.PreparedLocales {
			wantSegments += locale.SegmentCount
		}
		if stringCount != input.StringCount || segmentCount != wantSegments {
			return errIncompletePrepare
		}

		rows, err := tx.Query(ctx, `select distinct locale from file_translation_segments where job_id = $1 and status = 'pending'`, input.JobID)
		if err != nil {
			return fmt.Errorf("list pending locales: %w", err)
		}
		locales, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return fmt.Errorf("list pending locales: %w", err)
		}
		slices.Sort(locales)

		type plannedChunk struct {
			ordinal int
			id      string
		}
		var planned []plannedChunk
		for localeIndex, locale := range locales {
			items, err := pendingItems(ctx, tx, input.JobID, locale)
			if err != nil {
				return err
			}
			result.PendingCount += len(items)
			chunks := planChunks(items, chunkSize)
			ordinals := make([]int32, len(chunks))
			counts := make([]int32, len(chunks))
			prompts := make([]string, len(chunks))
			for chunkIndex, chunk := range chunks {
				prompt, err := json.Marshal(chunkPrompt(input.Context, locale, chunk, input.Instructions, input.Patterns, input.FeedbackByLocale[locale]))
				if err != nil {
					return fmt.Errorf("encode chunk prompt: %w", err)
				}
				ordinals[chunkIndex] = int32(chunkOrdinal(chunkIndex, localeIndex, len(locales)))
				counts[chunkIndex] = int32(len(chunk))
				prompts[chunkIndex] = string(prompt)
			}
			inserted, err := tx.Query(ctx, `
insert into file_translation_chunks (job_id, locale, status, ordinal, segment_count, prompt_input)
select $1, $2, 'queued', u.ordinal, u.segment_count, u.prompt_input::jsonb
from unnest($3::int[], $4::int[], $5::text[]) with ordinality as u(ordinal, segment_count, prompt_input, n)
order by u.n
returning id::text, ordinal`, input.JobID, locale, ordinals, counts, prompts)
			if err != nil {
				return fmt.Errorf("insert chunks: %w", err)
			}
			idByOrdinal := map[int]string{}
			for inserted.Next() {
				var id string
				var ordinal int
				if err := inserted.Scan(&id, &ordinal); err != nil {
					inserted.Close()
					return fmt.Errorf("read chunk: %w", err)
				}
				idByOrdinal[ordinal] = id
				planned = append(planned, plannedChunk{ordinal: ordinal, id: id})
			}
			inserted.Close()
			if err := inserted.Err(); err != nil {
				return fmt.Errorf("insert chunks: %w", err)
			}
			keys := make([]string, 0, len(items))
			chunkIDs := make([]string, 0, len(items))
			for chunkIndex, chunk := range chunks {
				id := idByOrdinal[int(ordinals[chunkIndex])]
				for _, item := range chunk {
					keys = append(keys, item.Key)
					chunkIDs = append(chunkIDs, id)
				}
			}
			if _, err := tx.Exec(ctx, `
update file_translation_segments s
set chunk_id = u.chunk_id::uuid, updated_at = now()
from unnest($3::text[], $4::text[]) as u(key, chunk_id)
where s.job_id = $1 and s.locale = $2 and s.key = u.key`, input.JobID, locale, keys, chunkIDs); err != nil {
				return fmt.Errorf("assign chunks: %w", err)
			}
		}
		slices.SortFunc(planned, func(a, b plannedChunk) int { return a.ordinal - b.ordinal })
		for _, chunk := range planned {
			result.ChunkIDs = append(result.ChunkIDs, chunk.id)
		}

		plan, err := json.Marshal(input.Plan)
		if err != nil {
			return fmt.Errorf("encode plan: %w", err)
		}
		reported := map[string]int{}
		var events []joblifecycle.Event
		for _, locale := range input.PreparedLocales {
			if locale.ReusedCount > 0 {
				events = append(events, joblifecycle.Event{Type: joblifecycle.EventTranslationsReused, Locale: locale.Locale, Payload: map[string]int{
					"reusedCount": locale.ReusedCount,
					"totalCount":  input.StringCount,
				}})
			}
		}
		for _, locale := range input.PreparedLocales {
			// The chunk Lambda's locale_progress shape: the job page shows reuse at once.
			if locale.SettledCount > 0 {
				reported[locale.Locale] = locale.SettledCount
				events = append(events, joblifecycle.Event{Type: joblifecycle.EventLocaleProgress, Locale: locale.Locale, Payload: joblifecycle.LocaleProgress{
					TranslatedCount: locale.SettledCount - locale.HeldCount,
					HeldCount:       locale.HeldCount,
					TotalCount:      input.StringCount,
				}})
			}
		}
		reportedJSON, err := json.Marshal(reported)
		if err != nil {
			return fmt.Errorf("encode progress: %w", err)
		}
		if _, err := tx.Exec(ctx, `
update file_translation_runs
set status = 'translating', plan = $2::jsonb, strict_terminology = $3, chunks_total = $4,
    chunks_settled = 0, chunks_failed = 0, progress_reported = $5::jsonb,
    last_progress_at = now(), updated_at = now()
where job_id = $1`, input.JobID, string(plan), input.StrictTerminology, len(result.ChunkIDs), string(reportedJSON)); err != nil {
			return fmt.Errorf("start translating: %w", err)
		}
		if err := lifecycle.InsertEvents(ctx, tx, joblifecycle.RecordEventsInput{
			JobID: input.JobID, WorkflowRunID: input.RunID, Events: events,
		}); err != nil {
			return fmt.Errorf("record prepare events: %w", err)
		}
		if len(result.ChunkIDs) == 0 {
			requested, err := pipeline.RequestFinish(ctx, tx, input.JobID, input.RunID)
			if err != nil {
				return err
			}
			result.FinishRequested = requested
		}
		return nil
	})
	return result, err
}

// pendingItems reads a locale's pending strings in file order. PostgreSQL has no statistics yet for a
// job that just started and expects each part of it to be one row, so a plain join can walk every
// string of the job for each one it finds. "offset 0" keeps the source text a lookup by key.
func pendingItems(ctx context.Context, tx pgx.Tx, jobID, locale string) ([]pendingItem, error) {
	rows, err := tx.Query(ctx, `
select s.key, st.source_text
from file_translation_segments s
cross join lateral (
  select ordinal, source_text from file_translation_strings where job_id = s.job_id and key = s.key offset 0
) st
where s.job_id = $1 and s.locale = $2 and s.status = 'pending'
order by st.ordinal`, jobID, locale)
	if err != nil {
		return nil, fmt.Errorf("load pending strings: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (pendingItem, error) {
		var item pendingItem
		err := row.Scan(&item.Key, &item.SourceText)
		return item, err
	})
	if err != nil {
		return nil, fmt.Errorf("load pending strings: %w", err)
	}
	return items, nil
}

// markRun sets the run's final status.
func (s *postgresStore) markRun(ctx context.Context, jobID, runID, status string) error {
	return pipeline.MarkRun(ctx, s.pool, jobID, runID, status)
}

func (s *postgresStore) markChunksSent(ctx context.Context, chunkIDs []string) error {
	return pipeline.MarkChunksSent(ctx, s.pool, chunkIDs)
}

// projectRow is the project part of a job's context.
type projectRow struct {
	ID                 string
	Name               string
	OrganizationID     string
	TranslationContext *string
	SourceTextEditable bool
}

func (s *postgresStore) loadProject(ctx context.Context, projectID string) (projectRow, bool, error) {
	project := projectRow{ID: projectID}
	err := s.pool.QueryRow(ctx, `
select name, organization_id::text, translation_context, source_text_editable
from projects where id = $1 limit 1`, projectID).Scan(&project.Name, &project.OrganizationID, &project.TranslationContext, &project.SourceTextEditable)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectRow{}, false, nil
	}
	if err != nil {
		return projectRow{}, false, fmt.Errorf("read project: %w", err)
	}
	return project, true, nil
}

// storedFileVersionOrder picks a stored file's project file version as the web app does: the
// default branch first, then the newest. Branches share stored files, so a job's branch narrows it.
const storedFileVersionOrder = `order by case when f.branch_name = 'main' then 0 else 1 end, v.created_at desc, v.id desc limit 1`

// repositorySourceFile is the ID and path of the project file a stored file is a version of, or
// "" for a file uploaded to the job alone (getRepositorySourceFileVersionForStoredFile). branch is
// the job's version branch; "" prefers the default branch.
func (s *postgresStore) repositorySourceFile(ctx context.Context, organizationID, storedFileID, branch string) (id, sourcePath string, err error) {
	err = s.pool.QueryRow(ctx, `
select f.id::text, v.source_path
from repository_source_file_versions v
join repository_source_files f on f.id = v.repository_source_file_id
where v.stored_file_id = $1 and v.organization_id = $2 and ($3 = '' or f.branch_name = $3)
`+storedFileVersionOrder, storedFileID, organizationID, nativejob.NormalizeBranchName(branch)).Scan(&id, &sourcePath)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	if err != nil {
		return "", "", fmt.Errorf("read source file version: %w", err)
	}
	return id, sourcePath, nil
}

// placeholderPatterns are the custom placeholder patterns of the project file a stored file is
// a version of: the file's own, or the project's when it has none
// (getRepositorySourceFilePlaceholderPatternsForStoredFile).
func (s *postgresStore) placeholderPatterns(ctx context.Context, organizationID, storedFileID, branch string) ([]string, error) {
	var raw []byte
	err := s.pool.QueryRow(ctx, `
select coalesce(f.placeholder_patterns, (select p.placeholder_patterns from projects p where p.id = f.project_id))
from repository_source_file_versions v
join repository_source_files f on f.id = v.repository_source_file_id
where v.stored_file_id = $1 and v.organization_id = $2 and ($3 = '' or f.branch_name = $3)
`+storedFileVersionOrder, storedFileID, organizationID, nativejob.NormalizeBranchName(branch)).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return []string{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read placeholder patterns: %w", err)
	}
	var values []any
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &values)
	}
	return normalizePlaceholderPatterns(values), nil
}

// importSettings reads the project file's saved import settings
// (getRepositorySourceFileImportSettings); nil when it has none.
func (s *postgresStore) importSettings(ctx context.Context, organizationID, projectID, sourcePath, branch string) ([]byte, error) {
	var raw []byte
	err := s.pool.QueryRow(ctx, `
select import_settings from repository_source_files
where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4
limit 1`, organizationID, projectID, nativejob.NormalizeSourcePath(sourcePath), projectBranchName(branch)).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read import settings: %w", err)
	}
	return raw, nil
}

// projectBranchName ports resolvedProjectBranchName.
func projectBranchName(branch string) string {
	if name := nativejob.NormalizeBranchName(branch); name != "" {
		return name
	}
	return nativeproject.DefaultBranchName
}

// editedSourceText is a key whose source text was edited in the project.
type editedSourceText struct {
	SourceText         string
	ImportedSourceText string
}

// editedSourceTexts reads the keys of a project file whose source text differs from the text
// last imported; hidden keys are left as the file has them (loadEditedSourceTexts). The file is
// the job's bound version's when there is one, else the default branch's.
func (s *postgresStore) editedSourceTexts(ctx context.Context, organizationID, projectID, jobID, sourcePath string) (map[string]editedSourceText, error) {
	var fileID *string
	err := s.pool.QueryRow(ctx, `
select v.repository_source_file_id::text
from translation_job_details d
join repository_source_file_versions v on v.id = d.source_file_version_id
where d.job_id = $1 and v.organization_id = $2 and v.project_id = $3
limit 1`, jobID, organizationID, projectID).Scan(&fileID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("read job source file: %w", err)
	}
	var fileFilter string
	args := []any{organizationID, projectID, sourcePath}
	if fileID != nil && *fileID != "" {
		fileFilter = `f.id = $4::uuid`
		args = append(args, *fileID)
	} else {
		fileFilter = `f.branch_name = $4`
		args = append(args, nativeproject.DefaultBranchName)
	}
	rows, err := s.pool.Query(ctx, `
select k.key, k.source_text, coalesce(k.imported_source_text, '')
from project_translation_keys k
join repository_source_files f on f.id = k.repository_source_file_id
where k.organization_id = $1 and k.project_id = $2 and f.source_path = $3 and `+fileFilter+`
  and k.is_hidden = false and k.imported_source_text is not null and k.source_text <> k.imported_source_text`, args...)
	if err != nil {
		return nil, fmt.Errorf("read edited source text: %w", err)
	}
	defer rows.Close()
	edited := map[string]editedSourceText{}
	for rows.Next() {
		var key string
		var text editedSourceText
		if err := rows.Scan(&key, &text.SourceText, &text.ImportedSourceText); err != nil {
			return nil, fmt.Errorf("read edited source text: %w", err)
		}
		edited[key] = text
	}
	return edited, rows.Err()
}
