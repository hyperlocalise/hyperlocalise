package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
)

// Starting an agent run on a provider-backed job. go-svc checks the action and records the run;
// the web app only starts the workflow of the committed run (agent_run_start). A run is asked to
// start once: the workflow fails a run that another start already took.

const (
	agentRunMaxFindings  = 500
	pushApprovedChanges  = "push_approved_changes"
	agentRunQueueMissing = "agent_run_queue_unavailable"
)

// providerJobAction is what a member may ask the agents to do on a TMS job: the web app's
// jobProviderActionDefinitions (job-provider-actions.ts).
type providerJobAction struct {
	runKind    string
	capability string
	// unavailableOn is the TMS whose connector cannot do it: Phrase does not take comments
	// (phrase-provider.ts).
	unavailableOn string
}

var providerJobActions = map[string]providerJobAction{
	"translate_with_agent":   {runKind: "translate", capability: "ai_actions:run"},
	"review_with_agent":      {runKind: "review", capability: "ai_actions:run"},
	"leave_provider_comment": {runKind: "comment_only", capability: "ai_actions:run", unavailableOn: "phrase"},
	pushApprovedChanges:      {runKind: "translate", capability: "write_back:approve"},
}

var agentRunFindingChecks = map[string]bool{
	"placeholder_mismatch": true, "icu_shape_mismatch": true, "missing_translation": true, "stale_unchanged_target": true, "length_expansion": true, "markdown_link": true, "html_tag_mismatch": true, "glossary_violation": true, "tone_style_issue": true, "whitespace_only_translation": true, "escaped_char_mismatch": true,
}

var agentRunFindingSeverities = map[string]bool{
	"error": true, "warning": true, "info": true,
}

// agentRunFinding is a QA finding an agent is asked to act on: providerQaFindingSchema.
type agentRunFinding struct {
	CheckType    string              `json:"checkType"`
	Severity     string              `json:"severity"`
	Message      string              `json:"message"`
	SuggestedFix *string             `json:"suggestedFix,omitempty"`
	Confidence   *float64            `json:"confidence,omitempty"`
	Item         agentRunFindingItem `json:"item"`
}

type agentRunFindingItem struct {
	ExternalStringID string  `json:"externalStringId"`
	Key              string  `json:"key"`
	Locale           *string `json:"locale,omitempty"`
	Field            *string `json:"field,omitempty"`
}

// trimWithin trims value in place and reports whether 1 to limit characters are left.
func trimWithin(value *string, limit int) bool {
	*value = strings.TrimSpace(*value)
	return *value != "" && utf8.RuneCountInString(*value) <= limit
}

func (f *agentRunFinding) valid() bool {
	item := &f.Item
	return agentRunFindingChecks[f.CheckType] && agentRunFindingSeverities[f.Severity] &&
		trimWithin(&f.Message, 2048) &&
		(f.SuggestedFix == nil || utf8.RuneCountInString(*f.SuggestedFix) <= 100_000) &&
		(f.Confidence == nil || (*f.Confidence >= 0 && *f.Confidence <= 1)) &&
		trimWithin(&item.ExternalStringID, 128) && trimWithin(&item.Key, 512) &&
		(item.Locale == nil || trimWithin(item.Locale, 32)) &&
		(item.Field == nil || *item.Field == "source" || *item.Field == "target")
}

type agentRunCreateBody struct {
	Action           string            `json:"action"`
	SelectedFindings []agentRunFinding `json:"selectedFindings"`
}

func (b *agentRunCreateBody) check() (providerJobAction, bool) {
	action, ok := providerJobActions[b.Action]
	if !ok || len(b.SelectedFindings) > agentRunMaxFindings {
		return providerJobAction{}, false
	}
	for i := range b.SelectedFindings {
		if !b.SelectedFindings[i].valid() {
			return providerJobAction{}, false
		}
	}
	return action, true
}

// orgJobCreateAgentRunHandler starts an agent run on a provider-backed job the member may work on.
func (api *projectAPI) orgJobCreateAgentRunHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body agentRunCreateBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_agent_run_payload", "Invalid agent run payload")
	}
	action, ok := body.check()
	if !ok {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_agent_run_payload", "Invalid agent run payload")
	}
	if !authz.HasCapability(actor.role, action.capability) {
		return nil, 0, projectForbidden()
	}
	ctx := r.Context()
	ref, err := api.accessibleProviderJob(ctx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	if !ref.isProviderBacked() {
		return nil, 0, projectFailure(http.StatusConflict, "provider_job_required",
			"Agent runs are only available for provider-backed jobs")
	}
	if action.unavailableOn == *ref.ProviderKind {
		return nil, 0, projectFailure(http.StatusConflict, "provider_action_unavailable",
			"This provider action is not available for the connected TMS")
	}
	if body.Action == "translate_with_agent" {
		if err := api.ensureJobAIAllowed(ctx, actor.organizationID, ""); err != nil {
			return nil, 0, err
		}
	}

	input := map[string]any{"action": body.Action, "hyperlocaliseJobId": ref.ID, "projectId": ref.ProjectID}
	if len(body.SelectedFindings) > 0 {
		input["selectedFindings"] = body.SelectedFindings
	}
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	run, err := insertAgentRun(ctx, tx, actor.organizationID, ref, action.runKind, &actor.userID, input)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit agent run: %w", err)
	}
	if err := api.startAgentRun(ctx, actor, run.ID); err != nil {
		return nil, 0, err
	}
	return map[string]any{"agentRun": run}, http.StatusCreated, nil
}

