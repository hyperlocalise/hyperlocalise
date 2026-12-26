package main

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"
)

// Settings that the web app has to run (src/lib/settings/go-svc-settings-actions.ts): it holds the
// key that decrypts webhook signing secrets and saved credentials, and Slack's bot.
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
	// Someone's own notifications in Slack, which everyone in the workspace decides for themselves.
	messages := orgRoutePrefix + "/slack-direct-messages"
	route("GET "+messages, "workspace:read", api.slackDirectMessages("read_slack_direct_messages"))
	route("POST "+messages, "workspace:read", api.slackDirectMessages("connect_slack_direct_messages"))
	route("DELETE "+messages, "workspace:read", api.slackDirectMessages("disconnect_slack_direct_messages"))
	route("GET "+orgRoutePrefix+"/gitlab/projects", "integrations:read", api.listGitLabProjects)
	route("GET "+orgRoutePrefix+"/zendesk-connections/{connectionId}/help-center", "integrations:read", api.readZendeskHelpCenter)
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

// slackDirectMessages answers whether the person gets their notifications in Slack, before or after
// the change that the action makes.
func (api *settingsAPI) slackDirectMessages(action string) settingsHandler {
	return func(r *http.Request, actor organizationActor) (any, int, error) {
		return api.runWebAction(r.Context(), actor, action, map[string]any{"userId": actor.UserID, "role": actor.Role})
	}
}

// listGitLabProjects lists what the person's own GitLab account, or the workspace's token, can see.
func (api *settingsAPI) listGitLabProjects(r *http.Request, actor organizationActor) (any, int, error) {
	claims, _ := r.Context().Value(authContextKey{}).(AuthClaims)
	return api.runWebAction(r.Context(), actor, "list_gitlab_projects", map[string]any{"workosUserId": claims.UserID})
}

// readZendeskHelpCenter reads the sections and languages an automation can choose from.
func (api *settingsAPI) readZendeskHelpCenter(r *http.Request, actor organizationActor) (any, int, error) {
	connectionID, err := uuid.Parse(r.PathValue("connectionId"))
	if err != nil {
		return nil, 0, settingsFailure(http.StatusNotFound, "zendesk_connection_not_found", "Zendesk connection not found")
	}
	return api.runWebAction(r.Context(), actor, "read_zendesk_help_center", map[string]any{"connectionId": connectionID.String()})
}

func (api *settingsAPI) runWebAction(ctx context.Context, actor organizationActor, action string, payload map[string]any) (any, int, error) {
	payload["organizationId"] = actor.OrganizationID
	return runSettingsWorkflow(ctx, api.webActions, settingsWebActions, action, payload)
}
