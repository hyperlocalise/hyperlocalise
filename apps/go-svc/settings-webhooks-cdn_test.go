package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
	"github.com/stretchr/testify/require"
)

func requireSettingsFailure(t *testing.T, err error, status int, code string) *settingsError {
	t.Helper()
	var failure *settingsError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
	return failure
}

func TestRequireSettingsCapability(t *testing.T) {
	ran := false
	handler := func(*http.Request, organizationActor) (any, int, error) {
		ran = true
		return nil, http.StatusNoContent, nil
	}
	_, _, err := requireSettingsCapability(webhookWriteCapability, handler)(nil, organizationActor{Role: "translator"})
	_ = requireSettingsFailure(t, err, http.StatusForbidden, "forbidden")
	require.False(t, ran)
	_, _, err = requireSettingsCapability(webhookWriteCapability, handler)(nil, organizationActor{Role: "admin"})
	require.NoError(t, err)
	require.True(t, ran)
}

func TestMapWebhookError(t *testing.T) {
	tests := []struct {
		err    error
		status int
		code   string
	}{
		{webhookendpoint.ErrNotFound, http.StatusNotFound, "webhook_endpoint_not_found"},
		{webhookendpoint.ErrLimitReached, http.StatusConflict, "webhook_endpoint_limit_reached"},
		{webhookendpoint.ErrURLInvalid, http.StatusBadRequest, "webhook_url_invalid"},
		{webhookendpoint.ErrProjectNotFound, http.StatusBadRequest, "webhook_project_not_found"},
		{webhookendpoint.ErrDeliveryNotFound, http.StatusNotFound, "webhook_delivery_not_found"},
		{webhookendpoint.ErrDeliveryPending, http.StatusConflict, "webhook_delivery_pending"},
		{webhookendpoint.ErrDeliveryNotRedelivered, http.StatusConflict, "webhook_delivery_not_redeliverable"},
		{webhookendpoint.ErrEndpointDisabled, http.StatusConflict, "webhook_endpoint_disabled"},
		{webhookendpoint.ErrSecretEncryptionFailed, http.StatusInternalServerError, "webhook_secret_encryption_failed"},
	}
	for _, tt := range tests {
		t.Run(tt.code, func(t *testing.T) {
			_ = requireSettingsFailure(t, mapWebhookError(tt.err), tt.status, tt.code)
		})
	}
	other := errors.New("db down")
	require.Equal(t, other, mapWebhookError(other))
}

func TestParseCreateWebhookEndpoint(t *testing.T) {
	text := func(value string) *string { return &value }
	input, err := parseCreateWebhookEndpoint(createWebhookEndpointBody{
		URL: text(" https://hooks.example.com/in "), Description: text("  "), EventTypes: &[]string{"job.created", "job.created"}, ProjectID: text(" proj_1 "),
	})
	require.NoError(t, err)
	require.Equal(t, "https://hooks.example.com/in", input.URL)
	require.Nil(t, input.Description)
	require.Equal(t, []string{"job.created"}, input.EventTypes)
	require.Equal(t, "proj_1", *input.ProjectID)

	input, err = parseCreateWebhookEndpoint(createWebhookEndpointBody{URL: text("https://hooks.example.com/in")})
	require.NoError(t, err)
	require.Equal(t, []string{}, input.EventTypes, "no event types means every event")

	valid := text("https://hooks.example.com/in")
	for label, body := range map[string]createWebhookEndpointBody{
		"no url":           {},
		"blank url":        {URL: text(" ")},
		"long url":         {URL: text("https://hooks.example.com/" + strings.Repeat("a", webhookendpoint.MaxURLLength))},
		"long description": {URL: valid, Description: text(strings.Repeat("a", webhookendpoint.MaxDescriptionLength+1))},
		"unknown event":    {URL: valid, EventTypes: &[]string{"job.exploded"}},
		"blank project":    {URL: valid, ProjectID: text(" ")},
	} {
		t.Run(label, func(t *testing.T) {
			_, err := parseCreateWebhookEndpoint(body)
			_ = requireSettingsFailure(t, err, http.StatusBadRequest, webhookInvalidPayloadCode)
		})
	}
	_, err = parseCreateWebhookEndpoint(createWebhookEndpointBody{URL: text("http://hooks.example.com/in")})
	_ = requireSettingsFailure(t, err, http.StatusBadRequest, "webhook_url_invalid")
}

func TestParseUpdateWebhookEndpoint(t *testing.T) {
	parse := func(raw string) (webhookendpoint.Patch, []string, error) {
		var body updateWebhookEndpointBody
		require.NoError(t, json.Unmarshal([]byte(raw), &body))
		return parseUpdateWebhookEndpoint(body)
	}
	patch, changed, err := parse(`{"url":"https://hooks.example.com/in","projectId":null,"enabled":false,"description":"CI","eventTypes":[]}`)
	require.NoError(t, err)
	require.Equal(t, []string{"description", "enabled", "eventTypes", "projectId", "url"}, changed)
	require.True(t, patch.ProjectID.Set)
	require.Nil(t, patch.ProjectID.Value)
	require.False(t, *patch.Enabled)

	for _, raw := range []string{
		`{}`, `{"url":null}`, `{"url":""}`, `{"eventTypes":null}`, `{"eventTypes":["nope"]}`, `{"enabled":null}`, `{"projectId":""}`,
	} {
		_, _, err := parse(raw)
		_ = requireSettingsFailure(t, err, http.StatusBadRequest, webhookInvalidPayloadCode)
	}
}

