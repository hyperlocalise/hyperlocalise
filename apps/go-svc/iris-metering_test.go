package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/check"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

func TestEveryIrisModelHasALineItem(t *testing.T) {
	raw, err := os.ReadFile("../../proto/billing/v1/line-items.json")
	require.NoError(t, err)
	var lineItems map[string]struct{ Unit string }
	require.NoError(t, json.Unmarshal(raw, &lineItems))
	for _, model := range irisModels() {
		lineItem, unit := irisMeterLineItem(model)
		require.Contains(t, lineItems, lineItem, model.ID)
		require.Equal(t, lineItems[lineItem].Unit, unit, model.ID)
	}
	for _, lineItem := range []string{meterAgentTokens, meterChatTokens, meterCheckTokens, meterTranslateTokens} {
		require.Equal(t, "token", lineItems[lineItem].Unit, lineItem)
	}
}

func meterTestModel(t *testing.T, id string) irisModelInfo {
	t.Helper()
	model, ok := irisModelByID(id)
	require.True(t, ok, id)
	return model
}

func meterTestBox(name string, payloads ...[]byte) []byte {
	size := 8
	for _, payload := range payloads {
		size += len(payload)
	}
	out := append(binary.BigEndian.AppendUint32(nil, uint32(size)), name...)
	for _, payload := range payloads {
		out = append(out, payload...)
	}
	return out
}

// meterTestMP4 is an H.264 video with a sound track.
func meterTestMP4(seconds uint32, width, height uint16) []byte {
	track := func(handler, codec string) []byte {
		hdlr := make([]byte, 24)
		copy(hdlr[8:], handler)
		entry := make([]byte, 78)
		binary.BigEndian.PutUint16(entry[24:], width)
		binary.BigEndian.PutUint16(entry[26:], height)
		stsd := meterTestBox("stsd", []byte{0, 0, 0, 0, 0, 0, 0, 1}, meterTestBox(codec, entry))
		return meterTestBox("trak", meterTestBox("mdia", meterTestBox("hdlr", hdlr), meterTestBox("minf", meterTestBox("stbl", stsd))))
	}
	header := make([]byte, 100)
	binary.BigEndian.PutUint32(header[12:], 1)
	binary.BigEndian.PutUint32(header[16:], seconds)
	return append(append(meterTestBox("ftyp", []byte("isom\x00\x00\x00\x00")),
		meterTestBox("moov", meterTestBox("mvhd", header), track("vide", "avc1"), track("soun", "mp4a"))...),
		meterTestBox("mdat", []byte("frames"))...)
}

// meterTestWAV is silence at 1,000 bytes a second.
func meterTestWAV(seconds float64) []byte {
	data := make([]byte, int(seconds*1000))
	format := make([]byte, 16)
	binary.LittleEndian.PutUint32(format[8:], 1000)
	out := append([]byte("RIFF\x00\x00\x00\x00WAVEfmt "), binary.LittleEndian.AppendUint32(nil, 16)...)
	out = append(append(out, format...), "data"...)
	return append(binary.LittleEndian.AppendUint32(out, uint32(len(data))), data...)
}

