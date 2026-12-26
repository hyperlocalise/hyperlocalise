package aisdk

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// Backend selects the decision API a Client calls.
type Backend string

const (
	// BackendGateway calls AI Gateway's decision protocol (default).
	BackendGateway Backend = "gateway"
	// BackendGoogle calls the Gemini Decisions API in Google AI Studio
	// directly: POST {base}/decisions with an x-goog-api-key header.
	BackendGoogle Backend = "google"
)

const (
	defaultGoogleBaseURL    = "https://generativelanguage.googleapis.com/v1beta"
	defaultGoogleAPIKeyEnv  = "GEMINI_API_KEY"
	defaultGoogleBaseEnv    = "GEMINI_DECISION_BASE_URL"
	googleDecisionsPath     = "/decisions"
	googleModelPrefix       = "google/"
	googleBooleanAnswerType = "noul"
)

// NewGoogleClient constructs a client for the Gemini Decisions API in Google
// AI Studio. A missing API key and base URL fall back to GEMINI_API_KEY and
// GEMINI_DECISION_BASE_URL; the default base URL is
// https://generativelanguage.googleapis.com/v1beta.
//
// The request and response shapes follow @ai-sdk/google's decision model
// (4.0.133): boolean questions are sent as "noul", JSON state parts as text,
// and a prompt_feedback block reason refuses every question.
func NewGoogleClient(opts ...Option) (*Client, error) {
	client := &Client{
		maxRetries: defaultMaxRetries,
		backend:    BackendGoogle,
	}
	for _, opt := range opts {
		opt(client)
	}
	client.backend = BackendGoogle
	if client.apiKey == "" {
		client.apiKey = strings.TrimSpace(os.Getenv(defaultGoogleAPIKeyEnv))
	}
	if client.baseURL == "" {
		client.baseURL = strings.TrimRight(strings.TrimSpace(os.Getenv(defaultGoogleBaseEnv)), "/")
	}
	if client.baseURL == "" {
		client.baseURL = defaultGoogleBaseURL
	}
	if client.apiKey == "" {
		return nil, invalidArgument("API key is required (" + defaultGoogleAPIKeyEnv + ")")
	}
	if client.httpClient == nil {
		client.httpClient = &http.Client{Timeout: defaultRequestTimeout}
	}
	if client.maxRetries < 0 {
		client.maxRetries = 0
	}
	return client, nil
}

// Backend reports which decision API the client calls.
func (c *Client) Backend() Backend {
	if c == nil || c.backend == "" {
		return BackendGateway
	}
	return c.backend
}

// GoogleModelName converts an AI Gateway model ID such as
// google/gemini-decision-2 into the AI Studio model name gemini-decision-2.
func GoogleModelName(modelID string) string {
	return strings.TrimPrefix(strings.TrimSpace(modelID), googleModelPrefix)
}

type googleInputPart struct {
	Type     string `json:"type"`
	Text     string `json:"text,omitempty"`
	MimeType string `json:"mime_type,omitempty"`
	Data     string `json:"data,omitempty"`
}

type googleDecisionRequest struct {
	Model     string            `json:"model"`
	Input     []googleInputPart `json:"input"`
	Questions map[string]any    `json:"questions"`
}

type googleAnswer struct {
	Type          string             `json:"type"`
	Noul          *float64           `json:"noul,omitempty"`
	Choice        string             `json:"choice,omitempty"`
	Score         *float64           `json:"score,omitempty"`
	Probabilities map[string]float64 `json:"probabilities,omitempty"`
	Confidence    *float64           `json:"confidence,omitempty"`
}

type googleDecisionResponse struct {
	Answers map[string]googleAnswer `json:"answers"`
	Usage   *struct {
		TotalInputTokens  *int `json:"total_input_tokens"`
		TotalOutputTokens *int `json:"total_output_tokens"`
		TotalTokens       *int `json:"total_tokens"`
	} `json:"usage"`
	PromptFeedback *struct {
		BlockReason        string `json:"block_reason"`
		BlockReasonMessage string `json:"block_reason_message"`
	} `json:"prompt_feedback"`
}

