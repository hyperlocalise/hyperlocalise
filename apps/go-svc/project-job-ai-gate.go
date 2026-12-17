package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
)

// ensureJobAIAllowed refuses a job that calls a model when the plan has no AI features, or the
// workspace has no AI credit left. A workspace with its own model key pays its provider, so its
// credit is not checked. It fails closed, as ensureAiFeaturesAllowed in the web app's
// ai-features.ts; the rule is joblifecycle.CheckAIFeatures, which the Lambdas share.
func (api *projectAPI) ensureJobAIAllowed(ctx context.Context, organizationID string) error {
	err := joblifecycle.CheckAIFeatures(ctx, api.pool, api.autumn, organizationID)
	var refused *joblifecycle.AIFeaturesError
	if err == nil || !errors.As(err, &refused) {
		return err
	}
	switch refused.Code {
	case joblifecycle.CodeAIFeaturesCheckFailed:
		slog.WarnContext(ctx, "job_ai_features_check_failed", "organization_id", organizationID, "error", refused.Cause)
		return projectFailure(http.StatusServiceUnavailable, refused.Code, refused.Message)
	case joblifecycle.CodeAICreditExhausted:
		return projectFailure(http.StatusPaymentRequired, refused.Code, refused.Message)
	default:
		return projectFailure(http.StatusForbidden, refused.Code, refused.Message)
	}
}
