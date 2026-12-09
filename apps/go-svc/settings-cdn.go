package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// CDN destinations port src/api/routes/cdn-destination: the S3 buckets an OTA distribution
// publishes finished translations to. List and delete run here; create and update go to the web
// app (src/lib/ota/go-svc-cdn-destination-actions.ts), which holds the credential key and checks
// the bucket with the new keys.
const (
	cdnReadCapability     = "projects:read"
	cdnWriteCapability    = "projects:write"
	cdnTargetKind         = "cdn_destination"
	cdnDestinationActions = "/api/internal/iris/cdn-destination-action"
)

func (api *settingsAPI) registerCDNDestinations(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/cdn-destinations"
	route("GET "+path, cdnReadCapability, api.listCDNDestinations)
	route("POST "+path, cdnWriteCapability, api.createCDNDestination)
	route("PATCH "+path+"/{destinationId}", cdnWriteCapability, api.updateCDNDestination)
	route("DELETE "+path+"/{destinationId}", cdnWriteCapability, api.deleteCDNDestination)
}

type cdnDestinationView struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	Bucket             string  `json:"bucket"`
	Region             string  `json:"region"`
	Endpoint           *string `json:"endpoint"`
	PublicBaseURL      string  `json:"publicBaseUrl"`
	UsePathStyle       bool    `json:"usePathStyle"`
	MaskedSecretSuffix string  `json:"maskedSecretSuffix"`
	ValidationStatus   string  `json:"validationStatus"`
	ValidationMessage  *string `json:"validationMessage"`
	LastValidatedAt    *string `json:"lastValidatedAt"`
	CreatedAt          string  `json:"createdAt"`
	UpdatedAt          string  `json:"updatedAt"`
}

func cdnDestinationNotFound() error {
	return settingsFailure(http.StatusNotFound, "destination_not_found", "CDN destination not found.")
}

func cdnDestinationPathID(r *http.Request) (string, error) {
	id, err := uuid.Parse(r.PathValue("destinationId"))
	if err != nil {
		return "", cdnDestinationNotFound()
	}
	return id.String(), nil
}

func (api *settingsAPI) listCDNDestinations(r *http.Request, actor organizationActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select id::text, name, bucket, region, endpoint,
		public_base_url, use_path_style, masked_secret_suffix, validation_status::text,
		validation_message, last_validated_at, created_at, updated_at
		from organization_cdn_destinations
		where organization_id = $1
		order by updated_at desc`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]cdnDestinationView, 0)
	for rows.Next() {
		var item cdnDestinationView
		var lastValidated *time.Time
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&item.ID, &item.Name, &item.Bucket, &item.Region, &item.Endpoint,
			&item.PublicBaseURL, &item.UsePathStyle, &item.MaskedSecretSuffix, &item.ValidationStatus,
			&item.ValidationMessage, &lastValidated, &createdAt, &updatedAt); err != nil {
			return nil, 0, err
		}
		if lastValidated != nil {
			formatted := formatTeamTime(*lastValidated)
			item.LastValidatedAt = &formatted
		}
		item.CreatedAt = formatTeamTime(createdAt)
		item.UpdatedAt = formatTeamTime(updatedAt)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"destinations": items}, http.StatusOK, nil
}

// deleteCDNDestination refuses a destination a distribution still publishes to.
func (api *settingsAPI) deleteCDNDestination(r *http.Request, actor organizationActor) (any, int, error) {
	destinationID, err := cdnDestinationPathID(r)
	if err != nil {
		return nil, 0, err
	}
	tx, err := api.pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var id string
	err = tx.QueryRow(r.Context(), `select id::text from organization_cdn_destinations
		where organization_id = $1 and id = $2 for update`, actor.organizationID, destinationID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, cdnDestinationNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	var inUse bool
	if err := tx.QueryRow(r.Context(), `select exists(select 1 from ota_distributions where destination_id = $1)`,
		id).Scan(&inUse); err != nil {
		return nil, 0, err
	}
	if inUse {
		return nil, 0, settingsFailure(http.StatusConflict, "destination_in_use",
			"Move or revoke distributions that use this destination first.")
	}
	if _, err := tx.Exec(r.Context(), `delete from organization_cdn_destinations where id = $1`, id); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	api.publishActivity(r.Context(), actor, "cdn_destination_deleted", cdnTargetKind, id,
		map[string]any{"resourceId": id})
	return nil, http.StatusNoContent, nil
}

// createCDNDestination and updateCDNDestination pass the body through: the web app validates it
// with the Hono route's schema, encrypts the keys, probes the bucket and logs the activity.
func (api *settingsAPI) createCDNDestination(r *http.Request, actor organizationActor) (any, int, error) {
	var body json.RawMessage
	if err := decodeSettingsBody(r, &body, "invalid_cdn_destination_payload"); err != nil {
		return nil, 0, err
	}
	return api.runCDNWorkflow(r.Context(), "create_cdn_destination", map[string]any{
		"organizationId": actor.organizationID,
		"userId":         actor.userID,
		"body":           body,
	})
}

func (api *settingsAPI) updateCDNDestination(r *http.Request, actor organizationActor) (any, int, error) {
	destinationID, err := cdnDestinationPathID(r)
	if err != nil {
		return nil, 0, err
	}
	var body json.RawMessage
	if err := decodeSettingsBody(r, &body, "invalid_cdn_destination_payload"); err != nil {
		return nil, 0, err
	}
	return api.runCDNWorkflow(r.Context(), "update_cdn_destination", map[string]any{
		"organizationId": actor.organizationID,
		"userId":         actor.userID,
		"destinationId":  destinationID,
		"body":           body,
	})
}

func (api *settingsAPI) runCDNWorkflow(ctx context.Context, action string, payload map[string]any) (any, int, error) {
	run := api.cdnWorkflow
	if run == nil {
		run = func(ctx context.Context, action string, payload map[string]any) (any, int, error) {
			return callWebWorkflow(ctx, cdnDestinationActions, action, payload)
		}
	}
	value, status, err := run(ctx, action, payload)
	var failure *projectError
	if errors.As(err, &failure) {
		settings := &settingsError{status: failure.status, code: failure.code, message: failure.message}
		if failure.details != nil {
			settings.details = failure.details
		}
		return nil, 0, settings
	}
	return value, status, err
}
