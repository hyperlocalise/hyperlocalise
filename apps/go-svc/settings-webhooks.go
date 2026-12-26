package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
)

// Webhook endpoints port src/api/routes/webhook-endpoint. They sit with API keys under developer
// settings, behind the same capabilities. Sending a test event stays on the web app, which owns
// the delivery engine.
const (
	webhookReadCapability     = "api_keys:read"
	webhookWriteCapability    = "api_keys:write"
	webhookInvalidPayloadCode = "invalid_webhook_endpoint_payload"
	webhookTargetKind         = "webhook_endpoint"
)

func (api *settingsAPI) registerWebhookEndpoints(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/webhook-endpoints"
	route("GET "+path, webhookReadCapability, api.listWebhookEndpoints)
	route("POST "+path, webhookWriteCapability, api.createWebhookEndpoint)
	route("PATCH "+path+"/{endpointId}", webhookWriteCapability, api.updateWebhookEndpoint)
	route("DELETE "+path+"/{endpointId}", webhookWriteCapability, api.deleteWebhookEndpoint)
	route("POST "+path+"/{endpointId}/rotate-secret", webhookWriteCapability, api.rotateWebhookSecret)
	route("GET "+path+"/{endpointId}/deliveries", webhookReadCapability, api.listWebhookDeliveries)
	route("POST "+path+"/{endpointId}/deliveries/{deliveryId}/redeliver", webhookWriteCapability, api.redeliverWebhookDelivery)
}

func (api *settingsAPI) webhookStore() webhookendpoint.Store {
	return webhookendpoint.Store{DB: api.pool, Minter: api.webhookSecrets}
}

func mapWebhookError(err error) error {
	switch {
	case errors.Is(err, webhookendpoint.ErrNotFound):
		return settingsFailure(http.StatusNotFound, "webhook_endpoint_not_found", "Webhook endpoint not found")
	case errors.Is(err, webhookendpoint.ErrLimitReached):
		return settingsFailure(http.StatusConflict, "webhook_endpoint_limit_reached", "This workspace has reached its webhook endpoint limit.")
	case errors.Is(err, webhookendpoint.ErrURLInvalid):
		return settingsBadRequest("webhook_url_invalid", "Use an HTTPS URL on a public host.")
	case errors.Is(err, webhookendpoint.ErrProjectNotFound):
		return settingsBadRequest("webhook_project_not_found", "Choose a project in this workspace.")
	case errors.Is(err, webhookendpoint.ErrDeliveryNotFound):
		return settingsFailure(http.StatusNotFound, "webhook_delivery_not_found", "Webhook delivery not found")
	case errors.Is(err, webhookendpoint.ErrDeliveryPending):
		return settingsFailure(http.StatusConflict, "webhook_delivery_pending", "This delivery is still being sent.")
	case errors.Is(err, webhookendpoint.ErrDeliveryNotRedelivered):
		return settingsFailure(http.StatusConflict, "webhook_delivery_not_redeliverable", "Test events cannot be sent again.")
	case errors.Is(err, webhookendpoint.ErrEndpointDisabled):
		return settingsFailure(http.StatusConflict, "webhook_endpoint_disabled", "Turn the endpoint on before sending again.")
	case errors.Is(err, webhookendpoint.ErrSecretEncryptionFailed):
		// The web route answers 500 here; the cause is already logged by the request logger.
		return &settingsError{status: http.StatusInternalServerError, code: "webhook_secret_encryption_failed", message: settingsInternalMessage}
	}
	return err
}

func webhookEndpointPathID(r *http.Request) (string, error) {
	id, err := webhookendpoint.ParseEndpointID(r.PathValue("endpointId"))
	if err != nil {
		return "", mapWebhookError(err)
	}
	return id, nil
}

func (api *settingsAPI) listWebhookEndpoints(r *http.Request, actor organizationActor) (any, int, error) {
	items, err := api.webhookStore().List(r.Context(), actor.OrganizationID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"webhookEndpoints": items}, http.StatusOK, nil
}

type createWebhookEndpointBody struct {
	URL         *string   `json:"url"`
	Description *string   `json:"description"`
	EventTypes  *[]string `json:"eventTypes"`
	ProjectID   *string   `json:"projectId"`
}

func (api *settingsAPI) createWebhookEndpoint(r *http.Request, actor organizationActor) (any, int, error) {
	var body createWebhookEndpointBody
	if err := decodeSettingsBody(r, &body, webhookInvalidPayloadCode); err != nil {
		return nil, 0, err
	}
	input, err := parseCreateWebhookEndpoint(body)
	if err != nil {
		return nil, 0, err
	}
	created, err := api.webhookStore().Create(r.Context(), actor.OrganizationID, actor.UserID, input)
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	api.publishActivity(r.Context(), actor, "webhook_endpoint_created", webhookTargetKind, created.Endpoint.ID,
		map[string]any{"resourceId": created.Endpoint.ID})
	return map[string]any{"webhookEndpoint": created.Endpoint, "secret": created.Secret}, http.StatusCreated, nil
}

