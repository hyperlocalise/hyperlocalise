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

func TestTrackAICreditFollowsTheMeterSwitch(t *testing.T) {
	const gateway, byok = CredentialSourceGateway, CredentialSourceBYOK
	for name, test := range map[string]struct {
		mode, credential string
		usage            TokenUsage
		quantities       []string
		meterMode        string
		amount           string
		autumnCalls      int
	}{
		"off":                        {mode: "off", credential: gateway, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, amount: "0.250000000", autumnCalls: 1},
		"shadow":                     {mode: "shadow", credential: gateway, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, quantities: []string{"140"}, meterMode: "shadow", amount: "0.250000000", autumnCalls: 1},
		"live":                       {mode: "live", credential: gateway, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, quantities: []string{"140"}, meterMode: "live"},
		"live with a customer's key": {mode: "live", credential: byok, usage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, quantities: []string{"140"}, meterMode: "live"},
		"a job of many calls":        {mode: "live", credential: gateway, usage: TokenUsage{InputTokens: 180_000, OutputTokens: 20, TotalTokens: 180_020}, quantities: []string{"90010", "90010"}, meterMode: "live"},
		"refused by the meter":       {mode: "live", credential: gateway, usage: TokenUsage{InputTokens: 150, OutputTokens: -10, TotalTokens: 140}, amount: "0.250000000", autumnCalls: 1},
	} {
		t.Run(name, func(t *testing.T) {
			pool := integrationPool(t)
			f := seed(t, pool)
			// Never committed, so that tests running at the same time do not see the switch move.
			tx, err := pool.Begin(t.Context())
			require.NoError(t, err)
			t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
			_, err = tx.Exec(t.Context(), `update usage_meter_switch set mode = $1`, test.mode)
			require.NoError(t, err)
			fake := &fakeAutumn{}
			store := &Store{Pool: tx, Autumn: fake.client(t)}
			input := AICreditInput{
				OrganizationID: f.orgID, ParentOperationKey: "job:" + uuid.NewString() + ":translation_jobs", Source: translationJobCompleteSource,
				ModelID: sandboxGatewayModelID, CredentialSource: test.credential, TokenUsage: test.usage, JobID: f.seedJob(t, nil),
			}
			status, err := store.TrackAICredit(t.Context(), tx, input)
			require.NoError(t, err)
			require.Equal(t, TrackSucceeded, status)
			require.Len(t, fake.paths, test.autumnCalls)

			key := input.ParentOperationKey + ":ai_tokens"
			var rowStatus, meterMode, amount string
			var quantity int
			require.NoError(t, tx.QueryRow(t.Context(), `
                select status::text, coalesce(meter_mode, ''), coalesce(amount_usd::text, ''), quantity
                from usage_events where operation_key = $1`, key).Scan(&rowStatus, &meterMode, &amount, &quantity))
			require.Equal(t, []string{"tracking_succeeded", test.meterMode, test.amount}, []string{rowStatus, meterMode, amount})
			require.Equal(t, test.usage.TotalTokens, quantity)

			// Another attempt follows the row, also after the switch was turned off.
			_, err = tx.Exec(t.Context(), `update usage_meter_switch set mode = 'off'`)
			require.NoError(t, err)
			if test.meterMode == "live" {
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
		first, second        string
		autumnCalls, records int
	}{
		"the switch goes live": {first: "off", second: "live", records: 1},
		// Two attempts at the old charge both reach Autumn, as they did before the meter.
		"the switch goes off": {first: "live", second: "off", autumnCalls: 2},
	} {
		t.Run(name, func(t *testing.T) {
			pool := integrationPool(t)
			f := seed(t, pool)
			tx, err := pool.Begin(t.Context())
			require.NoError(t, err)
			t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
			setMode := func(mode string) {
				_, err := tx.Exec(t.Context(), `update usage_meter_switch set mode = $1`, mode)
				require.NoError(t, err)
			}
			fake := &fakeAutumn{}
			client := fake.client(t)
			input := AICreditInput{
				OrganizationID: f.orgID, ParentOperationKey: "job:" + uuid.NewString() + ":translation_jobs", Source: translationJobCompleteSource,
				ModelID: sandboxGatewayModelID, TokenUsage: TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, JobID: f.seedJob(t, nil),
			}
			overlap := func() {
				setMode(test.second)
				_, err := (&Store{Pool: tx, Autumn: client}).TrackAICredit(t.Context(), tx, input)
				require.NoError(t, err)
			}
			setMode(test.first)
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