func encodeGoogleQuestions(questions map[string]Question) map[string]any {
	out := make(map[string]any, len(questions))
	for id, question := range questions {
		instructions := toText(question.Instructions)
		switch question.Type {
		case QuestionBoolean:
			encoded := map[string]any{"type": googleBooleanAnswerType, "instructions": instructions}
			if criteria, ok := asStringMap(question.Criteria); ok && len(criteria) > 0 {
				described := map[string]any{}
				if value, ok := criteria["true"]; ok && value != nil {
					described["true_description"] = toText(value)
				}
				if value, ok := criteria["false"]; ok && value != nil {
					described["false_description"] = toText(value)
				}
				encoded["criteria"] = described
			}
			out[id] = encoded
		case QuestionChoice:
			criteria, _ := asStringMap(question.Criteria)
			options := make(map[string]any, len(criteria))
			for key, value := range criteria {
				if value == nil {
					options[key] = nil
					continue
				}
				options[key] = toText(value)
			}
			out[id] = map[string]any{"type": string(QuestionChoice), "instructions": instructions, "criteria": options}
		case QuestionScore:
			levels, _ := asList(question.Criteria)
			texts := make([]string, len(levels))
			for i, level := range levels {
				texts[i] = toText(level)
			}
			out[id] = map[string]any{"type": string(QuestionScore), "instructions": instructions, "criteria": texts}
		}
	}
	return out
}

func validateGoogleQuestions(questions map[string]Question) error {
	for id, question := range questions {
		switch question.Type {
		case QuestionChoice:
			criteria, _ := asStringMap(question.Criteria)
			if len(criteria) < 2 || len(criteria) > 255 {
				return invalidArgument("questions." + id + ": Google Decisions requires 2 to 255 options")
			}
		case QuestionScore:
			levels, _ := asList(question.Criteria)
			if len(levels) > 255 {
				return invalidArgument("questions." + id + ": Google Decisions requires 2 to 255 score levels")
			}
			for _, level := range levels {
				if level == nil || level == "" {
					return invalidArgument("questions." + id + ": Google Decisions requires non-empty score level descriptions")
				}
			}
		}
	}
	return nil
}

func encodeGoogleInput(parts []StatePart) ([]googleInputPart, error) {
	out := make([]googleInputPart, 0, len(parts))
	for _, part := range parts {
		switch part.Type {
		case StatePartText:
			out = append(out, googleInputPart{Type: "text", Text: part.Text})
		case StatePartJSON:
			raw, err := json.Marshal(part.Value)
			if err != nil {
				return nil, invalidArgument("state json part could not be encoded")
			}
			out = append(out, googleInputPart{Type: "text", Text: string(raw)})
		case StatePartFile:
			kind := strings.SplitN(part.MediaType, "/", 2)[0]
			if part.MediaType == "application/pdf" {
				kind = "document"
			}
			switch kind {
			case "image", "audio", "video", "document":
			default:
				return nil, invalidArgument("Google decision file media type is not supported: " + part.MediaType)
			}
			out = append(out, googleInputPart{
				Type:     kind,
				MimeType: part.MediaType,
				Data:     base64.StdEncoding.EncodeToString(part.Data),
			})
		}
	}
	return out, nil
}

func (c *Client) decideGoogle(ctx context.Context, modelID string, req DecideRequest, parts []StatePart) (*DecideResult, error) {
	if err := validateGoogleQuestions(req.Questions); err != nil {
		return nil, err
	}
	input, err := encodeGoogleInput(parts)
	if err != nil {
		return nil, err
	}
	payload, err := json.Marshal(googleDecisionRequest{
		Model:     GoogleModelName(modelID),
		Input:     input,
		Questions: encodeGoogleQuestions(req.Questions),
	})
	if err != nil {
		return nil, fmt.Errorf("aisdk: marshal google decision request: %w", err)
	}

	maxRetries := c.maxRetries
	if req.MaxRetries != nil {
		maxRetries = *req.MaxRetries
	}
	attempts := retryAttempts(maxRetries)
	var lastErr error
	attempt := 0
	for attempt = 1; attempt <= attempts; attempt++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		result, err := c.doDecideGoogle(ctx, modelID, req.Questions, payload, req.Headers)
		if err == nil {
			return result, nil
		}
		lastErr = err
		if attempt == attempts || !isTransient(err) {
			break
		}
		if !wait(ctx, retryDelay(attempt, err)) {
			break
		}
	}
	return nil, formatRetryError(lastErr, attempt)
}

