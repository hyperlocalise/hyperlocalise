package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Runs started by hand. The web app works out a run's input, because the tool plan, the workflow
// graph rules and the payload encryption key live there. go-svc saves the run, and the web app
// then only starts its workflow.

const (
	automationRunStartTimeout    = 10 * time.Second
	automationRunFollowUpTimeout = 5 * time.Second
)

// preparedAutomationRun is the answer of `workspace_automation_run_prepare`. The key is the one
// to store: it names the automation and its version.
type preparedAutomationRun struct {
	IdempotencyKey string          `json:"idempotencyKey"`
	InputSnapshot  json.RawMessage `json:"inputSnapshot"`
	SkipReason     *string         `json:"skipReason"`
}

// preparedVisualRun is the answer of `visual_workflow_run_prepare` and
// `visual_workflow_test_prepare`. EncryptedPayload stays opaque here.
type preparedVisualRun struct {
	IdempotencyKey    string          `json:"idempotencyKey"`
	DefinitionVersion int             `json:"definitionVersion"`
	Mode              string          `json:"mode"`
	RealNodeIDs       json.RawMessage `json:"realNodeIds"`
	EncryptedPayload  json.RawMessage `json:"encryptedPayload"`
	InputSnapshot     json.RawMessage `json:"inputSnapshot"`
}

// prepareAutomationRun asks the web app for a run's input and reads it into target.
func prepareAutomationRun(ctx context.Context, actor automationActor, action string, payload map[string]any, target any) error {
	result, _, err := callAutomationWorkflow(ctx, action, automationWorkflowPayload(actor, payload))
	if err != nil {
		return err
	}
	raw, err := json.Marshal(result)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, target); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// startAutomationRun asks the web app to start a saved run's workflow and reports whether this
// call started it.
func startAutomationRun(ctx context.Context, actor automationActor, action string, payload map[string]any) (bool, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), automationRunStartTimeout)
	defer cancel()
	result, _, err := callAutomationWorkflow(ctx, action, automationWorkflowPayload(actor, payload))
	if err != nil {
		return false, err
	}
	body, _ := result.(map[string]any)
	started, _ := body["started"].(bool)
	return started, nil
}

