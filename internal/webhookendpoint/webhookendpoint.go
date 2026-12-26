// Package webhookendpoint holds workspace webhook endpoints: the outbound job and content change
// webhooks a workspace sends to its own systems. The public API and go-svc share it; the web app's delivery
// worker (apps/hyperlocalise-web/src/lib/outbound-webhooks) sends the events.
package webhookendpoint

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// MaxPerOrganization is how many endpoints a workspace may have.
	MaxPerOrganization = 20
	// MaxDescriptionLength is the longest description, in characters.
	MaxDescriptionLength = 500
	// MaxProjectIDLength is the longest project ID a filter may name.
	MaxProjectIDLength = 128
	// DefaultSecretGracePeriod is how long a rotated-out secret keeps signing deliveries when the
	// caller does not say.
	DefaultSecretGracePeriod = 24 * time.Hour
	// MaxSecretGracePeriod is the longest grace period a rotation may ask for.
	MaxSecretGracePeriod = 7 * 24 * time.Hour
	// TestEventType is the event a test from settings sends; it is never redelivered.
	TestEventType = "webhook.test"
)

var (
	ErrNotFound               = errors.New("webhook endpoint not found")
	ErrLimitReached           = errors.New("webhook endpoint limit reached")
	ErrURLInvalid             = errors.New("webhook url invalid")
	ErrProjectNotFound        = errors.New("webhook project not found")
	ErrSecretEncryptionFailed = errors.New("webhook secret encryption failed")
	ErrDeliveryNotFound       = errors.New("webhook delivery not found")
	ErrDeliveryPending        = errors.New("webhook delivery pending")
	ErrDeliveryNotRedelivered = errors.New("webhook delivery cannot be redelivered")
	ErrEndpointDisabled       = errors.New("webhook endpoint disabled")
)

// JobEventTypes are the job change events. An endpoint with no event types gets all of them.
// Keep them in step with JOB_CHANGE_EVENT_TYPES in the web app's job-change-events-contract.ts.
var JobEventTypes = []string{
	"job.created",
	"job.status_changed",
	"job.assignee_changed",
	"job.due_date_changed",
	"job.urgency_changed",
	"job.details_changed",
}

// ContentEventTypes are the source file, string, translation, comment, query and progress events. An
// endpoint gets them only when it lists them. Keep them in step with CONTENT_CHANGE_EVENT_TYPES in the web
// app's content-change-events-contract.ts.
var ContentEventTypes = []string{
	"source_file.uploaded",
	"string.added",
	"string.updated",
	"string.deleted",
	"translation.updated",
	"translation.approved",
	"translation.deleted",
	"comment.added",
	"query.added",
	"file.translated",
	"file.approved",
	"project.translated",
	"project.approved",
}

// EventTypes are every event an endpoint can subscribe to.
var EventTypes = append(append([]string{}, JobEventTypes...), ContentEventTypes...)

// Endpoint is an endpoint without its secret.
type Endpoint struct {
	ID                  string   `json:"id"`
	URL                 string   `json:"url"`
	Description         *string  `json:"description"`
	EventTypes          []string `json:"eventTypes"`
	ProjectID           *string  `json:"projectId"`
	Enabled             bool     `json:"enabled"`
	DisabledReason      *string  `json:"disabledReason"`
	ConsecutiveFailures int      `json:"consecutiveFailures"`
	// PreviousSecretExpiresAt is set while deliveries are also signed with the secret the last
	// rotation replaced.
	PreviousSecretExpiresAt *time.Time `json:"previousSecretExpiresAt"`
	CreatedAt               time.Time  `json:"createdAt"`
	UpdatedAt               time.Time  `json:"updatedAt"`
}

