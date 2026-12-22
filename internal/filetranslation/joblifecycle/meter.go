package joblifecycle

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// translateTokensLineItem is what a translation job's model tokens are recorded as.
const translateTokensLineItem = "ai.translate.tokens"

// meterAICredit records the tokens with the usage meter when the switch is on for the workspace,
// in one transaction with their usage_events row. It returns the mode the row was charged in: an
// attempt at work that has a row already follows that row.
//
// A problem with the meter never loses a charge. Nothing is then recorded, and the mode is off,
// so the caller charges as before the meter. The error is for the one case where the usage may
// have been recorded and it is not possible to tell: charging again could charge twice.
func (s *Store) meterAICredit(ctx context.Context, reservation ReserveUsageInput, usage TokenUsage) (meter.Mode, error) {
	mode := meter.ModeOff
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		saved, found, err := savedMeterMode(ctx, tx, reservation.OperationKey)
		if err != nil || found {
			mode = saved
			return err
		}
		if mode, err = meter.ModeFor(ctx, tx, reservation.OrganizationID); err != nil || !mode.Records() {
			return err
		}
		_, inserted, err := s.reserveUsageEvent(ctx, tx, reservation)
		if err != nil {
			return err
		}
		if !inserted {
			// Another attempt wrote the row since it was looked for.
			mode, _, err = savedMeterMode(ctx, tx, reservation.OperationKey)
			return err
		}
		for _, record := range usageRecords(reservation, usage) {
			if err := meter.Record(ctx, tx, record); err != nil {
				return err
			}
		}
		query := `update usage_events set meter_mode = $2 where operation_key = $1`
		if mode == meter.ModeLive {
			// The billing service charges it, so there is nothing left to track here.
			query = `update usage_events set meter_mode = $2, status = 'tracking_succeeded', updated_at = now() where operation_key = $1`
		}
		_, err = tx.Exec(ctx, query, reservation.OperationKey, string(mode))
		return err
	})
	if err == nil {
		return mode, nil
	}
	s.logger().WarnContext(ctx, "usage_meter_failed", "organization_id", reservation.OrganizationID,
		"operation_key", reservation.OperationKey, "error", err)
	if mode != meter.ModeLive {
		return meter.ModeOff, nil
	}
	// The commit may have worked although it reported an error.
	saved, _, readErr := savedMeterMode(ctx, s.Pool, reservation.OperationKey)
	if readErr != nil {
		return "", fmt.Errorf("usage meter outcome unknown: %w", errors.Join(err, readErr))
	}
	return saved, nil
}

// savedMeterMode reads how the row of an earlier attempt is charged. It is off for a row without
// a mode, and when there is no row.
func savedMeterMode(ctx context.Context, db DB, operationKey string) (mode meter.Mode, found bool, err error) {
	var saved *string
	err = db.QueryRow(ctx, `select meter_mode from usage_events where operation_key = $1`, operationKey).Scan(&saved)
	if errors.Is(err, pgx.ErrNoRows) {
		return meter.ModeOff, false, nil
	}
	if err != nil {
		return meter.ModeOff, false, fmt.Errorf("read usage event: %w", err)
	}
	if saved == nil {
		return meter.ModeOff, true, nil
	}
	return meter.Mode(*saved), true, nil
}

// usageRecords are the meter records of a job's tokens. The job reports one total for all of its
// model calls, so the total is split to keep it from being priced as one long prompt.
func usageRecords(reservation ReserveUsageInput, usage TokenUsage) []*billingv1.RecordRequest {
	credentialSource := billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY
	if reservation.CredentialSource == CredentialSourceBYOK {
		credentialSource = billingv1.CredentialSource_CREDENTIAL_SOURCE_BYOK
	}
	completedAt := timestamppb.Now()
	parts := meter.SplitTokens(&billingv1.TokenUsage{
		InputTokens:       int64(usage.InputTokens),
		OutputTokens:      int64(usage.OutputTokens),
		CacheReadTokens:   int64(usage.CacheReadTokens),
		CacheWriteTokens:  int64(usage.CacheWriteTokens),
		ReasoningTokens:   int64(usage.ReasoningTokens),
		AudioInputTokens:  int64(usage.AudioInputTokens),
		AudioOutputTokens: int64(usage.AudioOutputTokens),
	})
	records := make([]*billingv1.RecordRequest, 0, len(parts))
	for i, tokens := range parts {
		operationKey := reservation.OperationKey
		if len(parts) > 1 {
			operationKey = fmt.Sprintf("%s:call:%d", reservation.OperationKey, i)
		}
		total := tokens.GetInputTokens() + tokens.GetOutputTokens() + tokens.GetCacheReadTokens() + tokens.GetCacheWriteTokens() +
			tokens.GetReasoningTokens() + tokens.GetAudioInputTokens() + tokens.GetAudioOutputTokens()
		records = append(records, &billingv1.RecordRequest{
			OperationKey:     operationKey,
			OrganizationId:   reservation.OrganizationID,
			LineItemId:       translateTokensLineItem,
			Unit:             "token",
			Quantity:         strconv.FormatInt(total, 10),
			Tokens:           tokens,
			ModelId:          reservation.ModelID,
			CredentialSource: credentialSource,
			JobId:            reservation.JobID,
			InteractionId:    reservation.InteractionID,
			CompletedAt:      completedAt,
		})
	}
	return records
}