func (c *Client) doDecideGoogle(ctx context.Context, modelID string, questions map[string]Question, payload []byte, extraHeaders map[string]string) (*DecideResult, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+googleDecisionsPath, bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("aisdk: build google decision request: %w", err)
	}
	headers := http.Header{}
	headers.Set("x-goog-api-key", c.apiKey)
	headers.Set("Content-Type", "application/json")
	headers.Set("User-Agent", userAgent)
	for key, value := range c.headers {
		if strings.TrimSpace(key) != "" {
			headers.Set(key, value)
		}
	}
	for key, value := range extraHeaders {
		if strings.TrimSpace(key) != "" {
			headers.Set(key, value)
		}
	}
	httpReq.Header = headers

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	responseBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("aisdk: read google decision response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		failure := googleHTTPError(resp.StatusCode, string(responseBody))
		failure.retryAfter = parseRetryAfter(resp.Header)
		return nil, failure
	}

	var parsed googleDecisionResponse
	if err := json.Unmarshal(responseBody, &parsed); err != nil {
		return nil, invalidResponse("Google Decisions returned invalid JSON")
	}
	answers, err := googleAnswers(questions, parsed)
	if err != nil {
		return nil, err
	}
	if err := validateAnswers(questions, answers, nil); err != nil {
		return nil, err
	}

	usage := Usage{}
	metadata := map[string]any{}
	if parsed.Usage != nil {
		usage.InputTokens = parsed.Usage.TotalInputTokens
		usage.OutputTokens = parsed.Usage.TotalOutputTokens
		usage.TotalTokens = parsed.Usage.TotalTokens
		if usage.TotalTokens == nil && usage.InputTokens != nil && usage.OutputTokens != nil {
			total := *usage.InputTokens + *usage.OutputTokens
			usage.TotalTokens = &total
		}
	}
	confidence := map[string]any{}
	for id, answer := range parsed.Answers {
		if answer.Confidence != nil {
			confidence[id] = *answer.Confidence
		}
	}
	if len(confidence) > 0 {
		metadata["confidence"] = confidence
	}
	if parsed.PromptFeedback != nil && parsed.PromptFeedback.BlockReason != "" {
		metadata["promptFeedback"] = map[string]any{
			"blockReason":        parsed.PromptFeedback.BlockReason,
			"blockReasonMessage": parsed.PromptFeedback.BlockReasonMessage,
		}
	}

	responseHeaders := make(map[string]string, len(resp.Header))
	for key, values := range resp.Header {
		if len(values) > 0 {
			responseHeaders[key] = values[0]
		}
	}
	var raw any
	_ = json.Unmarshal(responseBody, &raw)

	result := &DecideResult{
		Answers: answers,
		Usage:   usage,
		Response: ResponseMeta{
			Timestamp: time.Now(),
			ModelID:   modelID,
			Headers:   responseHeaders,
			Body:      raw,
		},
	}
	if len(metadata) > 0 {
		result.ProviderMetadata = map[string]any{"google": metadata}
	}
	return result, nil
}

// googleAnswers maps AI Studio answers onto the provider-neutral Answer type.
// A blocked prompt refuses every question, as @ai-sdk/google does.
func googleAnswers(questions map[string]Question, parsed googleDecisionResponse) (map[string]Answer, error) {
	answers := make(map[string]Answer, len(questions))
	if parsed.PromptFeedback != nil && parsed.PromptFeedback.BlockReason != "" {
		for id := range questions {
			answers[id] = Answer{Type: AnswerRefusal}
		}
		return answers, nil
	}
	if len(parsed.Answers) != len(questions) {
		return nil, invalidResponse("Google Decisions must return exactly one answer for every question")
	}
	for id, question := range questions {
		answer, ok := parsed.Answers[id]
		if !ok {
			return nil, invalidResponse("Google Decisions must return exactly one answer for every question")
		}
		switch {
		case question.Type == QuestionBoolean && answer.Type == googleBooleanAnswerType:
			answers[id] = Answer{Type: QuestionBoolean, Probability: answer.Noul}
		case question.Type == QuestionChoice && answer.Type == string(QuestionChoice):
			answers[id] = Answer{Type: QuestionChoice, Choice: answer.Choice, Probabilities: answer.Probabilities}
		case question.Type == QuestionScore && answer.Type == string(QuestionScore):
			answers[id] = Answer{Type: QuestionScore, Score: answer.Score, Probabilities: answer.Probabilities}
		default:
			return nil, invalidResponse(fmt.Sprintf("Google Decisions returned an invalid answer for question %q", id))
		}
	}
	return answers, nil
}

// googleHTTPError maps a Google API error body ({"error": {"message", "status"}})
// to a typed Error, keeping the status code classification of httpError.
func googleHTTPError(statusCode int, body string) *Error {
	var parsed struct {
		Error struct {
			Message string `json:"message"`
			Status  string `json:"status"`
		} `json:"error"`
	}
	if err := json.Unmarshal([]byte(body), &parsed); err == nil && parsed.Error.Message != "" {
		out := httpError(statusCode, "")
		out.Message = fmt.Sprintf("Google Decisions HTTP %d %s: %s", statusCode, parsed.Error.Status, truncate(parsed.Error.Message, 300))
		return out
	}
	out := httpError(statusCode, body)
	out.Message = strings.Replace(out.Message, "AI Gateway", "Google Decisions", 1)
	return out
}

func toText(value any) string {
	if text, ok := value.(string); ok {
		return text
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return fmt.Sprint(value)
	}
	return string(raw)
}