func TestIrisGenerationRecords(t *testing.T) {
	audio := func(role string, data []byte) []irisProviderInput {
		return []irisProviderInput{{Role: role, Bytes: data}}
	}
	withSound := true
	tests := map[string]struct {
		model   string
		req     irisProviderRequest
		outputs []irisProviderOutput
		want    *billingv1.RecordRequest
	}{
		"image that reports tokens": {
			model: "nano-banana-3",
			outputs: []irisProviderOutput{{
				Bytes: irisTestPNG(t, 1344, 768), ServedModel: "google/gemini-nano-banana-3", GenerationIDs: []string{"gen_failed", "gen_served"},
				Usage: []irisTokenUsage{{Model: "google/gemini-nano-banana-3", InputTokens: 20, OutputTokens: 1300}},
			}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.image", Unit: "image", Quantity: "1", ModelId: "google/gemini-nano-banana-3", ProviderGenerationId: "gen_served",
				Tokens: &billingv1.TokenUsage{InputTokens: 20, OutputTokens: 1300}, Media: &billingv1.MediaDetails{Resolution: "1K"},
			},
		},
		"fallback image model": {
			model:   "image-edit",
			outputs: []irisProviderOutput{{Bytes: irisTestPNG(t, 1024, 1536), ServedModel: "openai/gpt-image-2.6-flare"}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.image", Unit: "image", Quantity: "1", ModelId: "openai/gpt-image-2.6-flare",
			},
		},
		"square image": {
			model:   "grok-imagine-image-2.0",
			outputs: []irisProviderOutput{{Bytes: irisTestPNG(t, 1024, 1024)}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.image", Unit: "image", Quantity: "1", ModelId: "spacexai/grok-imagine-image-2.0",
				Media: &billingv1.MediaDetails{Resolution: "1024x1024"},
			},
		},
		"MiniMax video": {
			model: "minimax-h3", req: irisProviderRequest{Duration: 6},
			outputs: []irisProviderOutput{{Bytes: meterTestMP4(6, 1366, 768), MeterModel: "fal:minimax/h3/text-to-video"}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.video", Unit: "second", Quantity: "6", ModelId: "fal:minimax/h3/text-to-video",
				Media: &billingv1.MediaDetails{Resolution: "768p", HasAudio: &withSound},
			},
		},
		"several fal images": {
			model:   "flux-2-pro",
			outputs: []irisProviderOutput{{MeterModel: "fal:fal-ai/flux-2-pro"}, {}, {}},
			want:    &billingv1.RecordRequest{LineItemId: "media.image", Unit: "image", Quantity: "3", ModelId: "fal:fal-ai/flux-2-pro"},
		},
		"video": {
			model: "veo-3.1", req: irisProviderRequest{Duration: 8},
			outputs: []irisProviderOutput{{Bytes: meterTestMP4(9, 1080, 1920)}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.video", Unit: "second", Quantity: "8", ModelId: "google/veo-3.1-generate-001",
				Media: &billingv1.MediaDetails{Resolution: "1080p", HasAudio: &withSound},
			},
		},
		"video without a length asked for": {
			model: "veo-3.1", outputs: []irisProviderOutput{{Bytes: meterTestMP4(5, 1280, 720)}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.video", Unit: "second", Quantity: "5", ModelId: "google/veo-3.1-generate-001",
				Media: &billingv1.MediaDetails{Resolution: "720p", HasAudio: &withSound},
			},
		},
		"video that cannot be read": {
			model: "veo-3.1", outputs: []irisProviderOutput{{Bytes: []byte("webm")}},
			want: &billingv1.RecordRequest{LineItemId: "media.video", Unit: "second", Quantity: "6", ModelId: "google/veo-3.1-generate-001"},
		},
		"upscaled video": {
			model: "bytedance-upscaler", req: irisProviderRequest{Duration: 3},
			outputs: []irisProviderOutput{{Bytes: meterTestMP4(12, 3840, 2160), MeterModel: "fal:upscaler"}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.video", Unit: "second", Quantity: "12", ModelId: "fal:upscaler",
				Media: &billingv1.MediaDetails{Resolution: "4k", HasAudio: &withSound},
			},
		},
		"speech": {
			model: "gemini-3.8-flash-tts", req: irisProviderRequest{Prompt: "Xin chào"}, outputs: []irisProviderOutput{{Bytes: meterTestWAV(4)}},
			want: &billingv1.RecordRequest{
				LineItemId: "media.speech", Unit: "character", Quantity: "8", ModelId: "google/gemini-3.8-flash-tts",
				Tokens: &billingv1.TokenUsage{InputTokens: 2, AudioOutputTokens: 100},
			},
		},
		"dialogue": {
			model: "elevenlabs-dialogue",
			req: irisProviderRequest{Prompt: "ignored", Fields: irisGenerateRequest{"lines": []any{
				map[string]any{"text": "Hello", "voice": "a"}, map[string]any{"text": "Hi!", "voice": "b"},
			}}},
			outputs: []irisProviderOutput{{MeterModel: "elevenlabs:eleven_v3"}},
			want:    &billingv1.RecordRequest{LineItemId: "media.speech", Unit: "character", Quantity: "8", ModelId: "elevenlabs:eleven_v3"},
		},
		"voice design": {
			model:   "elevenlabs-voice-design",
			outputs: []irisProviderOutput{{MeterModel: "elevenlabs:eleven_ttv_v3", Characters: 120}, {}},
			want:    &billingv1.RecordRequest{LineItemId: "media.speech", Unit: "character", Quantity: "120", ModelId: "elevenlabs:eleven_ttv_v3"},
		},
		"music": {
			model: "elevenlabs-music", req: irisProviderRequest{Duration: 30},
			outputs: []irisProviderOutput{{Bytes: meterTestWAV(12.5), MeterModel: "elevenlabs:music_v1"}},
			want:    &billingv1.RecordRequest{LineItemId: "media.audio", Unit: "second", Quantity: "12.5", ModelId: "elevenlabs:music_v1"},
		},
		"stems are charged on what was split": {
			model: "elevenlabs-stem-separation", req: irisProviderRequest{Inputs: audio("media", meterTestWAV(20))},
			outputs: []irisProviderOutput{{Bytes: meterTestWAV(20), MeterModel: "elevenlabs:two"}, {Bytes: meterTestWAV(20)}},
			want:    &billingv1.RecordRequest{LineItemId: "media.audio", Unit: "second", Quantity: "20", ModelId: "elevenlabs:two"},
		},
		"transcript": {
			model: "universal-3.5-pro", req: irisProviderRequest{Inputs: audio("audio", meterTestWAV(100))}, outputs: []irisProviderOutput{{}},
			want: &billingv1.RecordRequest{LineItemId: "media.transcription", Unit: "minute", Quantity: "1.6667", ModelId: "google/gemini-3.5-transcribe", Tokens: &billingv1.TokenUsage{AudioInputTokens: 2500, OutputTokens: 292}},
		},
		"dub of a video": {
			model: "elevenlabs-dubbing", req: irisProviderRequest{Inputs: audio("media", meterTestMP4(90, 1280, 720))},
			outputs: []irisProviderOutput{{MeterModel: "elevenlabs:dubbing"}},
			want:    &billingv1.RecordRequest{LineItemId: "media.dubbing", Unit: "minute", Quantity: "1.5", ModelId: "elevenlabs:dubbing"},
		},
		"dub of an unknown length": {
			model: "elevenlabs-dubbing", req: irisProviderRequest{Inputs: audio("media", []byte("webm"))},
			outputs: []irisProviderOutput{{MeterModel: "elevenlabs:dubbing"}},
			want:    &billingv1.RecordRequest{LineItemId: "media.dubbing", Unit: "minute", Quantity: "1", ModelId: "elevenlabs:dubbing"},
		},
		"lip-sync as the provider measured it": {
			model: "elevenlabs-lipsync", outputs: []irisProviderOutput{{DurationSeconds: 45, MeterModel: "elevenlabs:lipsync"}},
			want: &billingv1.RecordRequest{LineItemId: "media.lipsync", Unit: "minute", Quantity: "0.75", ModelId: "elevenlabs:lipsync"},
		},
		"image read by a language model": {
			model: "image-text",
			outputs: []irisProviderOutput{{GenerationIDs: []string{"gen_1"}, Usage: []irisTokenUsage{{
				Model: "openai/gpt-6-luna", InputTokens: 100, OutputTokens: 40, Details: irisTokenDetails{CacheReadTokens: 60, ReasoningTokens: 30},
			}}}},
			want: &billingv1.RecordRequest{
				LineItemId: "ai.agent.tokens", Unit: "token", Quantity: "140", ModelId: "openai/gpt-6-luna", ProviderGenerationId: "gen_1",
				Tokens: &billingv1.TokenUsage{InputTokens: 40, CacheReadTokens: 60, OutputTokens: 10, ReasoningTokens: 30},
			},
		},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			test.req.Model = meterTestModel(t, test.model)
			records := irisGenerationRecords(test.req, test.outputs)
			require.Len(t, records, 1)
			require.Truef(t, proto.Equal(test.want, records[0]), "want %v\ngot  %v", test.want, records[0])
		})
	}
	require.Empty(t, irisGenerationRecords(irisProviderRequest{Model: meterTestModel(t, "listen")}, []irisProviderOutput{{}}),
		"a token model that reports no tokens is charged the old way")
}