func (api *automationAPI) createWorkspaceAutomationRun(r *http.Request, actor automationActor) (any, int, error) {
	id, err := automationIDParam(r, "automationId", "workspace_automation_not_found")
	if err != nil {
		return nil, 0, err
	}
	automation, err := api.loadWorkspaceAutomation(r.Context(), actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	if automation.Status == "archived" {
		return nil, 0, automationFailure(http.StatusBadRequest, "workspace_automation_archived", "Archived automations cannot be run.")
	}
	body, err := readAutomationJSONMap(r)
	if err != nil {
		return nil, 0, err
	}
	var prepared preparedAutomationRun
	if err := prepareAutomationRun(r.Context(), actor, "workspace_automation_run_prepare", map[string]any{
		"automationId":   id,
		"idempotencyKey": body["idempotencyKey"],
		"inputSnapshot":  body["inputSnapshot"],
	}, &prepared); err != nil {
		return nil, 0, err
	}
	if prepared.IdempotencyKey == "" {
		return nil, 0, errors.New("workspace_automation_run_prepare: no idempotency key")
	}
	inserted, err := api.insertManualAutomationRun(r.Context(), actor, id, prepared)
	if err != nil {
		return nil, 0, err
	}
	run, err := api.loadAutomationRunByKey(r.Context(), actor.organizationID, id, prepared.IdempotencyKey)
	if err != nil {
		return nil, 0, err
	}
	dispatch := map[string]any{"outcome": "enqueued", "runId": run.ID, "inserted": inserted}
	switch run.Status {
	case "skipped":
		dispatch["outcome"] = "skipped"
		dispatch["skipReason"] = automationSkipReason(run.OutputSummary)
	case "queued":
		// A repeat of a request whose answer was lost asks again; the web app starts a run once.
		started, err := startAutomationRun(r.Context(), actor, "workspace_automation_run_start", map[string]any{"runId": run.ID})
		if automationWorkflowNotStarted(err) {
			api.failUnstartedAutomationRun(r.Context(), actor.organizationID, run.ID)
			return nil, 0, automationFailure(http.StatusServiceUnavailable, "workspace_automation_queue_unavailable", "The automation could not be started. Try again.")
		}
		if err != nil {
			// The web app may have started it, so the run stays as it is.
			slog.WarnContext(r.Context(), "workspace_automation_run_start_unknown", "run_id", run.ID, "error", err)
		} else {
			dispatch["inserted"] = inserted && started
		}
	}
	return map[string]any{"automationRun": run, "dispatch": dispatch}, http.StatusAccepted, nil
}

// insertManualAutomationRun saves a run unless its key was used before, and reports whether it
// did. The automation is checked again as the row is written.
func (api *automationAPI) insertManualAutomationRun(ctx context.Context, actor automationActor, automationID string, prepared preparedAutomationRun) (bool, error) {
	status, outputSummary := "queued", []byte(`{}`)
	if prepared.SkipReason != nil {
		var err error
		status = "skipped"
		if outputSummary, err = json.Marshal(map[string]string{"skipReason": *prepared.SkipReason}); err != nil {
			return false, err
		}
	}
	tag, err := api.pool.Exec(ctx, `
        insert into workspace_automation_runs (
            id, automation_id, organization_id, trigger_source, status, actor_kind, actor_user_id,
            idempotency_key, input_snapshot, output_summary, completed_at
        )
        select $1::uuid, a.id, a.organization_id, 'manual', $2::text::workspace_automation_run_status, 'user', $3::uuid,
               $4::text, $5::jsonb, $6::jsonb, case when $2::text = 'skipped' then now() end
        from workspace_automations a
        where a.id = $7 and a.organization_id = $8 and a.status = 'active'
        on conflict (organization_id, idempotency_key) where idempotency_key is not null do nothing`,
		uuid.NewString(), status, actor.userID, prepared.IdempotencyKey, string(jsonRawObject(prepared.InputSnapshot)),
		string(outputSummary), automationID, actor.organizationID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (api *automationAPI) loadAutomationRunByKey(ctx context.Context, organizationID, automationID, key string) (workspaceAutomationRunRecord, error) {
	run, err := scanWorkspaceAutomationRun(api.pool.QueryRow(ctx, workspaceAutomationRunSelect+`
        from workspace_automation_runs
        where organization_id=$1 and automation_id=$2 and idempotency_key=$3`, organizationID, automationID, key))
	if errors.Is(err, pgx.ErrNoRows) {
		// The automation was paused or archived while its run was being worked out.
		return workspaceAutomationRunRecord{}, automationFailure(http.StatusBadRequest, "manual_run_not_supported", "This automation can no longer be run.")
	}
	return run, err
}

func automationSkipReason(outputSummary json.RawMessage) string {
	var summary struct {
		SkipReason string `json:"skipReason"`
	}
	if json.Unmarshal(outputSummary, &summary) != nil || summary.SkipReason == "" {
		return "automation_skipped"
	}
	return summary.SkipReason
}

// failUnstartedAutomationRun marks a run whose workflow did not start as failed. A run that
// another request got started is left alone.
func (api *automationAPI) failUnstartedAutomationRun(ctx context.Context, organizationID, runID string) {
	updateCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), automationRunFollowUpTimeout)
	defer cancel()
	if _, err := api.pool.Exec(updateCtx, `
        update workspace_automation_runs
        set status='failed', error='{"code":"workflow_queue_unavailable"}'::jsonb, completed_at=now(), updated_at=now()
        where id=$1 and organization_id=$2 and status='queued'
          and not (output_summary ? 'orchestratorEnqueuedAt')`, runID, organizationID); err != nil {
		slog.ErrorContext(ctx, "workspace_automation_run_fail_failed", "run_id", runID, "error", err)
	}
}

func (api *automationAPI) testVisualWorkflow(r *http.Request, actor automationActor) (any, int, error) {
	return api.startManualVisualRun(r, actor, "visual_workflow_test_prepare", []string{
		"idempotencyKey", "definition", "mode", "inputSnapshot", "mockOutputs", "realNodeIds", "mockFailures",
	}, true)
}

func (api *automationAPI) createVisualWorkflowRun(r *http.Request, actor automationActor) (any, int, error) {
	return api.startManualVisualRun(r, actor, "visual_workflow_run_prepare", []string{"idempotencyKey", "inputSnapshot"}, false)
}

func (api *automationAPI) startManualVisualRun(r *http.Request, actor automationActor, prepareAction string, fields []string, test bool) (any, int, error) {
	id, err := automationIDParam(r, "visualWorkflowId", "visual_workflow_not_found")
	if err != nil {
		return nil, 0, err
	}
	workflow, err := api.requireMutableVisualWorkflow(r.Context(), actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	body, err := readAutomationJSONMap(r)
	if err != nil {
		return nil, 0, err
	}
	payload := map[string]any{"visualWorkflowId": id}
	for _, field := range fields {
		payload[field] = body[field]
	}
	var prepared preparedVisualRun
	if err := prepareAutomationRun(r.Context(), actor, prepareAction, payload, &prepared); err != nil {
		return nil, 0, err
	}
	if prepared.IdempotencyKey == "" || len(bytesTrim(prepared.EncryptedPayload)) == 0 || (prepared.Mode != "live" && prepared.Mode != "mock") {
		return nil, 0, fmt.Errorf("%s: incomplete answer", prepareAction)
	}
	inserted, err := api.insertManualVisualRun(r.Context(), actor.organizationID, id, prepared)
	if err != nil {
		return nil, 0, err
	}
	run, err := api.loadVisualRunByKey(r.Context(), actor.organizationID, id, prepared.IdempotencyKey)
	if err != nil {
		return nil, 0, err
	}
	if inserted && !test {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorKind:      "user",
			ActorUserID:    actor.userID,
			EventType:      "visual_workflow_run_started",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"name": workflow.Name, "runId": run.ID, "status": "queued",
				"triggerSource": "manual", "visualWorkflowId": id,
			},
			TargetID:   id,
			TargetKind: "visual_workflow",
		})
	}
	enqueued := false
	if run.Status == "queued" {
		enqueued, err = startAutomationRun(r.Context(), actor, "visual_workflow_run_start", map[string]any{
			"visualWorkflowId": id, "runId": run.ID,
		})
		if err != nil {
			// The run's outbox row makes the recovery cron start it, so the run stays queued.
			slog.WarnContext(r.Context(), "visual_workflow_run_start_deferred", "run_id", run.ID, "error", err)
		}
	}
	return map[string]any{"run": run, "dispatch": map[string]any{"runId": run.ID, "enqueued": enqueued}}, http.StatusAccepted, nil
}

