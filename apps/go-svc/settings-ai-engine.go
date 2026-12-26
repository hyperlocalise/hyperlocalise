package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
)

// AI engine settings port src/api/routes/provider-credential: the models a workspace uses for each
// task and language, and its own keys with providers. The web app does the work
// (src/lib/providers/go-svc-ai-engine-actions.ts): it holds the key that encrypts the providers' keys and
// checks a new one with its provider. No route here returns a key.
const (
	aiEngineReadCapability  = "provider_credentials:read"
	aiEngineWriteCapability = "provider_credentials:write"
	aiEngineActions         = "/api/internal/iris/ai-engine-action"
)

func (api *settingsAPI) registerAIEngine(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/ai-engine"
	route("GET "+path+"/models", aiEngineReadCapability, api.getAIEngineModels)
	route("PUT "+path+"/models", aiEngineWriteCapability, api.setAIEngineModel)
	route("PUT "+path+"/keys/{provider}", aiEngineWriteCapability, api.connectAIEngineKey)
	route("DELETE "+path+"/keys/{provider}", aiEngineWriteCapability, api.disconnectAIEngineKey)
}

func (api *settingsAPI) getAIEngineModels(r *http.Request, actor organizationActor) (any, int, error) {
	return api.runAIEngineWorkflow(r.Context(), actor, "read_models", nil)
}

func (api *settingsAPI) setAIEngineModel(r *http.Request, actor organizationActor) (any, int, error) {
	var body json.RawMessage
	if err := decodeSettingsBody(r, &body, "invalid_provider_model"); err != nil {
		return nil, 0, err
	}
	return api.runAIEngineWorkflow(r.Context(), actor, "set_model", map[string]any{"body": body})
}

func (api *settingsAPI) connectAIEngineKey(r *http.Request, actor organizationActor) (any, int, error) {
	var body struct {
		APIKey string `json:"apiKey"`
	}
	if err := decodeSettingsBody(r, &body, "invalid_provider_credential_payload"); err != nil {
		return nil, 0, err
	}
	return api.runAIEngineWorkflow(r.Context(), actor, "connect_key", map[string]any{
		"provider": r.PathValue("provider"), "apiKey": body.APIKey,
	})
}

func (api *settingsAPI) disconnectAIEngineKey(r *http.Request, actor organizationActor) (any, int, error) {
	return api.runAIEngineWorkflow(r.Context(), actor, "disconnect_key", map[string]any{
		"provider": r.PathValue("provider"),
	})
}

func (api *settingsAPI) runAIEngineWorkflow(ctx context.Context, actor organizationActor, action string, extra map[string]any) (any, int, error) {
	payload := map[string]any{}
	for key, value := range extra {
		payload[key] = value
	}
	// Who asks comes from the session, so it wins over the request.
	payload["organizationId"] = actor.OrganizationID
	payload["userId"] = actor.UserID
	payload["role"] = actor.Role
	return runSettingsWorkflow(ctx, api.aiEngineWorkflow, aiEngineActions, action, payload)
}

// settingsWorkflow runs a settings action in the web app.
type settingsWorkflow func(ctx context.Context, action string, payload map[string]any) (any, int, error)

// runSettingsWorkflow runs an action in the web app, or with run when a test sets it, and answers a
// refusal as the settings routes do.
func runSettingsWorkflow(ctx context.Context, run settingsWorkflow, path, action string, payload map[string]any) (any, int, error) {
	if run == nil {
		run = func(ctx context.Context, action string, payload map[string]any) (any, int, error) {
			return callWebWorkflow(ctx, path, action, payload)
		}
	}
	value, status, err := run(ctx, action, payload)
	var failure *projectError
	if errors.As(err, &failure) {
		settings := &settingsError{status: failure.status, code: failure.code, message: failure.message}
		if failure.details != nil {
			settings.details = failure.details
		}
		return nil, 0, settings
	}
	return value, status, err
}