func TestIrisTokenPoolsNeverCountATokenTwice(t *testing.T) {
	pools, total := irisTokenPools(irisTokenUsage{InputTokens: 10, OutputTokens: 5, Details: irisTokenDetails{
		CacheReadTokens: 8, AudioInputTokens: 8, ReasoningTokens: 9, AudioOutputTokens: -1,
	}})
	require.Equal(t, 15, total)
	require.True(t, proto.Equal(&billingv1.TokenUsage{CacheReadTokens: 8, AudioInputTokens: 2, ReasoningTokens: 5}, pools), pools)
}

func TestReadIrisChatGatewayStreamKeepsTokenDetailsFromClients(t *testing.T) {
	var done irisChatStreamEvent
	require.NoError(t, readIrisChatGatewayStream(strings.NewReader(
		`data: {"id":"gen_9","choices":[{"delta":{"content":"hi"}}]}`+"\n\n"+
			`data: {"id":"gen_9","choices":[],"usage":{"prompt_tokens":50,"completion_tokens":20,"prompt_tokens_details":{"cached_tokens":30},"completion_tokens_details":{"reasoning_tokens":5}}}`+"\n\ndata: [DONE]\n"),
		func(event irisChatStreamEvent) error {
			done = event
			return nil
		}))
	require.Equal(t, irisTokenDetails{CacheReadTokens: 30, ReasoningTokens: 5, GenerationID: "gen_9"}, done.Usage.details)
	require.JSONEq(t, `{"inputTokens":50,"outputTokens":20}`, string(mustJSON(done.Usage)))
}

