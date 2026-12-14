package main

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/autumn"
)

// minJobAICreditUSD is the smallest AI credit balance that still allows a call. Without it Autumn
// asks for a whole unit ($1) and refuses any smaller balance.
const minJobAICreditUSD = 0.01

// ensureJobAIAllowed refuses a job that calls a model when the plan has no AI features, or the
// workspace has no AI credit left. A workspace with its own model key pays its provider, so its
// credit is not checked. It fails closed, as ensureAiFeaturesAllowed in the web app's
// ai-features.ts.
func (api *projectAPI) ensureJobAIAllowed(ctx context.Context, organizationID string) error {
	checkFailed := func(err error, message string) error {
		slog.WarnContext(ctx, "job_ai_features_check_failed", "organization_id", organizationID, "error", err)
		return projectFailure(http.StatusServiceUnavailable, "ai_features_check_failed", message)
	}
	notIncluded := projectFailure(http.StatusForbidden, "ai_features_required", "AI features are not included in your current plan.")
	if !api.autumn.HasSecretKey() {
		return notIncluded
	}
	features, err := api.autumn.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.AIFeatures})
	if err != nil {
		return checkFailed(err, "Unable to verify AI feature access.")
	}
	if !features.Allowed {
		return notIncluded
	}
	var ownModelKey bool
	if err := api.pool.QueryRow(ctx, `select exists (
        select 1 from organization_llm_provider_credentials where organization_id = $1)`, organizationID).Scan(&ownModelKey); err != nil {
		return checkFailed(err, "Unable to verify AI credit.")
	}
	if ownModelKey {
		return nil
	}
	required := minJobAICreditUSD
	credit, err := api.autumn.Check(ctx, autumn.CheckRequest{
		CustomerID: organizationID, FeatureID: autumn.AITokens, RequiredBalance: &required,
	})
	if err != nil {
		return checkFailed(err, "Unable to verify AI credit.")
	}
	if !credit.Allowed {
		return projectFailure(http.StatusPaymentRequired, "ai_credit_exhausted",
			"Your workspace has used all of its AI credit. Change your plan on the Billing page, or wait for your AI credit to renew.")
	}
	return nil
}
