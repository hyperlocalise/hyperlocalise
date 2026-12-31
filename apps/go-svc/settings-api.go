package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
)

const (
	settingsBodyLimit       = 256 << 10
	settingsRequestTimeout  = 30 * time.Second
	settingsInternalMessage = "An unexpected error occurred"
)

// settingsAPI serves the workspace settings pages the web app keeps under /settings: job
// templates, webhook endpoints, CDN destinations and company sign-in. Each route ports the matching Hono route and
// checks the same capability. It also serves the views people save of their lists.
type settingsAPI struct {
	pool           dictionaryPool
	membership     organizationMembershipLookup
	activityLog    activityLogPublisher
	webhookSecrets webhookendpoint.Minter
	// cdnWorkflow runs a CDN destination create or update in the web app, which holds the
	// credential encryption key and the bucket check. Nil uses callWebWorkflow.
	cdnWorkflow settingsWorkflow
	// aiEngineWorkflow reads and changes AI models and keys there. Nil uses callWebWorkflow.
	aiEngineWorkflow settingsWorkflow
	// webActions sends webhook tests and reads Slack channels there. Nil uses callWebWorkflow.
	webActions settingsWorkflow
	// signIn reads and opens the setup of SSO and user sync. Nil when WorkOS is not configured.
	signIn signInProvider
	autumn *autumn.Client
}

type settingsError struct {
	status        int
	code, message string
	details       any
}

func (e *settingsError) Error() string { return e.code }

func settingsFailure(status int, code, message string) error {
	return &settingsError{status: status, code: code, message: message}
}

func settingsFailureDetails(status int, code, message string, details any) error {
	return &settingsError{status: status, code: code, message: message, details: details}
}

func settingsBadRequest(code, message string) error {
	return settingsFailure(http.StatusBadRequest, code, message)
}

type settingsHandler func(*http.Request, organizationActor) (any, int, error)

func (api *settingsAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	route := func(pattern, capability string, fn settingsHandler) {
		registerAuthenticated(mux, verifier, pattern, api.handle(requireSettingsCapability(capability, fn)))
	}
	api.registerJobTemplates(route)
	api.registerWebhookEndpoints(route)
	api.registerCDNDestinations(route)
	api.registerAIEngine(route)
	api.registerWebActions(route)
	api.registerSavedViews(route)
	api.registerCustomFields(route)
	api.registerSignIn(route)
	api.registerNotificationEmails(route)
}

// requireSettingsCapability refuses a member whose role lacks the capability, as the Hono route does.
func requireSettingsCapability(capability string, fn settingsHandler) settingsHandler {
	return func(r *http.Request, actor organizationActor) (any, int, error) {
		if !authz.HasCapability(actor.Role, capability) {
			return nil, 0, settingsFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
		}
		return fn(r, actor)
	}
}

func (api *settingsAPI) handle(fn settingsHandler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Webhook create and rotate return the only copy of a signing secret.
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeSettingsError(w, r, "origin_guard", settingsFailure(http.StatusForbidden, "forbidden", "Cross-origin request rejected"))
			return
		}
		if api.pool == nil {
			writeSettingsError(w, r, "availability", settingsFailure(http.StatusServiceUnavailable, "settings_unavailable", "Workspace settings are unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), settingsRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeSettingsError(w, r, "auth", settingsFailure(http.StatusUnauthorized, "unauthorized", "Authentication required"))
			return
		}
		actor, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeSettingsError(w, r, "resolve_actor", mapOrganizationAccessError(err, func(status int, code, message string) error {
				return settingsFailure(status, code, message)
			}))
			return
		}
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, settingsBodyLimit)
		}
		value, status, err := fn(r, actor)
		if err != nil {
			writeSettingsError(w, r, "handle", err)
			return
		}
		if status == http.StatusNoContent {
			w.WriteHeader(status)
			return
		}
		writeSettingsJSON(r.Context(), w, status, value)
	})
}

func writeSettingsJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	encoder := json.NewEncoder(w)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		slog.WarnContext(ctx, "settings_response_write_failed")
	}
}

func writeSettingsError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *settingsError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "settings_request_failed", phase, err)
		failure = &settingsError{status: http.StatusInternalServerError, code: "internal_error", message: settingsInternalMessage}
	} else {
		logRequestFailure(r, "settings_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	body := map[string]any{"error": failure.code, "message": failure.message}
	if failure.details != nil {
		body["details"] = failure.details
	}
	writeSettingsJSON(r.Context(), w, failure.status, body)
}

// decodeSettingsBody reads one JSON value. invalidCode is the resource's payload error code.
func decodeSettingsBody(r *http.Request, target any, invalidCode string) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(target); err != nil {
		if isRequestBodyTooLarge(err) {
			return settingsFailure(http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
		}
		return settingsBadRequest(invalidCode, "Request body must be valid JSON")
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return settingsBadRequest(invalidCode, "Request body must be one JSON value")
	}
	return nil
}

func (api *settingsAPI) publishActivity(ctx context.Context, actor organizationActor, eventType, targetKind, targetID string, payload map[string]any) {
	publishActivityEvent(ctx, api.activityLog, "settings", settingsActivity(actor, eventType, targetKind, targetID, payload))
}

func settingsActivity(actor organizationActor, eventType, targetKind, targetID string, payload map[string]any) activityLogEventInput {
	return activityLogEventInput{
		ActorKind:      "user",
		ActorUserID:    actor.UserID,
		EventType:      eventType,
		OrganizationID: actor.OrganizationID,
		Payload:        payload,
		TargetID:       targetID,
		TargetKind:     targetKind,
	}
}

// optionalField tells a field left out of a patch from one sent as null.
type optionalField[T any] struct {
	Set   bool
	Value *T
}

func (o *optionalField[T]) UnmarshalJSON(data []byte) error {
	o.Set = true
	return json.Unmarshal(data, &o.Value)
}

// newWebhookSecretMinterFromEnv mints webhook signing secrets through the web app. It returns nil,
// so create and rotate answer webhook_secret_encryption_failed, when the web app is not configured.
func newWebhookSecretMinterFromEnv() webhookendpoint.Minter {
	client, err := webhookendpoint.NewMintClient(webhookendpoint.MintClientConfig{
		BaseURL:        tmsauth.BaseURLFromEnv(),
		CookiePassword: os.Getenv("WORKOS_COOKIE_PASSWORD"),
	})
	if err != nil {
		slog.Warn("webhook_secret_mint_disabled", "reason", err.Error())
		return nil
	}
	return client
}
