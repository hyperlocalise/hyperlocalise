package main

import (
	"context"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

const (
	// planCatalogTTL is how long the list of plans is kept. It changes a few times a year.
	planCatalogTTL     = 10 * time.Minute
	planCatalogTimeout = 5 * time.Second

	automationWorkflowFeatureID = "automation_workflow"
	queriesBoardFeatureID       = "queries-board"
	guidelinesFeatureID         = "guidelines"
)

var (
	// planTiers are the plans from the smallest to the biggest.
	planTiers = []string{autumn.PlanFree, autumn.PlanStarter, autumn.PlanGrowth, autumn.PlanEnterprise}
	// planGatedFeatures are the ones a plan has or doesn't have, which people see before they have
	// them. The value is true for one that is counted, which a plan can also list with none included.
	planGatedFeatures = map[string]bool{
		"ai_features": false, guidelinesFeatureID: false, queriesBoardFeatureID: false, "automations": true, automationWorkflowFeatureID: false,
		activityLogExportFeatureID: false,
	}
)

type planReference struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type nextPlan struct {
	planReference
	// Limit is null when that plan has no limit.
	Limit *int `json:"limit"`
}

type planLimit struct {
	FeatureID string `json:"featureId"`
	Used      int    `json:"used"`
	// Limit is null when there is none. It is 0 when the plan doesn't have the feature.
	Limit *int `json:"limit"`
	// ResetsAt is when the used count starts again, in Unix milliseconds. Null for what stays used.
	ResetsAt *int64 `json:"resetsAt"`
	// NextPlan is the smallest plan with more of it.
	NextPlan *nextPlan `json:"nextPlan"`
}

type planLimitsResponse struct {
	Plan          planReference `json:"plan"`
	CanChangePlan bool          `json:"canChangePlan"`
	// AdminNames are the people who can change the plan. Someone without a name is left out.
	AdminNames []string    `json:"adminNames"`
	Limits     []planLimit `json:"limits"`
	// FeaturePlans says for each feature the smallest plan that has it. It is empty when the plans can't be read.
	FeaturePlans map[string]planReference `json:"featurePlans"`
	Requests     []planRequest            `json:"requests"`
}

// planCatalog keeps the main plans, from the smallest to the biggest.
type planCatalog struct {
	mu    sync.Mutex
	plans []catalogPlan
	until time.Time
}

type catalogPlan struct {
	planReference
	items map[string]autumn.PlanItem
}

// load returns the plans, or an older copy when they can't be read. The next plan is only a hint,
// so a limit is shown without it.
func (c *planCatalog) load(ctx context.Context, client *autumn.Client) []catalogPlan {
	c.mu.Lock()
	plans, fresh := c.plans, time.Now().Before(c.until)
	c.mu.Unlock()
	if fresh {
		return plans
	}
	listCtx, cancel := context.WithTimeout(ctx, planCatalogTimeout)
	defer cancel()
	listed, err := client.ListPlans(listCtx)
	if err != nil {
		slog.WarnContext(ctx, "plan_catalog_unreadable", "error", err)
		return plans
	}
	plans = mainPlans(listed)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.plans, c.until = plans, time.Now().Add(planCatalogTTL)
	return plans
}

func mainPlans(listed []autumn.Plan) []catalogPlan {
	var plans []catalogPlan
	for _, tier := range planTiers {
		for _, plan := range listed {
			if plan.AddOn || knownPlanTier(plan.ID, plan.Name) != tier {
				continue
			}
			items := make(map[string]autumn.PlanItem, len(plan.Items))
			for _, item := range plan.Items {
				items[item.FeatureID] = item
			}
			name := planDisplayName(autumn.CustomerSubscription{PlanID: plan.ID, Plan: &struct {
				Name *string `json:"name"`
			}{Name: &plan.Name}})
			plans = append(plans, catalogPlan{planReference: planReference{ID: tier, Name: name}, items: items})
			// A yearly version of the same plan includes the same.
			break
		}
	}
	return plans
}

// nextPlanWithMore is the smallest plan above the current one with more than limit of the feature.
func nextPlanWithMore(plans []catalogPlan, currentID, featureID string, limit int) *nextPlan {
	above := knownPlanTier(currentID, "") == ""
	for _, plan := range plans {
		if !above {
			above = plan.ID == currentID
			continue
		}
		item, ok := plan.items[featureID]
		if !ok {
			continue
		}
		if item.Unlimited {
			return &nextPlan{planReference: plan.planReference}
		}
		if included := int(item.Included); included > limit {
			return &nextPlan{planReference: plan.planReference, Limit: &included}
		}
	}
	return nil
}

func smallestPlansByFeature(plans []catalogPlan) map[string]planReference {
	smallest := map[string]planReference{}
	for featureID, counted := range planGatedFeatures {
		for _, plan := range plans {
			if item, ok := plan.items[featureID]; ok && (!counted || item.Unlimited || item.Included > 0) {
				smallest[featureID] = plan.planReference
				break
			}
		}
	}
	return smallest
}

func (api *billingAPI) servePlanLimits(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.member(w, r)
	if !ok {
		return
	}
	response, err := api.planLimits(ctx, actor)
	if err != nil {
		writeBillingError(w, r, "plan_limits", err)
		return
	}
	writeJSON(w, http.StatusOK, response)
}

func (api *billingAPI) planLimits(ctx context.Context, actor organizationActor) (planLimitsResponse, error) {
	response := planLimitsResponse{CanChangePlan: authz.HasCapability(actor.Role, "billing:write")}
	var err error
	if response.Plan, response.Limits, response.FeaturePlans, err = api.usedOfPlan(ctx, actor.OrganizationID); err != nil {
		return planLimitsResponse{}, err
	}
	admins, err := listPlanAdmins(ctx, api.pool, actor.OrganizationID)
	if err != nil {
		return planLimitsResponse{}, err
	}
	response.AdminNames = planAdminNames(admins)
	response.Requests, err = listPlanRequests(ctx, api.pool, actor)
	return response, err
}

// usedOfPlan reads what the plan allows and counts what is used of it, the way the limits are checked.
func (api *billingAPI) usedOfPlan(ctx context.Context, organizationID string) (planReference, []planLimit, map[string]planReference, error) {
	usage, err := countWorkspaceResourceUsage(ctx, api.pool, organizationID)
	if err != nil {
		return planReference{}, nil, nil, err
	}
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		return planReference{ID: autumn.PlanFree, Name: "Free"}, localPlanLimits(usage), map[string]planReference{}, nil
	}
	customer, err := api.autumn.GetCustomer(ctx, organizationID, "subscriptions.plan")
	if err != nil {
		return planReference{}, nil, nil, mapAutumnBillingError(err, "Unable to load plan limits")
	}
	plans := api.plans.load(ctx, api.autumn)
	snapshot := billingSnapshotFromCustomer(customer)
	plan := planReference{ID: snapshot.PlanID, Name: snapshot.PlanName}

	limits := make([]planLimit, 0, len(workspaceResourceFeatureOrder)+1)
	for _, featureID := range workspaceResourceFeatureOrder {
		limits = append(limits, planLimitFromBalance(plans, plan.ID, featureID, customer.Balances[featureID], usage.forFeature(featureID)))
	}
	checks, ok := customer.Balances[autumn.GuidelineChecks]
	if ok && !usageBillingEnabled(ctx, api.usageBilling, organizationID) {
		limit := planLimitFromBalance(plans, plan.ID, autumn.GuidelineChecks, checks, int(derefFloat(checks.Usage)))
		limit.ResetsAt = checks.NextResetAt
		limits = append(limits, limit)
	}
	return plan, limits, smallestPlansByFeature(plans), nil
}

func planLimitFromBalance(plans []catalogPlan, planID, featureID string, balance autumn.Balance, used int) planLimit {
	limit := planLimit{FeatureID: featureID, Used: used}
	// More can be used for a price, so the plan refuses nothing.
	if balance.Unlimited || balance.OverageAllowed {
		return limit
	}
	granted := int(derefFloat(balance.Granted))
	limit.Limit = &granted
	limit.NextPlan = nextPlanWithMore(plans, planID, featureID, granted)
	return limit
}

// localPlanLimits are the limits that count without a billing service, as in local development.
func localPlanLimits(usage workspaceResourceUsage) []planLimit {
	limits := make([]planLimit, 0, len(workspaceResourceFeatureOrder))
	for _, featureID := range workspaceResourceFeatureOrder {
		limit := 0
		switch featureID {
		case workspaceResourceSeatsFeatureID:
			limit = localSeatFallbackLimit
		case "projects":
			limit = projectLocalFallbackLimit
		case workspaceResourceIntegrationsID:
			limit = localIntegrationFallbackLimit
		}
		limits = append(limits, planLimit{FeatureID: featureID, Used: usage.forFeature(featureID), Limit: &limit})
	}
	return limits
}
