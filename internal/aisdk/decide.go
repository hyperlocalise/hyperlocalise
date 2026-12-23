package aisdk

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type decideRequestBody struct {
	StateParts      []StatePart    `json:"stateParts"`
	Questions       map[string]any `json:"questions"`
	ProviderOptions map[string]any `json:"providerOptions,omitempty"`
}

type decideResponseBody struct {
	Answers  map[string]Answer `json:"answers"`
	Model    string            `json:"model"`
	Rounding *Rounding         `json:"rounding"`
	Usage    *struct {
		InputTokens  *int `json:"inputTokens"`
		OutputTokens *int `json:"outputTokens"`
	} `json:"usage"`
	Warnings         []Warning      `json:"warnings"`
	ProviderMetadata map[string]any `json:"providerMetadata"`
}

// ExperimentalDecide calls a decision model through AI Gateway with a client
// built from AI_GATEWAY_API_KEY and AI_GATEWAY_EVALUATE_BASE_URL. It mirrors
// AI SDK experimental_decide. The default model is Jev.
func ExperimentalDecide(ctx context.Context, req DecideRequest) (*DecideResult, error) {
	client, err := NewClient()
	if err != nil {
		return nil, err
	}
	return client.ExperimentalDecide(ctx, req)
}

// ExperimentalEvaluate is the former name of ExperimentalDecide.
//
// Deprecated: Use ExperimentalDecide.
func ExperimentalEvaluate(ctx context.Context, req EvaluateRequest) (*EvaluateResult, error) {
	return ExperimentalDecide(ctx, req)
}

// ExperimentalEvaluate is the former name of Client.ExperimentalDecide.
//
// Deprecated: Use Client.ExperimentalDecide.
func (c *Client) ExperimentalEvaluate(ctx context.Context, req EvaluateRequest) (*EvaluateResult, error) {
	return c.ExperimentalDecide(ctx, req)
}

// ExperimentalDecide answers named questions against one shared state.
func (c *Client) ExperimentalDecide(ctx context.Context, req DecideRequest) (*DecideResult, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}

	modelID := strings.TrimSpace(req.Model)
	if modelID == "" {
		modelID = JevModelID
		if c.backend == BackendGoogle {
			modelID = GeminiDecisionModelID
		}
	}
	if err := validateQuestions(req.Questions); err != nil {
		return nil, err
	}
	parts, err := normalizeState(req.State)
	if err != nil {
		return nil, err
	}
	if c.backend == BackendGoogle {
		return c.decideGoogle(ctx, modelID, req, parts)
	}

	body := decideRequestBody{
		StateParts:      parts,
		Questions:       encodeQuestions(req.Questions),
		ProviderOptions: req.ProviderOptions,
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return nil, fmt.Errorf("aisdk: marshal decide request: %w", err)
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
		result, err := c.doDecide(ctx, modelID, req.Questions, payload, req.Headers)
		if err == nil {
			return result, nil
		}
		lastErr = err
		if attempt == attempts || !isTransient(err) {
			break
		}
		if !wait(ctx, retryDelay(attempt, err)) {
			// Out of time while waiting: the last answer says why, not the deadline.
			break
		}
	}
	return nil, formatRetryError(lastErr, attempt)
}

func (c *Client) doDecide(ctx context.Context, modelID string, questions map[string]Question, payload []byte, extraHeaders map[string]string) (*DecideResult, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.decideURL(), bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("aisdk: build decide request: %w", err)
	}
	httpReq.Header = c.requestHeaders(modelID, extraHeaders)

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()

	responseBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("aisdk: read decide response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		failure := httpError(resp.StatusCode, string(responseBody))
		failure.retryAfter = parseRetryAfter(resp.Header)
		return nil, failure
	}

	var parsed decideResponseBody
	if err := json.Unmarshal(responseBody, &parsed); err != nil {
		return nil, invalidResponse("AI Gateway returned invalid JSON")
	}
	if err := validateAnswers(questions, parsed.Answers, parsed.Rounding); err != nil {
		return nil, err
	}

	usage := Usage{}
	if parsed.Usage != nil {
		usage.InputTokens = parsed.Usage.InputTokens
		usage.OutputTokens = parsed.Usage.OutputTokens
		if parsed.Usage.InputTokens != nil && parsed.Usage.OutputTokens != nil {
			total := *parsed.Usage.InputTokens + *parsed.Usage.OutputTokens
			usage.TotalTokens = &total
		}
	}

	headers := make(map[string]string, len(resp.Header))
	for key, values := range resp.Header {
		if len(values) > 0 {
			headers[key] = values[0]
		}
	}

	var raw any
	_ = json.Unmarshal(responseBody, &raw)

	// With a Gateway conditional fallback the response names the model that
	// produced the answers, which may differ from the requested model.
	answeredBy := strings.TrimSpace(parsed.Model)
	if answeredBy == "" {
		answeredBy = modelID
	}

	return &DecideResult{
		Answers:          parsed.Answers,
		Usage:            usage,
		Warnings:         parsed.Warnings,
		Rounding:         parsed.Rounding,
		ProviderMetadata: parsed.ProviderMetadata,
		Response: ResponseMeta{
			Timestamp: time.Now(),
			ModelID:   answeredBy,
			Headers:   headers,
			Body:      raw,
		},
	}, nil
}

func encodeQuestions(questions map[string]Question) map[string]any {
	out := make(map[string]any, len(questions))
	for id, question := range questions {
		encoded := map[string]any{
			"type":         string(question.Type),
			"instructions": question.Instructions,
		}
		if question.Criteria != nil {
			if criteria, ok := asStringMap(question.Criteria); ok {
				encoded["criteria"] = criteria
			} else {
				encoded["criteria"] = question.Criteria
			}
		}
		out[id] = encoded
	}
	return out
}
