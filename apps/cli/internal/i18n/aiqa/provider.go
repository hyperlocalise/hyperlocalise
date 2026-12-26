// Package aiqa runs localisation quality decisions on a decision model:
// per-key checks for `hyperlocalise check --ai` and the weighted rubric for
// the `eval` decision judge. Decision models answer typed Yes/No, choice and
// score questions with probabilities and generate no text, so a call costs
// input tokens only.
//
// See docs/adr/2026-12-07-cli-decision-checks-design.md.
package aiqa

import (
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// Provider names accepted in config and flags.
const (
	ProviderAuto    = "auto"
	ProviderGemini  = "gemini"
	ProviderGateway = "gateway"
)

const (
	geminiAPIKeyEnv  = "GEMINI_API_KEY"
	gatewayAPIKeyEnv = "AI_GATEWAY_API_KEY"

	// DefaultModel is the decision model used when none is configured.
	DefaultModel = aisdk.GeminiDecisionModelID
)

// Decider answers decision questions. *aisdk.Client implements it; tests
// replace it with a recorded fixture.
type Decider interface {
	ExperimentalDecide(ctx context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error)
}

// ProviderConfig selects a decision provider and model.
type ProviderConfig struct {
	// Provider is auto (default), gemini or gateway.
	Provider string
	// Model is a decision model ID. Defaults to google/gemini-decision-2.
	Model string
}

// Resolved is a ready decision client and the model to ask.
type Resolved struct {
	Decider  Decider
	Provider string
	Model    string
}

// NormalizeModel returns the AI Gateway model ID for a configured model.
// A bare gemini-decision-1, gemini-decision-2 or jev is expanded to its Gateway ID.
func NormalizeModel(model string) string {
	model = strings.TrimSpace(model)
	switch strings.ToLower(model) {
	case "":
		return DefaultModel
	case "gemini-decision-1":
		return aisdk.GeminiDecision1ModelID
	case "gemini-decision-2":
		return aisdk.GeminiDecision2ModelID
	case "jev":
		return aisdk.JevModelID
	default:
		return model
	}
}

// NormalizeProvider validates a provider name; empty means auto.
func NormalizeProvider(provider string) (string, error) {
	switch p := strings.ToLower(strings.TrimSpace(provider)); p {
	case "", ProviderAuto:
		return ProviderAuto, nil
	case ProviderGemini, ProviderGateway:
		return p, nil
	default:
		return "", fmt.Errorf("unsupported decision provider %q (use auto, gemini or gateway)", provider)
	}
}

// ResolveProvider picks the provider for a model. With auto, Google models
// use GEMINI_API_KEY when it is set and AI Gateway otherwise; every other
// model, such as typesafe-ai/jev, goes through AI Gateway.
func ResolveProvider(provider, model string, getenv func(string) string) (string, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	provider, err := NormalizeProvider(provider)
	if err != nil {
		return "", err
	}
	model = NormalizeModel(model)
	isGoogle := strings.HasPrefix(model, "google/")
	switch provider {
	case ProviderGemini:
		if !isGoogle {
			return "", fmt.Errorf("decision model %q is not served by the gemini provider; use provider gateway", model)
		}
		return ProviderGemini, nil
	case ProviderGateway:
		return ProviderGateway, nil
	}
	hasGemini := strings.TrimSpace(getenv(geminiAPIKeyEnv)) != ""
	hasGateway := strings.TrimSpace(getenv(gatewayAPIKeyEnv)) != ""
	switch {
	case isGoogle && hasGemini:
		return ProviderGemini, nil
	case hasGateway:
		return ProviderGateway, nil
	case isGoogle:
		return "", fmt.Errorf("decision model %s needs %s or %s", model, geminiAPIKeyEnv, gatewayAPIKeyEnv)
	default:
		return "", fmt.Errorf("decision model %s needs %s", model, gatewayAPIKeyEnv)
	}
}

// NewDecider builds a decision client from the environment.
func NewDecider(cfg ProviderConfig) (Resolved, error) {
	model := NormalizeModel(cfg.Model)
	provider, err := ResolveProvider(cfg.Provider, model, os.Getenv)
	if err != nil {
		return Resolved{}, err
	}
	var client *aisdk.Client
	switch provider {
	case ProviderGemini:
		client, err = aisdk.NewGoogleClient()
	default:
		client, err = aisdk.NewClient()
	}
	if err != nil {
		return Resolved{}, fmt.Errorf("create %s decision client: %w", provider, err)
	}
	return Resolved{Decider: client, Provider: provider, Model: model}, nil
}

// maxStateBytes bounds one call's shared state. Jev takes 32k tokens of
// state; Gemini Decision 1 and 2 take 262k tokens. Both budgets leave room for
// the questions, which also count as input.
func maxStateBytes(model string) int {
	if strings.HasPrefix(NormalizeModel(model), "google/") {
		return 512 << 10
	}
	return 64 << 10
}

// pricePerMillionInputTokens is the list price in USD. Decision models bill
// no output tokens.
func pricePerMillionInputTokens(model string) float64 {
	switch NormalizeModel(model) {
	case aisdk.GeminiDecision1ModelID, aisdk.GeminiDecision2ModelID:
		return 0.10
	case aisdk.JevModelID:
		return 0.042
	default:
		return 0
	}
}

// EstimateCostUSD estimates the cost of inputTokens on model at list price.
// It returns 0 for a model without a known price.
func EstimateCostUSD(model string, inputTokens int) float64 {
	return float64(inputTokens) * pricePerMillionInputTokens(model) / 1e6
}

// zeroDataRetention asks AI Gateway not to retain request content. The
// Gemini Decisions API ignores gateway options.
var zeroDataRetention = map[string]any{"gateway": map[string]any{"zeroDataRetention": true}}

// Usage totals decision calls.
type Usage struct {
	Calls       int    `json:"calls"`
	InputTokens int    `json:"inputTokens"`
	Refusals    int    `json:"refusals,omitempty"`
	Model       string `json:"model,omitempty"`
}

// Add folds one call's result into the totals.
func (u *Usage) Add(result *aisdk.DecideResult) {
	if result == nil {
		return
	}
	u.Calls++
	if result.Usage.InputTokens != nil {
		u.InputTokens += *result.Usage.InputTokens
	}
	if id := strings.TrimSpace(result.Response.ModelID); id != "" {
		u.Model = id
	}
	for _, answer := range result.Answers {
		if answer.Refused() {
			u.Refusals++
		}
	}
}

// CostUSD estimates the cost of the calls at list price.
func (u Usage) CostUSD(model string) float64 {
	if u.Model != "" {
		model = u.Model
	}
	return EstimateCostUSD(model, u.InputTokens)
}
