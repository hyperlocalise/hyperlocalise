package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Iris charges AI credit through Autumn and records every charge in usage_events, the ledger
// Reports' AI usage reads. Each row says what the charge was for (a chat turn, a generation, a
// translation), who made it, which model and which Iris thread, and what Autumn actually
// charged. A charge Autumn did not take stays as tracking_failed for reconciliation instead of
// only a log line, and the operation key keeps a re-run job from being charged twice.

const (
	irisSourceChat       = "iris_chat_turn"
	irisSourceTranslate  = "iris_localise_translate"
	irisSourceImage      = "iris_image_generation"
	irisSourceVideo      = "iris_video_generation"
	irisSourceGeneration = "iris_generation"

	irisChargeTimeout = 10 * time.Second
	// A unit-priced charge (images, seconds, minutes) under this much a unit means Autumn
	// priced the units as language-model tokens, which bills almost nothing.
	irisMinUnitChargeUSD = 0.001
	// A dollar charge Autumn takes at less than this share of the cost is mispriced.
	irisMinCostShare = 0.99
	// Characters per token when a turn's usage has to be estimated.
	irisCharsPerToken = 4

	irisThreadIDHeader    = "X-Iris-Thread-Id"
	irisThreadTitleHeader = "X-Iris-Thread-Title"
	irisThreadIDMaxLen    = 128
	irisThreadTitleMaxLen = 200
	// irisThreadResource is the kind of resource a usage record names for a thread.
	irisThreadResource = "iris_thread"
)

// irisCharge is one debit of the workspace's AI credit.
type irisCharge struct {
	// OperationKey is unique per charge; a second charge with the same key is skipped.
	OperationKey string
	Source       string
	Track        autumn.TrackTokensRequest
	// Units is set when OutputTokens counts images, seconds or minutes rather than tokens.
	Units bool
	// CostUSD is set when the charge is a dollar amount (OutputTokens are micro-dollars of
	// the USD model), with CostSource saying where it came from: what Gateway charged, or
	// Gateway's published prices.
	CostUSD    float64
	CostSource string
	// LedgerModel is the model the ledger row names when it differs from the one Autumn
	// prices, such as the Gateway model behind a dollar charge.
	LedgerModel string
	// Dimensions are extra details for the ledger row, beside the thread and token counts.
	Dimensions map[string]any
	// Records are the same work for the usage meter, one per model call. The charge fills in
	// who the work was for and the operation keys. Without any, the charge is always taken
	// the old way.
	Records []*billingv1.RecordRequest
	// LiveOnly marks a charge whose price was not looked up, because the meter was live when
	// it was made. If the meter is no longer live, nothing is written.
	LiveOnly bool
	// MeterRowOnly leaves the ledger row out while the meter is off, for work that had no row
	// before the meter.
	MeterRowOnly bool
	// LiveRowOnly also leaves it out in shadow, for work that did not use AI credit before the
	// meter: Reports shows customers these rows as AI credit.
	LiveRowOnly bool
}

// usageCharger takes charges. It moves them to the usage meter when the switch is on for the
// workspace: in shadow the charge is recorded and still taken from Autumn, and live it is only
// recorded.
type usageCharger struct {
	meter irisUsageCharges
	pool  dictionaryPool
}

type irisUsageCharges interface {
	TrackTokensCharged(context.Context, autumn.TrackTokensRequest) (autumn.TrackTokensResponse, error)
}

// irisThreadFromRequest reads the Iris thread a request belongs to, so a task's chat turns,
// generations and translations can be added up together. The title is percent-encoded so it
// can carry any language in a header.
func irisThreadFromRequest(r *http.Request) (id, title string) {
	id = strings.TrimSpace(r.Header.Get(irisThreadIDHeader))
	if len(id) > irisThreadIDMaxLen {
		id = id[:irisThreadIDMaxLen]
	}
	if id == "" {
		return "", ""
	}
	raw := strings.TrimSpace(r.Header.Get(irisThreadTitleHeader))
	if decoded, err := url.PathUnescape(raw); err == nil {
		raw = decoded
	}
	return id, truncateRunes(strings.TrimSpace(raw), irisThreadTitleMaxLen)
}

