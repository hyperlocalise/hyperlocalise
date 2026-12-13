package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

type fakeWebhookStore struct {
	webhookErr        error
	webhookEndpoints  []webhookEndpoint
	webhookDeliveries []webhookDelivery
	webhookCreate     webhookCreate
	webhookPatch      webhookPatch
	webhookID         string
	webhookLimit      int
	webhookOffset     int
	rotatedID         string
	rotatedGrace      time.Duration
	webhookDeletedID  string
	redeliveredID     string
}

func (s *fakeWebhookStore) listWebhookEndpoints(context.Context, principal) ([]webhookEndpoint, error) {
	return s.webhookEndpoints, s.webhookErr
}

func (s *fakeWebhookStore) createWebhookEndpoint(_ context.Context, _ principal, input webhookCreate) (createdWebhookEndpoint, error) {
	s.webhookCreate = input
	endpoint := webhookEndpoint{ID: "11111111-1111-1111-1111-111111111111", URL: input.URL, EventTypes: input.EventTypes, Enabled: true}
	if input.Description != nil {
		endpoint.Description = input.Description
	}
	endpoint.ProjectID = input.ProjectID
	if endpoint.EventTypes == nil {
		endpoint.EventTypes = []string{}
	}
	return createdWebhookEndpoint{Endpoint: endpoint, Secret: "whsec_created"}, s.webhookErr
}

func (s *fakeWebhookStore) updateWebhookEndpoint(_ context.Context, _ principal, id string, patch webhookPatch) (webhookEndpoint, error) {
	s.webhookID, s.webhookPatch = id, patch
	return webhookEndpoint{ID: id, URL: "https://hooks.example.com/in", EventTypes: []string{}, Enabled: true}, s.webhookErr
}

func (s *fakeWebhookStore) deleteWebhookEndpoint(_ context.Context, _ principal, id string) error {
	s.webhookDeletedID = id
	return s.webhookErr
}

func (s *fakeWebhookStore) rotateWebhookEndpointSecret(_ context.Context, _ principal, id string, grace time.Duration) (rotatedWebhookSecret, error) {
	s.rotatedID, s.rotatedGrace = id, grace
	return rotatedWebhookSecret{Secret: "whsec_rotated"}, s.webhookErr
}

func (s *fakeWebhookStore) redeliverWebhookDelivery(_ context.Context, _ principal, endpointID, deliveryID string) (webhookDelivery, error) {
	s.webhookID, s.redeliveredID = endpointID, deliveryID
	return webhookDelivery{ID: deliveryID, EventType: "file.translated", Status: "pending"}, s.webhookErr
}

func (s *fakeWebhookStore) listWebhookDeliveries(_ context.Context, _ principal, id string, limit, offset int) ([]webhookDelivery, int, error) {
	s.webhookID, s.webhookLimit, s.webhookOffset = id, limit, offset
	return s.webhookDeliveries, len(s.webhookDeliveries) + offset, s.webhookErr
}

var (
	webhookReadScopes  = authz.EffectivePermissions([]string{"jobs:read"}, "admin")
	webhookWriteScopes = authz.EffectivePermissions([]string{"jobs:read", "jobs:write"}, "localization_manager")
	webhookEndpointID  = "6f1c2a4e-0b8e-4c1e-9d0f-2b6a8c1d3e5f"
)

