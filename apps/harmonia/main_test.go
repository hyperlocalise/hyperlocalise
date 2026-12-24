package main

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/cloudwatch"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

type stubService struct{}

func (stubService) Authenticate(context.Context, string) (harmoniagateway.Identity, error) {
	return harmoniagateway.Identity{}, harmoniagateway.ErrUnauthenticated
}

func (stubService) Authorize(context.Context, harmoniagateway.Identity, *harmoniav1.Scope) error {
	return harmoniagateway.ErrPermissionDenied
}

func (stubService) Snapshot(context.Context, *harmoniav1.Scope, int, func([]*harmoniav1.Record) error) (string, error) {
	return "", nil
}

func (stubService) Changes(context.Context, *harmoniav1.Scope, []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	return nil, nil
}

func (stubService) Subscribe(context.Context, harmoniafeed.Filter, string) (harmoniagateway.FeedSubscription, error) {
	return nil, harmoniafeed.ErrClosed
}

func testHandler(t *testing.T, loopAge time.Duration) (http.Handler, *healthCheck) {
	t.Helper()
	stub := stubService{}
	gateway, err := harmoniagateway.New(harmoniagateway.Config{
		Authenticator: stub, Authorizer: stub, Store: stub, Feed: stub, Epoch: "1",
	})
	require.NoError(t, err)
	health := &healthCheck{loopAge: func() time.Duration { return loopAge }}
	return newHandler(gateway, health), health
}

func serve(handler http.Handler, method, path, origin string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, nil)
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func TestHealth(t *testing.T) {
	handler, health := testHandler(t, time.Second)
	require.Equal(t, http.StatusOK, serve(handler, http.MethodGet, "/health", "").Code)
	health.draining.Store(true)
	require.Equal(t, http.StatusServiceUnavailable, serve(handler, http.MethodGet, "/health", "").Code)

	stuck, _ := testHandler(t, 2*stuckFeedAge)
	response := serve(stuck, http.MethodGet, "/health", "")
	require.Equal(t, http.StatusServiceUnavailable, response.Code)
	require.JSONEq(t, `{"status":"feed_stuck"}`, response.Body.String())
}

func TestCORS(t *testing.T) {
	t.Setenv("GO_SVC_CORS_ORIGINS", "http://localhost:3000")
	handler, _ := testHandler(t, 0)
	preflight := serve(handler, http.MethodOptions, routePrefix+"/pull", "http://localhost:3000")
	require.Equal(t, http.StatusNoContent, preflight.Code)
	require.Equal(t, "http://localhost:3000", preflight.Header().Get("Access-Control-Allow-Origin"))
	require.Empty(t, preflight.Header().Get("Access-Control-Allow-Credentials"))

	stranger := serve(handler, http.MethodOptions, routePrefix+"/pull", "https://evil.example")
	require.Empty(t, stranger.Header().Get("Access-Control-Allow-Origin"))
}

func TestSettings(t *testing.T) {
	t.Setenv("DATABASE_POOLER_URL", "")
	t.Setenv("DATABASE_URL", "")
	_, err := settingsFromEnv()
	require.ErrorContains(t, err, "DATABASE_URL")

	t.Setenv("DATABASE_URL", "postgres://localhost/db")
	got, err := settingsFromEnv()
	require.NoError(t, err)
	require.Equal(t, defaultPort, got.port)
	require.Equal(t, "1", got.epoch)
	require.Equal(t, defaultMaxDBConns, got.maxDBConns)
	require.False(t, got.allowJSON)
	require.Empty(t, got.versionPolicy.MinimumClientVersions)

	t.Run("minimum client version", func(t *testing.T) {
		t.Setenv("HARMONIA_MIN_IRIS_VERSION", "0.4.0")
		got, err := settingsFromEnv()
		require.NoError(t, err)
		hello := func(kind harmoniav1.ClientKind) *harmoniav1.Hello {
			return &harmoniav1.Hello{
				ProtocolVersion: harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1,
				Client:          &harmoniav1.ClientInfo{Kind: kind, Version: "0.3.14"},
			}
		}
		refused := got.versionPolicy.CheckHello(hello(harmoniav1.ClientKind_CLIENT_KIND_IRIS))
		require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED, refused.GetCode())
		require.Equal(t, "0.4.0", refused.GetUpdateRequired().GetMinimumClientVersion())
		require.Nil(t, got.versionPolicy.CheckHello(hello(harmoniav1.ClientKind_CLIENT_KIND_WEB)))
	})

	for name, value := range map[string]string{
		"PORT": "99999", "HARMONIA_MAX_DB_CONNS": "0", "HARMONIA_MAX_CONNECTIONS": "many", "HARMONIA_ALLOW_JSON": "perhaps",
		"HARMONIA_MIN_IRIS_VERSION": "latest", "HARMONIA_MIN_WEB_VERSION": "1",
	} {
		t.Run(name, func(t *testing.T) {
			t.Setenv(name, value)
			_, err := settingsFromEnv()
			require.ErrorContains(t, err, name)
		})
	}
}

func TestMetricsReachTheAgent(t *testing.T) {
	agent, err := (&net.ListenConfig{}).ListenPacket(t.Context(), "udp", "127.0.0.1:0")
	require.NoError(t, err)
	defer func() { _ = agent.Close() }()
	metrics, err := newMetrics("udp://" + agent.LocalAddr().String())
	require.NoError(t, err)
	metrics.Count("harmonia.connections.closed", 1, "reason:idle")
	metrics.close(time.Second)
	require.NoError(t, agent.SetReadDeadline(time.Now().Add(2*time.Second)))
	buffer := make([]byte, 4096)
	n, _, err := agent.ReadFrom(buffer)
	require.NoError(t, err)
	require.Contains(t, string(buffer[:n]), "harmonia.connections.closed:1|c|#")
	require.Contains(t, string(buffer[:n]), "reason:idle")
}

type capturePutter struct {
	input *cloudwatch.PutMetricDataInput
}

func (p *capturePutter) PutMetricData(_ context.Context, input *cloudwatch.PutMetricDataInput, _ ...func(*cloudwatch.Options)) (*cloudwatch.PutMetricDataOutput, error) {
	p.input = input
	return &cloudwatch.PutMetricDataOutput{}, nil
}

// ECS finds the metric by namespace, name and exactly this dimension.
func TestConnectionMetricMatchesTheScalingPolicy(t *testing.T) {
	putter := &capturePutter{}
	publisher := &connectionPublisher{client: putter, namespace: "Hyperlocalise/Harmonia", name: "Connections"}
	require.NoError(t, publisher.publish(t.Context(), 42))
	require.Equal(t, "Hyperlocalise/Harmonia", *putter.input.Namespace)
	datum := putter.input.MetricData[0]
	require.Equal(t, "Connections", *datum.MetricName)
	require.Equal(t, float64(42), *datum.Value)
	require.Len(t, datum.Dimensions, 1)
	require.Equal(t, "ServiceName", *datum.Dimensions[0].Name)
	require.Equal(t, "harmonia", *datum.Dimensions[0].Value)
}
