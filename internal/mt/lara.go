package mt

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/translated/lara-go/lara"
)

// LaraBaseURL is Lara Translate's API host.
const LaraBaseURL = "https://api.laratranslate.com"

const laraTranslatePath = "/v2/translate"

const (
	laraMaxTextsPerRequest   = 128 // Lara API limit for list inputs
	laraMaxPooledTranslators = 16
)

// laraReasoningTimeout bounds one request to Lara Think, which Lara says can take up to ten times
// as long. Three attempts still fit in the 4.5 minutes our file jobs give one run.
const laraReasoningTimeout = 80 * time.Second

// laraTranslator is the subset of *lara.Translator the client uses.
type laraTranslator interface {
	Translate(text interface{}, source string, target string, opts lara.TranslateOptions) (*lara.TextResult, error)
}

// LaraClient translates through the official Lara Go SDK.
//
// The SDK has no context support, no injectable http.Client, and a
// translator that refreshes its auth token without locking. LaraClient
// therefore checks out one SDK translator per call from a pool, runs the call
// in a goroutine so ctx cancellation returns immediately, and asks Lara to
// time out server-side through TranslateOptions.TimeoutMs. Config.HTTPClient
// does not apply.
type LaraClient struct {
	timeout         time.Duration
	noTrace         bool
	reasoningEffort lara.ReasoningEffort
	pool            chan laraTranslator
	newTranslator   func() laraTranslator
}

var _ Engine = (*LaraClient)(nil)

// NewLaraClient creates a Lara Translate client from an access key ID
// (Config.AccessKeyID) and secret (Config.AccessKeySecret). Config.BaseURL
// defaults to LaraBaseURL.
func NewLaraClient(cfg Config) (*LaraClient, error) {
	accessKeyID := strings.TrimSpace(cfg.AccessKeyID)
	accessKeySecret := strings.TrimSpace(cfg.AccessKeySecret)
	if accessKeyID == "" {
		return nil, &Error{Code: ErrorCodeValidation, Message: "access key ID is required"}
	}
	if accessKeySecret == "" {
		return nil, &Error{Code: ErrorCodeValidation, Message: "access key secret is required"}
	}
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if baseURL == "" {
		baseURL = LaraBaseURL
	}

	timeout := defaultHTTPTimeout
	if cfg.ReasoningEffort != "" {
		timeout = laraReasoningTimeout
	}

	return &LaraClient{
		timeout:         timeout,
		noTrace:         cfg.NoTrace,
		reasoningEffort: lara.ReasoningEffort(cfg.ReasoningEffort),
		pool:            make(chan laraTranslator, laraMaxPooledTranslators),
		newTranslator: func() laraTranslator {
			return lara.NewTranslator(
				lara.NewAccessKey(accessKeyID, accessKeySecret),
				&lara.TranslatorOptions{ServerURL: baseURL},
			)
		},
	}, nil
}

func (c *LaraClient) Translate(ctx context.Context, req Request) (Response, error) {
	checked := req
	if req.SourceLocale == laraDetectSource {
		checked.SourceLocale = "und"
	}
	if err := validateRequest(checked); err != nil {
		return Response{}, err
	}

	translations := make([]string, 0, len(req.Sources))
	requestCount := 0
	for start := 0; start < len(req.Sources); start += laraMaxTextsPerRequest {
		if err := ctx.Err(); err != nil {
			return Response{RequestCount: requestCount}, err
		}

		end := min(start+laraMaxTextsPerRequest, len(req.Sources))
		chunkTranslations, err := c.translateChunk(ctx, req.SourceLocale, req.TargetLocale, req.Sources[start:end])
		requestCount++
		if err != nil {
			return Response{RequestCount: requestCount}, err
		}
		translations = append(translations, chunkTranslations...)
	}

	return Response{Translations: translations, RequestCount: requestCount}, nil
}

type laraCallResult struct {
	result *lara.TextResult
	err    error
}

func (c *LaraClient) translateChunk(ctx context.Context, source, target string, sources []string) ([]string, error) {
	strict := false
	opts := lara.TranslateOptions{
		StrictLanguages: &strict,
		TimeoutMs:       int(c.callTimeout(ctx) / time.Millisecond),
		NoTrace:         &c.noTrace,
	}
	if c.reasoningEffort != "" {
		reasoning := true
		opts.Reasoning = &reasoning
		// Always sent: Lara's own default is high, its most expensive.
		opts.ReasoningEffort = c.reasoningEffort
	}

	translator := c.acquire()
	done := make(chan laraCallResult, 1)
	go func() {
		// The SDK call cannot be cancelled; when ctx wins below, the call
		// finishes in the background and still returns its translator.
		result, err := translator.Translate(sources, laraSourceLocale(source), laraLocale(target), opts)
		c.release(translator)
		done <- laraCallResult{result: result, err: err}
	}()

	var call laraCallResult
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case call = <-done:
	}

	if call.err != nil {
		return nil, laraError(call.err)
	}
	if call.result == nil {
		return nil, &Error{Code: ErrorCodeUpstream, Message: "Lara returned no translation", Path: laraTranslatePath}
	}

	// When reasoning fails, Lara answers with a standard translation and only a warning.
	if warnings := call.result.Warnings; c.reasoningEffort != "" && warnings != nil && warnings.Reasoning != nil && !warnings.Reasoning.Applied {
		return nil, &Error{Code: ErrorCodeUpstream, Message: "Lara Think returned a standard translation", Path: laraTranslatePath}
	}

	translations := call.result.Translation.Strings
	if len(translations) != len(sources) {
		return nil, &Error{
			Code:    ErrorCodeUpstream,
			Message: fmt.Sprintf("Lara returned %d translations for %d inputs", len(translations), len(sources)),
			Path:    laraTranslatePath,
		}
	}
	return translations, nil
}

