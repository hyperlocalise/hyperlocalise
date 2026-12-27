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
// succeeded task charges its fixed fee, and a task that is no longer open has its strings
// counted again, so Progress leaves out what it holds no more. The earliest records are looked for
// only while the workspace has no start: that reads its whole Reports history.
func CaptureStatus(ctx context.Context, db Executor, organizationID, jobID, status string) error {
	if _, err := db.Exec(ctx, `INSERT INTO reporting_workspaces (organization_id, started_at)
		SELECT $1::uuid, coalesce(least(
			(SELECT min(created_at) FROM reporting_analyses WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_activity WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_costs WHERE organization_id = $1::uuid)
		), now())
		WHERE NOT EXISTS (SELECT 1 FROM reporting_workspaces WHERE organization_id = $1::uuid)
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
	return MarkTaskStrings(ctx, db, organizationID, jobID)
}

// MarkTaskStrings marks a task's strings for the daily summary, which counts them by whether the
// task is still open: when a task ends, and when a done task is reopened.
func MarkTaskStrings(ctx context.Context, db Executor, organizationID, jobID string) error {
	if _, err := db.Exec(ctx, `INSERT INTO reporting_summary_strings (organization_id, project_id, segment_id)
		SELECT DISTINCT organization_id, project_id, segment_id FROM reporting_analyses
		WHERE organization_id = $1::uuid AND job_id = $2 AND is_current AND project_id IS NOT NULL`,
		organizationID, jobID); err != nil {
		return fmt.Errorf("mark task strings: %w", err)
	}
	return nil
}