func TestParseWebhookRotateBody(t *testing.T) {
	parse := func(raw string) (time.Duration, error) {
		return parseWebhookRotateBody(httptest.NewRequest(http.MethodPost, "/", strings.NewReader(raw)))
	}
	for raw, want := range map[string]time.Duration{
		"":                              webhookendpoint.DefaultSecretGracePeriod,
		"{}":                            webhookendpoint.DefaultSecretGracePeriod,
		`{"gracePeriodSeconds":0}`:      0,
		`{"gracePeriodSeconds":604800}`: webhookendpoint.MaxSecretGracePeriod,
	} {
		got, err := parse(raw)
		require.NoError(t, err)
		require.Equalf(t, want, got, "body %q", raw)
	}
	for _, raw := range []string{"{", `{"gracePeriodSeconds":-1}`, `{"gracePeriodSeconds":604801}`, `{"gracePeriodSeconds":1.5}`} {
		_, err := parse(raw)
		_ = requireSettingsFailure(t, err, http.StatusBadRequest, "invalid_webhook_rotation_payload")
	}
}

func TestWebhookHandlersRejectBadInputBeforeTheDatabase(t *testing.T) {
	api := &settingsAPI{}
	request := func(endpointID, deliveryID, target string) *http.Request {
		r := httptest.NewRequest(http.MethodPost, target, strings.NewReader("{}"))
		r.SetPathValue("endpointId", endpointID)
		r.SetPathValue("deliveryId", deliveryID)
		return r
	}
	for label, fn := range map[string]settingsHandler{
		"update": api.updateWebhookEndpoint, "delete": api.deleteWebhookEndpoint, "rotate": api.rotateWebhookSecret,
		"deliveries": api.listWebhookDeliveries, "redeliver": api.redeliverWebhookDelivery,
	} {
		t.Run(label, func(t *testing.T) {
			_, _, err := fn(request("nope", "nope", "/"), organizationActor{})
			_ = requireSettingsFailure(t, err, http.StatusNotFound, "webhook_endpoint_not_found")
		})
	}
	_, _, err := api.redeliverWebhookDelivery(request(uuid.NewString(), "nope", "/"), organizationActor{})
	_ = requireSettingsFailure(t, err, http.StatusNotFound, "webhook_delivery_not_found")
	_, _, err = api.listWebhookDeliveries(request(uuid.NewString(), "", "/?limit=0"), organizationActor{})
	_ = requireSettingsFailure(t, err, http.StatusBadRequest, "invalid_query")
}

func TestCDNDestinationWorkflow(t *testing.T) {
	actor := organizationActor{OrganizationID: "org", UserID: "user"}
	request := func(id, body string) *http.Request {
		r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		r.SetPathValue("destinationId", id)
		return r
	}
	id := uuid.NewString()

	var action string
	var sent map[string]any
	api := &settingsAPI{cdnWorkflow: func(_ context.Context, name string, payload map[string]any) (any, int, error) {
		action, sent = name, payload
		return map[string]any{"destination": "ok"}, http.StatusCreated, nil
	}}
	_, status, err := api.createCDNDestination(request("", `{"name":"EU"}`), actor)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, status)
	require.Equal(t, "create_cdn_destination", action)
	require.Equal(t, "org", sent["organizationId"])
	require.Equal(t, "user", sent["userId"])

	_, _, err = api.updateCDNDestination(request(id, `{"name":"EU"}`), actor)
	require.NoError(t, err)
	require.Equal(t, "update_cdn_destination", action)
	require.Equal(t, id, sent["destinationId"])

	_, _, err = api.testCDNDestination(request(id, ""), actor)
	require.NoError(t, err)
	require.Equal(t, "test_cdn_destination", action)
	require.Equal(t, id, sent["destinationId"])

	_, _, err = api.createCDNDestination(request("", `{`), actor)
	_ = requireSettingsFailure(t, err, http.StatusBadRequest, "invalid_cdn_destination_payload")
	_, _, err = api.updateCDNDestination(request(id, `{} {}`), actor)
	_ = requireSettingsFailure(t, err, http.StatusBadRequest, "invalid_cdn_destination_payload")
	for _, fn := range []settingsHandler{api.updateCDNDestination, api.testCDNDestination, api.deleteCDNDestination} {
		_, _, err = fn(request("nope", `{}`), actor)
		_ = requireSettingsFailure(t, err, http.StatusNotFound, "destination_not_found")
	}

	details := map[string]any{"issues": []any{"x"}}
	api.cdnWorkflow = func(context.Context, string, map[string]any) (any, int, error) {
		return nil, 0, projectFailureDetails(http.StatusUnprocessableEntity, "destination_invalid", "Bucket check failed", details)
	}
	_, _, err = api.createCDNDestination(request("", `{}`), actor)
	failure := requireSettingsFailure(t, err, http.StatusUnprocessableEntity, "destination_invalid")
	require.Equal(t, any(details), failure.details)
}
