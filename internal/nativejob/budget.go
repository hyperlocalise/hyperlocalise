package nativejob

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

const (
	maxOpenJobsPerOrganization = 50
	maxJobsCreatedPerHour      = 120
)

// BudgetExceededCode is the platform's code for a BudgetError.
const BudgetExceededCode = "organization_job_budget_exceeded"

// BudgetError carries the budget message the platform returns.
type BudgetError struct{ Message string }

func (e BudgetError) Error() string { return e.Message }

// budgetPersonTaskSQL is the web app's personTaskWhere (organization-operation-budget.ts): a
// task for people starts no AI call and no sandbox while open, so it takes none of the open job
// slots. That is a proofread or post-edit task, on a file or on chosen strings, and a translate
// task a person holds, which only passes while it waits for review because any caller can set
// its step. A job given to an agent or mirrored from a provider is not one. Keep the two in step.
const budgetPersonTaskSQL = `(j.assignee_type IS DISTINCT FROM 'agent'
		AND NOT EXISTS (SELECT 1 FROM external_job_details x WHERE x.job_id = j.id)
		AND (j.kind = 'proofread' OR (j.kind = 'translation' AND j.status = 'waiting_for_review'
			AND COALESCE(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'translate')))`

// CheckBudget ports assertOrganizationCanEnqueueTranslationJobInTransaction: at most 50 open
// jobs (tasks for people aside) and 120 new jobs an hour per workspace.
func CheckBudget(ctx context.Context, tx pgx.Tx, organizationID string, isPersonTask bool) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"organization_job_budget:"+organizationID); err != nil {
		return fmt.Errorf("lock job budget: %w", err)
	}
	var open, recent int
	if err := tx.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM jobs j
				WHERE j.organization_id = $1 AND j.status IN ('queued', 'running', 'waiting_for_review')
					AND NOT `+budgetPersonTaskSQL+`),
			(SELECT count(*) FROM jobs WHERE organization_id = $1 AND created_at >= now() - interval '1 hour')`,
		organizationID).Scan(&open, &recent); err != nil {
		return fmt.Errorf("count job budget: %w", err)
	}
	if !isPersonTask && open >= maxOpenJobsPerOrganization {
		return BudgetError{Message: fmt.Sprintf("Organization has %d open jobs. Wait for jobs to finish before creating more.", open)}
	}
	if recent >= maxJobsCreatedPerHour {
		return BudgetError{Message: "Organization job creation rate limit exceeded. Try again later."}
	}
	return nil
}
