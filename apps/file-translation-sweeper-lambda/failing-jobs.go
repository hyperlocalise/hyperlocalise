package main

import (
	"context"
	"fmt"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/jackc/pgx/v5"
)

const (
	// failingJobsWindow is how far back a sweep counts failed translation jobs.
	failingJobsWindow = 30 * time.Minute
	// failingJobsLimit is how many failed jobs in the window are an incident.
	failingJobsLimit = 5

	// eventJobsFailing is the line that the Datadog monitor "Translation jobs: many are failing"
	// in hyperlocalise/infra looks for.
	eventJobsFailing = "translation_jobs.failing"
)

// customerReasons are failures that the customer has to act on, such as a plan limit or a file that
// cannot be translated. They are not counted.
var customerReasons = []string{
	joblifecycle.CodeAIFeaturesRequired,
	joblifecycle.CodeAICreditExhausted,
	"ai_credit_too_low",
	joblifecycle.CodeAIDisabled,
	joblifecycle.CodeInvalidSourceFile,
	joblifecycle.CodeOfficeFileManualCAT,
	joblifecycle.CodeExcelTargetColumnMissing,
	joblifecycle.CodePDFScriptUnsupported,
	string(translator.FailureInputTooLong),
	string(translator.FailureContentFiltered),
}

// failedJobs is how many translation jobs failed for one reason.
type failedJobs struct {
	Reason     string
	Jobs       int
	Workspaces int
}

// FailedJobs counts the translation jobs that failed in the window, by reason, whichever worker ran
// them. It reads each workspace's newest jobs, because no index covers every workspace's.
func (s *postgresStore) FailedJobs(ctx context.Context, window time.Duration) ([]failedJobs, error) {
	rows, err := s.pool.Query(ctx, `
select failed.reason, count(*)::int, count(distinct o.id)::int
from organizations o
cross join lateral (
  select coalesce(j.outcome_payload->>'cause', j.outcome_payload->>'code', 'unknown') as reason,
         coalesce(j.outcome_payload->>'code', '') as code
  from jobs j
  where j.organization_id = o.id
    and j.updated_at > now() - $1::interval
    and coalesce(j.completed_at, j.updated_at) > now() - $1::interval
    and j.kind = 'translation'
    and j.status = 'failed'
) failed
where failed.reason <> all($2::text[]) and failed.code <> all($2::text[])
group by failed.reason
order by count(*) desc, failed.reason`, window, customerReasons)
	if err != nil {
		return nil, fmt.Errorf("count failed jobs: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[failedJobs])
}

// reportFailingJobs logs an error while many translation jobs are failing. Most jobs run as
// workflows of the web app, whose own logs an alert cannot rely on.
func (h *sweepHandler) reportFailingJobs(ctx context.Context) (int, error) {
	failed, err := h.store.FailedJobs(ctx, failingJobsWindow)
	if err != nil {
		return 0, err
	}
	total := 0
	reasons := make(map[string]int, len(failed))
	for _, group := range failed {
		total += group.Jobs
		reasons[group.Reason] = group.Jobs
	}
	if total >= failingJobsLimit {
		h.logger.ErrorContext(ctx, eventJobsFailing,
			"failed_jobs", total,
			"window_minutes", int(failingJobsWindow.Minutes()),
			"main_reason", failed[0].Reason,
			"main_reason_workspaces", failed[0].Workspaces,
			"reasons", reasons,
		)
	}
	return total, nil
}
