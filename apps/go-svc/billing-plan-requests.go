package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/jackc/pgx/v5"
)

const (
	planRequestNotice = "plan_change_requested"
	// planRequestStands is how long nobody can ask the admins for the same thing again.
	planRequestStands = 3 * 24 * time.Hour
	maxPlanAdmins     = 20
)

// planRequestFeatures are what someone can ask the admins for.
var planRequestFeatures = []string{
	workspaceResourceSeatsFeatureID, "projects", "automations", workspaceResourceIntegrationsID,
	autumn.GuidelineChecks, autumn.FeatureAITokens, "ai_features",
	guidelinesFeatureID, queriesBoardFeatureID, automationWorkflowFeatureID, activityLogHistoryFeatureID, activityLogExportFeatureID,
}

type planRequest struct {
	FeatureID string    `json:"featureId"`
	AskedAt   time.Time `json:"askedAt"`
	// ByReader says that the reader asked, not someone else.
	ByReader    bool    `json:"byReader"`
	AskedByName *string `json:"askedByName"`
}

type planAdmin struct {
	userID string
	name   string
}

// listPlanAdmins returns the people who can change the plan. An admin in a vendor team can't, and
// one who hasn't accepted their invitation can't read the Inbox yet.
func listPlanAdmins(ctx context.Context, db dictionaryDB, organizationID string) ([]planAdmin, error) {
	rows, err := db.Query(ctx, `
        select u.id::text, btrim(concat_ws(' ', nullif(btrim(u.first_name), ''), nullif(btrim(u.last_name), '')))
        from organization_memberships m join users u on u.id = m.user_id
        where m.organization_id = $1 and m.role = 'admin' and coalesce(btrim(m.workos_membership_id), '') <> ''
            and m.workos_membership_id <> $2 and m.workos_membership_id not like $3
            and not `+publicauth.VendorTeamMemberSQLFor("m.user_id", "m.organization_id")+`
        order by m.created_at, u.id limit $4`,
		organizationID, replacingWorkosMembershipID, replacingWorkosMembershipIDPrefix+"%", maxPlanAdmins)
	if err != nil {
		return nil, fmt.Errorf("list plan admins: %w", err)
	}
	admins, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (planAdmin, error) {
		var admin planAdmin
		err := row.Scan(&admin.userID, &admin.name)
		return admin, err
	})
	if err != nil {
		return nil, fmt.Errorf("list plan admins: %w", err)
	}
	return admins, nil
}

func planAdminNames(admins []planAdmin) []string {
	names := make([]string, 0, len(admins))
	for _, admin := range admins {
		if admin.name != "" {
			names = append(names, admin.name)
		}
	}
	return names
}

// listPlanRequests returns the newest request that still stands for each feature.
func listPlanRequests(ctx context.Context, db dictionaryDB, actor organizationActor) ([]planRequest, error) {
	// Goes through the admins, because the notifications have an index by who receives them.
	rows, err := db.Query(ctx, `
        select distinct on (n.payload->>'planFeatureId')
            n.payload->>'planFeatureId', n.created_at, coalesce(n.actor_user_id = $2::uuid, false),
            nullif(btrim(concat_ws(' ', nullif(btrim(u.first_name), ''), nullif(btrim(u.last_name), ''))), '')
        from organization_memberships m
        join issue_notifications n on n.recipient_user_id = m.user_id and n.organization_id = m.organization_id
        left join users u on u.id = n.actor_user_id
        where m.organization_id = $1 and m.role = 'admin' and n.type = '`+planRequestNotice+`' and n.created_at > $3
        order by n.payload->>'planFeatureId', n.created_at desc`,
		actor.OrganizationID, actor.UserID, time.Now().Add(-planRequestStands))
	if err != nil {
		return nil, fmt.Errorf("list plan requests: %w", err)
	}
	requests, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (planRequest, error) {
		var request planRequest
		err := row.Scan(&request.FeatureID, &request.AskedAt, &request.ByReader, &request.AskedByName)
		return request, err
	})
	if err != nil {
		return nil, fmt.Errorf("list plan requests: %w", err)
	}
	return requests, nil
}

