package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
)

// Agent runs on a provider-backed job: what Hyperlocalise's agents did on the TMS task, and the
// review of the translations they proposed. Starting a run enqueues work in the web app's
// workflow queues, so it goes through the job action bridge (callJobWorkflow in project-workflow.go); so does the
// write-back that may follow a review.

const (
	agentRunListLimit       = 50
	agentRunReviewMaxItems  = 500
	agentRunItemIDMaxLength = 256
	agentRunTimeLayout      = "2006-01-02T15:04:05.000Z"
)

const agentRunColumns = `id::text, organization_id::text, provider_kind::text, external_job_id, external_task_id,
            kind::text, status::text, actor_user_id::text, input_snapshot, output_summary, changed_items, warnings,
            hyperlocalise_job_id, started_at, completed_at, created_at, updated_at`

type agentRunRecord struct {
	ID                 string          `json:"id"`
	OrganizationID     string          `json:"organizationId"`
	ProviderKind       string          `json:"providerKind"`
	ExternalJobID      string          `json:"externalJobId"`
	ExternalTaskID     *string         `json:"externalTaskId"`
	Kind               string          `json:"kind"`
	Status             string          `json:"status"`
	ActorUserID        *string         `json:"actorUserId"`
	InputSnapshot      json.RawMessage `json:"inputSnapshot"`
	OutputSummary      json.RawMessage `json:"outputSummary"`
	ChangedItems       json.RawMessage `json:"changedItems"`
	Warnings           json.RawMessage `json:"warnings"`
	HyperlocaliseJobID *string         `json:"hyperlocaliseJobId"`
	StartedAt          *string         `json:"startedAt"`
	CompletedAt        *string         `json:"completedAt"`
	CreatedAt          string          `json:"createdAt"`
	UpdatedAt          string          `json:"updatedAt"`
}

func scanAgentRun(row pgx.Row) (agentRunRecord, error) {
	var run agentRunRecord
	var inputSnapshot, outputSummary, changedItems, warnings []byte
	var startedAt, completedAt *time.Time
	var createdAt, updatedAt time.Time
	err := row.Scan(&run.ID, &run.OrganizationID, &run.ProviderKind, &run.ExternalJobID, &run.ExternalTaskID,
		&run.Kind, &run.Status, &run.ActorUserID, &inputSnapshot, &outputSummary, &changedItems, &warnings,
		&run.HyperlocaliseJobID, &startedAt, &completedAt, &createdAt, &updatedAt)
	if err != nil {
		return run, err
	}
	run.InputSnapshot = jsonOrDefault(inputSnapshot, "{}")
	run.OutputSummary = jsonOrDefault(outputSummary, "{}")
	run.ChangedItems = jsonOrDefault(changedItems, "[]")
	run.Warnings = jsonOrDefault(warnings, "[]")
	run.StartedAt = agentRunTime(startedAt)
	run.CompletedAt = agentRunTime(completedAt)
	run.CreatedAt = createdAt.UTC().Format(agentRunTimeLayout)
	run.UpdatedAt = updatedAt.UTC().Format(agentRunTimeLayout)
	return run, nil
}

func jsonOrDefault(raw []byte, fallback string) json.RawMessage {
	if len(bytes.TrimSpace(raw)) == 0 || string(bytes.TrimSpace(raw)) == "null" {
		return json.RawMessage(fallback)
	}
	return json.RawMessage(raw)
}

func agentRunTime(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := value.UTC().Format(agentRunTimeLayout)
	return &formatted
}

// providerJobRef is a job the member may work on and the TMS task it mirrors, if any.
type providerJobRef struct {
	ID             string
	ProjectID      *string
	ProviderKind   *string
	ExternalJobID  *string
	ExternalTaskID *string
}

func (ref providerJobRef) isProviderBacked() bool {
	return ref.ProviderKind != nil && ref.ExternalJobID != nil && *ref.ExternalJobID != ""
}