// irisEstimatedTokens is a token count from a length in characters, rounded up.
func irisEstimatedTokens(chars int) int {
	if chars <= 0 {
		return 0
	}
	return int(math.Ceil(float64(chars) / irisCharsPerToken))
}

func irisOperationKey(prefix string) string {
	return prefix + ":" + uuid.NewString()
}

func (api *irisGenerationAPI) charge(ctx context.Context, scope irisOrgScope, charge irisCharge) {
	if api.meter == nil {
		return
	}
	usageCharger{meter: api.meter, pool: api.pool}.charge(ctx, scope, charge)
}

// charge records the charge in the ledger, takes it from Autumn unless the usage meter is live,
// and records what Autumn charged. It never fails the caller's request: a failure is left on
// the row. It returns false only for a LiveOnly charge when the meter is not live.
func (c usageCharger) charge(ctx context.Context, scope irisOrgScope, charge irisCharge) bool {
	if strings.TrimSpace(charge.Track.ModelID) == "" || charge.Track.InputTokens+charge.Track.OutputTokens < 1 {
		return true
	}
	chargeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), irisChargeTimeout)
	defer cancel()
	charge.Track.CustomerID = scope.OrganizationID
	charge.Track.FeatureID = autumn.AITokens
	logArgs := []any{"organization_id", scope.OrganizationID, "operation_key", charge.OperationKey, "source", charge.Source, "model", charge.Track.ModelID}

	outcome, err := c.recordCharge(chargeCtx, scope, charge)
	if err != nil {
		// Billing must not stop because the ledger is down; the charge is still taken.
		slog.WarnContext(chargeCtx, "iris_usage_record_failed", append(logArgs, "error", err)...)
	}
	switch outcome {
	case chargeDone:
		return true
	case chargeNotLive:
		return false
	}

	res, trackErr := c.meter.TrackTokensCharged(chargeCtx, charge.Track)
	if trackErr != nil {
		slog.WarnContext(chargeCtx, "iris_usage_track_failed", append(logArgs, "error", trackErr)...)
	}
	if charge.Units && trackErr == nil && res.Value < irisMinUnitChargeUSD*float64(charge.Track.OutputTokens) {
		slog.WarnContext(chargeCtx, "iris_usage_unit_charge_low",
			append(logArgs, "units", charge.Track.OutputTokens, "charged_usd", res.Value)...)
	}
	// Markup only adds to the cost, so less means the USD model is not priced at $1 per
	// million output tokens.
	if charge.CostSource != "" && trackErr == nil && res.Value < charge.CostUSD*irisMinCostShare {
		slog.WarnContext(chargeCtx, "iris_usage_charge_below_cost",
			append(logArgs, "cost_usd", charge.CostUSD, "charged_usd", res.Value)...)
	}
	if err == nil {
		if err := c.settleCharge(chargeCtx, charge.OperationKey, res.ChargedUSD(), trackErr); err != nil {
			slog.WarnContext(chargeCtx, "iris_usage_settle_failed", append(logArgs, "error", err)...)
		}
	}
	return true
}

// chargeOutcome says what is left to do for a charge once it is recorded.
type chargeOutcome int

const (
	// chargeOldWay takes the charge from Autumn.
	chargeOldWay chargeOutcome = iota
	// chargeDone needs nothing more: the meter has it, or it was already taken.
	chargeDone
	// chargeNotLive wrote nothing, because a LiveOnly charge found that the meter is not live.
	chargeNotLive
)

// recordCharge writes the ledger row and, when the meter is on, the usage records. A problem
// with the meter never loses a charge: it is then recorded and taken as before the meter.
func (c usageCharger) recordCharge(ctx context.Context, scope irisOrgScope, charge irisCharge) (chargeOutcome, error) {
	if c.pool != nil && len(charge.Records) > 0 {
		outcome, err := c.recordMetered(ctx, scope, charge)
		if err == nil {
			return outcome, nil
		}
		slog.WarnContext(ctx, "iris_usage_meter_failed", "organization_id", scope.OrganizationID,
			"operation_key", charge.OperationKey, "source", charge.Source, "error", err)
		var unknown *unknownCommitError
		if errors.As(err, &unknown) {
			return c.outcomeAfterUnknownCommit(ctx, scope, charge, unknown.mode)
		}
	}
	if charge.LiveOnly {
		return chargeNotLive, nil
	}
	if c.pool == nil || charge.MeterRowOnly || charge.LiveRowOnly {
		return chargeOldWay, nil
	}
	inserted, err := insertCharge(ctx, c.pool, scope, charge)
	if err == nil && !inserted {
		return chargeDone, nil
	}
	return chargeOldWay, err
}

