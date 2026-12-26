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
		handlers[strings.TrimPrefix(pattern[strings.Index(pattern, "}")+1:], "/")] = requireSettingsCapability(capability, fn)
	})
	require.Len(t, handlers, 3)
	call := func(name, role, endpointID, query string) error {
		action, sent = "", nil
		r := httptest.NewRequest(http.MethodGet, "/"+query, nil)
		r.SetPathValue("endpointId", endpointID)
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

	_ = requireSettingsFailure(t, call(test, "admin", "nope", ""), http.StatusNotFound, "webhook_endpoint_not_found")
	for _, query := range []string{"", "?channelId=" + strings.Repeat("C", maxSlackChannelIDLength+1)} {
		_ = requireSettingsFailure(t, call(verify, "admin", "", query), http.StatusBadRequest, "invalid_slack_channel_query")
	}
	for name := range handlers {
		_ = requireSettingsFailure(t, call(name, "translator", id, "?channelId=C1"), http.StatusForbidden, "forbidden")
		require.Empty(t, action)
	}
}