// insertAgentRun records a queued run and reserves its usage, as createAgentRun in agent-runs.ts.
func insertAgentRun(ctx context.Context, tx pgx.Tx, organizationID string, ref providerJobRef, kind string, userID *string, input map[string]any) (agentRunRecord, error) {
	encoded, err := json.Marshal(input)
	if err != nil {
		return agentRunRecord{}, fmt.Errorf("encode agent run input: %w", err)
	}
	run, err := scanAgentRun(tx.QueryRow(ctx, `
        insert into agent_runs (organization_id, provider_kind, external_job_id, external_task_id, kind, status,
            actor_user_id, input_snapshot, hyperlocalise_job_id)
        values ($1, $2::external_tms_provider_kind, $3, $4, $5::agent_run_kind, 'queued', $6, $7::jsonb, $8)
        returning `+agentRunColumns,
		organizationID, *ref.ProviderKind, *ref.ExternalJobID, ref.ExternalTaskID, kind, userID, string(encoded), ref.ID))
	if err != nil {
		return run, fmt.Errorf("insert agent run: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into usage_events (organization_id, feature_id, operation_key, source, quantity)
        values ($1, 'agent_runs', $2, 'agent_run_create', 1)
        on conflict (operation_key) do nothing`,
		organizationID, "agent-run:"+run.ID+":agent_runs"); err != nil {
		return run, fmt.Errorf("reserve agent run usage: %w", err)
	}
	return run, nil
}

// startAgentRun asks the web app to start the workflow of a committed run. When the web app says
// it did not start, the run is marked failed. When the answer was lost the workflow may have the
// run, so it is left as it is.
func (api *projectAPI) startAgentRun(ctx context.Context, actor projectActor, runID string) error {
	// The run is committed: a member who hangs up does not stop it.
	ctx = context.WithoutCancel(ctx)
	_, _, err := callJobWorkflow(ctx, actor, "agent_run_start", map[string]any{"agentRunId": runID})
	if err == nil {
		return nil
	}
	slog.WarnContext(ctx, "agent_run_start_failed",
		"organization_id", actor.organizationID, "agent_run_id", runID, "error", err)
	if !workflowNotStarted(err) {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, jobFollowUpTimeout)
	defer cancel()
	if _, err := api.pool.Exec(ctx, `update agent_runs
        set status = 'failed', completed_at = now(), updated_at = now(),
            output_summary = jsonb_build_object('code', $3::text), warnings = jsonb_build_array('agent run queue unavailable')
        where id = $1 and organization_id = $2 and status = 'queued'`,
		runID, actor.organizationID, agentRunQueueMissing); err != nil {
		return fmt.Errorf("fail agent run: %w", err)
	}
	return projectFailure(http.StatusServiceUnavailable, agentRunQueueMissing, "Agent run queue is unavailable")
}

// autoWriteBack writes a reviewed run's accepted translations back to the TMS when the project's
// automation settings say so. A job has one write-back at a time: one that is queued or running
// takes these translations too.
func (api *projectAPI) autoWriteBack(ctx context.Context, actor projectActor, ref providerJobRef) error {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// The TMS connection's settings win over the project's, and those over the workspace's
	// (resolveEffectiveTmsAgentAutomationSettings). Off unless one of them turns it on.
	var enabled bool
	err = tx.QueryRow(ctx, `
        select s.settings #> '{writeBack,autoWriteBackEnabled}' = 'true'::jsonb
        from projects p
        join tms_agent_automation_settings s on s.organization_id = p.organization_id and (
            s.scope = 'organization'
            or (s.scope = 'project' and s.project_id = p.id)
            or (s.scope = 'provider' and s.provider_credential_id = p.external_provider_credential_id))
        where p.id = $1 and p.organization_id = $2
            and jsonb_typeof(s.settings #> '{writeBack,autoWriteBackEnabled}') = 'boolean'
        order by case s.scope when 'provider' then 0 when 'project' then 1 else 2 end
        limit 1`, ref.ProjectID, actor.organizationID).Scan(&enabled)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !enabled) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read automatic write-back settings: %w", err)
	}

	// The lock key is the web app's (createOrReuseActivePushApprovedWriteBackAgentRun).
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`,
		strings.Join([]string{pushApprovedChanges, actor.organizationID, ref.ID}, ":")); err != nil {
		return fmt.Errorf("lock write-back: %w", err)
	}
	var active bool
	if err := tx.QueryRow(ctx, `select exists (select 1 from agent_runs
        where organization_id = $1 and hyperlocalise_job_id = $2 and kind = 'translate'
            and status in ('queued', 'running') and input_snapshot->>'action' = $3)`,
		actor.organizationID, ref.ID, pushApprovedChanges).Scan(&active); err != nil {
		return fmt.Errorf("find active write-back: %w", err)
	}
	if active {
		return nil
	}
	run, err := insertAgentRun(ctx, tx, actor.organizationID, ref, providerJobActions[pushApprovedChanges].runKind, nil, map[string]any{
		"action": pushApprovedChanges, "hyperlocaliseJobId": ref.ID, "projectId": ref.ProjectID, "triggeredBy": "tms_automation",
	})
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit write-back: %w", err)
	}
	return api.startAgentRun(ctx, actor, run.ID)
}
