package translator

import (
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/openai/openai-go/v4/option"
)

const (
	defaultAIGatewayBaseURL    = "https://ai-gateway.vercel.sh/v1"
	defaultAIGatewayBaseURLEnv = "AI_GATEWAY_BASE_URL"
	defaultAIGatewayAPIKeyEnv  = "AI_GATEWAY_API_KEY"
)

type AIGatewayProvider struct {
	// baseURL and apiKey, when set, are used instead of the environment, so a caller that loads
	// the key from a secret store need not put it in the process environment.
	baseURL string
	apiKey  string
}

func NewAIGatewayProvider() *AIGatewayProvider { return &AIGatewayProvider{} }

// NewAIGatewayProviderWithCredentials returns an AI Gateway provider that uses apiKey, and
// baseURL when it is not empty, instead of reading them from the environment.
func NewAIGatewayProviderWithCredentials(baseURL, apiKey string) *AIGatewayProvider {
	return &AIGatewayProvider{baseURL: strings.TrimSpace(baseURL), apiKey: strings.TrimSpace(apiKey)}
}

func (p *AIGatewayProvider) Name() string { return ProviderAIGateway }

func (p *AIGatewayProvider) Translate(ctx context.Context, req Request) (string, error) {
	baseURL := p.baseURL
	if baseURL == "" {
		baseURL = strings.TrimSpace(os.Getenv(defaultAIGatewayBaseURLEnv))
	}
	if baseURL == "" {
		baseURL = defaultAIGatewayBaseURL
	}

	apiKey := p.apiKey
	if apiKey == "" {
		apiKey = strings.TrimSpace(os.Getenv(defaultAIGatewayAPIKeyEnv))
	}
	if apiKey == "" {
		return "", fmt.Errorf("ai_gateway provider: API key is required (%s)", defaultAIGatewayAPIKeyEnv)
	}

	return translateWithOpenAICompatibleClient(
		ctx,
		ProviderAIGateway,
		req,
		option.WithBaseURL(baseURL),
		option.WithAPIKey(apiKey),
	)
}