// meterTestTx is a pool for the code under test whose rows are never committed.
func meterTestTx(t *testing.T, scope *testenv.Scope) pgx.Tx {
	t.Helper()
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	return tx
}

type meterTestRow struct {
	Key, Status string
	HasAmount   bool
}

func meterTestRows(t *testing.T, db pgx.Tx, organizationID string) []meterTestRow {
	t.Helper()
	rows, err := db.Query(t.Context(), `
        select operation_key, status::text, amount_usd is not null from usage_events
        where organization_id = $1 order by operation_key`, organizationID)
	require.NoError(t, err)
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[meterTestRow])
	require.NoError(t, err)
	return found
}

func meterTestOutbox(t *testing.T, db pgx.Tx, organizationID string) []*billingv1.RecordRequest {
	t.Helper()
	rows, err := db.Query(t.Context(), `select payload::text from usage_outbox where organization_id = $1 order by operation_key`, organizationID)
	require.NoError(t, err)
	payloads, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	records := make([]*billingv1.RecordRequest, 0, len(payloads))
	for _, payload := range payloads {
		record := &billingv1.RecordRequest{}
		require.NoError(t, protojson.Unmarshal([]byte(payload), record))
		records = append(records, record)
	}
	return records
}

func meterTestCharge(usages ...irisTokenUsage) irisCharge {
	return irisCharge{
		OperationKey: irisOperationKey("iris-chat"),
		Source:       irisSourceChat,
		Track:        autumn.TrackTokensRequest{ModelID: irisChatGatewayID, InputTokens: 100, OutputTokens: 20},
		Records:      irisTokenRecords(meterChatTokens, usages...),
	}
}

