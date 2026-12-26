package aisdk

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	defaultEvaluateBaseURL = "https://ai-gateway.vercel.sh/v4/ai"
	defaultAPIKeyEnv       = "AI_GATEWAY_API_KEY"
	defaultEvaluateBaseEnv = "AI_GATEWAY_EVALUATE_BASE_URL"
	defaultRequestTimeout  = 30 * time.Second
	defaultMaxRetries      = 2
	retryBaseDelay         = 250 * time.Millisecond
	maxRetryAfter          = 5 * time.Second
	decidePath             = "/decision-model"
	gatewayProtocolVersion = "0.0.1"
	decisionSpecVersion    = "4"
	userAgent              = "hyperlocalise-aisdk ai/7.0.188 ai-sdk/gateway/4.0.163"
)

// Client calls AI Gateway decision models using the AI SDK v4 protocol.
type Client struct {
	baseURL    string
	apiKey     string
	httpClient *http.Client
	maxRetries int
	headers    map[string]string
	backend    Backend
}

// Option configures a Client.
type Option func(*Client)

// WithBaseURL sets the Gateway decision base URL, including the /v4/ai
// prefix. Defaults to https://ai-gateway.vercel.sh/v4/ai.
func WithBaseURL(baseURL string) Option {
	return func(c *Client) {
		c.baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	}
}

// WithAPIKey sets the AI Gateway API key.
func WithAPIKey(apiKey string) Option {
	return func(c *Client) {
		c.apiKey = strings.TrimSpace(apiKey)
	}
}

// WithHTTPClient replaces the default HTTP client.
func WithHTTPClient(httpClient *http.Client) Option {
	return func(c *Client) {
		c.httpClient = httpClient
	}
}

// WithMaxRetries sets the default retry count for transient failures.
func WithMaxRetries(maxRetries int) Option {
	return func(c *Client) {
		c.maxRetries = maxRetries
	}
}

// WithHeaders adds headers sent on every request.
func WithHeaders(headers map[string]string) Option {
	return func(c *Client) {
		c.headers = headers
	}
}

// NewClient constructs a decision client. Missing API key and base URL
// fall back to AI_GATEWAY_API_KEY and AI_GATEWAY_EVALUATE_BASE_URL.
func NewClient(opts ...Option) (*Client, error) {
	client := &Client{
		maxRetries: defaultMaxRetries,
	}
	for _, opt := range opts {
		opt(client)
	}
	if client.apiKey == "" {
		client.apiKey = strings.TrimSpace(os.Getenv(defaultAPIKeyEnv))
	}
	if client.baseURL == "" {
		client.baseURL = strings.TrimRight(strings.TrimSpace(os.Getenv(defaultEvaluateBaseEnv)), "/")
	}
	if client.baseURL == "" {
		client.baseURL = defaultEvaluateBaseURL
	}
	if client.apiKey == "" {
		return nil, invalidArgument("API key is required (" + defaultAPIKeyEnv + ")")
	}
	if client.httpClient == nil {
		client.httpClient = &http.Client{Timeout: defaultRequestTimeout}
	}
	if client.maxRetries < 0 {
		client.maxRetries = 0
	}
	return client, nil
}

func (c *Client) decideURL() string {
	return c.baseURL + decidePath
}

func (c *Client) requestHeaders(modelID string, extra map[string]string) http.Header {
	headers := http.Header{}
	headers.Set("Authorization", "Bearer "+c.apiKey)
	headers.Set("Content-Type", "application/json")
	headers.Set("User-Agent", userAgent)
	headers.Set("ai-gateway-protocol-version", gatewayProtocolVersion)
	headers.Set("ai-gateway-auth-method", "api-key")
	headers.Set("ai-decision-model-specification-version", decisionSpecVersion)
	headers.Set("ai-model-id", modelID)
	for key, value := range c.headers {
		if strings.TrimSpace(key) == "" {
			continue
		}
		headers.Set(key, value)
	}
	for key, value := range extra {
		if strings.TrimSpace(key) == "" {
			continue
		}
		headers.Set(key, value)
	}
	return headers
}

func retryAttempts(maxRetries int) int {
	if maxRetries < 0 {
		return 1
	}
	return maxRetries + 1
}

// retryDelay is how long to wait after a failed attempt, counted from 1: what the gateway asked
// for, or else twice as long each time.
func retryDelay(attempt int, err error) time.Duration {
	var typed *Error
	if errors.As(err, &typed) && typed.retryAfter > 0 {
		return typed.retryAfter
	}
	return retryBaseDelay << (attempt - 1)
}

func parseRetryAfter(header http.Header) time.Duration {
	seconds, err := strconv.Atoi(strings.TrimSpace(header.Get("Retry-After")))
	if err != nil || seconds <= 0 {
		return 0
	}
	return min(time.Duration(seconds)*time.Second, maxRetryAfter)
}

// wait reports whether the whole delay passed before ctx ended.
func wait(ctx context.Context, delay time.Duration) bool {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func formatRetryError(err error, attempts int) error {
	if attempts <= 1 {
		return err
	}
	return fmt.Errorf("%w (after %d attempts)", err, attempts)
}