// Delivery is one attempt to send an event to an endpoint, with its retries.
type Delivery struct {
	ID                 string     `json:"id"`
	EventID            *string    `json:"eventId"`
	EventType          string     `json:"eventType"`
	Status             string     `json:"status"`
	AttemptCount       int        `json:"attemptCount"`
	LastResponseStatus *int       `json:"lastResponseStatus"`
	LastError          *string    `json:"lastError"`
	LastAttemptAt      *time.Time `json:"lastAttemptAt"`
	NextAttemptAt      *time.Time `json:"nextAttemptAt"`
	CreatedAt          time.Time  `json:"createdAt"`
}

// Create is a new endpoint. URL must have passed ValidateURL and EventTypes NormalizeEventTypes.
type Create struct {
	URL         string
	Description *string
	EventTypes  []string
	ProjectID   *string
}

// Optional tells a field left out of a patch from one set to null.
type Optional struct {
	Set   bool
	Value *string
}

// Patch changes the fields it sets. Enabled true re-enables a disabled endpoint and clears its failures.
type Patch struct {
	URL         *string
	Description Optional
	EventTypes  *[]string
	ProjectID   Optional
	Enabled     *bool
}

// Rotated is the new plaintext secret, never shown again, and until when the old one still signs.
type Rotated struct {
	Secret                  string     `json:"secret"`
	PreviousSecretExpiresAt *time.Time `json:"previousSecretExpiresAt"`
}

// Created is a new endpoint and its plaintext secret, which is never shown again.
type Created struct {
	Endpoint Endpoint
	Secret   string
}

// DB is the part of a pgx pool the store uses.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Store reads and writes one workspace's endpoints. Minter is needed to create and rotate.
type Store struct {
	DB     DB
	Minter Minter
}

const columns = `
	id, url, description, event_types, project_id, disabled_at, disabled_reason,
	consecutive_failures,
	CASE WHEN previous_secret IS NOT NULL AND previous_secret_expires_at > now()
		THEN previous_secret_expires_at END,
	created_at, updated_at`

