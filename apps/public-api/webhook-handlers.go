package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
)

var webhookErrorResponses = []storeErrorResponse{
	{errWebhookEndpointNotFound, http.StatusNotFound, "webhook_endpoint_not_found", "Webhook endpoint not found"},
	{errWebhookEndpointLimitReached, http.StatusConflict, "webhook_endpoint_limit_reached", "This workspace has reached its webhook endpoint limit."},
	{errWebhookURLInvalid, http.StatusBadRequest, "webhook_url_invalid", "Use an HTTPS URL on a public host."},
	{errWebhookProjectNotFound, http.StatusBadRequest, "webhook_project_not_found", "Choose a project in this workspace."},
	{errWebhookSecretEncryptionFailed, http.StatusServiceUnavailable, "webhook_secret_encryption_failed", "Webhook secrets are temporarily unavailable"},
	{errWebhookDeliveryNotFound, http.StatusNotFound, "webhook_delivery_not_found", "Webhook delivery not found"},
	{errWebhookDeliveryPending, http.StatusConflict, "webhook_delivery_pending", "This delivery is still being sent."},
	{errWebhookDeliveryNotRedelivered, http.StatusConflict, "webhook_delivery_not_redeliverable", "Test events cannot be sent again."},
	{errWebhookEndpointDisabled, http.StatusConflict, "webhook_endpoint_disabled", "Turn the endpoint on before sending again."},
}

func writeWebhookStoreError(w http.ResponseWriter, err error, operation string) {
	for _, response := range webhookErrorResponses {
		if errors.Is(err, response.err) {
			writeError(w, response.status, response.code, response.message)
			return
		}
	}
	writeStoreError(w, err, operation)
}

func (s apiServer) webhookEndpoints(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	if r.Method == http.MethodPost {
		s.createWebhookEndpoint(w, r)
		return
	}
	p, ok := s.authenticateWithStore(w, r, "webhooks:read")
	if !ok {
		return
	}
	page, valid := parsePagination(w, r.URL.Query(), 50)
	if !valid {
		return
	}
	items, err := s.store.listWebhookEndpoints(r.Context(), p)
	if err != nil {
		writeWebhookStoreError(w, err, "list webhook endpoints")
		return
	}
	// A workspace has at most webhookendpoint.MaxPerOrganization endpoints, so the page is cut
	// from the whole list.
	items, page = pageOf(items, page)
	writeJSON(w, http.StatusOK, struct {
		WebhookEndpoints []webhookEndpoint `json:"webhookEndpoints"`
		Pagination       pagination        `json:"pagination"`
	}{items, page})
}

func (s apiServer) createWebhookEndpoint(w http.ResponseWriter, r *http.Request) {
	p, ok := s.authenticateWithStore(w, r, "webhooks:write")
	if !ok {
		return
	}
	var body struct {
		URL         string   `json:"url"`
		Description *string  `json:"description"`
		EventTypes  []string `json:"eventTypes"`
		ProjectID   *string  `json:"projectId"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	input, ok := parseWebhookCreate(w, body.URL, body.Description, body.EventTypes, body.ProjectID)
	if !ok {
		return
	}
	created, err := s.store.createWebhookEndpoint(r.Context(), p, input)
	if err != nil {
		writeWebhookStoreError(w, err, "create webhook endpoint")
		return
	}
	writeJSON(w, http.StatusCreated, struct {
		WebhookEndpoint webhookEndpoint `json:"webhookEndpoint"`
		Secret          string          `json:"secret"`
	}{created.Endpoint, created.Secret})
}

func (s apiServer) webhookEndpoint(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPatch, http.MethodDelete) {
		return
	}
	endpointID, ok := webhookEndpointPathID(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "webhooks:write")
	if !ok {
		return
	}
	if r.Method == http.MethodDelete {
		if err := s.store.deleteWebhookEndpoint(r.Context(), p, endpointID); err != nil {
			writeWebhookStoreError(w, err, "delete webhook endpoint")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}

	var body struct {
		URL         *string        `json:"url"`
		Description optionalString `json:"description"`
		EventTypes  *[]string      `json:"eventTypes"`
		ProjectID   optionalString `json:"projectId"`
		Enabled     *bool          `json:"enabled"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	patch, ok := parseWebhookPatch(w, body.URL, body.Description, body.EventTypes, body.ProjectID, body.Enabled)
	if !ok {
		return
	}
	item, err := s.store.updateWebhookEndpoint(r.Context(), p, endpointID, patch)
	if err != nil {
		writeWebhookStoreError(w, err, "update webhook endpoint")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		WebhookEndpoint webhookEndpoint `json:"webhookEndpoint"`
	}{item})
}

