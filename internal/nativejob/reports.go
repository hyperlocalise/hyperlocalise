package nativejob

import (
	"context"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5/pgconn"
)

// OpenStatuses is the web app's OPEN_TASK_STATUSES: a task in another status no longer holds its
// unfinished strings in Reports. They are also the statuses a job can be cancelled in.
var OpenStatuses = []string{"queued", "running", "waiting_for_review"}

// Executor runs one statement: a pool or a transaction.
type Executor interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// CaptureStatus ports the web app's captureJobStatus: Reports starts for the workspace, a
// succeeded task charges its fixed fee, and a task that is no longer open has its strings'
// days worked out again, so Progress leaves out what it holds no more.
func CaptureStatus(ctx context.Context, db Executor, organizationID, jobID, status string) error {
	if _, err := db.Exec(ctx, `INSERT INTO reporting_workspaces (organization_id, started_at)
		SELECT $1::uuid, coalesce(least(
			(SELECT min(created_at) FROM reporting_analyses WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_activity WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_costs WHERE organization_id = $1::uuid)
		), now())
		ON CONFLICT (organization_id) DO NOTHING`, organizationID); err != nil {
		return fmt.Errorf("start reporting: %w", err)
	}
	if status == "succeeded" {
		// Fixed task fees are recognized once, at job success.
		if _, err := db.Exec(ctx, `INSERT INTO reporting_costs
				(organization_id, project_id, job_id, operation_key, kind, step, amount_usd, basis, created_at)
			SELECT r.organization_id, j.project_id, j.id, 'task-override:' || r.id, 'human', r.step, r.override_usd,
				'manual', coalesce(j.completed_at, now())
			FROM reporting_task_rates r JOIN jobs j ON j.id = r.job_id
			WHERE j.id = $1 AND j.status = 'succeeded' AND r.override_usd IS NOT NULL
			ON CONFLICT (organization_id, operation_key) DO NOTHING`, jobID); err != nil {
			return fmt.Errorf("capture task overrides: %w", err)
		}
	}
	if slices.Contains(OpenStatuses, status) {
		return nil
	}
	return MarkTaskDays(ctx, db, organizationID, jobID)
}

// MarkTaskDays marks the days of a task's strings for the daily summary, which counts them by
// whether the task is still open: when a task ends, and when a done task is reopened.
func MarkTaskDays(ctx context.Context, db Executor, organizationID, jobID string) error {
	// The task's strings, and the same strings in other tasks: a project counts a string on its
	// earliest current analysis, which may be another task's. Rows are marked in a stable order,
	// so two writes marking the same days lock the queue rows in the same order.
	if _, err := db.Exec(ctx, `INSERT INTO reporting_summary_queue (organization_id, project_id, day)
		SELECT DISTINCT $1::uuid, s.project_id, (s.created_at AT TIME ZONE 'UTC')::date
		FROM reporting_analyses a
		JOIN reporting_analyses s ON s.organization_id = a.organization_id
			AND s.segment_id = a.segment_id AND s.target_locale = a.target_locale
			AND s.step = a.step AND s.source_revision = a.source_revision AND s.is_current
		WHERE a.organization_id = $1::uuid AND a.job_id = $2 AND a.is_current AND s.project_id IS NOT NULL
		ORDER BY 2, 3
		ON CONFLICT (organization_id, project_id, day)
		DO UPDATE SET generation = reporting_summary_queue.generation + 1, marked_at = now()`,
		organizationID, jobID); err != nil {
		return fmt.Errorf("mark task days: %w", err)
	}
	return nil
}
