package main

import (
	"context"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/autumn"
	"github.com/jackc/pgx/v5"
)

const (
	integrationConnectedEvent           = "integration_connected"
	workspaceResourceIntegrationsID     = "integrations"
	localIntegrationFallbackLimit       = 2
	workspaceResourceLimitReachedCode   = "workspace_resource_limit_reached"
	workspaceResourceLimitCheckFailCode = "workspace_resource_limit_check_failed"
)

// countActiveIntegrationsSQL matches countActiveIntegrations in the web app's
// src/lib/billing/workspace-resource-limits.ts, which still checks the same limit for Contentful.
const countActiveIntegrationsSQL = `
            (select count(*)::int from organization_external_tms_provider_credentials where organization_id=$1)
                + (select count(*)::int from github_installations where organization_id=$1)
                + (select count(*)::int from contentful_connections where organization_id=$1 and enabled=true)
                + (select count(*)::int from webflow_connections where organization_id=$1 and enabled=true)
                + (select count(*)::int from connectors where organization_id=$1 and enabled=true)`

// withIntegrationLimit runs fn in a transaction once the workspace's plan allows one more enabled
// integration. The lock is the web app's, so a connection saved there at the same time waits.
func (api *pipesAPI) withIntegrationLimit(ctx context.Context, actor pipesActor, source string, fn func(tx pgx.Tx) error) error {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"workspace_resource_limit:"+actor.organizationID+":"+workspaceResourceIntegrationsID); err != nil {
		return err
	}
	var usage int
	if err := tx.QueryRow(ctx, "select "+countActiveIntegrationsSQL, actor.organizationID).Scan(&usage); err != nil {
		return err
	}
	if err := api.allowIntegration(ctx, tx, actor.organizationID, usage); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	api.trackIntegrationConnected(ctx, source)
	return nil
}

func (api *pipesAPI) allowIntegration(ctx context.Context, db dictionaryDB, organizationID string, usage int) error {
	requested := usage + 1
	allowed := requested <= localIntegrationFallbackLimit
	if api.autumn != nil && api.autumn.HasSecretKey() {
		required := float64(requested)
		request := autumn.CheckRequest{
			CustomerID:      organizationID,
			FeatureID:       workspaceResourceIntegrationsID,
			RequiredBalance: &required,
			WithPreview:     true,
		}
		result, err := api.autumn.Check(ctx, request)
		if autumn.IsNotFound(err) {
			// The workspace has not opened billing yet, so it is not registered there.
			var name string
			if err := db.QueryRow(ctx, `select name from organizations where id=$1`, organizationID).Scan(&name); err != nil {
				return err
			}
			if err = api.autumn.EnsureCustomer(ctx, organizationID, name); err == nil {
				result, err = api.autumn.Check(ctx, request)
			}
			if err != nil {
				return integrationLimitCheckFailed()
			}
		} else if err != nil {
			return integrationLimitCheckFailed()
		}
		allowed = result.Allowed
	}
	if !allowed {
		return &pipesError{
			status: http.StatusConflict, code: workspaceResourceLimitReachedCode,
			message: "Integration limit reached for your current plan.",
			details: map[string]any{
				"featureId":      workspaceResourceIntegrationsID,
				"currentUsage":   usage,
				"requestedUsage": requested,
			},
		}
	}
	return nil
}

func integrationLimitCheckFailed() error {
	return pipesFailure(http.StatusServiceUnavailable, workspaceResourceLimitCheckFailCode, "Unable to verify integration limits. Try again later.")
}

// trackIntegrationConnected counts a new integration in product analytics.
func (api *pipesAPI) trackIntegrationConnected(ctx context.Context, source string) {
	if api.analytics == nil {
		return
	}
	api.analytics.Track(ctx, integrationConnectedEvent, map[string]string{"status": "created", "source": source})
}
