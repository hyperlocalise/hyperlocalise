package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/jackc/pgx/v5"
)

const (
	// staleQaScanAfter is STALE_RUNNING_SCAN_MS in the web app's run-project-qa-scan.ts: no
	// progress for this long means the scan's workflow died.
	staleQaScanAfter   = 20 * time.Minute
	initialQaProgress  = `{"phase":"checking","afterKeyId":null,"page":0,"afterTranslationId":null,"estimatePage":0,"sourceWordCount":0}`
	emptyQaRunSummary  = `{"byCheckType":{},"bySeverity":{},"byLocale":{}}`
	qaScanStartTimeout = 10 * time.Second
)

// qaScanClaim is a scan that holds the project: a running row only its workflow may write to.
type qaScanClaim struct {
	runID, leaseID string
	// staleRunIDs are dead scans this one took the place of. The web app tells people they failed.
	staleRunIDs []string
}

// startProjectQaScanHandler starts a QA scan of the whole project. go-svc records the run; the web
// app starts the workflow that does the checks (startTranslationQaScan in run-project-qa-scan.ts).
func (api *qaReportAPI) startProjectQaScanHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(http.StatusForbidden, "forbidden", "Forbidden")
	}
	project, err := api.withOwnedProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	claim, err := api.claimQaScan(ctx, actor, project)
	if err != nil {
		return nil, 0, err
	}
	_, _, err = callJobWorkflow(ctx, projectActor{
		userID: actor.userID, organizationID: actor.organizationID, role: actor.role,
	}, "qa_scan_start", map[string]any{
		"projectId":   project.ID,
		"runId":       claim.runID,
		"leaseId":     claim.leaseID,
		"staleRunIds": claim.staleRunIDs,
	})
	if err != nil {
		slog.WarnContext(ctx, "qa_scan_start_failed",
			"organization_id", actor.organizationID, "project_id", project.ID, "run_id", claim.runID, "error", err)
		// A lost answer may mean the scan is running, so it stays claimed: the web app's recovery
		// sweep resumes a scan that makes no progress.
		if workflowNotStarted(err) {
			if err := api.failQaScanStart(ctx, claim.runID); err != nil {
				return nil, 0, err
			}
			return nil, 0, qaReportFailure(http.StatusServiceUnavailable, "qa_scan_enqueue_failed", "Could not start the QA scan")
		}
	}
	return map[string]any{"run": map[string]string{"id": claim.runID, "status": "queued"}}, http.StatusCreated, nil
}

// claimQaScan records a running scan of the project, first failing scans that died. A project has
// one running scan at a time.
func (api *qaReportAPI) claimQaScan(ctx context.Context, actor qaReportActor, project nativeQaProject) (qaScanClaim, error) {
	policy := project.QaCheckPolicy
	if len(policy) == 0 || string(policy) == "null" {
		encoded, err := json.Marshal(qapolicy.DefaultCheckPolicy())
		if err != nil {
			return qaScanClaim{}, fmt.Errorf("encode QA check policy: %w", err)
		}
		policy = encoded
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return qaScanClaim{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
        update translation_qa_runs set status = 'failed', error_code = 'qa_scan_stale',
            error_message = 'Scan did not finish before the lease expired.', completed_at = now(), updated_at = now()
        where organization_id = $1 and project_id = $2 and status = 'running'
            and updated_at < now() - make_interval(secs => $3)
        returning id::text`, actor.organizationID, project.ID, staleQaScanAfter.Seconds())
	if err != nil {
		return qaScanClaim{}, fmt.Errorf("reclaim stale QA scans: %w", err)
	}
	stale, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return qaScanClaim{}, fmt.Errorf("reclaim stale QA scans: %w", err)
	}
	claim := qaScanClaim{leaseID: uuid.NewString(), staleRunIDs: stale}
	err = tx.QueryRow(ctx, `
        insert into translation_qa_runs
            (organization_id, project_id, trigger, source, check_policy, status, lease_id, progress,
             created_by_user_id, summary, started_at)
        values ($1, $2, 'manual', 'agent', $3::jsonb, 'running', $4::uuid, $5::jsonb, $6::uuid, $7::jsonb, now())
        returning id::text`,
		actor.organizationID, project.ID, string(policy), claim.leaseID, initialQaProgress, actor.userID, emptyQaRunSummary,
	).Scan(&claim.runID)
	if isUniqueViolation(err) {
		return qaScanClaim{}, qaReportFailure(http.StatusConflict, "scan_in_progress", "A QA scan is already running")
	}
	if err != nil {
		return qaScanClaim{}, fmt.Errorf("claim QA scan: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return qaScanClaim{}, fmt.Errorf("commit QA scan: %w", err)
	}
	return claim, nil
}

// failQaScanStart gives a scan whose workflow did not start up, so the project can be scanned
// again. The web app may have done so already.
func (api *qaReportAPI) failQaScanStart(ctx context.Context, runID string) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), qaScanStartTimeout)
	defer cancel()
	if _, err := api.pool.Exec(ctx, `
        update translation_qa_runs set status = 'failed', error_code = 'qa_scan_enqueue_failed',
            error_message = 'qa scan could not be queued', completed_at = now(), updated_at = now()
        where id = $1 and status = 'running'`, runID); err != nil {
		return fmt.Errorf("fail QA scan: %w", err)
	}
	return nil
}