func (s apiServer) rotateWebhookSecret(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	endpointID, ok := webhookEndpointPathID(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "webhooks:write")
	if !ok {
		return
	}
	grace, ok := parseWebhookRotateBody(w, r)
	if !ok {
		return
	}
	rotated, err := s.store.rotateWebhookEndpointSecret(r.Context(), p, endpointID, grace)
	if err != nil {
		writeWebhookStoreError(w, err, "rotate webhook secret")
		return
	}
	writeJSON(w, http.StatusOK, rotated)
}

// parseWebhookRotateBody reads the optional grace period. No body keeps the old secret signing
// for webhookendpoint.DefaultSecretGracePeriod.
func parseWebhookRotateBody(w http.ResponseWriter, r *http.Request) (time.Duration, bool) {
	// The body is optional. An empty or blank one keeps the default grace period whatever the
	// headers say, so clients that always send Content-Type: application/json, or that send an
	// empty chunked body, still rotate.
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxRequestBodyBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "Request body is too large")
			return 0, false
		}
		writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
		return 0, false
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return webhookendpoint.DefaultSecretGracePeriod, true
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	var body struct {
		GracePeriodSeconds *int64 `json:"gracePeriodSeconds"`
	}
	if !decodeJSONBody(w, r, &body) {
		return 0, false
	}
	if body.GracePeriodSeconds == nil {
		return webhookendpoint.DefaultSecretGracePeriod, true
	}
	maxSeconds := int64(webhookendpoint.MaxSecretGracePeriod / time.Second)
	if *body.GracePeriodSeconds < 0 || *body.GracePeriodSeconds > maxSeconds {
		writeError(w, http.StatusBadRequest, "invalid_body", "gracePeriodSeconds must be between 0 and 604800")
		return 0, false
	}
	return time.Duration(*body.GracePeriodSeconds) * time.Second, true
}

func (s apiServer) redeliverWebhookDelivery(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	endpointID, ok := webhookEndpointPathID(w, r)
	if !ok {
		return
	}
	rawDeliveryID, ok := pathID(w, r, "deliveryId")
	if !ok {
		return
	}
	deliveryID, err := parseWebhookDeliveryID(rawDeliveryID)
	if err != nil {
		writeError(w, http.StatusNotFound, "webhook_delivery_not_found", "Webhook delivery not found")
		return
	}
	p, ok := s.authenticateWithStore(w, r, "webhooks:write")
	if !ok {
		return
	}
	item, err := s.store.redeliverWebhookDelivery(r.Context(), p, endpointID, deliveryID)
	if err != nil {
		writeWebhookStoreError(w, err, "redeliver webhook delivery")
		return
	}
	writeJSON(w, http.StatusAccepted, struct {
		WebhookDelivery webhookDelivery `json:"webhookDelivery"`
	}{item})
}

func (s apiServer) webhookDeliveries(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	endpointID, ok := webhookEndpointPathID(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "webhooks:read")
	if !ok {
		return
	}
	page, valid := parsePagination(w, r.URL.Query(), 50)
	if !valid {
		return
	}
	items, total, err := s.store.listWebhookDeliveries(r.Context(), p, endpointID, page.Limit, page.Offset)
	if err != nil {
		writeWebhookStoreError(w, err, "list webhook deliveries")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		WebhookDeliveries []webhookDelivery `json:"webhookDeliveries"`
		Pagination        pagination        `json:"pagination"`
	}{items, page})
}

