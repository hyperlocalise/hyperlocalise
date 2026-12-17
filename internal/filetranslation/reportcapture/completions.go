package reportcapture

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Where a finished string's text came from (COMPLETION_SOURCES).
const (
	SourceAI     = "ai"
	SourceMemory = "memory"
)

// FileCompletionsInput is one language's finished strings, as the file translation workflow
// passes them to captureFileCompletionsStep. Leave out strings the project already had saved:
// they were counted when they were saved.
type FileCompletionsInput struct {
	OrganizationID string
	JobID          string
	TargetLocale   string
	// SourceEntries and TargetEntries are the strings' source and translated text by key.
	SourceEntries map[string]string
	TargetEntries map[string]string
	// MemoryKeys are the strings whose text was taken from translation memory; the rest came from
	// the model.
	MemoryKeys []string
}

// CaptureFileCompletions ports captureFileCompletionsStep and the automated path of
// writeReportingCompletions: each string with a non-blank translation and a current analysis of
// the same source text is recorded as finished by the job, from memory or AI. A string already
// recorded keeps its row, so running it again adds nothing. It returns the days it marked.
//
// It writes in one transaction opened from db (a savepoint when db is a transaction). The web
// app's captureCompletions logs and drops a failure; the caller decides here.
func CaptureFileCompletions(ctx context.Context, db DB, in FileCompletionsInput) ([]SummaryMark, error) {
	if in.JobID == "" {
		return nil, errors.New("capture completions: job id is required")
	}
	fromMemory := make(map[string]bool, len(in.MemoryKeys))
	for _, key := range in.MemoryKeys {
		if _, ok := in.TargetEntries[key]; ok {
			fromMemory[key] = true
		}
	}
	segmentIDs := make([]string, 0, len(in.SourceEntries))
	for key := range in.SourceEntries {
		if jsTrim(in.TargetEntries[key]) != "" {
			segmentIDs = append(segmentIDs, key)
		}
	}
	if len(segmentIDs) == 0 {
		return nil, nil
	}
	slices.Sort(segmentIDs)

	type analysis struct {
		id             string
		projectID      *string
		createdAt      time.Time
		segmentID      string
		sourceRevision string
	}
	var finished []analysis
	for start := 0; start < len(segmentIDs); start += batchSize {
		rows, err := db.Query(ctx, `SELECT id::text, project_id, created_at, segment_id, source_revision
			FROM reporting_analyses
			WHERE organization_id = $1::uuid AND job_id = $2 AND target_locale = $3 AND step = $4
				AND is_current AND segment_id = ANY($5::text[])`,
			in.OrganizationID, in.JobID, in.TargetLocale, stepTranslation, segmentIDs[start:min(start+batchSize, len(segmentIDs))])
		if err != nil {
			return nil, fmt.Errorf("read analyses: %w", err)
		}
		batch, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (analysis, error) {
			var a analysis
			err := row.Scan(&a.id, &a.projectID, &a.createdAt, &a.segmentID, &a.sourceRevision)
			return a, err
		})
		if err != nil {
			return nil, fmt.Errorf("read analyses: %w", err)
		}
		// Only an analysis of the text that was translated is finished by it.
		for _, a := range batch {
			if sourceRevision(in.SourceEntries[a.segmentID]) == a.sourceRevision {
				finished = append(finished, a)
			}
		}
	}
	analysisByID := make(map[string]analysis, len(finished))
	for _, a := range finished {
		analysisByID[a.id] = a
	}

	tx, err := db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin completions: %w", err)
	}
	defer rollback(ctx, tx)
	var marks []SummaryMark
	for start := 0; start < len(finished); start += batchSize {
		batch := finished[start:min(start+batchSize, len(finished))]
		ids := make([]string, len(batch))
		projectIDs := make([]*string, len(batch))
		sources := make([]string, len(batch))
		for i, a := range batch {
			ids[i], projectIDs[i], sources[i] = a.id, a.projectID, SourceAI
			if fromMemory[a.segmentID] {
				sources[i] = SourceMemory
			}
		}
		rows, err := tx.Query(ctx, `INSERT INTO reporting_activity (organization_id, project_id, job_id, operation_key,
				kind, step, target_locale, analysis_id, source)
			SELECT $1::uuid, r.project_id, $2, 'completion:' || r.analysis_id || ':' || $3, 'completion', $3, $4,
				r.analysis_id::uuid, r.source
			FROM unnest($5::text[], $6::text[], $7::text[]) WITH ORDINALITY AS r(analysis_id, project_id, source, n)
			ORDER BY r.n
			ON CONFLICT DO NOTHING
			RETURNING analysis_id::text, project_id, created_at`,
			in.OrganizationID, in.JobID, stepTranslation, in.TargetLocale, ids, projectIDs, sources)
		if err != nil {
			return nil, fmt.Errorf("write completions: %w", err)
		}
		var analysisID string
		var projectID *string
		var createdAt time.Time
		_, err = pgx.ForEachRow(rows, []any{&analysisID, &projectID, &createdAt}, func() error {
			marks = append(marks, mark(projectID, createdAt))
			// Finishing a string also changes what is done of the day it arrived on.
			if a, ok := analysisByID[analysisID]; ok {
				marks = append(marks, mark(a.projectID, a.createdAt))
			}
			return nil
		})
		if err != nil {
			return nil, fmt.Errorf("write completions: %w", err)
		}
	}
	// The project counts a string once, on its earliest current analysis across tasks, so
	// finishing it here changes the day that analysis arrived on, whichever task holds it.
	if len(marks) > 0 {
		for start := 0; start < len(finished); start += batchSize {
			batch := finished[start:min(start+batchSize, len(finished))]
			segments, revisions := make([]string, len(batch)), make([]string, len(batch))
			for i, a := range batch {
				segments[i], revisions[i] = a.segmentID, a.sourceRevision
			}
			siblings, err := collectMarks(tx.Query(ctx, `SELECT project_id, created_at FROM reporting_analyses
				WHERE organization_id = $1::uuid AND target_locale = $2 AND step = $3 AND is_current
					AND segment_id = ANY($4::text[])
					AND (segment_id, source_revision) IN (SELECT * FROM unnest($4::text[], $5::text[]))`,
				in.OrganizationID, in.TargetLocale, stepTranslation, segments, revisions))
			if err != nil {
				return nil, fmt.Errorf("read sibling analyses: %w", err)
			}
			marks = append(marks, siblings...)
		}
	}
	if err := MarkSummaryDays(ctx, tx, in.OrganizationID, marks); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit completions: %w", err)
	}
	return marks, nil
}
