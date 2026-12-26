package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
)

// The assistant that sets up an automation or a visual workflow from what someone asks. The web app
// runs it. These routes check who asks, pass the request on with that person's identity, and hand
// back the answer as it is written, so a reply reaches Iris word by word.

const (
	automationAssistantWebPath     = "/api/internal/iris/automation-assistant/sessions"
	automationAssistantOrgHeader   = "X-Hyperlocalise-Organization-Id"
	automationAssistantUserHeader  = "X-Hyperlocalise-User-Id"
	automationAssistantTurnTimeout = 5 * time.Minute // The web app's own limit for one request.
	automationAssistantWriteSlack  = 10 * time.Second
)

func (api *automationAPI) registerAssistant(mux *http.ServeMux, verifier SessionVerifier) {
	sessions := orgRoutePrefix + "/automations/assistant/sessions"
	session := sessions + "/{sessionId}"
	for _, pattern := range []string{"GET " + sessions, "POST " + sessions, "GET " + session, "PATCH " + session, "DELETE " + session} {
		registerAuthenticated(mux, verifier, pattern, api.authorized(automationRequestTimeout, forwardAutomationAssistant))
	}
	registerAuthenticated(mux, verifier, "POST "+session+"/turns",
		api.authorized(automationAssistantTurnTimeout, forwardAutomationAssistant))
}

func automationAssistantURL(r *http.Request) (string, error) {
	base := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if base == "" || strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) == "" {
		return "", automationFailure(http.StatusServiceUnavailable, "automations_workflow_unconfigured",
			"This action needs the web app workflow service.")
	}
	target := base + automationAssistantWebPath
	if r.PathValue("sessionId") != "" {
		sessionID, err := automationIDParam(r, "sessionId", "session_not_found")
		if err != nil {
			return "", err
		}
		target += "/" + sessionID
	}
	if strings.HasSuffix(r.URL.Path, "/turns") {
		target += "/turns"
	}
	query := url.Values{}
	for _, name := range []string{"automationId", "visualWorkflowId"} {
		if value := r.URL.Query().Get(name); value != "" {
			query.Set(name, value)
		}
	}
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	return target, nil
}

func forwardAutomationAssistant(w http.ResponseWriter, r *http.Request, actor automationActor) {
	target, err := automationAssistantURL(r)
	if err != nil {
		writeAutomationError(w, r, "assistant", err)
		return
	}
	if r.Method == http.MethodPost {
		extendAutomationAssistantWriteDeadline(w)
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, target, r.Body)
	if err != nil {
		writeAutomationError(w, r, "assistant", err)
		return
	}
	if contentType := r.Header.Get("Content-Type"); contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	req.Header.Set(automationAssistantOrgHeader, actor.organizationID)
	req.Header.Set(automationAssistantUserHeader, actor.userID)
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			err = automationFailure(http.StatusRequestEntityTooLarge, "request_body_too_large", "The request is too large")
		} else {
			slog.WarnContext(r.Context(), "automation_assistant_unreachable", "organization_id", actor.organizationID, "error", err)
			err = automationFailure(http.StatusBadGateway, "automations_workflow_unavailable", "The web app workflow service did not respond.")
		}
		writeAutomationError(w, r, "assistant", err)
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode/100 == 3 {
		// About this server's own token or address, never the person's session.
		writeAutomationError(w, r, "assistant", automationFailure(http.StatusBadGateway, "automations_workflow_failed",
			"The web app workflow service rejected the action."))
		return
	}
	if contentType := resp.Header.Get("Content-Type"); contentType != "" {
		w.Header().Set("Content-Type", contentType)
	}
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(resp.StatusCode)
	if err := copyFlushing(w, resp.Body); err != nil && !errors.Is(err, context.Canceled) {
		slog.WarnContext(r.Context(), "automation_assistant_stream_broken", "organization_id", actor.organizationID, "error", err)
		// Headers are gone, so a cut connection is the only way left to say the reply is not whole.
		panic(http.ErrAbortHandler)
	}
}

func extendAutomationAssistantWriteDeadline(w http.ResponseWriter) {
	deadline := time.Now().Add(automationAssistantTurnTimeout + automationAssistantWriteSlack)
	if err := http.NewResponseController(w).SetWriteDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.Warn("automation_assistant_write_deadline_failed", "error", err)
	}
}

// copyFlushing sends each piece on as soon as it is read.
func copyFlushing(w http.ResponseWriter, body io.Reader) error {
	rc := http.NewResponseController(w)
	buffer := make([]byte, 16*1024)
	for {
		n, readErr := body.Read(buffer)
		if n > 0 {
			if _, err := w.Write(buffer[:n]); err != nil {
				return err
			}
			if err := rc.Flush(); err != nil && !errors.Is(err, http.ErrNotSupported) {
				return err
			}
		}
		if errors.Is(readErr, io.EOF) {
			return nil
		}
		if readErr != nil {
			return readErr
		}
	}
}
