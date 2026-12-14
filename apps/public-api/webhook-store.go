package main

import (
	"context"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
)

// The webhook endpoint store lives in internal/webhookendpoint, shared with go-svc.

const maxWebhookEndpointsPerOrganization = webhookendpoint.MaxPerOrganization

var (
	errWebhookEndpointNotFound       = webhookendpoint.ErrNotFound
	errWebhookEndpointLimitReached   = webhookendpoint.ErrLimitReached
	errWebhookURLInvalid             = webhookendpoint.ErrURLInvalid
	errWebhookProjectNotFound        = webhookendpoint.ErrProjectNotFound
	errWebhookSecretEncryptionFailed = webhookendpoint.ErrSecretEncryptionFailed
	errWebhookDeliveryNotFound       = webhookendpoint.ErrDeliveryNotFound
	errWebhookDeliveryPending        = webhookendpoint.ErrDeliveryPending
	errWebhookDeliveryNotRedelivered = webhookendpoint.ErrDeliveryNotRedelivered
	errWebhookEndpointDisabled       = webhookendpoint.ErrEndpointDisabled
)

type (
	webhookEndpoint        = webhookendpoint.Endpoint
	webhookDelivery        = webhookendpoint.Delivery
	webhookCreate          = webhookendpoint.Create
	createdWebhookEndpoint = webhookendpoint.Created
	rotatedWebhookSecret   = webhookendpoint.Rotated
)

type webhookPatch struct {
	URL         *string
	Description optionalString
	EventTypes  *[]string
	ProjectID   optionalString
	Enabled     *bool
}

func (s *postgresStore) webhookStore() webhookendpoint.Store {
	store := webhookendpoint.Store{DB: s.pool}
	if s.webhookSecrets != nil {
		store.Minter = s.webhookSecrets
	}
	return store
}

func (s *postgresStore) listWebhookEndpoints(ctx context.Context, actor principal) ([]webhookEndpoint, error) {
	return s.webhookStore().List(ctx, actor.OrganizationID)
}

func (s *postgresStore) createWebhookEndpoint(ctx context.Context, actor principal, input webhookCreate) (createdWebhookEndpoint, error) {
	return s.webhookStore().Create(ctx, actor.OrganizationID, actor.UserID, input)
}

func (s *postgresStore) updateWebhookEndpoint(ctx context.Context, actor principal, endpointID string, patch webhookPatch) (webhookEndpoint, error) {
	return s.webhookStore().Update(ctx, actor.OrganizationID, endpointID, webhookendpoint.Patch{
		URL:         patch.URL,
		Description: webhookendpoint.Optional{Set: patch.Description.Set, Value: patch.Description.Value},
		EventTypes:  patch.EventTypes,
		ProjectID:   webhookendpoint.Optional{Set: patch.ProjectID.Set, Value: patch.ProjectID.Value},
		Enabled:     patch.Enabled,
	})
}

func (s *postgresStore) deleteWebhookEndpoint(ctx context.Context, actor principal, endpointID string) error {
	return s.webhookStore().Delete(ctx, actor.OrganizationID, endpointID)
}

func (s *postgresStore) rotateWebhookEndpointSecret(ctx context.Context, actor principal, endpointID string, grace time.Duration) (rotatedWebhookSecret, error) {
	return s.webhookStore().RotateSecret(ctx, actor.OrganizationID, endpointID, grace)
}

func (s *postgresStore) redeliverWebhookDelivery(ctx context.Context, actor principal, endpointID, deliveryID string) (webhookDelivery, error) {
	return s.webhookStore().Redeliver(ctx, actor.OrganizationID, endpointID, deliveryID)
}

func (s *postgresStore) listWebhookDeliveries(ctx context.Context, actor principal, endpointID string, limit, offset int) ([]webhookDelivery, int, error) {
	return s.webhookStore().DeliveryPage(ctx, actor.OrganizationID, endpointID, limit, offset)
}

func parseWebhookEndpointID(raw string) (string, error) {
	return webhookendpoint.ParseEndpointID(raw)
}

func parseWebhookDeliveryID(raw string) (string, error) {
	return webhookendpoint.ParseDeliveryID(raw)
}

func normalizeWebhookEventTypes(values []string) ([]string, bool) {
	return webhookendpoint.NormalizeEventTypes(values)
}