func (api *projectAPI) accessibleProviderJob(ctx context.Context, actor projectActor, jobID string) (providerJobRef, error) {
	if api.pool == nil {
		return providerJobRef{}, projectFailure(http.StatusServiceUnavailable, "projects_unavailable", "Projects are unavailable")
	}
	ref := providerJobRef{ID: jobID}
	err := api.pool.QueryRow(ctx, `
        select j.project_id, e.provider_kind::text, e.external_job_id, e.external_task_id
        from jobs j
        left join external_job_details e on e.job_id = j.id
        where j.id = $4 and `+accessibleJobSQL()+`
        limit 1`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID,
	).Scan(&ref.ProjectID, &ref.ProviderKind, &ref.ExternalJobID, &ref.ExternalTaskID)
	if errors.Is(err, pgx.ErrNoRows) {
		return providerJobRef{}, projectJobNotFound()
	}
	if err != nil {
		return providerJobRef{}, fmt.Errorf("resolve provider job: %w", err)
	}
	return ref, nil
}

// orgJobAgentRunsHandler lists the newest agent runs on a provider-backed job's TMS task. A
// native job has none.
func (api *projectAPI) orgJobAgentRunsHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	ctx := r.Context()
	ref, err := api.accessibleProviderJob(ctx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	runs := []agentRunRecord{}
	if !ref.isProviderBacked() {
		return map[string]any{"agentRuns": runs}, http.StatusOK, nil
	}
	query := `select ` + agentRunColumns + ` from agent_runs
        where organization_id = $1 and provider_kind = $2::external_tms_provider_kind and external_job_id = $3`
	args := []any{actor.organizationID, *ref.ProviderKind, *ref.ExternalJobID}
	if ref.ExternalTaskID != nil && *ref.ExternalTaskID != "" {
		query += ` and external_task_id = $4`
		args = append(args, *ref.ExternalTaskID)
	}
	query += fmt.Sprintf(` order by created_at desc limit %d`, agentRunListLimit)
	rows, err := api.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list agent runs: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		run, err := scanAgentRun(rows)
		if err != nil {
			return nil, 0, fmt.Errorf("scan agent run: %w", err)
		}
		runs = append(runs, run)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("list agent runs: %w", err)
	}
	return map[string]any{"agentRuns": runs}, http.StatusOK, nil
}

type agentRunReviewUpdate struct {
	ItemID      string `json:"itemId"`
	ReviewState string `json:"reviewState"`
}

type agentRunBulkReview struct {
	ReviewState   string    `json:"reviewState"`
	ItemIDs       *[]string `json:"itemIds"`
	Scope         *string   `json:"scope"`
	ItemIDsFilter *[]string `json:"itemIdsFilter"`
}

type agentRunReviewBody struct {
	Updates *[]agentRunReviewUpdate `json:"updates"`
	Bulk    *agentRunBulkReview     `json:"bulk"`
}

func invalidAgentRunReview() error {
	return projectFailure(http.StatusBadRequest, "invalid_agent_run_review_payload", "Invalid agent run review payload")
}

func validReviewDecision(state string) bool {
	return state == "accepted" || state == "rejected"
}

func trimItemIDs(ids *[]string) (*[]string, bool) {
	if ids == nil {
		return nil, true
	}
	if len(*ids) > agentRunReviewMaxItems {
		return nil, false
	}
	trimmed := make([]string, 0, len(*ids))
	for _, id := range *ids {
		id = strings.TrimSpace(id)
		if id == "" || utf16Length(id) > agentRunItemIDMaxLength {
			return nil, false
		}
		trimmed = append(trimmed, id)
	}
	return &trimmed, true
}

// parse checks the body as updateAgentRunProposalReviewBodySchema does.
func (b *agentRunReviewBody) parse() error {
	if b.Updates != nil {
		if len(*b.Updates) > agentRunReviewMaxItems {
			return invalidAgentRunReview()
		}
		for i, update := range *b.Updates {
			id := strings.TrimSpace(update.ItemID)
			if id == "" || utf16Length(id) > agentRunItemIDMaxLength || !validReviewDecision(update.ReviewState) {
				return invalidAgentRunReview()
			}
			(*b.Updates)[i].ItemID = id
		}
	}
	if b.Bulk != nil {
		if !validReviewDecision(b.Bulk.ReviewState) {
			return invalidAgentRunReview()
		}
		if b.Bulk.Scope != nil && *b.Bulk.Scope != "pending" && *b.Bulk.Scope != "all" && *b.Bulk.Scope != "filtered" {
			return invalidAgentRunReview()
		}
		var ok bool
		if b.Bulk.ItemIDs, ok = trimItemIDs(b.Bulk.ItemIDs); !ok {
			return invalidAgentRunReview()
		}
		if b.Bulk.ItemIDsFilter, ok = trimItemIDs(b.Bulk.ItemIDsFilter); !ok {
			return invalidAgentRunReview()
		}
	}
	if (b.Updates == nil || len(*b.Updates) == 0) && b.Bulk == nil {
		return invalidAgentRunReview()
	}
	return nil
}

