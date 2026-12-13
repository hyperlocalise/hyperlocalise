package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestWebhookStoreDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	created, err := f.store.createWebhookEndpoint(ctx, f.actor, webhookCreate{
		URL:         "https://hooks.example.com/in",
		EventTypes:  []string{"job.status_changed"},
		Description: ptr("CI"),
		ProjectID:   &f.project,
	})
	require.NoError(t, err)
	require.Regexp(t, `^whsec_`, created.Secret)
	require.Equal(t, "https://hooks.example.com/in", created.Endpoint.URL)
	require.Equal(t, []string{"job.status_changed"}, created.Endpoint.EventTypes)
	require.Equal(t, f.project, *created.Endpoint.ProjectID)
	require.True(t, created.Endpoint.Enabled)

	var stored json.RawMessage
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT secret FROM webhook_endpoints WHERE id = $1`, created.Endpoint.ID).Scan(&stored))
	require.NotContains(t, string(stored), created.Secret)

	listed, err := f.store.listWebhookEndpoints(ctx, f.actor)
	require.NoError(t, err)
	require.Len(t, listed, 1)
	require.Equal(t, created.Endpoint.ID, listed[0].ID)

	missing := "proj_missing"
	_, err = f.store.createWebhookEndpoint(ctx, f.actor, webhookCreate{URL: "https://hooks.example.com/other", ProjectID: &missing})
	require.ErrorIs(t, err, errWebhookProjectNotFound)

	disabled := false
	updated, err := f.store.updateWebhookEndpoint(ctx, f.actor, created.Endpoint.ID, webhookPatch{
		Enabled:     &disabled,
		Description: optionalString{Set: true},
		ProjectID:   optionalString{Set: true},
	})
	require.NoError(t, err)
	require.False(t, updated.Enabled)
	require.Equal(t, "disabled_by_user", *updated.DisabledReason)
	require.Nil(t, updated.Description)
	require.Nil(t, updated.ProjectID)

	enabled := true
	updated, err = f.store.updateWebhookEndpoint(ctx, f.actor, created.Endpoint.ID, webhookPatch{Enabled: &enabled})
	require.NoError(t, err)
	require.True(t, updated.Enabled)
	require.Nil(t, updated.DisabledReason)
	require.Zero(t, updated.ConsecutiveFailures)

	rotated, err := f.store.rotateWebhookEndpointSecret(ctx, f.actor, created.Endpoint.ID, time.Hour)
	require.NoError(t, err)
	require.Regexp(t, `^whsec_`, rotated.Secret)
	require.NotEqual(t, created.Secret, rotated.Secret)
	require.NotNil(t, rotated.PreviousSecretExpiresAt)
	require.WithinDuration(t, time.Now().Add(time.Hour), *rotated.PreviousSecretExpiresAt, time.Minute)
	listed, err = f.store.listWebhookEndpoints(ctx, f.actor)
	require.NoError(t, err)
	require.NotNil(t, listed[0].PreviousSecretExpiresAt)

	rotated, err = f.store.rotateWebhookEndpointSecret(ctx, f.actor, created.Endpoint.ID, 0)
	require.NoError(t, err)
	require.Nil(t, rotated.PreviousSecretExpiresAt)
	listed, err = f.store.listWebhookEndpoints(ctx, f.actor)
	require.NoError(t, err)
	require.Nil(t, listed[0].PreviousSecretExpiresAt)

	outsider := principal{UserID: uuid.NewString(), OrganizationID: uuid.NewString()}
	_, _, err = f.store.listWebhookDeliveries(ctx, outsider, created.Endpoint.ID, 10, 0)
	require.ErrorIs(t, err, errWebhookEndpointNotFound)

	deliveries, total, err := f.store.listWebhookDeliveries(ctx, f.actor, created.Endpoint.ID, 10, 0)
	require.NoError(t, err)
	require.Empty(t, deliveries)
	require.Zero(t, total)

	// Redelivery: a failed delivery goes back to pending with a fresh schedule; a pending one,
	// a test event and a missing one cannot.
	var failedID, testID string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO webhook_deliveries
		(organization_id, endpoint_id, event_id, event_type, payload, status, attempt_count, completed_at)
		VALUES ($1, $2, gen_random_uuid(), 'file.translated', '{}'::jsonb, 'failed', 8, now())
		RETURNING id`, f.actor.OrganizationID, created.Endpoint.ID).Scan(&failedID))
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO webhook_deliveries
		(organization_id, endpoint_id, event_id, event_type, payload, status)
		VALUES ($1, $2, NULL, 'webhook.test', '{}'::jsonb, 'failed')
		RETURNING id`, f.actor.OrganizationID, created.Endpoint.ID).Scan(&testID))
	redelivered, err := f.store.redeliverWebhookDelivery(ctx, f.actor, created.Endpoint.ID, failedID)
	require.NoError(t, err)
	require.Equal(t, "pending", redelivered.Status)
	require.Zero(t, redelivered.AttemptCount)
	require.NotNil(t, redelivered.NextAttemptAt)
	_, err = f.store.redeliverWebhookDelivery(ctx, f.actor, created.Endpoint.ID, failedID)
	require.ErrorIs(t, err, errWebhookDeliveryPending)
	_, err = f.store.redeliverWebhookDelivery(ctx, f.actor, created.Endpoint.ID, testID)
	require.ErrorIs(t, err, errWebhookDeliveryNotRedelivered)
	_, err = f.store.redeliverWebhookDelivery(ctx, f.actor, created.Endpoint.ID, uuid.NewString())
	require.ErrorIs(t, err, errWebhookDeliveryNotFound)
	_, err = f.store.redeliverWebhookDelivery(ctx, outsider, created.Endpoint.ID, failedID)
	require.ErrorIs(t, err, errWebhookEndpointNotFound)

	require.NoError(t, f.store.deleteWebhookEndpoint(ctx, f.actor, created.Endpoint.ID))
	require.ErrorIs(t, f.store.deleteWebhookEndpoint(ctx, f.actor, created.Endpoint.ID), errWebhookEndpointNotFound)
}

func TestWebhookStoreCreateWithoutMinter(t *testing.T) {
	f := newDBFixture(t)
	f.store.webhookSecrets = nil
	_, err := f.store.createWebhookEndpoint(t.Context(), f.actor, webhookCreate{URL: "https://hooks.example.com/in"})
	require.ErrorIs(t, err, errWebhookSecretEncryptionFailed)
}

func TestWebhookStoreLimit(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	for i := 0; i < maxWebhookEndpointsPerOrganization; i++ {
		_, err := f.store.createWebhookEndpoint(ctx, f.actor, webhookCreate{URL: "https://hooks.example.com/in"})
		require.NoError(t, err)
	}
	_, err := f.store.createWebhookEndpoint(ctx, f.actor, webhookCreate{URL: "https://hooks.example.com/in"})
	require.ErrorIs(t, err, errWebhookEndpointLimitReached)
}

func TestNormalizeWebhookEventTypes(t *testing.T) {
	t.Parallel()
	got, ok := normalizeWebhookEventTypes([]string{"job.created", "job.created", "job.status_changed"})
	require.True(t, ok)
	require.Equal(t, []string{"job.created", "job.status_changed"}, got)
	_, ok = normalizeWebhookEventTypes([]string{"job.deleted"})
	require.False(t, ok)
	got, ok = normalizeWebhookEventTypes([]string{"translation.approved", "project.translated"})
	require.True(t, ok)
	require.Equal(t, []string{"translation.approved", "project.translated"}, got)
}