func (api *billingAPI) servePlanRequest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeBillingError(w, r, "origin", billingFailure(403, "forbidden", "Cross-origin request denied"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.member(w, r)
	if !ok {
		return
	}
	var body struct {
		FeatureID string `json:"featureId"`
	}
	if err := decodeBillingJSON(r, &body); err != nil || !slices.Contains(planRequestFeatures, body.FeatureID) {
		writeBillingError(w, r, "decode", billingFailure(400, "invalid_plan_request", "Invalid plan request"))
		return
	}
	if authz.HasCapability(actor.Role, "billing:write") {
		writeBillingError(w, r, "capability", billingFailure(409, "plan_request_not_needed", "You can change the plan yourself"))
		return
	}
	request, err := api.askForPlan(ctx, actor, body.FeatureID)
	if err != nil {
		writeBillingError(w, r, "ask", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"request": request})
}

// askForPlan tells the admins that the person needs more of the feature. While a request for the
// same thing stands it sends nothing and returns that one.
func (api *billingAPI) askForPlan(ctx context.Context, actor organizationActor, featureID string) (planRequest, error) {
	payload := api.planRequestPayload(ctx, actor.OrganizationID, featureID)

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return planRequest{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`,
		planRequestNotice+":"+actor.OrganizationID+":"+featureID); err != nil {
		return planRequest{}, fmt.Errorf("lock plan request: %w", err)
	}
	if standing, ok, err := standingPlanRequest(ctx, tx, actor, featureID); err != nil || ok {
		return standing, err
	}
	admins, err := listPlanAdmins(ctx, tx, actor.OrganizationID)
	if err != nil {
		return planRequest{}, err
	}
	if len(admins) == 0 {
		return planRequest{}, billingFailure(409, "plan_admin_missing", "This workspace has no admin to ask")
	}
	adminIDs := make([]string, len(admins))
	for i, admin := range admins {
		adminIDs[i] = admin.userID
	}
	// An older request for the same thing gives way to this one, so an admin has one to read.
	if _, err := tx.Exec(ctx, `
        update issue_notifications set read_at = now()
        where organization_id = $1 and recipient_user_id = any($2::uuid[]) and read_at is null
            and type = '`+planRequestNotice+`' and payload->>'planFeatureId' = $3`,
		actor.OrganizationID, adminIDs, featureID); err != nil {
		return planRequest{}, fmt.Errorf("replace plan request: %w", err)
	}
	rows, err := tx.Query(ctx, `
        insert into issue_notifications (organization_id, recipient_user_id, actor_user_id, type, dedupe_key, payload)
        select $1, admin_id, $3::uuid, '`+planRequestNotice+`', $4,
            jsonb_build_object('issueTitle', (select name from organizations where id = $1::uuid)) || $5::jsonb
        from unnest($2::uuid[]) admin_id
        returning id::text`,
		actor.OrganizationID, adminIDs, actor.UserID,
		strings.Join([]string{planRequestNotice, actor.OrganizationID, featureID, uuid.NewString()}, ":"), string(payload))
	if err != nil {
		return planRequest{}, fmt.Errorf("send plan request: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return planRequest{}, fmt.Errorf("send plan request: %w", err)
	}
	request, _, err := standingPlanRequest(ctx, tx, actor, featureID)
	if err != nil {
		return planRequest{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return planRequest{}, fmt.Errorf("commit plan request: %w", err)
	}
	startImmediateNotificationEmails(ctx, api.pool, actor.OrganizationID, actor.UserID, ids)
	return request, nil
}

func standingPlanRequest(ctx context.Context, db dictionaryDB, actor organizationActor, featureID string) (planRequest, bool, error) {
	requests, err := listPlanRequests(ctx, db, actor)
	if err != nil {
		return planRequest{}, false, err
	}
	for _, request := range requests {
		if request.FeatureID == featureID {
			return request, true, nil
		}
	}
	return planRequest{}, false, nil
}

// planRequestPayload says what is asked for and how much of it is used. Without an answer from the
// billing service the request is sent without the numbers.
func (api *billingAPI) planRequestPayload(ctx context.Context, organizationID, featureID string) []byte {
	payload := map[string]any{"planFeatureId": featureID}
	if plan, limits, _, err := api.usedOfPlan(ctx, organizationID); err == nil {
		payload["planName"] = plan.Name
		for _, limit := range limits {
			if limit.FeatureID == featureID && limit.Limit != nil {
				payload["planUsed"], payload["planLimit"] = limit.Used, *limit.Limit
			}
		}
	}
	encoded, _ := json.Marshal(payload)
	return encoded
}
