package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type pipesSettingsKind string

const (
	pipesSettingsBraze      pipesSettingsKind = "braze"
	pipesSettingsCustomerIo pipesSettingsKind = "customer-io"
	pipesSettingsIterable   pipesSettingsKind = "iterable"
	pipesSettingsLoops      pipesSettingsKind = "loops"
)

func pipesSettingsKindFor(provider string) (pipesSettingsKind, bool) {
	switch provider {
	case "braze":
		return pipesSettingsBraze, true
	case "customer-io":
		return pipesSettingsCustomerIo, true
	case "iterable":
		return pipesSettingsIterable, true
	case "loops":
		return pipesSettingsLoops, true
	default:
		return "", false
	}
}

// pipesSettingsSpec is the one value a provider needs besides its API key, if any.
type pipesSettingsSpec struct {
	provider marketingProvider
	kind     pipesSettingsKind
	// field is the value's name in JSON, and table and column where it is saved. Loops has none.
	field, table, column string
	allowed              map[string]string
	invalidCode          string
	invalidMessage       string
	keyRequiredMessage   string
	ping                 func(api *pipesAPI, ctx context.Context, apiKey, value string) error
}

var pipesSettingsSpecs = map[pipesSettingsKind]pipesSettingsSpec{
	pipesSettingsBraze: {
		provider: brazeProvider, kind: pipesSettingsBraze,
		field: "restEndpoint", table: "braze_connection_settings", column: "rest_endpoint",
		allowed:            brazeRestBaseURLs,
		invalidCode:        "invalid_braze_endpoint",
		invalidMessage:     "Choose a Braze REST cluster from the allowlisted instances.",
		keyRequiredMessage: "Paste a Braze REST API key to connect.",
		ping:               (*pipesAPI).pingBraze,
	},
	pipesSettingsCustomerIo: {
		provider: customerIoProvider, kind: pipesSettingsCustomerIo,
		field: "region", table: "customer_io_connection_settings", column: "region",
		allowed:            customerIoBaseURLs,
		invalidCode:        "invalid_customer_io_region",
		invalidMessage:     "Choose a Customer.io region (US or EU).",
		keyRequiredMessage: "Paste a Customer.io App API key to connect.",
		ping:               (*pipesAPI).pingCustomerIo,
	},
	pipesSettingsIterable: {
		provider: iterableProvider, kind: pipesSettingsIterable,
		field: "region", table: "iterable_connection_settings", column: "region",
		allowed:            iterableBaseURLs,
		invalidCode:        "invalid_iterable_region",
		invalidMessage:     "Choose an Iterable data center (US or EU).",
		keyRequiredMessage: "Paste an Iterable server-side API key to connect.",
		ping:               (*pipesAPI).pingIterable,
	},
	pipesSettingsLoops: {
		provider: loopsProvider, kind: pipesSettingsLoops,
		keyRequiredMessage: "Paste a Loops API key to connect.",
		ping: func(api *pipesAPI, ctx context.Context, apiKey, _ string) error {
			return api.pingLoops(ctx, apiKey)
		},
	},
}

func pipesSettingsSpecFor(provider string) (pipesSettingsSpec, error) {
	kind, ok := pipesSettingsKindFor(provider)
	if !ok {
		return pipesSettingsSpec{}, pipesFailure(http.StatusNotFound, "unknown_pipes_settings", "This provider has no extra settings")
	}
	return pipesSettingsSpecs[kind], nil
}

// response is what both GET and PUT answer for a connected provider. value is empty when the
// member has a key but has not chosen an endpoint or region yet.
func (s pipesSettingsSpec) response(status pipesStatus, value string) map[string]any {
	var settings map[string]any
	switch {
	case s.field == "":
		settings = map[string]any{"connected": true, "apiKeyLast4": status.APIKeyLast4}
	case value != "":
		settings = map[string]any{s.field: value, "apiKeyLast4": status.APIKeyLast4}
	}
	return map[string]any{"settings": settings, "pipe": status}
}

func (api *pipesAPI) getSettings(r *http.Request, actor pipesActor) (any, int, error) {
	spec, err := pipesSettingsSpecFor(r.PathValue("provider"))
	if err != nil {
		return nil, 0, err
	}
	status, err := api.connectionStatus(r.Context(), actor, spec.provider.slug)
	if err != nil {
		return nil, 0, spec.provider.connectionFailure(err)
	}
	if !status.Connected {
		if err := api.clearProviderSettings(r.Context(), actor, spec.provider.slug); err != nil {
			return nil, 0, err
		}
		return map[string]any{"settings": nil, "pipe": status}, http.StatusOK, nil
	}
	value, err := api.savedMarketingSetting(r.Context(), actor, spec.kind)
	if err != nil {
		return nil, 0, err
	}
	return spec.response(status, value), http.StatusOK, nil
}

type pipesSettingsBody struct {
	Secret       string `json:"secret"`
	RestEndpoint string `json:"restEndpoint"`
	Region       string `json:"region"`
}

