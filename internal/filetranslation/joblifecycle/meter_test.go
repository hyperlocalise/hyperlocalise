package joblifecycle

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

func TestTrackAICreditLeavesMeteredWorkToTheBillingService(t *testing.T) {
	const gateway, byok = CredentialSourceGateway, CredentialSourceBYOK
	for name, test := range map[string]struct {
		metered     bool
		credential  string
		usage       TokenUsage
		quantities  []string
		amount      string
		autumnCalls int
	}{
		"off":                      {credential: gateway, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, amount: "0.250000000", autumnCalls: 1},
		"on":                       {metered: true, credential: gateway, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, quantities: []string{"140"}},
		"on with a customer's key": {metered: true, credential: byok, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, quantities: []string{"140"}},
		"a job of many calls":      {metered: true, credential: gateway, usage: TokenUsage{InputTokens: 180_000, OutputTokens: 20, TotalTokens: 180_020}, quantities: []string{"90010", "90010"}},
		"refused by the meter":     {metered: true, credential: gateway, usage: TokenUsage{InputTokens: 150, OutputTokens: -10, TotalTokens: 140}, amount: "0.250000000", autumnCalls: 1},
	} {
		t.Run(name, func(t *testing.T) {
			pool := integrationPool(t)
			f := seed(t, pool)
			tx, err := pool.Begin(t.Context())
			require.NoError(t, err)
			t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
			fake := &fakeAutumn{}
			store := &Store{Pool: tx, Autumn: fake.client(t)}
			input := AICreditInput{
				OrganizationID: f.orgID, ParentOperationKey: "job:" + uuid.NewString() + ":translation_jobs", Source: translationJobCompleteSource,
				ModelID: sandboxGatewayModelID, CredentialSource: test.credential, TokenUsage: test.usage, JobID: f.seedJob(t, nil),
				Metered: test.metered,
			}
			status, err := store.TrackAICredit(t.Context(), tx, input)
			require.NoError(t, err)
			require.Equal(t, TrackSucceeded, status)
			require.Len(t, fake.paths, test.autumnCalls)

			key := input.ParentOperationKey + ":ai_tokens"
			var rowStatus, amount string
			var quantity int
			require.NoError(t, tx.QueryRow(t.Context(), `
                select status::text, coalesce(amount_usd::text, ''), quantity
                from usage_events where operation_key = $1`, key).Scan(&rowStatus, &amount, &quantity))
			require.Equal(t, []string{"tracking_succeeded", test.amount}, []string{rowStatus, amount})
			require.Equal(t, test.usage.TotalTokens, quantity)

			// A second attempt charges nothing, also when the flag was turned off since.
			input.Metered = false
			if len(test.quantities) > 0 {
				_, err = store.TrackAICredit(t.Context(), tx, input)
				require.NoError(t, err)
				require.Empty(t, fake.paths)
			}

			rows, err := tx.Query(t.Context(), `select payload::text from usage_outbox where organization_id = $1 order by operation_key`, f.orgID)
			require.NoError(t, err)
			payloads, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			require.Len(t, payloads, len(test.quantities))
			for i, payload := range payloads {
				record := &billingv1.RecordRequest{}
				require.NoError(t, protojson.Unmarshal([]byte(payload), record))
				require.Equal(t, test.quantities[i], record.GetQuantity())
				require.Equal(t, input.JobID, record.GetJobId())
				require.Equal(t, sandboxGatewayModelID, record.GetModelId())
				require.Equal(t, "ai.translate.tokens", record.GetLineItemId())
				wantKey, wantCredential := key, billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY
				if len(payloads) > 1 {
					wantKey += []string{":call:0", ":call:1"}[i]
				}
				if test.credential == byok {
					wantCredential = billingv1.CredentialSource_CREDENTIAL_SOURCE_BYOK
				}
				require.Equal(t, wantKey, record.GetOperationKey())
				require.Equal(t, wantCredential, record.GetCredentialSource())
				require.True(t, len(payloads) > 1 || proto.Equal(&billingv1.TokenUsage{InputTokens: 100, OutputTokens: 40}, record.GetTokens()))
			}
		})
	}
}