func TestIrisChargeFollowsTheBillingFlag(t *testing.T) {
	usage := irisTokenUsage{Model: irisChatGatewayID, InputTokens: 100, OutputTokens: 20, Details: irisTokenDetails{GenerationID: "gen_1"}}
	const threadID = "7d0c9a52-3f5e-4a51-9f63-0a1a3b1c2d3e"
	for name, test := range map[string]struct {
		metered bool
		row     meterTestRow
		records int
		autumn  int
	}{
		"off": {row: meterTestRow{Status: "tracking_succeeded", HasAmount: true}, autumn: 1},
		"on":  {metered: true, row: meterTestRow{Status: "tracking_succeeded"}, records: 1},
	} {
		t.Run(name, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "member"})
			tx := meterTestTx(t, scope)
			meter := &stubIrisMeter{charged: 0.5}
			api := &irisGenerationAPI{pool: tx, meter: meter, usageBilling: fixedUsageBilling(test.metered)}
			charge := meterTestCharge(usage)
			org := irisOrgScope{OrganizationID: scope.OrganizationID, UserID: scope.UserID, ThreadID: threadID}
			api.charge(t.Context(), org, charge)
			// A second attempt at the same work changes nothing.
			api.charge(t.Context(), org, charge)

			require.Len(t, meter.tokenTracks, test.autumn)
			test.row.Key = charge.OperationKey
			require.Equal(t, []meterTestRow{test.row}, meterTestRows(t, tx, scope.OrganizationID))
			records := meterTestOutbox(t, tx, scope.OrganizationID)
			require.Len(t, records, test.records)
			for _, record := range records {
				require.WithinDuration(t, time.Now(), record.GetCompletedAt().AsTime(), time.Minute)
				record.CompletedAt = nil
				want := &billingv1.RecordRequest{
					OperationKey: charge.OperationKey, OrganizationId: scope.OrganizationID, LineItemId: "ai.chat.tokens", Unit: "token",
					Quantity: "120", Tokens: &billingv1.TokenUsage{InputTokens: 100, OutputTokens: 20}, ModelId: irisChatGatewayID,
					CredentialSource: billingv1.CredentialSource_CREDENTIAL_SOURCE_GATEWAY, ProviderGenerationId: "gen_1",
					ActorUserId: scope.UserID, InteractionId: threadID, ResourceType: "iris_thread", ResourceId: threadID,
				}
				require.Truef(t, proto.Equal(want, record), "want %v\ngot  %v", want, record)
			}
		})
	}
}

func TestIrisChargeTheMeterRefusesIsTakenTheOldWay(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	tx := meterTestTx(t, scope)
	meter := &stubIrisMeter{charged: 0.5}
	usage := irisTokenUsage{Model: irisChatGatewayID, InputTokens: 100, OutputTokens: 20}
	charge := meterTestCharge(usage, usage)
	charge.Records[1].Quantity = "a lot"
	(&irisGenerationAPI{pool: tx, meter: meter, usageBilling: fixedUsageBilling(true)}).charge(t.Context(), irisOrgScope{OrganizationID: scope.OrganizationID}, charge)
	require.Len(t, meter.tokenTracks, 1)
	require.Equal(t, []meterTestRow{{Key: charge.OperationKey, Status: "tracking_succeeded", HasAmount: true}}, meterTestRows(t, tx, scope.OrganizationID))
	require.Empty(t, meterTestOutbox(t, tx, scope.OrganizationID), "not even the record that was valid")
}

// lostCommitPool commits, and then loses the answer.
type lostCommitPool struct{ pgx.Tx }

func (p lostCommitPool) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := p.Tx.Begin(ctx)
	return lostCommitTx{tx}, err
}

type lostCommitTx struct{ pgx.Tx }

func (tx lostCommitTx) Commit(ctx context.Context) error {
	return errors.Join(tx.Tx.Commit(ctx), errors.New("connection lost"))
}

func TestIrisChargeIsTakenOnceWhenTheCommitAnswerIsLost(t *testing.T) {
	for metered, autumnCharges := range map[bool]int{false: 1, true: 0} {
		t.Run(fmt.Sprintf("metered %t", metered), func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "member"})
			tx := meterTestTx(t, scope)
			meter := &stubIrisMeter{charged: 0.5}
			charge := meterTestCharge(irisTokenUsage{Model: irisChatGatewayID, InputTokens: 100, OutputTokens: 20})
			(&irisGenerationAPI{pool: lostCommitPool{tx}, meter: meter, usageBilling: fixedUsageBilling(metered)}).charge(t.Context(), irisOrgScope{OrganizationID: scope.OrganizationID}, charge)
			require.Len(t, meter.tokenTracks, autumnCharges)
			rows := meterTestRows(t, tx, scope.OrganizationID)
			require.Len(t, rows, 1)
			require.Equal(t, "tracking_succeeded", rows[0].Status)
		})
	}
}

