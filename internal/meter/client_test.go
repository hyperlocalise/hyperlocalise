package meter

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"connectrpc.com/connect"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protojson"
)

const testSecret = "test-secret-0123456789abcdef0123456789"

// The expected value was computed with playbook-svc/src/auth.ts, which has the same scheme.
func TestSignMatchesTheSharedScheme(t *testing.T) {
	require.Equal(t,
		"v1=b863826a76440ebd14c27ccb8a638e9b0590194d45de0fb00bb0da1786d9ef40",
		Sign(testSecret, "1800000000", "POST", "/billing.v1.MeterService/Record", []byte(`{"a":1}`)))
}

func TestClientSignsTheBytesItSends(t *testing.T) {
	var path string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil || len(body) == 0 {
			t.Errorf("body: %d bytes, error %v", len(body), err)
		}
		path = r.URL.Path
		timestamp := r.Header.Get(TimestampHeader)
		seconds, err := strconv.ParseInt(timestamp, 10, 64)
		if err != nil || time.Since(time.Unix(seconds, 0)).Abs() > time.Minute {
			t.Errorf("timestamp %q is not the current time", timestamp)
		}
		if want := Sign(testSecret, timestamp, r.Method, r.URL.Path, body); r.Header.Get(SignatureHeader) != want {
			t.Errorf("signature %q, want %q", r.Header.Get(SignatureHeader), want)
		}
		w.Header().Set("Content-Type", r.Header.Get("Content-Type"))
	}))
	defer server.Close()

	client, err := NewClient(server.URL, testSecret)
	require.NoError(t, err)
	_, err = client.Send(t.Context(), []*billingv1.RecordRequest{tokenRecord()})
	require.NoError(t, err)
	require.Equal(t, "/billing.v1.MeterService/RecordBatch", path)

	response, err := client.Authorize(t.Context(), &billingv1.AuthorizeRequest{OperationKey: "video:1"})
	require.NoError(t, err)
	require.Equal(t, "/billing.v1.MeterService/Authorize", path)
	require.False(t, response.GetAllowed(), "an empty answer is a refusal")
}

func TestClientKeepsTheErrorCode(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer server.Close()
	client, err := NewClient(server.URL, testSecret)
	require.NoError(t, err)
	_, err = client.Send(t.Context(), nil)
	require.Equal(t, connect.CodeUnauthenticated, connect.CodeOf(err))
}

func TestNewClientRefusesBadSettings(t *testing.T) {
	for _, url := range []string{"", "billing.internal", "ftp://billing.internal", "https://"} {
		_, err := NewClient(url, testSecret)
		require.Error(t, err, url)
	}
	_, err := NewClient("https://billing.internal", "short-secret")
	require.ErrorContains(t, err, "32 characters")
	require.NotContains(t, err.Error(), "short-secret")
}

// Guards the stored format: these names are read back from usage_outbox.
func TestStoredFieldNames(t *testing.T) {
	stored, err := protojson.Marshal(tokenRecord())
	require.NoError(t, err)
	require.JSONEq(t, `{
		"operationKey": "translation-job:1:fr",
		"organizationId": "`+testOrganizationID+`",
		"lineItemId": "ai.translate.tokens",
		"quantity": "1250",
		"unit": "token",
		"tokens": {"inputTokens": "1000", "cacheReadTokens": "250"},
		"modelId": "openai/gpt-5",
		"credentialSource": "CREDENTIAL_SOURCE_GATEWAY",
		"completedAt": "2027-01-20T00:00:00Z"
	}`, string(stored))
}