// agentRunProposal is one translation an agent proposed, as stored in changed_items. Only items
// that name a string, its key and a locale are proposals; anything else is kept as it is.
type agentRunProposal struct {
	raw         map[string]any
	itemID      string
	reviewState string
}

func proposalOf(item any) (agentRunProposal, bool) {
	raw, ok := item.(map[string]any)
	if !ok {
		return agentRunProposal{}, false
	}
	externalStringID, _ := raw["externalStringId"].(string)
	key, _ := raw["key"].(string)
	locale, _ := raw["locale"].(string)
	if externalStringID == "" || key == "" || locale == "" {
		return agentRunProposal{}, false
	}
	itemID, ok := raw["itemId"].(string)
	if !ok {
		itemID = externalStringID + ":" + locale
	}
	state, _ := raw["reviewState"].(string)
	if state != "accepted" && state != "rejected" && state != "pending" {
		state = "pending"
	}
	return agentRunProposal{raw: raw, itemID: itemID, reviewState: state}, true
}

func (p agentRunProposal) with(state string) map[string]any {
	p.raw["itemId"] = p.itemID
	p.raw["reviewState"] = state
	return p.raw
}

func decodeChangedItems(raw json.RawMessage) ([]any, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var items []any
	if err := decoder.Decode(&items); err != nil {
		return nil, fmt.Errorf("decode agent run changed items: %w", err)
	}
	return items, nil
}

func countProposals(items []any) (total, accepted int) {
	for _, item := range items {
		if proposal, ok := proposalOf(item); ok {
			total++
			if proposal.reviewState == "accepted" {
				accepted++
			}
		}
	}
	return total, accepted
}

// applyAgentRunReview sets the review state of the proposals the body names, as
// applyAgentRunProposalReviewUpdates and applyBulkAgentRunProposalReview do in the web app.
// Explicit updates win over bulk instructions.
func applyAgentRunReview(items []any, body agentRunReviewBody) []any {
	decide := func(proposal agentRunProposal) (string, bool) { return "", false }
	switch {
	case body.Updates != nil && len(*body.Updates) > 0:
		byID := map[string]string{}
		for _, update := range *body.Updates {
			byID[update.ItemID] = update.ReviewState
		}
		decide = func(proposal agentRunProposal) (string, bool) {
			state, ok := byID[proposal.itemID]
			return state, ok
		}
	case body.Bulk != nil:
		scope := "pending"
		if body.Bulk.Scope != nil {
			scope = *body.Bulk.Scope
		}
		var itemIDs *[]string
		switch scope {
		case "filtered":
			empty := []string{}
			itemIDs = &empty
			if body.Bulk.ItemIDsFilter != nil {
				itemIDs = body.Bulk.ItemIDsFilter
			}
		case "pending":
			itemIDs = body.Bulk.ItemIDs
		}
		var idSet map[string]bool
		if itemIDs != nil {
			idSet = map[string]bool{}
			for _, id := range *itemIDs {
				idSet[id] = true
			}
		}
		decide = func(proposal agentRunProposal) (string, bool) {
			if idSet != nil && !idSet[proposal.itemID] {
				return "", false
			}
			if idSet == nil && scope != "all" && proposal.reviewState != "pending" {
				return "", false
			}
			return body.Bulk.ReviewState, true
		}
	}
	out := make([]any, 0, len(items))
	for _, item := range items {
		proposal, ok := proposalOf(item)
		if !ok {
			out = append(out, item)
			continue
		}
		state, change := decide(proposal)
		if !change {
			state = proposal.reviewState
		}
		out = append(out, proposal.with(state))
	}
	return out
}