func TestIrisJobIsMeteredOncePerModelCall(t *testing.T) {
	job := irisJobRecord{
		ID: "job_meter", Model: "listen", ThreadID: "thread_1", GatewayGenerations: []string{"gen_1", "gen_2"},
		TokenUsage: []irisTokenUsage{{Model: "a/first", InputTokens: 10, OutputTokens: 1}, {Model: "b/second", InputTokens: 20, OutputTokens: 2}},
	}
	job.MeterRecords = irisTokenRecords(meterAgentTokens, job.TokenUsage...)
	key := "iris-generation:job_meter:ai_tokens"

	t.Run("off takes one charge for what the Gateway charged", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		tx := meterTestTx(t, scope)
		meter := &stubIrisMeter{charged: 0.5}
		costs := &stubIrisGatewayCosts{costs: map[string]float64{"gen_1": 0.1, "gen_2": 0.2}}
		job := job
		job.OrgID = scope.OrganizationID
		(&irisGenerationAPI{pool: tx, meter: meter, gatewayCosts: costs}).trackUsage(t.Context(), job)
		require.Len(t, meter.tokenTracks, 1)
		require.Equal(t, defaultIrisUSDCreditModel, meter.tokenTracks[0].ModelID)
		require.Equal(t, []meterTestRow{{Key: key, Status: "tracking_succeeded", HasAmount: true}}, meterTestRows(t, tx, scope.OrganizationID))
		require.Empty(t, meterTestOutbox(t, tx, scope.OrganizationID))
	})

	t.Run("one charge records each of its calls", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		tx := meterTestTx(t, scope)
		charge := irisCharge{OperationKey: key, Source: irisSourceChat, Track: autumn.TrackTokensRequest{ModelID: "a/first", InputTokens: 30, OutputTokens: 3}, Records: job.MeterRecords}
		(&irisGenerationAPI{pool: tx, meter: &stubIrisMeter{}, usageBilling: fixedUsageBilling(true)}).charge(
			t.Context(), irisOrgScope{OrganizationID: scope.OrganizationID, ThreadID: "thread_1"}, charge)
		records := meterTestOutbox(t, tx, scope.OrganizationID)
		require.Len(t, records, 2)
		for i, want := range []struct{ key, model string }{{key + ":call:0", "a/first"}, {key + ":call:1", "b/second"}} {
			require.Equal(t, want.key, records[i].GetOperationKey())
			require.Equal(t, want.model, records[i].GetModelId())
			require.Empty(t, records[i].GetInteractionId(), "thread_1 is not a UUID")
			require.Equal(t, "thread_1", records[i].GetResourceId())
		}
	})

	t.Run("on does not wait for the Gateway cost", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		tx := meterTestTx(t, scope)
		meter := &stubIrisMeter{}
		costs := &stubIrisGatewayCosts{}
		job := job
		job.OrgID = scope.OrganizationID
		(&irisGenerationAPI{pool: tx, meter: meter, gatewayCosts: costs, usageBilling: fixedUsageBilling(true)}).trackUsage(t.Context(), job)
		require.Empty(t, meter.tokenTracks)
		require.Empty(t, costs.lookups)
		require.Len(t, meter.tracks, 1, "agent runs are counted either way")
		require.Equal(t, []meterTestRow{
			{Key: key + ":0", Status: "tracking_succeeded"}, {Key: key + ":1", Status: "tracking_succeeded"},
		}, meterTestRows(t, tx, scope.OrganizationID))
		records := meterTestOutbox(t, tx, scope.OrganizationID)
		require.Len(t, records, 2)
		require.Equal(t, key+":0", records[0].GetOperationKey())
		require.Equal(t, "b/second", records[1].GetModelId())
		require.Equal(t, job.ID, records[1].GetJobId())
	})

	t.Run("a job the meter refuses is left for the old way", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		tx := meterTestTx(t, scope)
		stub := &stubIrisMeter{charged: 0.5}
		job := job
		job.OrgID = scope.OrganizationID
		charges := irisJobCharges(job, (&irisGenerationAPI{}).creditModels())
		charges[0].Records = irisTokenRecords(meterAgentTokens, job.TokenUsage[0])
		charges[0].Records[0].Quantity = "a lot"
		charger := usageCharger{meter: stub, pool: tx, metered: true}
		require.False(t, charger.meterJob(t.Context(), irisOrgScope{OrganizationID: scope.OrganizationID}, charges))
		require.Empty(t, stub.tokenTracks)
		require.Empty(t, meterTestRows(t, tx, scope.OrganizationID))
	})
}