// laraLocales maps locales that name a script to the code Lara lists for it. Lara falls back to the
// base language for a code it doesn't list, so zh-Hant would come back as Simplified Chinese.
// See https://developers.laratranslate.com/docs/supported-languages.
var laraLocales = map[string]string{
	"zh-hans":    "zh-CN",
	"zh-hans-cn": "zh-CN",
	"zh-hans-sg": "zh-CN",
	"zh-sg":      "zh-CN",
	"zh-hant":    "zh-TW",
	"zh-hant-tw": "zh-TW",
	"zh-hant-hk": "zh-HK",
	"zh-hant-mo": "zh-HK",
	"zh-mo":      "zh-HK",
	"sr-cyrl":    "sr-Cyrl-RS",
	"sr-latn":    "sr-Latn-RS",
}

// laraDetectSource is the source locale of a config that doesn't know the source language. Lara
// detects the language when a request names none.
const laraDetectSource = "auto"

func laraSourceLocale(locale string) string {
	if locale == laraDetectSource {
		return ""
	}
	return laraLocale(locale)
}

// laraLocale is locale as Lara lists it, or locale itself when it needs no mapping.
func laraLocale(locale string) string {
	key := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
	if code, ok := laraLocales[key]; ok {
		return code
	}
	return locale
}

// callTimeout is the server-side timeout sent to Lara: the default timeout,
// shortened to the ctx deadline when that is sooner.
func (c *LaraClient) callTimeout(ctx context.Context) time.Duration {
	timeout := c.timeout
	if deadline, ok := ctx.Deadline(); ok {
		if remaining := time.Until(deadline); remaining < timeout {
			timeout = remaining
		}
	}
	return max(timeout, time.Millisecond)
}

func (c *LaraClient) acquire() laraTranslator {
	select {
	case translator := <-c.pool:
		return translator
	default:
		return c.newTranslator()
	}
}

func (c *LaraClient) release(translator laraTranslator) {
	select {
	case c.pool <- translator:
	default:
	}
}

// The SDK reports access-key authentication failures as plain wrapped errors
// without a status code, so they are recognised by message.
const (
	laraAuthFailedMessage        = "authentication failed"
	laraTokenRefreshFailedPrefix = "token refresh failed"
	laraAuthRequestFailedMessage = "failed to execute auth request"
	laraRefreshRequestFailed     = "failed to execute refresh request"
)

func laraError(err error) *Error {
	var apiErr *lara.LaraError
	if errors.As(err, &apiErr) {
		return laraHTTPError(apiErr)
	}

	var timeoutErr *lara.LaraTimeoutError
	var connErr *lara.LaraConnectionError
	if errors.As(err, &timeoutErr) || errors.As(err, &connErr) {
		return &Error{Code: ErrorCodeUpstreamUnavailable, Message: "could not reach Lara", Path: laraTranslatePath}
	}

	message := err.Error()
	switch {
	case strings.Contains(message, laraAuthRequestFailedMessage), strings.Contains(message, laraRefreshRequestFailed):
		return &Error{Code: ErrorCodeUpstreamUnavailable, Message: "could not reach Lara to authenticate", Path: laraTranslatePath}
	case strings.Contains(message, laraAuthFailedMessage), strings.Contains(message, laraTokenRefreshFailedPrefix):
		return &Error{Code: ErrorCodeAuthFailed, Message: "Lara rejected the access key", Path: laraTranslatePath}
	default:
		return &Error{Code: ErrorCodeUpstream, Message: "Lara request failed", Path: laraTranslatePath}
	}
}

// Lara has no documented machine-readable unsupported-language signal, so
// generic 4xx responses map to ErrorCodeUpstream.
func laraHTTPError(apiErr *lara.LaraError) *Error {
	statusCode := apiErr.Status
	message := fmt.Sprintf("Lara error (%d)", statusCode)
	if apiErr.Type != "" && apiErr.Message != "" {
		message = fmt.Sprintf("Lara error (%d): %s: %s", statusCode, apiErr.Type, apiErr.Message)
	}

	switch {
	case statusCode == http.StatusUnauthorized, statusCode == http.StatusForbidden:
		return &Error{Code: ErrorCodeAuthFailed, Message: message, StatusCode: statusCode, Path: laraTranslatePath}
	case statusCode == http.StatusTooManyRequests:
		return &Error{Code: ErrorCodeRateLimited, Message: message, StatusCode: statusCode, Path: laraTranslatePath}
	case statusCode >= 500:
		return &Error{Code: ErrorCodeUpstreamUnavailable, Message: message, StatusCode: statusCode, Path: laraTranslatePath}
	default:
		return &Error{Code: ErrorCodeUpstream, Message: message, StatusCode: statusCode, Path: laraTranslatePath}
	}
}
