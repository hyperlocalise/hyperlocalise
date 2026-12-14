package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
)

const (
	automationWorkflowPath    = "/api/internal/iris/automation-action"
	automationWorkflowTimeout = 2 * time.Minute
)

func callAutomationWorkflow(ctx context.Context, action string, payload map[string]any) (any, int, error) {
	baseURL := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if baseURL == "" || strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) == "" {
		return nil, 0, &automationError{
			status: http.StatusServiceUnavailable, code: "automations_workflow_unconfigured",
			message: "This action needs the web app workflow service.", workflowRejected: true,
		}
	}
	body, err := json.Marshal(map[string]any{"action": action, "payload": payload})
	if err != nil {
		return nil, 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, automationWorkflowTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+automationWorkflowPath, bytes.NewReader(body))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, automationFailure(http.StatusBadGateway, "automations_workflow_unavailable", "The web app workflow service did not respond.")
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, 0, err
	}
	var decoded map[string]any
	var decodeErr error
	if len(raw) > 0 {
		decodeErr = json.Unmarshal(raw, &decoded)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		code, _ := decoded["error"].(string)
		message, _ := decoded["message"].(string)
		if code == "" {
			code = "automations_workflow_failed"
		}
		if message == "" {
			message = "The web app workflow service rejected the action."
		}
		details, _ := decoded["details"].(map[string]any)
		return nil, 0, &automationError{
			status: resp.StatusCode, code: code, message: message, details: details,
			workflowRejected: resp.StatusCode >= 400 && resp.StatusCode < 500,
		}
	}
	if decodeErr != nil {
		return nil, 0, fmt.Errorf("automation workflow: %w", decodeErr)
	}
	if result, ok := decoded["result"]; ok {
		return result, resp.StatusCode, nil
	}
	return decoded, resp.StatusCode, nil
}

// automationWorkflowNotStarted reports whether err says the web app definitely did not start a
// workflow. A timeout, a lost connection or any other 5xx answer leaves that open.
func automationWorkflowNotStarted(err error) bool {
	var failure *automationError
	return errors.As(err, &failure) && (failure.workflowRejected || failure.code == workflowQueueUnavailable)
}

func automationWorkflowPayload(actor automationActor, extra map[string]any) map[string]any {
	payload := map[string]any{}
	for key, value := range extra {
		if value != nil {
			payload[key] = value
		}
	}
	payload["organizationId"] = actor.organizationID
	payload["userId"] = actor.userID
	payload["workosUserId"] = actor.workosUserID
	return payload
}