func (b pipesSettingsBody) value(field string) string {
	switch field {
	case "restEndpoint":
		return strings.TrimSpace(b.RestEndpoint)
	case "region":
		return strings.TrimSpace(b.Region)
	default:
		return ""
	}
}

// putSettings saves nothing until the provider has accepted the key for the chosen endpoint or
// region. Without a new key it checks the saved one.
func (api *pipesAPI) putSettings(r *http.Request, actor pipesActor) (any, int, error) {
	spec, err := pipesSettingsSpecFor(r.PathValue("provider"))
	if err != nil {
		return nil, 0, err
	}
	var body pipesSettingsBody
	if err := readPipesJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	value := body.value(spec.field)
	status, rotated, err := api.connectWithKey(ctx, actor, spec, strings.TrimSpace(body.Secret), value)
	if err != nil {
		return nil, 0, err
	}
	if spec.field != "" {
		if _, err := api.pool.Exec(ctx, `
            insert into `+spec.table+` (organization_id, workos_user_id, `+spec.column+`)
            values ($1, $2, $3)
            on conflict (organization_id, workos_user_id)
            do update set `+spec.column+`=excluded.`+spec.column+`, updated_at=now()`,
			actor.organizationID, actor.workosUserID, value); err != nil {
			return nil, 0, err
		}
	}
	if strings.TrimSpace(body.Secret) != "" {
		eventType := "integration_connected"
		if rotated {
			eventType = "integration_credential_rotated"
		}
		api.publishIntegrationActivity(ctx, actor, eventType, spec.provider.slug)
	}
	return spec.response(status, value), http.StatusOK, nil
}

// connectWithKey checks the request with the provider and then saves a new key, if there is one.
// rotated reports that the member was already connected.
func (api *pipesAPI) connectWithKey(ctx context.Context, actor pipesActor, spec pipesSettingsSpec, secret, value string) (status pipesStatus, rotated bool, err error) {
	if spec.field != "" {
		if _, ok := spec.allowed[value]; !ok {
			return pipesStatus{}, false, pipesFailure(http.StatusBadRequest, spec.invalidCode, spec.invalidMessage)
		}
	}
	provider := spec.provider
	status, err = api.connectionStatus(ctx, actor, provider.slug)
	if err != nil {
		return pipesStatus{}, false, provider.connectionFailure(err)
	}
	rotated = status.Connected
	apiKey := secret
	if apiKey == "" {
		if !status.Connected {
			return pipesStatus{}, false, provider.failure(http.StatusBadRequest, "api_key_required", spec.keyRequiredMessage)
		}
		apiKey, err = api.apiKeyFor(ctx, actor.accountRef(), provider.slug)
		if err != nil {
			return pipesStatus{}, false, provider.connectionFailure(err)
		}
	}
	if err := spec.ping(api, ctx, apiKey, value); err != nil {
		return pipesStatus{}, false, err
	}
	if secret != "" {
		status, err = api.upsertAPIKey(ctx, actor, provider.slug, secret)
		if err != nil {
			return pipesStatus{}, false, provider.saveKeyFailure(err)
		}
	}
	return status, rotated, nil
}

// saveKeyFailure reads "not connected" as the provider being switched off for everyone: the key
// itself was accepted just before. Braze has always answered it as not connected.
func (p marketingProvider) saveKeyFailure(err error) error {
	var failure *pipesError
	if errors.As(err, &failure) && failure.code == "pipes_not_connected" && p.slug != brazeProvider.slug {
		return p.failure(http.StatusServiceUnavailable, "pipes_provider_missing", p.name+" isn't available yet. Contact support to turn it on.")
	}
	return p.connectionFailure(err)
}

// savedMarketingSetting is the member's saved endpoint or region, or "" when there is none or it is
// no longer one we allow.
func (api *pipesAPI) savedMarketingSetting(ctx context.Context, actor pipesActor, kind pipesSettingsKind) (string, error) {
	spec := pipesSettingsSpecs[kind]
	if spec.field == "" {
		return "", nil
	}
	var value string
	err := api.pool.QueryRow(ctx, `select `+spec.column+` from `+spec.table+` where organization_id=$1 and workos_user_id=$2`,
		actor.organizationID, actor.workosUserID).Scan(&value)
	if isNoRows(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if _, ok := spec.allowed[value]; !ok {
		return "", nil
	}
	return value, nil
}

func (api *pipesAPI) clearProviderSettings(ctx context.Context, actor pipesActor, provider string) error {
	queries := map[string]string{
		"braze":       `delete from braze_connection_settings where organization_id=$1 and workos_user_id=$2`,
		"customer-io": `delete from customer_io_connection_settings where organization_id=$1 and workos_user_id=$2`,
		"iterable":    `delete from iterable_connection_settings where organization_id=$1 and workos_user_id=$2`,
	}
	query, ok := queries[provider]
	if !ok {
		return nil
	}
	_, err := api.pool.Exec(ctx, query, actor.organizationID, actor.workosUserID)
	if err != nil && !isNoRows(err) && err != pgx.ErrNoRows {
		return err
	}
	return nil
}

func formatPipesTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}
