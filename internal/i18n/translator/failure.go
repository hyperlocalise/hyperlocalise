package translator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"

	"github.com/openai/openai-go/v4"
)

// FailureCode says why a model call gave no usable text. The values are stored and shown on the
// job page, so do not rename them.
type FailureCode string

const (
	FailureRateLimited     FailureCode = "model_rate_limited"
	FailureTimeout         FailureCode = "model_timeout"
	FailureUnavailable     FailureCode = "model_unavailable"
	FailureAuth            FailureCode = "model_auth_failed"
	FailureQuotaExhausted  FailureCode = "model_quota_exhausted"
	FailureModelNotFound   FailureCode = "model_not_found"
	FailureRequestRejected FailureCode = "model_request_rejected"
	FailureInputTooLong    FailureCode = "model_input_too_long"
	FailureContentFiltered FailureCode = "content_filtered"
	FailureTruncated       FailureCode = "output_truncated"
	FailureEmptyAnswer     FailureCode = "empty_answer"
	FailureUnknown         FailureCode = "model_error"
)

// Failure is a model error without its text, which can quote the source, so it is safe to log and
// store.
type Failure struct {
	Code FailureCode
	// HTTPStatus is 0 when the error came with no status.
	HTTPStatus int
	// RequestID is the provider's ID for the call, when it sent one.
	RequestID string
}

// Transient reports whether the same call may work moments later.
func (f Failure) Transient() bool {
	switch f.Code {
	case FailureRateLimited, FailureTimeout, FailureUnavailable:
		return true
	default:
		return false
	}
}

// Permanent reports whether the same call keeps failing until someone changes the key, the
// account, the model or the text. A failure can be neither transient nor permanent.
func (f Failure) Permanent() bool {
	switch f.Code {
	case FailureAuth, FailureQuotaExhausted, FailureModelNotFound, FailureInputTooLong, FailureContentFiltered:
		return true
	default:
		return false
	}
}

// ResponseError is a completion that arrived but holds no usable text.
type ResponseError struct {
	Code FailureCode
	// StatusCode is the status the provider put in the completion, or 0.
	StatusCode int
	message    string
}

func (e *ResponseError) Error() string { return e.message }

func responseErrorf(code FailureCode, format string, args ...any) *ResponseError {
	return &ResponseError{Code: code, message: fmt.Sprintf(format, args...)}
}

// ClassifyFailure names why a Translate call failed.
func ClassifyFailure(err error) Failure {
	var apiErr *openai.Error
	if errors.As(err, &apiErr) {
		code := apiFailureCode(apiErr.StatusCode, apiErr.Code)
		// Gemini answers an invalid key with a 400 that only its message tells apart.
		if code == FailureRequestRejected && strings.Contains(err.Error(), "API key not valid") {
			code = FailureAuth
		}
		return Failure{
			Code:       code,
			HTTPStatus: apiErr.StatusCode,
			RequestID:  providerRequestID(apiErr.Response),
		}
	}
	var responseErr *ResponseError
	if errors.As(err, &responseErr) {
		return Failure{Code: responseErr.Code, HTTPStatus: responseErr.StatusCode}
	}
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return Failure{Code: FailureTimeout}
	}
	var netErr net.Error
	if errors.As(err, &netErr) {
		if netErr.Timeout() {
			return Failure{Code: FailureTimeout}
		}
		return Failure{Code: FailureUnavailable}
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return Failure{Code: FailureUnavailable}
	}
	// A 200 whose body is not whole JSON: the gateway or a proxy cut the answer off.
	var syntaxErr *json.SyntaxError
	if errors.As(err, &syntaxErr) {
		return Failure{Code: FailureUnavailable}
	}
	return Failure{Code: FailureUnknown}
}

// apiFailureCode reads the provider's own code first: it is more exact than the status.
func apiFailureCode(status int, providerCode string) FailureCode {
	switch strings.ToLower(strings.TrimSpace(providerCode)) {
	case "content_filter", "content_policy_violation":
		return FailureContentFiltered
	case "context_length_exceeded":
		return FailureInputTooLong
	case "insufficient_quota":
		return FailureQuotaExhausted
	case "model_not_found":
		return FailureModelNotFound
	}
	return statusFailureCode(status)
}

func statusFailureCode(status int) FailureCode {
	switch status {
	case http.StatusUnauthorized, http.StatusForbidden:
		return FailureAuth
	case http.StatusPaymentRequired:
		return FailureQuotaExhausted
	case http.StatusNotFound:
		return FailureModelNotFound
	case http.StatusRequestTimeout, http.StatusGatewayTimeout:
		return FailureTimeout
	case http.StatusRequestEntityTooLarge:
		return FailureInputTooLong
	case http.StatusTooManyRequests:
		return FailureRateLimited
	}
	switch {
	case status >= http.StatusInternalServerError:
		return FailureUnavailable
	case status >= http.StatusBadRequest:
		return FailureRequestRejected
	default:
		return FailureUnknown
	}
}

func providerRequestID(resp *http.Response) string {
	if resp == nil {
		return ""
	}
	for _, name := range []string{"X-Request-Id", "X-Vercel-Id"} {
		if id := strings.TrimSpace(resp.Header.Get(name)); id != "" {
			return id
		}
	}
	return ""
}
