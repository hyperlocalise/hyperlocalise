package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestSettingsWebActions(t *testing.T) {
	var action string
	var sent map[string]any
	api := &settingsAPI{webActions: func(_ context.Context, name string, payload map[string]any) (any, int, error) {
		action, sent = name, payload
		return map[string]any{}, http.StatusOK, nil
	}}
	handlers := map[string]settingsHandler{}
	api.registerWebActions(func(pattern, capability string, fn settingsHandler) {
		method, path, _ := strings.Cut(pattern, " ")
		name := strings.TrimPrefix(path[strings.Index(path, "}")+1:], "/")
		if name == "slack-direct-messages" {
			name = method + " " + name
		}
		handlers[name] = requireSettingsCapability(capability, fn)
	})
	require.Len(t, handlers, 8)
	call := func(name, role, endpointID, query string) error {
		action, sent = "", nil
		r := httptest.NewRequest(http.MethodGet, "/"+query, nil)
		r.SetPathValue("endpointId", endpointID)
		r.SetPathValue("connectionId", endpointID)
		r = r.WithContext(context.WithValue(r.Context(), authContextKey{}, AuthClaims{UserID: "workos_user"}))
		_, _, err := handlers[name](r, organizationActor{OrganizationID: "org", UserID: "user", Role: role})
		return err
	}
	const test, list, verify = "webhook-endpoints/{endpointId}/test", "agent-slack/channels", "agent-slack/channels/verify"

	id := uuid.NewString()
	require.NoError(t, call(test, "admin", id, ""))
	require.Equal(t, "send_webhook_test", action)
	require.Equal(t, map[string]any{"organizationId": "org", "endpointId": id}, sent)

	require.NoError(t, call(list, "admin", "", ""))
	require.Equal(t, "list_slack_channels", action)

	require.NoError(t, call(verify, "admin", "", "?channelId=+C0123+"))
	require.Equal(t, "read_slack_channel", action)
	require.Equal(t, map[string]any{"organizationId": "org", "channelId": "C0123"}, sent)

	const gitlab, zendesk = "gitlab/projects", "zendesk-connections/{connectionId}/help-center"
	require.NoError(t, call(gitlab, "admin", "", ""))
	require.Equal(t, "list_gitlab_projects", action)
	require.Equal(t, map[string]any{"organizationId": "org", "workosUserId": "workos_user"}, sent)

	require.NoError(t, call(zendesk, "admin", id, ""))
	require.Equal(t, "read_zendesk_help_center", action)
	require.Equal(t, map[string]any{"organizationId": "org", "connectionId": id}, sent)
	_ = requireSettingsFailure(t, call(zendesk, "admin", "nope", ""), http.StatusNotFound, "zendesk_connection_not_found")

	_ = requireSettingsFailure(t, call(test, "admin", "nope", ""), http.StatusNotFound, "webhook_endpoint_not_found")
	for _, query := range []string{"", "?channelId=" + strings.Repeat("C", maxSlackChannelIDLength+1)} {
		_ = requireSettingsFailure(t, call(verify, "admin", "", query), http.StatusBadRequest, "invalid_slack_channel_query")
	}
	for method, want := range map[string]string{
		"GET": "read_slack_direct_messages", "POST": "connect_slack_direct_messages", "DELETE": "disconnect_slack_direct_messages",
	} {
		name := method + " slack-direct-messages"
		require.NoError(t, call(name, "translator", "", ""))
		require.Equal(t, want, action)
		require.Equal(t, map[string]any{"organizationId": "org", "userId": "user", "role": "translator"}, sent)
		delete(handlers, name)
	}
	for name := range handlers {
		_ = requireSettingsFailure(t, call(name, "translator", id, "?channelId=C1"), http.StatusForbidden, "forbidden")
		require.Empty(t, action)
	}
}
