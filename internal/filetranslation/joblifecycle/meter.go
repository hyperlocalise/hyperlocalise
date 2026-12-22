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

// meterAICredit records the tokens with the usage meter, in one transaction with their usage_events
// row. It reports whether the meter has them: work that has a row already stays with whoever charges
// that row.
//
// A problem with the meter never loses a charge. Nothing is then recorded, and the caller charges
// the old way. The error is for the one case where the usage may have been recorded and it is not
// possible to tell: charging again could charge twice.
func (s *Store) meterAICredit(ctx context.Context, reservation ReserveUsageInput, usage TokenUsage) (bool, error) {
	metered := false
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		_, inserted, err := s.reserveUsageEvent(ctx, tx, reservation)
		if err != nil {
			return err
		}
		if !inserted {
			metered, err = isMetered(ctx, tx, reservation.OperationKey)
			return err
		}
		for _, record := range usageRecords(reservation, usage) {
			if err := meter.Record(ctx, tx, record); err != nil {
				return err
			}
		}
		// The billing service charges it, so there is nothing left to track here.
		_, err = tx.Exec(ctx, `update usage_events set status = 'tracking_succeeded', updated_at = now() where operation_key = $1`,
			reservation.OperationKey)
		metered = true
		return err
	})
	if err == nil {
		return metered, nil
	}
	s.logger().WarnContext(ctx, "usage_meter_failed", "organization_id", reservation.OrganizationID,
		"operation_key", reservation.OperationKey, "error", err)
	// The commit may have worked although it reported an error.
	metered, readErr := isMetered(ctx, s.Pool, reservation.OperationKey)
	if readErr != nil {
		return false, fmt.Errorf("usage meter outcome unknown: %w", errors.Join(err, readErr))
	}
	return metered, nil
}

// isMetered reports whether the usage meter has the operation, and so the billing service charges
// it. The records are saved in one transaction with the usage_events row.
func isMetered(ctx context.Context, db DB, operationKey string) (metered bool, err error) {
	err = db.QueryRow(ctx, `select exists (select 1 from usage_outbox where operation_key in ($1, $1 || ':call:0'))`, operationKey).Scan(&metered)
	if err != nil {
		return false, fmt.Errorf("read usage outbox: %w", err)
	}
	return metered, nil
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