func TestGuidelineExplanationHasALedgerRowOnlyWithTheMeter(t *testing.T) {
	result := check.Result{Model: "openai/gpt-6-luna", InputTokens: 90, OutputTokens: 10, Details: check.TokenDetails{CachedTokens: 40, ReasoningTokens: 6, ResponseID: "gen_7"}}
	for metered, test := range map[bool]struct {
		row    *meterTestRow
		autumn int
	}{
		false: {autumn: 1},
		true:  {row: &meterTestRow{Status: "tracking_succeeded"}},
	} {
		t.Run(fmt.Sprintf("metered %t", metered), func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "member", WithProject: true})
			tx := meterTestTx(t, scope)
			meter := &recordingGuidelineMeter{}
			api := &guidelineCheckAPI{meter: meter, usageBilling: fixedUsageBilling(metered), knowledge: &knowledgeMemoryAPI{workspace: &workspaceAPI{pool: tx}}}
			api.chargeExplain(t.Context(), scope.OrganizationID, scope.ProjectID, result)
			require.Len(t, meter.tokens, test.autumn)
			rows, records := meterTestRows(t, tx, scope.OrganizationID), meterTestOutbox(t, tx, scope.OrganizationID)
			if test.row == nil {
				require.Empty(t, rows)
				require.Empty(t, records)
				return
			}
			require.Len(t, rows, 1)
			test.row.Key = rows[0].Key
			require.Equal(t, *test.row, rows[0])
			require.Len(t, records, 1)
			require.Equal(t, rows[0].Key, records[0].GetOperationKey())
			require.Equal(t, "ai.check.tokens", records[0].GetLineItemId())
			require.Equal(t, "100", records[0].GetQuantity())
			require.Equal(t, scope.ProjectID, records[0].GetProjectId())
			require.Equal(t, "gen_7", records[0].GetProviderGenerationId())
		})
	}
}

func TestGuidelineCheckIsChargedPerTokenOnlyWithTheNewBilling(t *testing.T) {
	body := `{"segments":[{"id":"s1","target":"Peux-tu aider ?"},{"id":"s2","target":"Salut"}]}`
	for metered, test := range map[bool]struct {
		feature string
		tracks  int
		rows    []meterTestRow
		records int
	}{
		false: {feature: autumn.GuidelineChecks, tracks: 1},
		true:  {feature: autumn.AITokens, rows: []meterTestRow{{Status: "tracking_succeeded"}}, records: 1},
	} {
		t.Run(fmt.Sprintf("metered %t", metered), func(t *testing.T) {
			env := newGuidelineTestEnv(t, "admin")
			seedReadyGuideline(t, env, env.scope.OrgPath("/guidelines/documents"), "Address readers formally with vous.")
			// The balance that is not used is empty.
			meter := &recordingGuidelineMeter{allowed: !metered, tokenAllow: metered}
			classifier := &fixedGuidelineClassifier{fill: 0.05}
			withGuidelineCheck(env, classifier, nil, meter)
			tx := meterTestTx(t, env.scope)
			knowledge := *env.handler.knowledgeMemories
			workspace := *knowledge.workspace
			workspace.pool = tx
			knowledge.workspace = &workspace
			env.handler.guidelineCheck.knowledge = &knowledge
			env.handler.guidelineCheck.usageBilling = fixedUsageBilling(metered)

			path := env.scope.OrgPath("/guidelines/check")
			rec := env.json(http.MethodPost, path, body)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Len(t, meter.checks, 1)
			require.Equal(t, test.feature, meter.checks[0].FeatureID)
			require.Len(t, meter.tracks, test.tracks)
			for _, track := range meter.tracks {
				require.Equal(t, 2.0, track.Value)
			}
			require.Empty(t, meter.tokens)
			rows, records := meterTestRows(t, tx, env.scope.OrganizationID), meterTestOutbox(t, tx, env.scope.OrganizationID)
			require.Len(t, rows, len(test.rows))
			for i := range test.rows {
				test.rows[i].Key = rows[i].Key
				require.Equal(t, test.rows[i], rows[i])
			}
			require.Len(t, records, test.records)
			for _, record := range records {
				require.Equal(t, "ai.check.tokens", record.GetLineItemId())
				require.Equal(t, "typesafe-ai/jev", record.GetModelId())
				require.Equal(t, "900", record.GetQuantity())
			}

			meter.allowed, meter.tokenAllow = false, false
			refused := env.json(http.MethodPost, path, body)
			require.Equal(t, http.StatusPaymentRequired, refused.Code, refused.Body.String())
			require.Equal(t, metered, strings.Contains(refused.Body.String(), "ai_credit_exhausted"))
			require.Equal(t, 1, classifier.calls)
		})
	}
}

