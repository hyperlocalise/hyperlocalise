package main

import (
	"context"
	"net/http"
	"strings"
)

// Settings that the web app has to run (src/lib/settings/go-svc-settings-actions.ts): it holds the
// key that decrypts webhook signing secrets, and Slack's bot.
const (
	settingsWebActions = "/api/internal/iris/settings-action"
	// maxSlackChannelIDLength is what the web app's own route takes.
	maxSlackChannelIDLength = 128
)

func (api *settingsAPI) registerWebActions(route func(string, string, settingsHandler)) {
	route("POST "+orgRoutePrefix+"/webhook-endpoints/{endpointId}/test", webhookWriteCapability, api.testWebhookEndpoint)
	slack := orgRoutePrefix + "/agent-slack/channels"
	// The channels a workflow step can post to, for people who can change workflows.
	route("GET "+slack, "integrations:write", api.listSlackChannels)
	route("GET "+slack+"/verify", "integrations:read", api.verifySlackChannel)
}

// testWebhookEndpoint sends a test event at once and answers with its delivery, which says whether
// the endpoint took it.
func (api *settingsAPI) testWebhookEndpoint(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	return api.runWebAction(r.Context(), actor, "send_webhook_test", map[string]any{"endpointId": endpointID})
}

func (api *settingsAPI) listSlackChannels(r *http.Request, actor organizationActor) (any, int, error) {
	return api.runWebAction(r.Context(), actor, "list_slack_channels", map[string]any{})
}

func (api *settingsAPI) verifySlackChannel(r *http.Request, actor organizationActor) (any, int, error) {
	channelID := strings.TrimSpace(r.URL.Query().Get("channelId"))
	if channelID == "" || len(channelID) > maxSlackChannelIDLength {
		return nil, 0, settingsBadRequest("invalid_slack_channel_query", "Enter a Slack channel ID.")
	}
	return api.runWebAction(r.Context(), actor, "read_slack_channel", map[string]any{"channelId": channelID})
}

func (api *settingsAPI) runWebAction(ctx context.Context, actor organizationActor, action string, payload map[string]any) (any, int, error) {
	payload["organizationId"] = actor.OrganizationID
	return runSettingsWorkflow(ctx, api.webActions, settingsWebActions, action, payload)
}
