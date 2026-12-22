package meter

import (
	"context"
	"errors"
	"testing"
	"time"

	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const testOrganizationID = "7f8e4b1c-3f0a-4c55-9d0e-0a8f4f0f6a11"

func tokenRecord() *billingv1.RecordRequest {
	return &billingv1.RecordRequest{
		OperationKey:     "translation-job:1:fr",
		OrganizationId:   testOrganizationID,
		LineItemId:       "ai.translate.tokens",
		Quantity:         "1250",
		Unit:             "token",
		Tokens:           &billingv1.TokenUsage{InputTokens: 1000, CacheReadTokens: 250},
		ModelId:          "openai/gpt-5",
		CredentialSource: billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY,
		CompletedAt:      timestamppb.New(time.Date(2027, 1, 20, 0, 0, 0, 0, time.UTC)),
	}
}

type fakeTx struct {
	args []any
	err  error
}

func (f *fakeTx) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.args = args
	return pgconn.CommandTag{}, f.err
}

func TestRecordStoresTheWholeRecord(t *testing.T) {
	tx := &fakeTx{}
	require.NoError(t, Record(t.Context(), tx, ModeLive, tokenRecord()))
	require.Equal(t, "translation-job:1:fr", tx.args[0])
	require.Equal(t, testOrganizationID, tx.args[1])
	var stored billingv1.RecordRequest
	require.NoError(t, protojson.Unmarshal([]byte(tx.args[2].(string)), &stored))
	require.True(t, proto.Equal(tokenRecord(), &stored))
}

func TestRecordMarksShadowRecords(t *testing.T) {
	tx, record := &fakeTx{}, tokenRecord()
	require.NoError(t, Record(t.Context(), tx, ModeShadow, record))
	var stored billingv1.RecordRequest
	require.NoError(t, protojson.Unmarshal([]byte(tx.args[2].(string)), &stored))
	require.True(t, stored.GetShadow())
	require.False(t, record.GetShadow(), "the caller's record is left alone")

	tx = &fakeTx{}
	require.ErrorIs(t, Record(t.Context(), tx, ModeOff, record), ErrInvalidRecord)
	require.Empty(t, tx.args)
}

func TestRecordReturnsDatabaseErrors(t *testing.T) {
	failure := errors.New("connection lost")
	err := Record(t.Context(), &fakeTx{err: failure}, ModeLive, tokenRecord())
	require.ErrorIs(t, err, failure)
	require.NotErrorIs(t, err, ErrInvalidRecord)
}

func TestRecordRefusesInvalidRecords(t *testing.T) {
	at := func(hour int) *timestamppb.Timestamp {
		return timestamppb.New(time.Date(2027, 1, 20, hour, 0, 0, 0, time.UTC))
	}
	tests := map[string]func(*billingv1.RecordRequest){
		"no operation key":         func(r *billingv1.RecordRequest) { r.OperationKey = "" },
		"organization slug":        func(r *billingv1.RecordRequest) { r.OrganizationId = "acme" },
		"interaction ID":           func(r *billingv1.RecordRequest) { r.InteractionId = "thread-1" },
		"organization URN":         func(r *billingv1.RecordRequest) { r.OrganizationId = "urn:uuid:" + testOrganizationID },
		"no line item":             func(r *billingv1.RecordRequest) { r.LineItemId = "" },
		"no quantity":              func(r *billingv1.RecordRequest) { r.Quantity = "" },
		"negative quantity":        func(r *billingv1.RecordRequest) { r.Tokens, r.Quantity = nil, "-1" },
		"quantity with exponent":   func(r *billingv1.RecordRequest) { r.Tokens, r.Quantity = nil, "1e3" },
		"no unit":                  func(r *billingv1.RecordRequest) { r.Unit = "" },
		"no completion time":       func(r *billingv1.RecordRequest) { r.CompletedAt = nil },
		"no model":                 func(r *billingv1.RecordRequest) { r.ModelId = "" },
		"no credential source":     func(r *billingv1.RecordRequest) { r.CredentialSource = 0 },
		"quantity is not the sum":  func(r *billingv1.RecordRequest) { r.Quantity = "1000" },
		"negative token count":     func(r *billingv1.RecordRequest) { r.Tokens.OutputTokens = -1 },
		"period without an end":    func(r *billingv1.RecordRequest) { r.PeriodStart = at(1) },
		"period ends at its start": func(r *billingv1.RecordRequest) { r.PeriodStart, r.PeriodEnd = at(1), at(1) },
	}
	for name, breakRecord := range tests {
		t.Run(name, func(t *testing.T) {
			record, tx := tokenRecord(), &fakeTx{}
			breakRecord(record)
			require.ErrorIs(t, Record(t.Context(), tx, ModeLive, record), ErrInvalidRecord)
			require.Nil(t, tx.args, "nothing may be written")
		})
	}
}

func TestRecordAcceptsMediaWithTokens(t *testing.T) {
	record := tokenRecord()
	record.LineItemId, record.Unit, record.Quantity = "media.image", "image", "2"
	require.NoError(t, Record(t.Context(), &fakeTx{}, ModeLive, record))
}

func TestRecordAcceptsFractionsWithoutTokens(t *testing.T) {
	record := tokenRecord()
	record.Tokens, record.ModelId, record.CredentialSource, record.Quantity = nil, "", 0, "0.75"
	require.NoError(t, Record(t.Context(), &fakeTx{}, ModeLive, record))
}
