// Package webworkflow calls the web app's internal workflow routes, for actions whose queues and
// workflow code live there. The caller must have authorized the action first.
package webworkflow

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const (
	// JobActionPath runs the part of a job action that needs the web app
	// (src/lib/projects/jobs/go-svc-job-actions.ts).
	JobActionPath = "/api/internal/iris/job-action"

	// TokenHeader carries ServerCallToken. The name is the existing research wire format, kept
	// so deployed web apps continue to work.
	TokenHeader        = "X-Go-Svc-Research-Token"
	serverTokenMessage = "go-svc-research"

	// Timeout is the longest one workflow call may take.
	Timeout = 2 * time.Minute

	maxResponseBytes = 32 << 20
)

// Error is a workflow call that did not succeed.
type Error struct {
	Status        int
	Code, Message string
	Details       map[string]any
	// Rejected marks a call that definitely did not run: it was never sent, or the web app
	// answered with a 4xx. Any other failure leaves the outcome unknown.
	Rejected bool
}

func (e *Error) Error() string { return e.Code }

// ServerCallToken proves a call comes from a service that holds the WorkOS cookie password.
func ServerCallToken() string { return callToken(os.Getenv("WORKOS_COOKIE_PASSWORD")) }

func callToken(cookiePassword string) string {
	mac := hmac.New(sha256.New, []byte(cookiePassword))
	_, _ = mac.Write([]byte(serverTokenMessage))
	return hex.EncodeToString(mac.Sum(nil))
}

// BaseURLFromEnv returns HYPERLOCALISE_WEB_INTERNAL_URL, or the public web origin when that is
// unset.
func BaseURLFromEnv() string {
	if value := strings.TrimSpace(os.Getenv("HYPERLOCALISE_WEB_INTERNAL_URL")); value != "" {
		return value
	}
	return strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL"))
}

// Call runs one action and returns its result and HTTP status.
func Call(ctx context.Context, path, action string, payload map[string]any) (any, int, error) {
	return Client{BaseURL: BaseURLFromEnv(), CookiePassword: os.Getenv("WORKOS_COOKIE_PASSWORD")}.Call(ctx, path, action, payload)
}

// Client calls the web app for a service whose cookie password is not in its environment.
type Client struct{ BaseURL, CookiePassword string }

// Call runs an action of the web app and gives its result.
func (c Client) Call(ctx context.Context, path, action string, payload map[string]any) (any, int, error) {
	baseURL := strings.TrimRight(c.BaseURL, "/")
	if baseURL == "" || strings.TrimSpace(c.CookiePassword) == "" {
		return nil, 0, &Error{
			Status: http.StatusServiceUnavailable, Code: "project_workflow_unconfigured",
			Message: "This action needs the web app workflow service.", Rejected: true,
		}
	}
	body, err := json.Marshal(map[string]any{"action": action, "payload": payload})
	if err != nil {
		return nil, 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, Timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+path, bytes.NewReader(body))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(TokenHeader, callToken(c.CookiePassword))
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, &Error{Status: http.StatusBadGateway, Code: "project_workflow_unavailable", Message: "The web app workflow service did not respond."}
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, 0, err
	}
	var decoded map[string]any
	decodeErr := error(nil)
	if len(raw) > 0 {
		decodeErr = json.Unmarshal(raw, &decoded)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		// A non-2xx status is an answer even when its body is not JSON.
		code, _ := decoded["error"].(string)
		message, _ := decoded["message"].(string)
		if code == "" {
			code = "project_workflow_failed"
		}
		if message == "" {
			message = "The web app workflow service rejected the action."
		}
		details, _ := decoded["details"].(map[string]any)
		return nil, 0, &Error{
			Status: resp.StatusCode, Code: code, Message: message, Details: details,
			Rejected: resp.StatusCode >= 400 && resp.StatusCode < 500,
		}
	}
	if decodeErr != nil {
		return nil, 0, fmt.Errorf("project workflow: %w", decodeErr)
	}
	if result, ok := decoded["result"]; ok {
		return result, resp.StatusCode, nil
	}
	return decoded, resp.StatusCode, nil
}