// List returns the workspace's endpoints, newest first.
func (s Store) List(ctx context.Context, organizationID string) ([]Endpoint, error) {
	rows, err := s.DB.Query(ctx, `SELECT `+columns+`
		FROM webhook_endpoints
		WHERE organization_id = $1
		ORDER BY created_at DESC`, organizationID)
	if err != nil {
		return nil, fmt.Errorf("list webhook endpoints: %w", err)
	}
	defer rows.Close()
	items := make([]Endpoint, 0)
	for rows.Next() {
		item, scanErr := scanEndpoint(rows)
		if scanErr != nil {
			return nil, scanErr
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate webhook endpoints: %w", err)
	}
	return items, nil
}

// Create adds an endpoint, up to MaxPerOrganization, with a newly minted secret.
func (s Store) Create(ctx context.Context, organizationID, userID string, input Create) (Created, error) {
	if input.EventTypes == nil {
		input.EventTypes = []string{}
	}
	projectID, err := s.resolveProjectID(ctx, organizationID, input.ProjectID)
	if err != nil {
		return Created{}, err
	}
	minted, err := s.mint(ctx)
	if err != nil {
		return Created{}, err
	}
	eventTypes, err := json.Marshal(input.EventTypes)
	if err != nil {
		return Created{}, fmt.Errorf("encode webhook event types: %w", err)
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Created{}, fmt.Errorf("begin webhook create: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var count int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM webhook_endpoints WHERE organization_id = $1`,
		organizationID).Scan(&count); err != nil {
		return Created{}, fmt.Errorf("count webhook endpoints: %w", err)
	}
	if count >= MaxPerOrganization {
		return Created{}, ErrLimitReached
	}
	row := tx.QueryRow(ctx, `INSERT INTO webhook_endpoints
		(organization_id, url, description, event_types, project_id, secret, created_by_user_id)
		VALUES ($1, $2, $3, $4::jsonb, $5, $6::jsonb, $7)
		RETURNING `+columns,
		organizationID, input.URL, input.Description, string(eventTypes), projectID, string(minted.Encrypted), nullableUserID(userID))
	item, err := scanEndpoint(row)
	if err != nil {
		return Created{}, fmt.Errorf("insert webhook endpoint: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Created{}, fmt.Errorf("commit webhook create: %w", err)
	}
	return Created{Endpoint: item, Secret: minted.Secret}, nil
}

// Update applies the patch and returns the endpoint as saved.
func (s Store) Update(ctx context.Context, organizationID, endpointID string, patch Patch) (Endpoint, error) {
	existing, err := s.Get(ctx, organizationID, endpointID)
	if err != nil {
		return Endpoint{}, err
	}
	url := existing.URL
	if patch.URL != nil {
		url = *patch.URL
	}
	description := existing.Description
	if patch.Description.Set {
		description = patch.Description.Value
	}
	eventTypes := existing.EventTypes
	if patch.EventTypes != nil {
		eventTypes = *patch.EventTypes
	}
	projectID := existing.ProjectID
	if patch.ProjectID.Set {
		projectID, err = s.resolveProjectID(ctx, organizationID, patch.ProjectID.Value)
		if err != nil {
			return Endpoint{}, err
		}
	}
	eventTypesJSON, err := json.Marshal(eventTypes)
	if err != nil {
		return Endpoint{}, fmt.Errorf("encode webhook event types: %w", err)
	}
	row := s.DB.QueryRow(ctx, `UPDATE webhook_endpoints SET
		url = $2, description = $3, event_types = $4::jsonb, project_id = $5,
		disabled_at = CASE
			WHEN $6::boolean IS NULL THEN disabled_at
			WHEN $6::boolean THEN NULL
			ELSE COALESCE(disabled_at, now())
		END,
		disabled_reason = CASE
			WHEN $6::boolean IS NULL THEN disabled_reason
			WHEN $6::boolean THEN NULL
			WHEN disabled_at IS NULL THEN 'disabled_by_user'
			ELSE disabled_reason
		END,
		consecutive_failures = CASE
			WHEN $6::boolean IS TRUE AND disabled_at IS NOT NULL THEN 0
			ELSE consecutive_failures
		END,
		updated_at = now()
		WHERE organization_id = $1 AND id = $7
		RETURNING `+columns,
		organizationID, url, description, string(eventTypesJSON), projectID, patch.Enabled, existing.ID)
	item, err := scanEndpoint(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return Endpoint{}, ErrNotFound
	}
	if err != nil {
		return Endpoint{}, fmt.Errorf("update webhook endpoint: %w", err)
	}
	return item, nil
}

// Delete removes the endpoint and, by cascade, its deliveries.
func (s Store) Delete(ctx context.Context, organizationID, endpointID string) error {
	tag, err := s.DB.Exec(ctx, `DELETE FROM webhook_endpoints WHERE organization_id = $1 AND id = $2`,
		organizationID, endpointID)
	if err != nil {
		return fmt.Errorf("delete webhook endpoint: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// RotateSecret replaces the signing secret. The old one keeps signing deliveries alongside the new
// one for grace (0 drops it at once; it is capped at MaxSecretGracePeriod), so a receiver can
// switch without failing deliveries. A rotation during a grace period ends that one.
func (s Store) RotateSecret(ctx context.Context, organizationID, endpointID string, grace time.Duration) (Rotated, error) {
	if _, err := s.Get(ctx, organizationID, endpointID); err != nil {
		return Rotated{}, err
	}
	minted, err := s.mint(ctx)
	if err != nil {
		return Rotated{}, err
	}
	grace = min(max(grace, 0), MaxSecretGracePeriod)
	var expiresAt *time.Time
	err = s.DB.QueryRow(ctx, `UPDATE webhook_endpoints SET
		previous_secret = CASE WHEN $4::bigint > 0 THEN secret END,
		previous_secret_expires_at = CASE WHEN $4::bigint > 0 THEN now() + make_interval(secs => $4::bigint) END,
		secret = $3::jsonb,
		updated_at = now()
		WHERE organization_id = $1 AND id = $2
		RETURNING previous_secret_expires_at`,
		organizationID, endpointID, string(minted.Encrypted), int64(grace/time.Second)).Scan(&expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Rotated{}, ErrNotFound
	}
	if err != nil {
		return Rotated{}, fmt.Errorf("rotate webhook secret: %w", err)
	}
	return Rotated{Secret: minted.Secret, PreviousSecretExpiresAt: expiresAt}, nil
}

// Redeliver queues a finished delivery to be sent again by the web app's delivery worker on its
// next tick, with the same webhook-id and body and a fresh retry schedule. A pending delivery, a
// test event and a disabled endpoint's delivery cannot be.
func (s Store) Redeliver(ctx context.Context, organizationID, endpointID, deliveryID string) (Delivery, error) {
	endpoint, err := s.Get(ctx, organizationID, endpointID)
	if err != nil {
		return Delivery{}, err
	}
	var eventID *string
	var eventType, status string
	err = s.DB.QueryRow(ctx, `SELECT event_id::text, event_type, status::text
		FROM webhook_deliveries WHERE endpoint_id = $1 AND id = $2`, endpointID, deliveryID).
		Scan(&eventID, &eventType, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return Delivery{}, ErrDeliveryNotFound
	}
	if err != nil {
		return Delivery{}, fmt.Errorf("get webhook delivery: %w", err)
	}
	if eventID == nil || eventType == TestEventType {
		return Delivery{}, ErrDeliveryNotRedelivered
	}
	if !endpoint.Enabled {
		return Delivery{}, ErrEndpointDisabled
	}
	tag, err := s.DB.Exec(ctx, `UPDATE webhook_deliveries SET
		status = 'pending', attempt_count = 0, next_attempt_at = now(), claimed_until = NULL,
		completed_at = NULL
		WHERE endpoint_id = $1 AND id = $2 AND status <> 'pending'`, endpointID, deliveryID)
	if err != nil {
		return Delivery{}, fmt.Errorf("redeliver webhook delivery: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Delivery{}, ErrDeliveryPending
	}
	items, err := s.queryDeliveries(ctx, `WHERE endpoint_id = $1 AND id = $2`, endpointID, deliveryID)
	if err != nil {
		return Delivery{}, err
	}
	if len(items) == 0 {
		return Delivery{}, ErrDeliveryNotFound
	}
	return items[0], nil
}

// Deliveries returns the endpoint's latest deliveries, newest first.
func (s Store) Deliveries(ctx context.Context, organizationID, endpointID string, limit int) ([]Delivery, error) {
	if _, err := s.Get(ctx, organizationID, endpointID); err != nil {
		return nil, err
	}
	return s.deliveries(ctx, endpointID, limit, 0)
}

// DeliveryPage is Deliveries from offset on, with the endpoint's total number of deliveries.
func (s Store) DeliveryPage(ctx context.Context, organizationID, endpointID string, limit, offset int) ([]Delivery, int, error) {
	if _, err := s.Get(ctx, organizationID, endpointID); err != nil {
		return nil, 0, err
	}
	var total int
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM webhook_deliveries WHERE endpoint_id = $1`, endpointID).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count webhook deliveries: %w", err)
	}
	items, err := s.deliveries(ctx, endpointID, limit, offset)
	return items, total, err
}

func (s Store) deliveries(ctx context.Context, endpointID string, limit, offset int) ([]Delivery, error) {
	return s.queryDeliveries(ctx, `WHERE endpoint_id = $1
		ORDER BY created_at DESC, id DESC
		LIMIT $2 OFFSET $3`, endpointID, limit, offset)
}

func (s Store) queryDeliveries(ctx context.Context, where string, args ...any) ([]Delivery, error) {
	rows, err := s.DB.Query(ctx, `SELECT id, event_id, event_type, status::text, attempt_count,
		last_response_status, last_error, last_attempt_at, next_attempt_at, created_at
		FROM webhook_deliveries `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("list webhook deliveries: %w", err)
	}
	defer rows.Close()
	items := make([]Delivery, 0)
	for rows.Next() {
		var item Delivery
		var nextAttempt time.Time
		if scanErr := rows.Scan(&item.ID, &item.EventID, &item.EventType, &item.Status, &item.AttemptCount,
			&item.LastResponseStatus, &item.LastError, &item.LastAttemptAt, &nextAttempt, &item.CreatedAt); scanErr != nil {
			return nil, fmt.Errorf("scan webhook delivery: %w", scanErr)
		}
		if item.Status == "pending" {
			value := nextAttempt
			item.NextAttemptAt = &value
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate webhook deliveries: %w", err)
	}
	return items, nil
}

// Get returns one endpoint of the workspace.
func (s Store) Get(ctx context.Context, organizationID, endpointID string) (Endpoint, error) {
	row := s.DB.QueryRow(ctx, `SELECT `+columns+`
		FROM webhook_endpoints WHERE organization_id = $1 AND id = $2`,
		organizationID, endpointID)
	item, err := scanEndpoint(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return Endpoint{}, ErrNotFound
	}
	if err != nil {
		return Endpoint{}, fmt.Errorf("get webhook endpoint: %w", err)
	}
	return item, nil
}

func (s Store) mint(ctx context.Context) (MintedSecret, error) {
	if s.Minter == nil {
		return MintedSecret{}, ErrSecretEncryptionFailed
	}
	minted, err := s.Minter.Mint(ctx)
	if err != nil {
		return MintedSecret{}, fmt.Errorf("%w: %w", ErrSecretEncryptionFailed, err)
	}
	if err := minted.Validate(); err != nil {
		return MintedSecret{}, err
	}
	return minted, nil
}

func (s Store) resolveProjectID(ctx context.Context, organizationID string, projectID *string) (*string, error) {
	if projectID == nil || *projectID == "" {
		return nil, nil
	}
	var id string
	err := s.DB.QueryRow(ctx, `SELECT id FROM projects WHERE id = $1 AND organization_id = $2 LIMIT 1`,
		*projectID, organizationID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrProjectNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("resolve webhook project: %w", err)
	}
	return &id, nil
}

func nullableUserID(userID string) any {
	if userID == "" {
		return nil
	}
	return userID
}

func scanEndpoint(row pgx.Row) (Endpoint, error) {
	var item Endpoint
	var eventTypes []byte
	var disabledAt *time.Time
	if err := row.Scan(&item.ID, &item.URL, &item.Description, &eventTypes, &item.ProjectID,
		&disabledAt, &item.DisabledReason, &item.ConsecutiveFailures, &item.PreviousSecretExpiresAt,
		&item.CreatedAt, &item.UpdatedAt); err != nil {
		return Endpoint{}, err
	}
	if len(eventTypes) > 0 {
		if err := json.Unmarshal(eventTypes, &item.EventTypes); err != nil {
			return Endpoint{}, fmt.Errorf("decode webhook event types: %w", err)
		}
	}
	if item.EventTypes == nil {
		item.EventTypes = []string{}
	}
	item.Enabled = disabledAt == nil
	return item, nil
}

// ParseEndpointID returns the canonical UUID, or ErrNotFound for anything else.
func ParseEndpointID(raw string) (string, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return "", ErrNotFound
	}
	return id.String(), nil
}

// ParseDeliveryID returns the canonical UUID, or ErrDeliveryNotFound for anything else.
func ParseDeliveryID(raw string) (string, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return "", ErrDeliveryNotFound
	}
	return id.String(), nil
}

// NormalizeEventTypes drops duplicates and refuses a type that is not a known event.
func NormalizeEventTypes(values []string) ([]string, bool) {
	if len(values) > len(EventTypes) {
		return nil, false
	}
	seen := make(map[string]struct{}, len(values))
	out := make([]string, 0, len(values))
	for _, value := range values {
		if !isEventType(value) {
			return nil, false
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out, true
}

func isEventType(value string) bool {
	for _, known := range EventTypes {
		if value == known {
			return true
		}
	}
	return false
}

// TrimmedOrNil trims the text, and returns nil for nil or blank text.
func TrimmedOrNil(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