func TestEditorCatImageURLTranslationIsMeteredOnce(t *testing.T) {
	for metered, want := range map[bool]struct{ charges, records int }{false: {2, 0}, true: {0, 1}} {
		t.Run(fmt.Sprintf("metered %t", metered), func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			tx := meterTestTx(t, scope)
			meter := &stubIrisMeter{charged: 0.5}
			api.ai = &irisGenerationAPI{pool: tx, meter: meter, usageBilling: fixedUsageBilling(metered), provider: &stubIrisProvider{outputs: []irisProviderOutput{{
				Bytes: irisTestPNG(t, 1024, 1024), ServedModel: "google/gemini-nano-banana-3",
			}}}}
			actor := editorCatActor{UserID: scope.UserID, OrganizationID: scope.OrganizationID, Role: "translator"}
			project := editorCatProject{ID: scope.ProjectID}
			r := httptest.NewRequest(http.MethodPost, "/", nil)
			output, usage, err := api.runEditorCatImageLocalise(r, actor, project, "key", "fr-FR", []byte("png"), "image/png", "")
			require.NoError(t, err)
			// The flag may change while the image is saved.
			api.ai.usageBilling = fixedUsageBilling(!metered)
			api.chargeEditorCatImageURLTranslation(r, actor, project, "fr-FR", output.metered, usage)
			require.Len(t, meter.tokenTracks, want.charges)
			records := meterTestOutbox(t, tx, scope.OrganizationID)
			require.Len(t, records, want.records)
			for _, record := range records {
				require.Equal(t, "media.image", record.GetLineItemId())
				require.Equal(t, "1K", record.GetMedia().GetResolution())
				require.Equal(t, scope.ProjectID, record.GetProjectId())
			}
		})
	}
}

func TestDictationFollowsTheBillingFlag(t *testing.T) {
	for metered, want := range map[bool]struct{ charges, records int }{false: {1, 0}, true: {0, 1}} {
		t.Run(fmt.Sprintf("metered %t", metered), func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
			tx := meterTestTx(t, scope)
			meter := &stubIrisMeter{charged: 0.5}
			api := &irisGenerationAPI{pool: tx, meter: meter, usageBilling: fixedUsageBilling(metered)}
			if !metered {
				// The billing service has its own prices, so the meter needs none.
				api.gatewayCosts = &stubIrisGatewayCosts{prices: map[string]irisGatewayPricing{dictationSpeechModel: {TranscriptionSecond: 0.00005}}}
			}
			api.chargeDictation(t.Context(), editorCatActor{UserID: scope.UserID, OrganizationID: scope.OrganizationID}, scope.ProjectID, dictationSpeechModel, 90)
			require.Len(t, meter.tokenTracks, want.charges)
			require.Len(t, meterTestRows(t, tx, scope.OrganizationID), 1)
			records := meterTestOutbox(t, tx, scope.OrganizationID)
			require.Len(t, records, want.records)
			for _, record := range records {
				require.Equal(t, []string{"media.transcription", "minute", "1.5", dictationSpeechModel, scope.ProjectID},
					[]string{record.GetLineItemId(), record.GetUnit(), record.GetQuantity(), record.GetModelId(), record.GetProjectId()})
			}
		})
	}
}
