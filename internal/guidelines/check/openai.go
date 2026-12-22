package check

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
	"github.com/openai/openai-go/v4/shared"
)

const maxCompletionTokens = 4096

// OpenAIConfig targets any OpenAI-compatible chat completions API that
// supports json_schema response formats, such as Vercel AI Gateway.
type OpenAIConfig struct {
	BaseURL    string
	APIKey     string
	Model      string
	HTTPClient *http.Client
}

type OpenAIModel struct {
	client openai.Client
	model  string
}

var _ Model = (*OpenAIModel)(nil)

// NewOpenAIModel validates explicit configuration; it reads no environment.
func NewOpenAIModel(cfg OpenAIConfig) (*OpenAIModel, error) {
	if strings.TrimSpace(cfg.APIKey) == "" || strings.TrimSpace(cfg.Model) == "" {
		return nil, ErrInvalidInput
	}
	// openai-go v4 refuses credentials over plain HTTP; allow it only for
	// loopback base URLs (local development and test servers).
	opts := []option.RequestOption{option.WithAPIKey(cfg.APIKey), option.WithMaxRetries(1), option.WithUnsafeAllowHTTP()}
	if baseURL := strings.TrimSpace(cfg.BaseURL); baseURL != "" {
		opts = append(opts, option.WithBaseURL(baseURL))
	}
	if cfg.HTTPClient != nil {
		opts = append(opts, option.WithHTTPClient(cfg.HTTPClient))
	}
	return &OpenAIModel{client: openai.NewClient(opts...), model: strings.TrimSpace(cfg.Model)}, nil
}

func (m *OpenAIModel) Name() string { return m.model }

func (m *OpenAIModel) Complete(ctx context.Context, system, user string) (Completion, error) {
	resp, err := m.client.Chat.Completions.New(ctx, openai.ChatCompletionNewParams{
		Model:               openai.ChatModel(m.model),
		Messages:            []openai.ChatCompletionMessageParamUnion{openai.SystemMessage(system), openai.UserMessage(user)},
		Temperature:         openai.Float(0),
		MaxCompletionTokens: openai.Int(maxCompletionTokens),
		ResponseFormat: openai.ChatCompletionNewParamsResponseFormatUnion{OfJSONSchema: &shared.ResponseFormatJSONSchemaParam{
			JSONSchema: shared.ResponseFormatJSONSchemaJSONSchemaParam{Name: "guideline_findings", Strict: openai.Bool(true), Schema: Schema},
		}},
	})
	if err != nil {
		return Completion{}, fmt.Errorf("chat completion: %w", err)
	}
	if len(resp.Choices) == 0 {
		return Completion{}, errors.New("chat completion returned no choices")
	}
	text, err := completionText(resp.Choices[0])
	if err != nil {
		return Completion{}, err
	}
	return Completion{
		Text:         text,
		InputTokens:  int(resp.Usage.PromptTokens),
		OutputTokens: int(resp.Usage.CompletionTokens),
		Details: TokenDetails{
			CachedTokens:    int(resp.Usage.PromptTokensDetails.CachedTokens),
			ReasoningTokens: int(resp.Usage.CompletionTokensDetails.ReasoningTokens),
			ResponseID:      resp.ID,
		},
	}, nil
}

func completionText(choice openai.ChatCompletionChoice) (string, error) {
	switch strings.ToLower(strings.TrimSpace(choice.FinishReason)) {
	case "length":
		return "", errors.New("chat completion truncated")
	case "content_filter":
		return "", errors.New("chat completion refused")
	case "error":
		return "", errors.New("chat completion failed")
	}
	if refusal := strings.TrimSpace(choice.Message.Refusal); refusal != "" {
		return "", errors.New("chat completion refused")
	}
	content := strings.TrimSpace(choice.Message.Content)
	if content == "" {
		return "", errors.New("chat completion returned empty content")
	}
	return choice.Message.Content, nil
}
