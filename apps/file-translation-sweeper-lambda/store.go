package main

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/jackc/pgx/v5/pgxpool"
)

type postgresStore struct {
	pool *pgxpool.Pool
}

func (s *postgresStore) CloseAbandonedRuns(ctx context.Context) (int64, error) {
	return pipeline.CloseAbandonedRuns(ctx, s.pool)
}

func (s *postgresStore) ChunksToResend(ctx context.Context) ([]pipeline.ChunkRef, error) {
	return pipeline.ChunksToResend(ctx, s.pool)
}

func (s *postgresStore) StalledRuns(ctx context.Context) ([]pipeline.RunRef, error) {
	return pipeline.StalledRuns(ctx, s.pool)
}

func (s *postgresStore) FinishesToResend(ctx context.Context) ([]pipeline.RunRef, error) {
	return pipeline.FinishesToResend(ctx, s.pool)
}

func (s *postgresStore) MarkRun(ctx context.Context, jobID, runID, status string) error {
	return pipeline.MarkRun(ctx, s.pool, jobID, runID, status)
}

// RunsToFail adds each stuck run's project and status, which failing its job needs.
func (s *postgresStore) RunsToFail(ctx context.Context) ([]stuckRun, error) {
	refs, err := pipeline.RunsToFail(ctx, s.pool)
	if err != nil || len(refs) == 0 {
		return nil, err
	}
	jobIDs := make([]string, 0, len(refs))
	for _, ref := range refs {
		jobIDs = append(jobIDs, ref.JobID)
	}
	type detail struct{ status, projectID string }
	details := map[string]detail{}
	rows, err := s.pool.Query(ctx, `
select r.job_id, r.status, coalesce(j.project_id::text, '')
from file_translation_runs r
left join jobs j on j.id = r.job_id
where r.job_id = any($1::text[])`, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("load stuck runs: %w", err)
	}
	for rows.Next() {
		var jobID string
		var d detail
		if err := rows.Scan(&jobID, &d.status, &d.projectID); err != nil {
			rows.Close()
			return nil, err
		}
		details[jobID] = d
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]stuckRun, 0, len(refs))
	for _, ref := range refs {
		d := details[ref.JobID]
		out = append(out, stuckRun{RunRef: ref, ProjectID: d.projectID, Status: d.status})
	}
	return out, nil
}