// overlapTx runs another attempt just before the first attempt writes its usage row.
type overlapTx struct {
	pgx.Tx
	overlap *func()
}

func (o overlapTx) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := o.Tx.Begin(ctx)
	return overlapTx{Tx: tx, overlap: o.overlap}, err
}

func (o overlapTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if run := *o.overlap; run != nil && strings.Contains(sql, "insert into usage_events") {
		*o.overlap = nil
		run()
	}
	return o.Tx.QueryRow(ctx, sql, args...)
}

func TestTrackAICreditOverlappingAttemptsFollowTheRow(t *testing.T) {
	for name, test := range map[string]struct {
		first, second        bool
		autumnCalls, records int
	}{
		"off, then on": {second: true, records: 1},
		"on, then off": {first: true, autumnCalls: 1},
	} {
		t.Run(name, func(t *testing.T) {
			pool := integrationPool(t)
			f := seed(t, pool)
			tx, err := pool.Begin(t.Context())
			require.NoError(t, err)
			t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
			fake := &fakeAutumn{}
			client := fake.client(t)
			input := AICreditInput{
				OrganizationID: f.orgID, ParentOperationKey: "job:" + uuid.NewString() + ":translation_jobs", Source: translationJobCompleteSource,
				ModelID: sandboxGatewayModelID, TokenUsage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, JobID: f.seedJob(t, nil),
			}
			overlap := func() {
				second := input
				second.Metered = test.second
				_, err := (&Store{Pool: tx, Autumn: client}).TrackAICredit(t.Context(), tx, second)
				require.NoError(t, err)
			}
			input.Metered = test.first
			wrapped := overlapTx{Tx: tx, overlap: &overlap}
			_, err = (&Store{Pool: wrapped, Autumn: client}).TrackAICredit(t.Context(), wrapped, input)
			require.NoError(t, err)

			require.Nil(t, overlap)
			require.Len(t, fake.paths, test.autumnCalls)
			var records int
			var status string
			require.NoError(t, tx.QueryRow(t.Context(), `select count(*) from usage_outbox where organization_id = $1`, f.orgID).Scan(&records))
			require.Equal(t, test.records, records)
			require.NoError(t, tx.QueryRow(t.Context(), `select status::text from usage_events where operation_key = $1`, input.ParentOperationKey+":ai_tokens").Scan(&status))
			require.Equal(t, TrackSucceeded, status)
		})
	}
}

func TestMeteredJobRecordsEachModelOnce(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	tx, err := pool.Begin(t.Context())
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	fake := &fakeAutumn{}
	store := &Store{Pool: tx, Autumn: fake.client(t)}
	jobID := f.seedJob(t, nil)
	key := "job:" + jobID + ":translation_jobs"
	input := BillableUsageInput{
		OrganizationID: f.orgID, OperationKey: key, AutumnEventName: translationJobCompletedEvent, JobID: jobID, Metered: true,
		TokenUsage: WithBillingMetadata(&TokenUsage{InputTokens: 5, OutputTokens: 5, TotalTokens: 10}, nil),
		OtherModelUsage: []TokenUsage{
			{InputTokens: 20, OutputTokens: 10, TotalTokens: 30, ModelID: "anthropic/claude-sonnet-4.6", CredentialSource: CredentialSourceGateway},
		},
	}
	_, err = store.CompleteAndTrackBillableUsage(t.Context(), tx, input)
	require.NoError(t, err)
	input.Metered = false
	_, err = store.CompleteAndTrackBillableUsage(t.Context(), tx, input)
	require.NoError(t, err)

	rows, err := tx.Query(t.Context(), `
        select operation_key || ' ' || (payload->>'modelId') || ' ' || (payload->>'quantity')
        from usage_outbox where organization_id = $1 order by operation_key`, f.orgID)
	require.NoError(t, err)
	records, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Equal(t, []string{
		key + ":ai_tokens " + sandboxGatewayModelID + " 10",
		key + ":ai_tokens:gateway:anthropic/claude-sonnet-4.6 anthropic/claude-sonnet-4.6 30",
	}, records)
	for _, path := range fake.paths {
		require.NotContains(t, path, "track_tokens")
	}
}