// insertManualVisualRun saves a run and its outbox row unless its key was used before, and
// reports whether it did.
func (api *automationAPI) insertManualVisualRun(ctx context.Context, organizationID, workflowID string, prepared preparedVisualRun) (bool, error) {
	var realNodeIDs *string
	if raw := string(bytesTrim(prepared.RealNodeIDs)); raw != "" && raw != "null" {
		realNodeIDs = &raw
	}
	tag, err := api.pool.Exec(ctx, `
        with run as (
            insert into visual_workflow_runs (
                id, trace_id, organization_id, visual_workflow_id, trigger_source, status, idempotency_key,
                definition_version, mode, real_node_ids, encrypted_payload, input_snapshot
            )
            select $1::uuid, $1::uuid, w.organization_id, w.id, 'manual', 'queued', $2::text, $3::int, $4::text, $5::jsonb, $6::jsonb, $7::jsonb
            from visual_workflows w
            where w.id = $8 and w.organization_id = $9 and w.status <> 'archived'
            on conflict (organization_id, visual_workflow_id, idempotency_key) where idempotency_key is not null do nothing
            returning id, organization_id, visual_workflow_id
        )
        insert into visual_workflow_outbox (run_id, organization_id, workflow_id)
        select id, organization_id, visual_workflow_id from run`,
		uuid.NewString(), prepared.IdempotencyKey, prepared.DefinitionVersion, prepared.Mode, realNodeIDs,
		string(prepared.EncryptedPayload), string(jsonRawObject(prepared.InputSnapshot)), workflowID, organizationID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (api *automationAPI) loadVisualRunByKey(ctx context.Context, organizationID, workflowID, key string) (visualWorkflowRunRecord, error) {
	run, err := scanVisualWorkflowRun(api.pool.QueryRow(ctx, visualWorkflowRunSelect+`
        from visual_workflow_runs
        where organization_id=$1 and visual_workflow_id=$2 and idempotency_key=$3`, organizationID, workflowID, key))
	if errors.Is(err, pgx.ErrNoRows) {
		// The workflow was archived while its run was being worked out.
		return visualWorkflowRunRecord{}, automationFailure(http.StatusNotFound, "visual_workflow_not_found", "Visual workflow not found")
	}
	return run, err
}