func parseCreateWebhookEndpoint(body createWebhookEndpointBody) (webhookendpoint.Create, error) {
	if body.URL == nil {
		return webhookendpoint.Create{}, settingsBadRequest(webhookInvalidPayloadCode, "url is required")
	}
	url, err := parseWebhookURL(*body.URL)
	if err != nil {
		return webhookendpoint.Create{}, err
	}
	description, err := parseWebhookDescription(body.Description)
	if err != nil {
		return webhookendpoint.Create{}, err
	}
	eventTypes := []string{}
	if body.EventTypes != nil {
		if eventTypes, err = parseWebhookEventTypes(*body.EventTypes); err != nil {
			return webhookendpoint.Create{}, err
		}
	}
	projectID, err := parseWebhookProjectID(body.ProjectID)
	if err != nil {
		return webhookendpoint.Create{}, err
	}
	return webhookendpoint.Create{URL: url, Description: description, EventTypes: eventTypes, ProjectID: projectID}, nil
}

type updateWebhookEndpointBody struct {
	URL         optionalField[string]   `json:"url"`
	Description optionalField[string]   `json:"description"`
	EventTypes  optionalField[[]string] `json:"eventTypes"`
	ProjectID   optionalField[string]   `json:"projectId"`
	Enabled     optionalField[bool]     `json:"enabled"`
}

func (api *settingsAPI) updateWebhookEndpoint(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	var body updateWebhookEndpointBody
	if err := decodeSettingsBody(r, &body, webhookInvalidPayloadCode); err != nil {
		return nil, 0, err
	}
	patch, changed, err := parseUpdateWebhookEndpoint(body)
	if err != nil {
		return nil, 0, err
	}
	item, err := api.webhookStore().Update(r.Context(), actor.OrganizationID, endpointID, patch)
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	api.publishActivity(r.Context(), actor, "webhook_endpoint_updated", webhookTargetKind, endpointID,
		map[string]any{"changedFields": changed, "resourceId": endpointID})
	return map[string]any{"webhookEndpoint": item}, http.StatusOK, nil
}

// parseUpdateWebhookEndpoint returns the patch and the names of the fields it sets, sorted, as the
// web route's activity event records them.
func parseUpdateWebhookEndpoint(body updateWebhookEndpointBody) (webhookendpoint.Patch, []string, error) {
	var patch webhookendpoint.Patch
	changed := []string{}
	if body.URL.Set {
		if body.URL.Value == nil {
			return patch, nil, settingsBadRequest(webhookInvalidPayloadCode, "url must be a string")
		}
		url, err := parseWebhookURL(*body.URL.Value)
		if err != nil {
			return patch, nil, err
		}
		patch.URL = &url
		changed = append(changed, "url")
	}
	if body.Description.Set {
		description, err := parseWebhookDescription(body.Description.Value)
		if err != nil {
			return patch, nil, err
		}
		patch.Description = webhookendpoint.Optional{Set: true, Value: description}
		changed = append(changed, "description")
	}
	if body.EventTypes.Set {
		if body.EventTypes.Value == nil {
			return patch, nil, settingsBadRequest(webhookInvalidPayloadCode, "eventTypes must be a list")
		}
		eventTypes, err := parseWebhookEventTypes(*body.EventTypes.Value)
		if err != nil {
			return patch, nil, err
		}
		patch.EventTypes = &eventTypes
		changed = append(changed, "eventTypes")
	}
	if body.ProjectID.Set {
		projectID, err := parseWebhookProjectID(body.ProjectID.Value)
		if err != nil {
			return patch, nil, err
		}
		patch.ProjectID = webhookendpoint.Optional{Set: true, Value: projectID}
		changed = append(changed, "projectId")
	}
	if body.Enabled.Set {
		if body.Enabled.Value == nil {
			return patch, nil, settingsBadRequest(webhookInvalidPayloadCode, "enabled must be true or false")
		}
		patch.Enabled = body.Enabled.Value
		changed = append(changed, "enabled")
	}
	if len(changed) == 0 {
		return patch, nil, settingsBadRequest(webhookInvalidPayloadCode, "Nothing to update.")
	}
	sort.Strings(changed)
	return patch, changed, nil
}

func parseWebhookURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > webhookendpoint.MaxURLLength {
		return "", settingsBadRequest(webhookInvalidPayloadCode, "url must be 1 to 2048 characters")
	}
	url, err := webhookendpoint.ValidateURL(trimmed)
	if err != nil {
		return "", mapWebhookError(err)
	}
	return url, nil
}

// parseWebhookDescription trims the text; blank becomes null, as the store saves it.
func parseWebhookDescription(value *string) (*string, error) {
	description := webhookendpoint.TrimmedOrNil(value)
	if description != nil && utf8.RuneCountInString(*description) > webhookendpoint.MaxDescriptionLength {
		return nil, settingsBadRequest(webhookInvalidPayloadCode, "description must be at most 500 characters")
	}
	return description, nil
}

func parseWebhookEventTypes(values []string) ([]string, error) {
	eventTypes, ok := webhookendpoint.NormalizeEventTypes(values)
	if !ok {
		return nil, settingsBadRequest(webhookInvalidPayloadCode, "eventTypes must be job change types")
	}
	return eventTypes, nil
}

func parseWebhookProjectID(value *string) (*string, error) {
	if value == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" || len(trimmed) > webhookendpoint.MaxProjectIDLength {
		return nil, settingsBadRequest(webhookInvalidPayloadCode, "projectId must be a project ID")
	}
	return &trimmed, nil
}

func (api *settingsAPI) deleteWebhookEndpoint(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	if err := api.webhookStore().Delete(r.Context(), actor.OrganizationID, endpointID); err != nil {
		return nil, 0, mapWebhookError(err)
	}
	api.publishActivity(r.Context(), actor, "webhook_endpoint_deleted", webhookTargetKind, endpointID,
		map[string]any{"resourceId": endpointID})
	return nil, http.StatusNoContent, nil
}

func (api *settingsAPI) rotateWebhookSecret(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	grace, err := parseWebhookRotateBody(r)
	if err != nil {
		return nil, 0, err
	}
	rotated, err := api.webhookStore().RotateSecret(r.Context(), actor.OrganizationID, endpointID, grace)
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	api.publishActivity(r.Context(), actor, "webhook_endpoint_secret_rotated", webhookTargetKind, endpointID,
		map[string]any{"resourceId": endpointID})
	return rotated, http.StatusOK, nil
}

// parseWebhookRotateBody reads the optional grace period. An empty or blank body, whatever its
// headers, keeps the old secret signing for webhookendpoint.DefaultSecretGracePeriod.
func parseWebhookRotateBody(r *http.Request) (time.Duration, error) {
	if r.Body == nil {
		return webhookendpoint.DefaultSecretGracePeriod, nil
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		if isRequestBodyTooLarge(err) {
			return 0, settingsFailure(http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
		}
		return 0, settingsBadRequest("invalid_webhook_rotation_payload", "Request body must be valid JSON")
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return webhookendpoint.DefaultSecretGracePeriod, nil
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	var body struct {
		GracePeriodSeconds *int64 `json:"gracePeriodSeconds"`
	}
	if err := decodeSettingsBody(r, &body, "invalid_webhook_rotation_payload"); err != nil {
		return 0, err
	}
	if body.GracePeriodSeconds == nil {
		return webhookendpoint.DefaultSecretGracePeriod, nil
	}
	maxSeconds := int64(webhookendpoint.MaxSecretGracePeriod / time.Second)
	if *body.GracePeriodSeconds < 0 || *body.GracePeriodSeconds > maxSeconds {
		return 0, settingsBadRequest("invalid_webhook_rotation_payload", "gracePeriodSeconds must be between 0 and 604800")
	}
	return time.Duration(*body.GracePeriodSeconds) * time.Second, nil
}

func (api *settingsAPI) redeliverWebhookDelivery(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	deliveryID, err := webhookendpoint.ParseDeliveryID(r.PathValue("deliveryId"))
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	item, err := api.webhookStore().Redeliver(r.Context(), actor.OrganizationID, endpointID, deliveryID)
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	return map[string]any{"webhookDelivery": item}, http.StatusAccepted, nil
}

func (api *settingsAPI) listWebhookDeliveries(r *http.Request, actor organizationActor) (any, int, error) {
	endpointID, err := webhookEndpointPathID(r)
	if err != nil {
		return nil, 0, err
	}
	limit := 50
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		parsed, parseErr := strconv.Atoi(raw)
		if parseErr != nil || parsed < 1 {
			return nil, 0, settingsBadRequest("invalid_query", "limit must be a positive integer")
		}
		limit = min(parsed, 100)
	}
	items, err := api.webhookStore().Deliveries(r.Context(), actor.OrganizationID, endpointID, limit)
	if err != nil {
		return nil, 0, mapWebhookError(err)
	}
	return map[string]any{"webhookDeliveries": items}, http.StatusOK, nil
}
