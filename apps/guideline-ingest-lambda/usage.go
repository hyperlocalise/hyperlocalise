package main

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	"github.com/hyperlocalise/hyperlocalise/internal/textextract"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	// scanTokensLineItem is what reading a scanned PDF or an image is billed as.
	scanTokensLineItem = "ai.agent.tokens"
	// scanUsageSource names the work in the usage ledger.
	scanUsageSource = "guideline_scan_text"
	// gatewayGenerationPrefix starts the IDs that AI Gateway can give the cost of.
	gatewayGenerationPrefix = "gen_"
)

// scanUsage is the model call that read a scanned document, and who pays for it.
type scanUsage struct {
	organizationID string
	projectID      string
	tokens         textextract.VisionUsage
}

// recordScanUsage writes the ledger row and the meter record in the transaction that saves the
// text. The revision is the operation key, because a revision's text is saved once.
func recordScanUsage(ctx context.Context, tx pgx.Tx, documentID, revisionID string, usage scanUsage) error {
	operationKey := scanUsageSource + ":" + revisionID
	tokens := usage.tokens
	total := tokens.InputTokens + tokens.OutputTokens
	dimensions := map[string]any{
		"input_tokens": tokens.InputTokens, "output_tokens": tokens.OutputTokens, "document_id": documentID,
	}
	if usage.projectID != "" {
		dimensions["project_id"] = usage.projectID
	}
	encoded, err := json.Marshal(dimensions)
	if err != nil {
		return err
	}
	// The billing service charges it, so there is nothing left to track here.
	if _, err := tx.Exec(ctx, `
        insert into usage_events (organization_id, feature_id, status, operation_key, quantity, model_id, credential_source, dimensions, source)
        values ($1, 'ai_tokens', 'tracking_succeeded', $2, $3, $4, 'gateway', $5::jsonb, $6)
        on conflict (operation_key) do nothing`,
		usage.organizationID, operationKey, total, tokens.Model, string(encoded), scanUsageSource); err != nil {
		return err
	}
	cached := min(tokens.CachedTokens, tokens.InputTokens)
	reasoning := min(tokens.ReasoningTokens, tokens.OutputTokens)
	record := &billingv1.RecordRequest{
		OperationKey:   operationKey,
		OrganizationId: usage.organizationID,
		LineItemId:     scanTokensLineItem,
		Unit:           "token",
		Quantity:       strconv.FormatInt(total, 10),
		Tokens: &billingv1.TokenUsage{
			InputTokens:     tokens.InputTokens - cached,
			CacheReadTokens: cached,
			OutputTokens:    tokens.OutputTokens - reasoning,
			ReasoningTokens: reasoning,
		},
		ModelId:          tokens.Model,
		CredentialSource: billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY,
		ProjectId:        usage.projectID,
		ResourceType:     "guideline_document",
		ResourceId:       documentID,
		CompletedAt:      timestamppb.Now(),
	}
	if strings.HasPrefix(tokens.ResponseID, gatewayGenerationPrefix) {
		record.ProviderGenerationId = tokens.ResponseID
	}
	return meter.Record(ctx, tx, record)
}