func agentRunNotReviewable(message string) error {
	return projectFailure(http.StatusConflict, "agent_run_not_reviewable", message)
}

// orgJobReviewAgentRunHandler accepts or rejects the translations a finished agent run proposed
// on a provider-backed job. With any accepted, the project's automation may write them back to
// the TMS; that is asked of the web app and does not fail the review.
func (api *projectAPI) orgJobReviewAgentRunHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, jobOK := jobIDParam(r.PathValue("jobId"))
	runID := strings.TrimSpace(r.PathValue("agentRunId"))
	if !jobOK || !isUUID36(runID) {
		return nil, 0, projectFailure(http.StatusNotFound, "agent_run_not_found", "Agent run not found")
	}
	var body agentRunReviewBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, invalidAgentRunReview()
	}
	if err := body.parse(); err != nil {
		return nil, 0, err
	}
	if !authz.HasCapability(actor.role, "reviews:approve") {
		return nil, 0, projectForbidden()
	}

	ctx := r.Context()
	ref, err := api.accessibleProviderJob(ctx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	if !ref.isProviderBacked() {
		return nil, 0, projectFailure(http.StatusConflict, "provider_job_required",
			"Agent run review is only available for provider-backed jobs")
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	run, err := scanAgentRun(tx.QueryRow(ctx, `select `+agentRunColumns+` from agent_runs
        where id = $1 and organization_id = $2 for update`, runID, actor.organizationID))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (run.HyperlocaliseJobID == nil || *run.HyperlocaliseJobID != ref.ID)) {
		return nil, 0, projectFailure(http.StatusNotFound, "agent_run_not_found", "Agent run not found")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("lock agent run: %w", err)
	}
	if run.Status != "succeeded" {
		return nil, 0, agentRunNotReviewable("Only completed agent runs can be reviewed")
	}
	if run.Kind != "translate" && run.Kind != "qa_fix" {
		return nil, 0, agentRunNotReviewable("This agent run does not contain reviewable proposals")
	}
	items, err := decodeChangedItems(run.ChangedItems)
	if err != nil {
		return nil, 0, err
	}
	if total, _ := countProposals(items); total == 0 {
		return nil, 0, agentRunNotReviewable("This agent run does not contain proposals to review")
	}

	reviewed := applyAgentRunReview(items, body)
	encoded, err := json.Marshal(reviewed)
	if err != nil {
		return nil, 0, fmt.Errorf("encode agent run changed items: %w", err)
	}
	updated, err := scanAgentRun(tx.QueryRow(ctx, `update agent_runs
        set changed_items = $3::jsonb, updated_at = now()
        where id = $1 and organization_id = $2 and status = 'succeeded'
        returning `+agentRunColumns, runID, actor.organizationID, string(encoded)))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, agentRunNotReviewable("Only completed agent runs can be reviewed")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("update agent run review: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit agent run review: %w", err)
	}

	if _, accepted := countProposals(reviewed); accepted > 0 && ref.ProjectID != nil {
		if _, _, err := callJobWorkflow(ctx, actor, "agent_run_auto_write_back", map[string]any{
			"jobId":      ref.ID,
			"agentRunId": updated.ID,
		}); err != nil {
			// The review is saved; a write-back that could not be queued is only logged.
			slog.WarnContext(ctx, "agent_run_auto_write_back_failed",
				"organization_id", actor.organizationID,
				"job_id", ref.ID,
				"agent_run_id", updated.ID,
				"error", err,
			)
		}
	}
	return map[string]any{"agentRun": updated}, http.StatusOK, nil
}

// orgJobCreateAgentRunHandler starts an agent run on a provider-backed job the member may work
// on. The web app checks the action against the member's role, the provider and the plan,
// records the run and enqueues it.
func (api *projectAPI) orgJobCreateAgentRunHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil || body == nil {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_agent_run_payload", "Invalid agent run payload")
	}
	ctx := r.Context()
	ref, err := api.accessibleProviderJob(ctx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	return callJobWorkflow(ctx, actor, "agent_run_create", map[string]any{
		"jobId":            ref.ID,
		"action":           body["action"],
		"selectedFindings": body["selectedFindings"],
	})
}
