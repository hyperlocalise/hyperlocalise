// Package meter is how product code reports billable usage and asks whether expensive work may
// start. Quantities and references only: prices are the billing service's business.
//
// The TypeScript client, apps/hyperlocalise-web/src/lib/billing/meter.ts, follows the same rules.
package meter

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"

	"github.com/google/uuid"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5/pgconn"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

// ErrInvalidRecord means the record breaks a rule of the meter API, so the billing service would
// refuse it. Nothing was written, and the caller's transaction is still usable.
var ErrInvalidRecord = errors.New("invalid usage record")

// tokenUnit is the unit of the line items that are measured in tokens.
const tokenUnit = "token"

var plainDecimal = regexp.MustCompile(`^[0-9]+(\.[0-9]+)?$`)

// Execer is the part of a pgx transaction that Record needs.
type Execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Record saves one finished unit of work in usage_outbox. Pass the transaction that saves the
// work itself, so that neither exists without the other. A worker sends the row to the billing
// service later.
//
// The operation key must be the same on every attempt at the same work: a key that was already
// recorded is left as it is, and Record succeeds.
//
// The mode is how the work is charged. In shadow the record says so, and the billing service then
// never charges it.
func Record(ctx context.Context, tx Execer, mode Mode, record *billingv1.RecordRequest) error {
	if !mode.Records() {
		return fmt.Errorf("%w: nothing is recorded in mode %q", ErrInvalidRecord, mode)
	}
	record = proto.CloneOf(record)
	record.Shadow = mode == ModeShadow
	if err := validate(record); err != nil {
		return fmt.Errorf("%w: %w", ErrInvalidRecord, err)
	}
	payload, err := protojson.Marshal(record)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrInvalidRecord, err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO usage_outbox (operation_key, organization_id, payload)
		VALUES ($1, $2::uuid, $3::jsonb)
		ON CONFLICT (operation_key) DO NOTHING`,
		record.GetOperationKey(), record.GetOrganizationId(), string(payload))
	if err != nil {
		return fmt.Errorf("record usage: %w", err)
	}
	return nil
}

func validate(record *billingv1.RecordRequest) error {
	if record.GetOperationKey() == "" {
		return errors.New("operation_key is required")
	}
	if !isUUID(record.GetOrganizationId()) {
		return errors.New("organization_id must be a UUID")
	}
	for name, id := range map[string]string{
		"interaction_id": record.GetInteractionId(),
		"actor_user_id":  record.GetActorUserId(),
		"api_key_id":     record.GetApiKeyId(),
	} {
		if id != "" && !isUUID(id) {
			return fmt.Errorf("%s must be a UUID", name)
		}
	}
	if record.GetLineItemId() == "" {
		return errors.New("line_item_id is required")
	}
	if !plainDecimal.MatchString(record.GetQuantity()) {
		return errors.New("quantity must be a plain decimal that is not negative")
	}
	if record.GetUnit() == "" {
		return errors.New("unit is required")
	}
	if !record.GetCompletedAt().IsValid() {
		return errors.New("completed_at is required")
	}
	if err := validatePeriod(record); err != nil {
		return err
	}
	if record.GetTokens() == nil {
		return nil
	}
	return validateTokens(record)
}

// isUUID is stricter than uuid.Validate, which also takes forms that PostgreSQL does not.
func isUUID(id string) bool { return len(id) == 36 && uuid.Validate(id) == nil }

func validatePeriod(record *billingv1.RecordRequest) error {
	start, end := record.GetPeriodStart(), record.GetPeriodEnd()
	if start == nil && end == nil {
		return nil
	}
	if !start.IsValid() || !end.IsValid() || !start.AsTime().Before(end.AsTime()) {
		return errors.New("period_start must be before period_end, and both must be set")
	}
	return nil
}

func validateTokens(record *billingv1.RecordRequest) error {
	if record.GetModelId() == "" {
		return errors.New("model_id is required with tokens")
	}
	if record.GetCredentialSource() == billingv1.CredentialSource_CREDENTIAL_SOURCE_UNSPECIFIED {
		return errors.New("credential_source is required with tokens")
	}
	tokens := record.GetTokens()
	var total int64
	for _, count := range []int64{
		tokens.GetInputTokens(), tokens.GetOutputTokens(),
		tokens.GetCacheReadTokens(), tokens.GetCacheWriteTokens(), tokens.GetReasoningTokens(),
		tokens.GetAudioInputTokens(), tokens.GetAudioOutputTokens(),
	} {
		if count < 0 {
			return errors.New("token counts must not be negative")
		}
		total += count
	}
	// A media line item is measured in images or seconds, and its tokens only help to price it.
	if record.GetUnit() == tokenUnit && record.GetQuantity() != strconv.FormatInt(total, 10) {
		return fmt.Errorf("quantity must be the sum of the token pools, %d", total)
	}
	return nil
}