func webhookEndpointPathID(w http.ResponseWriter, r *http.Request) (string, bool) {
	raw, ok := pathID(w, r, "endpointId")
	if !ok {
		return "", false
	}
	id, err := parseWebhookEndpointID(raw)
	if err != nil {
		writeError(w, http.StatusNotFound, "webhook_endpoint_not_found", "Webhook endpoint not found")
		return "", false
	}
	return id, true
}

func parseWebhookCreate(w http.ResponseWriter, rawURL string, description *string, eventTypes []string, projectID *string) (webhookCreate, bool) {
	normalizedURL, description, eventTypes, projectID, ok := normalizeWebhookFields(w, strings.TrimSpace(rawURL), description, eventTypes, projectID, true)
	if !ok {
		return webhookCreate{}, false
	}
	return webhookCreate{URL: normalizedURL, Description: description, EventTypes: eventTypes, ProjectID: projectID}, true
}

func parseWebhookPatch(w http.ResponseWriter, rawURL *string, description optionalString, eventTypes *[]string, projectID optionalString, enabled *bool) (webhookPatch, bool) {
	if rawURL == nil && !description.Set && eventTypes == nil && !projectID.Set && enabled == nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "Provide url, description, eventTypes, projectId, or enabled")
		return webhookPatch{}, false
	}
	patch := webhookPatch{Description: description, ProjectID: projectID, Enabled: enabled}
	if rawURL != nil {
		normalized, _, _, _, ok := normalizeWebhookFields(w, strings.TrimSpace(*rawURL), nil, nil, nil, true)
		if !ok {
			return webhookPatch{}, false
		}
		patch.URL = &normalized
	}
	if eventTypes != nil {
		normalized, valid := normalizeWebhookEventTypes(*eventTypes)
		if !valid {
			writeError(w, http.StatusBadRequest, "invalid_body", "eventTypes must be webhook event types")
			return webhookPatch{}, false
		}
		patch.EventTypes = &normalized
	}
	if description.Set {
		value := trimmedOrNil(description.Value)
		if !validOptionalText(value, 500) {
			writeError(w, http.StatusBadRequest, "invalid_body", "description must be at most 500 characters")
			return webhookPatch{}, false
		}
		patch.Description.Value = value
	}
	if projectID.Set {
		value := trimmedOrNil(projectID.Value)
		if value != nil && (*value == "" || len(*value) > 128) {
			writeError(w, http.StatusBadRequest, "invalid_body", "projectId must be a project ID")
			return webhookPatch{}, false
		}
		patch.ProjectID.Value = value
	}
	return patch, true
}

func normalizeWebhookFields(w http.ResponseWriter, rawURL string, description *string, eventTypes []string, projectID *string, requireURL bool) (string, *string, []string, *string, bool) {
	if requireURL && (rawURL == "" || len(rawURL) > 2048) {
		writeError(w, http.StatusBadRequest, "webhook_url_invalid", "Use an HTTPS URL on a public host.")
		return "", nil, nil, nil, false
	}
	normalizedURL := ""
	if requireURL {
		parsed, err := validateWebhookEndpointURL(rawURL)
		if err != nil || len(parsed) > 2048 {
			writeError(w, http.StatusBadRequest, "webhook_url_invalid", "Use an HTTPS URL on a public host.")
			return "", nil, nil, nil, false
		}
		normalizedURL = parsed
	}
	normalizedTypes, valid := normalizeWebhookEventTypes(eventTypes)
	if !valid {
		writeError(w, http.StatusBadRequest, "invalid_body", "eventTypes must be webhook event types")
		return "", nil, nil, nil, false
	}
	desc := trimmedOrNil(description)
	if !validOptionalText(desc, 500) {
		writeError(w, http.StatusBadRequest, "invalid_body", "description must be at most 500 characters")
		return "", nil, nil, nil, false
	}
	project := trimmedOrNil(projectID)
	if project != nil && len(*project) > 128 {
		writeError(w, http.StatusBadRequest, "invalid_body", "projectId must be a project ID")
		return "", nil, nil, nil, false
	}
	return normalizedURL, desc, normalizedTypes, project, true
}