func TestWebhookRoutes(t *testing.T) {
	t.Run("lists endpoints", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.webhookEndpoints = []webhookEndpoint{{ID: webhookEndpointID, URL: "https://hooks.example.com/in", EventTypes: []string{"job.created"}, Enabled: true}}
		w := sendResource(t, resourcePrincipal(webhookReadScopes...), store, http.MethodGet, "/v1/webhook-endpoints", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"webhookEndpoints":[{"id":"`+webhookEndpointID+`"`)
		require.NotContains(t, w.Body.String(), "secret")
	})

	t.Run("list requires webhooks:read", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodGet, "/v1/webhook-endpoints", "")
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("creates an endpoint and returns the secret once", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":" https://hooks.example.com/in ","eventTypes":["job.status_changed","job.status_changed"],"description":" CI ","projectId":"proj_1"}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "https://hooks.example.com/in", store.webhookCreate.URL)
		require.Equal(t, []string{"job.status_changed"}, store.webhookCreate.EventTypes)
		require.Equal(t, "CI", *store.webhookCreate.Description)
		require.Equal(t, "proj_1", *store.webhookCreate.ProjectID)
		require.Contains(t, w.Body.String(), `"secret":"whsec_created"`)
		require.Contains(t, w.Body.String(), `"webhookEndpoint":{"id":`)
	})

	t.Run("create defaults event types to every change", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":"https://hooks.example.com/in"}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Empty(t, store.webhookCreate.EventTypes)
	})

	t.Run("create rejects unsafe urls and unknown types", func(t *testing.T) {
		for _, body := range []string{
			`{"url":"http://hooks.example.com/in"}`,
			`{"url":"https://127.0.0.1/hook"}`,
			`{"url":"https://hooks.example.com/in","eventTypes":["job.deleted"]}`,
			`{}`,
		} {
			w := sendResource(t, resourcePrincipal(webhookWriteScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/webhook-endpoints", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})

	t.Run("create requires webhooks:write and maps store errors", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(webhookReadScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":"https://hooks.example.com/in"}`)
		require.Equal(t, http.StatusForbidden, w.Code)

		store := &fakeResourceStore{}
		store.webhookErr = errWebhookEndpointLimitReached
		w = sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":"https://hooks.example.com/in"}`)
		require.Equal(t, http.StatusConflict, w.Code)
		require.Contains(t, w.Body.String(), "webhook_endpoint_limit_reached")

		store.webhookErr = errWebhookSecretEncryptionFailed
		w = sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":"https://hooks.example.com/in"}`)
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), "webhook_secret_encryption_failed")
	})

	t.Run("patches fields", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPatch, "/v1/webhook-endpoints/"+webhookEndpointID,
			`{"enabled":false,"description":null,"projectId":null}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, webhookEndpointID, store.webhookID)
		require.True(t, store.webhookPatch.Description.Set)
		require.Nil(t, store.webhookPatch.Description.Value)
		require.True(t, store.webhookPatch.ProjectID.Set)
		require.Nil(t, store.webhookPatch.ProjectID.Value)
		require.Equal(t, false, *store.webhookPatch.Enabled)
	})

	t.Run("patch rejects empty and invalid bodies", func(t *testing.T) {
		for _, body := range []string{`{}`, `{"url":"http://10.0.0.1/hook"}`, `{"eventTypes":["nope"]}`} {
			w := sendResource(t, resourcePrincipal(webhookWriteScopes...), &fakeResourceStore{}, http.MethodPatch, "/v1/webhook-endpoints/"+webhookEndpointID, body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})

	t.Run("deletes an endpoint", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodDelete, "/v1/webhook-endpoints/"+webhookEndpointID, "")
		require.Equal(t, http.StatusNoContent, w.Code)
		require.Equal(t, webhookEndpointID, store.webhookDeletedID)
	})

	t.Run("invalid endpoint ids are not found", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), &fakeResourceStore{}, http.MethodDelete, "/v1/webhook-endpoints/not-a-uuid", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "webhook_endpoint_not_found")
	})

	t.Run("rotates the secret with the default grace period", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints/"+webhookEndpointID+"/rotate-secret", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, webhookEndpointID, store.rotatedID)
		require.Equal(t, 24*time.Hour, store.rotatedGrace)
		require.JSONEq(t, `{"secret":"whsec_rotated","previousSecretExpiresAt":null}`, w.Body.String())
	})

	t.Run("rotates with the default grace period when the body is empty whatever the headers", func(t *testing.T) {
		for _, body := range []string{"", " \n\t"} {
			for _, chunked := range []bool{false, true} {
				store := &fakeResourceStore{}
				h := newHandler(authFunc(func(context.Context, string) (principal, error) {
					return resourcePrincipal(webhookWriteScopes...), nil
				}), store)
				r := httptest.NewRequest(http.MethodPost, "/v1/webhook-endpoints/"+webhookEndpointID+"/rotate-secret", strings.NewReader(body))
				r.Header.Set("X-Api-Key", "hl_test")
				r.Header.Set("Content-Type", "application/json")
				if chunked {
					r.ContentLength = -1
					r.Header.Del("Content-Type")
				}
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				require.Equal(t, http.StatusOK, w.Code, "body=%q chunked=%v: %s", body, chunked, w.Body.String())
				require.Equal(t, 24*time.Hour, store.rotatedGrace)
			}
		}
	})

	t.Run("rotates the secret with a chosen grace period", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints/"+webhookEndpointID+"/rotate-secret", `{"gracePeriodSeconds":0}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Zero(t, store.rotatedGrace)

		for _, body := range []string{`{"gracePeriodSeconds":-1}`, `{"gracePeriodSeconds":604801}`, `{"grace":1}`} {
			w = sendResource(t, resourcePrincipal(webhookWriteScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/webhook-endpoints/"+webhookEndpointID+"/rotate-secret", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})

	t.Run("redelivers a delivery", func(t *testing.T) {
		store := &fakeResourceStore{}
		deliveryID := "0b4c8f8e-7a7d-4d55-9a53-3c1f2b0c9e11"
		path := "/v1/webhook-endpoints/" + webhookEndpointID + "/deliveries/" + deliveryID + "/redeliver"
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, path, "")
		require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
		require.Equal(t, webhookEndpointID, store.webhookID)
		require.Equal(t, deliveryID, store.redeliveredID)
		require.Contains(t, w.Body.String(), `"webhookDelivery":{"id":"`+deliveryID+`"`)

		w = sendResource(t, resourcePrincipal(webhookReadScopes...), store, http.MethodPost, path, "")
		require.Equal(t, http.StatusForbidden, w.Code)

		w = sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints/"+webhookEndpointID+"/deliveries/nope/redeliver", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "webhook_delivery_not_found")

		for err, code := range map[error]string{
			errWebhookDeliveryPending:        "webhook_delivery_pending",
			errWebhookDeliveryNotRedelivered: "webhook_delivery_not_redeliverable",
			errWebhookEndpointDisabled:       "webhook_endpoint_disabled",
		} {
			store.webhookErr = err
			w = sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, path, "")
			require.Equal(t, http.StatusConflict, w.Code, code)
			require.Contains(t, w.Body.String(), code)
		}
	})

	t.Run("accepts content event types", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodPost, "/v1/webhook-endpoints",
			`{"url":"https://hooks.example.com/in","eventTypes":["file.translated","string.added"]}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, []string{"file.translated", "string.added"}, store.webhookCreate.EventTypes)
	})

	t.Run("lists deliveries", func(t *testing.T) {
		store := &fakeResourceStore{}
		created := time.Date(2026, 11, 9, 8, 15, 30, 0, time.UTC)
		store.webhookDeliveries = []webhookDelivery{{ID: "del-1", EventType: "job.created", Status: "succeeded", CreatedAt: created}}
		w := sendResource(t, resourcePrincipal(webhookReadScopes...), store, http.MethodGet, "/v1/webhook-endpoints/"+webhookEndpointID+"/deliveries?limit=10&offset=20", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, webhookEndpointID, store.webhookID)
		require.Equal(t, 10, store.webhookLimit)
		require.Equal(t, 20, store.webhookOffset)
		require.Contains(t, w.Body.String(), `"webhookDeliveries":[{"id":"del-1"`)
		require.Contains(t, w.Body.String(), `"pagination":{"offset":20,"limit":10,"total":21}`)
	})

	t.Run("pages endpoints", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.webhookEndpoints = []webhookEndpoint{{ID: "a"}, {ID: "b"}, {ID: "c"}}
		w := sendResource(t, resourcePrincipal(webhookReadScopes...), store, http.MethodGet, "/v1/webhook-endpoints?limit=1&offset=1", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"webhookEndpoints":[{"id":"b"`)
		require.Contains(t, w.Body.String(), `"pagination":{"offset":1,"limit":1,"total":3}`)

		w = sendResource(t, resourcePrincipal(webhookReadScopes...), store, http.MethodGet, "/v1/webhook-endpoints?offset=9", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"webhookEndpoints":[]`)
	})

	t.Run("maps missing endpoints", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.webhookErr = errWebhookEndpointNotFound
		w := sendResource(t, resourcePrincipal(webhookWriteScopes...), store, http.MethodDelete, "/v1/webhook-endpoints/"+webhookEndpointID, "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "webhook_endpoint_not_found")
	})
}
