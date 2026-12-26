package billingv1_test

import (
	"context"
	"net/http/httptest"
	"testing"

	"connectrpc.com/connect"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/hyperlocalise/hyperlocalise/proto/billing/v1/billingv1connect"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

type recordingMeter struct {
	billingv1connect.UnimplementedMeterServiceHandler
	got *billingv1.RecordRequest
}

func (m *recordingMeter) Record(_ context.Context, req *connect.Request[billingv1.RecordRequest]) (*connect.Response[billingv1.RecordResponse], error) {
	m.got = req.Msg
	return connect.NewResponse(&billingv1.RecordResponse{Status: billingv1.RecordStatus_RECORD_STATUS_RECORDED}), nil
}

// The outbox stores a RecordRequest as protobuf JSON and a worker sends it on.
func TestRecordFromStoredJSON(t *testing.T) {
	tests := map[string]string{
		"tokens": `{
			"operationKey": "translation-job:1:fr",
			"organizationId": "org-1",
			"lineItemId": "ai.translate.tokens",
			"quantity": "1250",
			"unit": "token",
			"tokens": {"inputTokens": "1000", "cacheReadTokens": "250"},
			"modelId": "openai/gpt-5",
			"credentialSource": "CREDENTIAL_SOURCE_GATEWAY",
			"completedAt": "2027-01-20T00:00:00Z"
		}`,
		"fractional quantity": `{
			"operationKey": "storage:org-1:2027-01-20",
			"organizationId": "org-1",
			"lineItemId": "platform.storage",
			"quantity": "0.75",
			"unit": "gb_day",
			"periodStart": "2027-01-20T00:00:00Z",
			"periodEnd": "2027-01-21T00:00:00Z",
			"completedAt": "2027-01-21T00:00:00Z"
		}`,
		"silent video": `{
			"operationKey": "iris-generation:1",
			"organizationId": "org-1",
			"lineItemId": "media.video",
			"quantity": "8",
			"unit": "second",
			"modelId": "google/veo-3.1-generate-001",
			"credentialSource": "CREDENTIAL_SOURCE_GATEWAY",
			"completedAt": "2027-01-20T00:00:00Z",
			"media": {"resolution": "720p", "hasAudio": false}
		}`,
	}
	for name, stored := range tests {
		t.Run(name, func(t *testing.T) {
			var req billingv1.RecordRequest
			require.NoError(t, protojson.Unmarshal([]byte(stored), &req))

			meter := &recordingMeter{}
			_, handler := billingv1connect.NewMeterServiceHandler(meter)
			server := httptest.NewServer(handler)
			defer server.Close()

			client := billingv1connect.NewMeterServiceClient(server.Client(), server.URL)
			res, err := client.Record(context.Background(), connect.NewRequest(&req))
			require.NoError(t, err)
			require.Equal(t, billingv1.RecordStatus_RECORD_STATUS_RECORDED, res.Msg.GetStatus())
			require.True(t, proto.Equal(&req, meter.got), "the service must receive the stored record unchanged")
		})
	}
}

// The billing service has to tell "no sound" from "not known".
func TestUnknownAudioIsNotStoredAsSilent(t *testing.T) {
	for stored, want := range map[string]*bool{
		`{"media":{"hasAudio":false}}`:     proto.Bool(false),
		`{"media":{"hasAudio":true}}`:      proto.Bool(true),
		`{"media":{"resolution":"1080p"}}`: nil,
	} {
		var req billingv1.RecordRequest
		require.NoError(t, protojson.Unmarshal([]byte(stored), &req))
		require.Equal(t, want, req.GetMedia().HasAudio)
		again, err := protojson.Marshal(&req)
		require.NoError(t, err)
		require.JSONEq(t, stored, string(again))
	}
}