// unknownCommitError means that the commit failed, so the rows may or may not be there.
type unknownCommitError struct {
	mode meter.Mode
	err  error
}

func (e *unknownCommitError) Error() string { return "commit usage: " + e.err.Error() }
func (e *unknownCommitError) Unwrap() error { return e.err }

// recordMetered writes the ledger row and the usage records in one transaction, so that a
// charge is never in one place and missing from the other. After an error nothing was written.
func (c usageCharger) recordMetered(ctx context.Context, scope irisOrgScope, charge irisCharge) (chargeOutcome, error) {
	tx, err := c.pool.Begin(ctx)
	if err != nil {
		return chargeOldWay, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	mode, err := meter.ModeFor(ctx, tx, scope.OrganizationID)
	if err != nil {
		return chargeOldWay, err
	}
	if charge.LiveOnly && mode != meter.ModeLive {
		return chargeNotLive, nil
	}
	if (charge.MeterRowOnly || charge.LiveRowOnly) && !mode.Records() {
		return chargeOldWay, nil
	}
	hasRow := !charge.LiveRowOnly || mode == meter.ModeLive
	inserted := true
	if hasRow {
		if inserted, err = insertCharge(ctx, tx, scope, charge); err != nil {
			return chargeOldWay, err
		}
	}
	if !inserted {
		// An earlier attempt has this work. Its records were written with its row.
		return chargeDone, nil
	}
	if mode.Records() {
		for _, record := range c.records(scope, charge) {
			if err := meter.Record(ctx, tx, record); err != nil {
				return chargeOldWay, err
			}
		}
		if hasRow {
			if err := markCharged(ctx, tx, charge.OperationKey, mode); err != nil {
				return chargeOldWay, err
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return chargeOldWay, &unknownCommitError{mode: mode, err: err}
	}
	if mode == meter.ModeLive {
		return chargeDone, nil
	}
	return chargeOldWay, nil
}

// markCharged notes on the ledger row how the charge was taken. Live, the billing service
// charges it, so there is nothing left to track here.
func markCharged(ctx context.Context, tx pgx.Tx, operationKey string, mode meter.Mode) error {
	query := `update usage_events set meter_mode = $2 where operation_key = $1`
	if mode == meter.ModeLive {
		query = `update usage_events set meter_mode = $2, status = 'tracking_succeeded', updated_at = now() where operation_key = $1`
	}
	_, err := tx.Exec(ctx, query, operationKey, string(mode))
	return err
}

// outcomeAfterUnknownCommit looks for the row of a commit that failed. A charge that may be
// with the meter is not also taken from Autumn: a missed charge can be put right, and nobody
// may notice a double one.
func (c usageCharger) outcomeAfterUnknownCommit(ctx context.Context, scope irisOrgScope, charge irisCharge, mode meter.Mode) (chargeOutcome, error) {
	var saved bool
	err := c.pool.QueryRow(ctx, `select exists (select 1 from usage_events where operation_key = $1)`, charge.OperationKey).Scan(&saved)
	switch {
	case mode == meter.ModeLive && (err != nil || saved):
		if err != nil {
			slog.ErrorContext(ctx, "iris_usage_meter_outcome_unknown", "operation_key", charge.OperationKey, "source", charge.Source, "error", err)
		}
		return chargeDone, nil
	case err != nil || saved:
		return chargeOldWay, err
	case charge.LiveOnly:
		return chargeNotLive, nil
	case charge.MeterRowOnly || charge.LiveRowOnly:
		return chargeOldWay, nil
	}
	inserted, err := insertCharge(ctx, c.pool, scope, charge)
	if err == nil && !inserted {
		return chargeDone, nil
	}
	return chargeOldWay, err
}

// records completes the charge's usage records: who the work was for, and an operation key for
// each. One record has the ledger row's key; several add the number of the call.
func (c usageCharger) records(scope irisOrgScope, charge irisCharge) []*billingv1.RecordRequest {
	out := make([]*billingv1.RecordRequest, 0, len(charge.Records))
	for i, partial := range charge.Records {
		record := proto.CloneOf(partial)
		record.OperationKey = charge.OperationKey
		if len(charge.Records) > 1 {
			record.OperationKey = fmt.Sprintf("%s:call:%d", charge.OperationKey, i)
		}
		record.OrganizationId = scope.OrganizationID
		record.CredentialSource = billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY
		// The meter refuses an ID here that is not a UUID.
		if isMeterUUID(scope.UserID) {
			record.ActorUserId = scope.UserID
		}
		if scope.ThreadID != "" {
			if isMeterUUID(scope.ThreadID) {
				record.InteractionId = scope.ThreadID
			}
			if record.ResourceType == "" {
				record.ResourceType, record.ResourceId = irisThreadResource, scope.ThreadID
			}
		}
		if record.CompletedAt == nil {
			record.CompletedAt = timestamppb.Now()
		}
		out = append(out, record)
	}
	return out
}

// isMeterUUID is stricter than uuid.Validate, which also takes forms that PostgreSQL does not.
func isMeterUUID(id string) bool { return len(id) == 36 && uuid.Validate(id) == nil }

// insertCharge writes the ledger row as tracking_pending. It returns false when a row with the
// operation key already exists, so the charge was already taken.
func insertCharge(ctx context.Context, db meter.Querier, scope irisOrgScope, charge irisCharge) (bool, error) {
	dimensions := map[string]any{}
	for key, value := range charge.Dimensions {
		dimensions[key] = value
	}
	quantity := 0
	var estimated *float64
	switch {
	case charge.CostSource != "":
		dimensions["cost_usd"] = charge.CostUSD
		dimensions["cost_source"] = charge.CostSource
		estimated = &charge.CostUSD
	case charge.Units:
		dimensions["units"] = charge.Track.OutputTokens
	default:
		dimensions["input_tokens"] = charge.Track.InputTokens
		dimensions["output_tokens"] = charge.Track.OutputTokens
		quantity = charge.Track.InputTokens + charge.Track.OutputTokens
	}
	if scope.ThreadID != "" {
		dimensions["iris_thread_id"] = scope.ThreadID
		if scope.ThreadTitle != "" {
			dimensions["iris_thread_title"] = scope.ThreadTitle
		}
	}
	var id string
	err := db.QueryRow(ctx, `
        insert into usage_events (organization_id, feature_id, status, operation_key, quantity, model_id,
            credential_source, dimensions, source, actor_user_id, estimated_amount_usd)
        values ($1, 'ai_tokens', 'tracking_pending', $2, $3, $4, 'gateway', $5::jsonb, $6, nullif($7, '')::uuid, $8)
        on conflict (operation_key) do nothing
        returning id::text`,
		scope.OrganizationID, charge.OperationKey, quantity, irisFirstNonEmpty(charge.LedgerModel, charge.Track.ModelID),
		string(mustJSON(dimensions)), charge.Source, scope.UserID, estimated).Scan(&id)
	if isNoRows(err) {
		return false, nil
	}
	return err == nil, err
}

// settleCharge records what Autumn charged, or why it did not.
func (c usageCharger) settleCharge(ctx context.Context, operationKey string, chargedUSD float64, trackErr error) error {
	if c.pool == nil {
		return nil
	}
	if trackErr != nil {
		_, err := c.pool.Exec(ctx, `
            update usage_events set status = 'tracking_failed', autumn_track_error = $2, updated_at = now()
            where operation_key = $1`, operationKey, truncate(trackErr.Error(), 500))
		return err
	}
	_, err := c.pool.Exec(ctx, `
        update usage_events set status = 'tracking_succeeded', amount_usd = $2, autumn_tracked_at = now(),
            autumn_track_error = null, updated_at = now()
        where operation_key = $1`, operationKey, chargedUSD)
	return err
}
