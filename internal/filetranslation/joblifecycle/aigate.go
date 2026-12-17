package joblifecycle

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

// AI feature gate codes and messages, as ai-features.ts names them.
const (
	CodeAIFeaturesRequired    = "ai_features_required"
	CodeAIFeaturesCheckFailed = "ai_features_check_failed"
	CodeAICreditExhausted     = "ai_credit_exhausted"
	MessageAIFeaturesRequired = "AI features are not included in your current plan."
	MessageAICreditExhausted  = "Your workspace has used all of its AI credit. Change your plan on the Billing page, or wait for your AI credit to renew."
	// minAICreditUSD is the smallest AI credit balance that still allows a call. Without it Autumn
	// asks for a whole unit ($1) and refuses any smaller balance.
	minAICreditUSD = 0.01
)

// AIFeaturesError is why the gate refused. Cause is set when a check failed.
type AIFeaturesError struct {
	Code    string
	Message string
	Cause   error
}

func (e *AIFeaturesError) Error() string { return e.Code + ": " + e.Message }

// ErrorCode is the refusal's code.
func (e *AIFeaturesError) ErrorCode() string { return e.Code }

func (e *AIFeaturesError) Unwrap() error { return e.Cause }

// CheckAIFeatures ports ensureAiFeaturesAllowed: Autumn ai_features must be on the plan, and the
// workspace must have AI credit left unless it has its own model key. It fails closed: no Autumn
// key refuses. It returns nil or an *AIFeaturesError.
func CheckAIFeatures(ctx context.Context, db DB, client *autumn.Client, organizationID string) error {
	notIncluded := &AIFeaturesError{Code: CodeAIFeaturesRequired, Message: MessageAIFeaturesRequired}
	if !client.HasSecretKey() {
		return notIncluded
	}
	features, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.AIFeatures})
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI feature access.", Cause: err}
	}
	if !features.Allowed {
		return notIncluded
	}
	var ownModelKey bool
	if err := db.QueryRow(ctx, `select exists (
        select 1 from organization_llm_provider_credentials where organization_id = $1)`, organizationID).Scan(&ownModelKey); err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI credit.", Cause: err}
	}
	if ownModelKey {
		return nil
	}
	required := minAICreditUSD
	credit, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.AITokens, RequiredBalance: &required})
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI credit.", Cause: err}
	}
	if !credit.Allowed {
		return &AIFeaturesError{Code: CodeAICreditExhausted, Message: MessageAICreditExhausted}
	}
	return nil
}
