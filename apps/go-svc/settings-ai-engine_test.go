package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAIEngineSettingsGoToTheWebApp(t *testing.T) {
	actor := organizationActor{OrganizationID: "org", UserID: "user", Role: "admin"}
	request := func(provider, body string) *http.Request {
		r := httptest.NewRequest(http.MethodPut, "/", strings.NewReader(body))
		r.SetPathValue("provider", provider)
		return r
	}
	var action string
	var sent map[string]any
	api := &settingsAPI{aiEngineWorkflow: func(_ context.Context, name string, payload map[string]any) (any, int, error) {
		action, sent = name, payload
		return map[string]any{}, http.StatusOK, nil
	}}

	_, _, err := api.getAIEngineModels(request("", ""), actor)
	require.NoError(t, err)
	require.Equal(t, "read_models", action)
	require.Equal(t, map[string]any{"organizationId": "org", "userId": "user", "role": "admin"}, sent)

	_, _, err = api.setAIEngineModel(request("", `{"capability":"ask"}`), actor)
	require.NoError(t, err)
	require.Equal(t, "set_model", action)
	require.JSONEq(t, `{"capability":"ask"}`, string(sent["body"].(json.RawMessage)))

	// Who asks is never read from the body.
	_, _, err = api.connectAIEngineKey(request("deepl", `{"apiKey":"key","organizationId":"other"}`), actor)
	require.NoError(t, err)
	require.Equal(t, "connect_key", action)
	require.Equal(t, map[string]any{
		"organizationId": "org", "userId": "user", "role": "admin", "provider": "deepl", "apiKey": "key",
	}, sent)

	_, _, err = api.disconnectAIEngineKey(request("openai", ""), actor)
	require.NoError(t, err)
	require.Equal(t, "disconnect_key", action)
	require.Equal(t, "openai", sent["provider"])

	_, _, err = api.connectAIEngineKey(request("openai", `{`), actor)
	_ = requireSettingsFailure(t, err, http.StatusBadRequest, "invalid_provider_credential_payload")

	api.aiEngineWorkflow = func(context.Context, string, map[string]any) (any, int, error) {
		return nil, 0, projectFailure(http.StatusUnprocessableEntity, "provider_validation_failed", "The provider refused this key.")
	}
	_, _, err = api.connectAIEngineKey(request("openai", `{"apiKey":"bad"}`), actor)
	_ = requireSettingsFailure(t, err, http.StatusUnprocessableEntity, "provider_validation_failed")
}

func TestAIEngineSettingsNeedAnAdmin(t *testing.T) {
	reached := false
	api := &settingsAPI{aiEngineWorkflow: func(context.Context, string, map[string]any) (any, int, error) {
		reached = true
		return nil, http.StatusOK, nil
	}}
	handlers := map[string]settingsHandler{}
	api.registerAIEngine(func(pattern, capability string, fn settingsHandler) {
		handlers[pattern] = requireSettingsCapability(capability, fn)
	})
	require.Len(t, handlers, 4)
	for pattern, handler := range handlers {
		_, _, err := handler(httptest.NewRequest(http.MethodPut, "/", strings.NewReader(`{}`)),
			organizationActor{OrganizationID: "org", UserID: "user", Role: "member"})
		require.Error(t, err, pattern)
		_ = requireSettingsFailure(t, err, http.StatusForbidden, "forbidden")
	}
	require.False(t, reached)
}
