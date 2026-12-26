package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"connectrpc.com/connect"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/stretchr/testify/require"
)

type fakeAuthorizer struct {
	got      *billingv1.AuthorizeRequest
	response *billingv1.AuthorizeResponse
	err      error
}

func (f *fakeAuthorizer) Authorize(_ context.Context, request *billingv1.AuthorizeRequest) (*billingv1.AuthorizeResponse, error) {
	f.got = request
	return f.response, f.err
}

func authorizeForWeb(t *testing.T, client meterAuthorizer, body string, signed bool) *httptest.ResponseRecorder {
	t.Helper()
	t.Setenv("WORKOS_COOKIE_PASSWORD", "cookie-password")
	mux := http.NewServeMux()
	registerMeterRoutes(mux, client)
	req := httptest.NewRequest(http.MethodPost, "/internal/billing/authorize", strings.NewReader(body))
	if signed {
		req.Header.Set(serverCallTokenHeader, serverCallToken())
	}
	res := httptest.NewRecorder()
	mux.ServeHTTP(res, req)
	return res
}

func TestMeterAuthorizePassesTheAnswerOn(t *testing.T) {
	client := &fakeAuthorizer{response: &billingv1.AuthorizeResponse{Reason: billingv1.AuthorizeReason_AUTHORIZE_REASON_OUT_OF_CREDIT}}
	res := authorizeForWeb(t, client, `{"operationKey":"video:1","lineItemId":"media.video","fromANewerWebApp":true}`, true)
	require.Equal(t, http.StatusOK, res.Code)
	require.JSONEq(t, `{"reason":"AUTHORIZE_REASON_OUT_OF_CREDIT"}`, res.Body.String())
	require.Equal(t, "video:1", client.got.GetOperationKey())
}

func TestMeterAuthorizeFailures(t *testing.T) {
	refused := &fakeAuthorizer{err: connect.NewError(connect.CodeInvalidArgument, errors.New("unknown line item"))}
	down := &fakeAuthorizer{err: connect.NewError(connect.CodeUnavailable, errors.New("down"))}
	tests := map[string]struct {
		client meterAuthorizer
		body   string
		signed bool
		want   int
	}{
		"no service token":  {client: down, body: `{}`, want: http.StatusUnauthorized},
		"not configured":    {body: `{}`, signed: true, want: http.StatusServiceUnavailable},
		"service is down":   {client: down, body: `{}`, signed: true, want: http.StatusServiceUnavailable},
		"refused":           {client: refused, body: `{}`, signed: true, want: http.StatusBadRequest},
		"not a request":     {client: down, body: `[]`, signed: true, want: http.StatusBadRequest},
		"body is too large": {client: down, body: strings.Repeat(" ", meterBodyLimit+1), signed: true, want: http.StatusBadRequest},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, test.want, authorizeForWeb(t, test.client, test.body, test.signed).Code)
		})
	}
}

func TestMeterClientFromEnv(t *testing.T) {
	secret := strings.Repeat("s", 32)
	tests := map[string]struct {
		url, secret       string
		configured, fails bool
	}{
		"neither":      {},
		"both":         {url: "https://billing.internal", secret: secret, configured: true},
		"only the URL": {url: "https://billing.internal", fails: true},
		"only secret":  {secret: secret, fails: true},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			t.Setenv("BILLING_SVC_URL", test.url)
			t.Setenv("BILLING_SVC_SECRET", test.secret)
			client, err := newMeterClientFromEnv()
			require.Equal(t, test.fails, err != nil)
			require.Equal(t, test.configured, client != nil)
		})
	}
}
