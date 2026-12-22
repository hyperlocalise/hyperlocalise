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
	route("POST "+path+"/{destinationId}/test", cdnWriteCapability, api.testCDNDestination)
	route("GET "+path+"/{destinationId}/usage", cdnWriteCapability, api.getCDNDestinationUsage)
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
	// ActiveDistributionCount distributions publish here now and block removal. Revoked ones do not:
	// removal detaches them and keeps their history.
	ActiveDistributionCount  int `json:"activeDistributionCount"`
	RevokedDistributionCount int `json:"revokedDistributionCount"`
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
	rows, err := api.pool.Query(r.Context(), `select c.id::text, c.name, c.bucket, c.region, c.endpoint,
		c.public_base_url, c.use_path_style, c.masked_secret_suffix, c.validation_status::text,
		c.validation_message, c.last_validated_at, c.created_at, c.updated_at,
		coalesce(used.active, 0), coalesce(used.revoked, 0)
		from organization_cdn_destinations c
		left join (
			select destination_id,
				count(*) filter (where revoked_at is null) as active,
				count(*) filter (where revoked_at is not null) as revoked
			from ota_distributions
			where organization_id = $1 and destination_id is not null
			group by destination_id
		) used on used.destination_id = c.id
		where c.organization_id = $1
		order by c.updated_at desc`, actor.OrganizationID)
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
			&item.ValidationMessage, &lastValidated, &createdAt, &updatedAt,
			&item.ActiveDistributionCount, &item.RevokedDistributionCount); err != nil {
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

type cdnDestinationUsageView struct {
	ID                  string  `json:"id"`
	Name                string  `json:"name"`
	ProjectID           string  `json:"projectId"`
	ProjectName         string  `json:"projectName"`
	RevokedAt           *string `json:"revokedAt"`
	LastReleaseSequence *int    `json:"lastReleaseSequence"`
	LastReleasedAt      *string `json:"lastReleasedAt"`
	PublicHash          string  `json:"publicHash"`
	// ExperimentNames are the draft and active experiments that deliver this distribution.
	ExperimentNames []string `json:"experimentNames"`
}

// getCDNDestinationUsage lists what the removal and edit dialogs warn about. The delete checks
// again under its own lock, so this list never decides anything.
func (api *settingsAPI) getCDNDestinationUsage(r *http.Request, actor organizationActor) (any, int, error) {
	destinationID, err := cdnDestinationPathID(r)
	if err != nil {
		return nil, 0, err
	}
	var leftovers int
	err = api.pool.QueryRow(r.Context(), `select (
			select count(distinct (l.distribution_id, l.public_hash)) from ota_retired_locations l
			where l.destination_id = c.id and l.cleaned_at is null)
		from organization_cdn_destinations c
		where c.organization_id = $1 and c.id = $2`, actor.OrganizationID, destinationID).Scan(&leftovers)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, cdnDestinationNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select d.id::text, d.name, p.id::text, p.name, d.revoked_at,
			live.sequence, live.released_at, d.public_hash, coalesce(linked.names, '{}')
		from ota_distributions d
		inner join projects p on p.id = d.project_id
		left join lateral (
			select array_agg(distinct e.name order by e.name) as names
			from ota_experiment_bindings b
			inner join experiment_variants v on v.id = b.variant_id
			inner join experiments e on e.id = v.experiment_id
			where b.distribution_id = d.id and e.status in ('draft', 'active')
		) linked on true
		left join lateral (
			select sequence, released_at from ota_releases
			where distribution_id = d.id and status = 'success'
			order by sequence desc limit 1
		) live on true
		where d.organization_id = $1 and d.destination_id = $2
		order by d.revoked_at is not null, p.name, d.name, d.id`, actor.OrganizationID, destinationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]cdnDestinationUsageView, 0)
	for rows.Next() {
		var item cdnDestinationUsageView
		var revokedAt, releasedAt *time.Time
		if err := rows.Scan(&item.ID, &item.Name, &item.ProjectID, &item.ProjectName, &revokedAt,
			&item.LastReleaseSequence, &releasedAt, &item.PublicHash, &item.ExperimentNames); err != nil {
			return nil, 0, err
		}
		item.RevokedAt = formatOptionalTeamTime(revokedAt)
		item.LastReleasedAt = formatOptionalTeamTime(releasedAt)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"usage": map[string]any{
		"distributions": items,
		// Old copies in this bucket that only this connection can delete.
		"leftoverLocationCount": leftovers,
	}}, http.StatusOK, nil
}

func formatOptionalTeamTime(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := formatTeamTime(*value)
	return &formatted
}

// deleteCDNDestination refuses a destination a live distribution still publishes to. Revoked
// distributions are detached: their releases stay, and ota_retired_locations keeps the bucket, URL
// and hash of where they were. The row lock makes a distribution saved meanwhile wait for the
// foreign key, so it either blocks this removal or is refused itself.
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
		where organization_id = $1 and id = $2 for update`, actor.OrganizationID, destinationID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, cdnDestinationNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	var active int
	if err := tx.QueryRow(r.Context(), `select count(*) from ota_distributions
		where destination_id = $1 and revoked_at is null`, id).Scan(&active); err != nil {
		return nil, 0, err
	}
	if active > 0 {
		return nil, 0, settingsFailureDetails(http.StatusConflict, "destination_in_use",
			"Move or revoke distributions that use this destination first.",
			map[string]any{"activeDistributionCount": active})
	}
	// Distributions revoked before retired locations were recorded have no row yet.
	if _, err := tx.Exec(r.Context(), `insert into ota_retired_locations
			(organization_id, distribution_id, destination_id, hosted, destination_name, bucket,
			 public_base_url, public_hash, reason, retired_at, cleaned_at)
		select d.organization_id, d.id, c.id, false, c.name, c.bucket, c.public_base_url, d.public_hash,
			'revoked', d.revoked_at, d.revoked_at
		from ota_distributions d
		inner join organization_cdn_destinations c on c.id = d.destination_id
		where d.destination_id = $1 and d.revoked_at is not null
			and not exists (select 1 from ota_retired_locations l
				where l.distribution_id = d.id and l.reason = 'revoked')`, id); err != nil {
		return nil, 0, err
	}
	if _, err := tx.Exec(r.Context(), `update ota_distributions set destination_id = null, updated_at = now()
		where destination_id = $1 and revoked_at is not null`, id); err != nil {
		return nil, 0, err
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
		"organizationId": actor.OrganizationID,
		"userId":         actor.UserID,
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
		"organizationId": actor.OrganizationID,
		"userId":         actor.UserID,
		"destinationId":  destinationID,
		"body":           body,
	})
}

// testCDNDestination checks the bucket with the saved credentials. It needs write access because it
// writes and deletes a temporary object there.
func (api *settingsAPI) testCDNDestination(r *http.Request, actor organizationActor) (any, int, error) {
	destinationID, err := cdnDestinationPathID(r)
	if err != nil {
		return nil, 0, err
	}
	return api.runCDNWorkflow(r.Context(), "test_cdn_destination", map[string]any{
		"organizationId": actor.OrganizationID,
		"userId":         actor.UserID,
		"destinationId":  destinationID,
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
