package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"

	"connectrpc.com/connect"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/usageoutbox"
	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"google.golang.org/protobuf/encoding/protojson"
)

const meterBodyLimit = 16 << 10

// The billing service accepts connections only from inside our AWS network, so go-svc is the one
// that calls it: it delivers the usage outbox for every service, and passes on the web app's
// questions about whether work may start.

// newMeterClientFromEnv returns nil when neither setting is present, which leaves the billing
// service unused. Setting only one of them is an error, so usage does not pile up unnoticed.
func newMeterClientFromEnv() (*meter.Client, error) {
	url := strings.TrimSpace(os.Getenv("BILLING_SVC_URL"))
	secret := strings.TrimSpace(os.Getenv("BILLING_SVC_SECRET"))
	if url == "" && secret == "" {
		return nil, nil
	}
	if url == "" || secret == "" {
		return nil, errors.New("BILLING_SVC_URL and BILLING_SVC_SECRET must be set together")
	}
	return meter.NewClient(url, secret)
}

// startUsageOutbox delivers usage until ctx ends. The returned function waits for the batches
// that were already being sent, or until its context ends. Stopping early loses nothing: another
// process sends those rows again.
func startUsageOutbox(ctx context.Context, db usageoutbox.DB, client *meter.Client) (wait func(context.Context)) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		usageoutbox.New(db, client).Run(ctx)
	}()
	return func(waitCtx context.Context) {
		select {
		case <-done:
		case <-waitCtx.Done():
		}
	}
}

type meterAuthorizer interface {
	Authorize(ctx context.Context, request *billingv1.AuthorizeRequest) (*billingv1.AuthorizeResponse, error)
}

// registerMeterRoutes adds the route behind the web app's meter.authorize. The body and the
// answer are AuthorizeRequest and AuthorizeResponse as protobuf JSON.
func registerMeterRoutes(mux *http.ServeMux, client meterAuthorizer) {
	mux.HandleFunc("POST /internal/billing/authorize", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if client == nil {
			writeBillingError(w, r, "authorize", billingFailure(http.StatusServiceUnavailable, "billing_unavailable", "The billing service is not configured"))
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, meterBodyLimit))
		if err != nil {
			writeBadRequest(w, r, "invalid request body")
			return
		}
		request := &billingv1.AuthorizeRequest{}
		// The web app may be newer than this service.
		if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(body, request); err != nil {
			writeBadRequest(w, r, "the body is not an AuthorizeRequest")
			return
		}
		response, err := client.Authorize(r.Context(), request)
		if err != nil {
			if connect.CodeOf(err) == connect.CodeInvalidArgument {
				writeBadRequest(w, r, "the billing service refused the request")
				return
			}
			logRequestFailure(r, "billing_request_failed", "authorize", err)
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{
				"error": "billing_unavailable", "message": "The billing service did not answer",
			})
			return
		}
		answer, err := protojson.Marshal(response)
		if err != nil {
			writeBillingError(w, r, "authorize", err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(answer)
	})
}
