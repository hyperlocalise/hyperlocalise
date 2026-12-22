package meter

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"connectrpc.com/connect"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/hyperlocalise/hyperlocalise/proto/billing/v1/billingv1connect"
)

const (
	// TimestampHeader holds the Unix time in seconds at which a request was signed.
	TimestampHeader = "X-Billing-Timestamp"
	// SignatureHeader holds the signature that Sign returns.
	SignatureHeader = "X-Billing-Signature"

	// The billing service refuses a shorter secret.
	minSecretLength = 32
	// People wait for an authorization, so it gives up early.
	authorizeTimeout = 5 * time.Second
)

// Client calls the billing service with signed requests. It is safe for concurrent use.
type Client struct {
	service billingv1connect.MeterServiceClient
}

// NewClient returns a client for the billing service at baseURL. It fails on settings that could
// never work, and its errors never contain the secret.
func NewClient(baseURL, secret string) (*Client, error) {
	baseURL, secret = strings.TrimSpace(baseURL), strings.TrimSpace(secret)
	parsed, err := url.Parse(baseURL)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
		return nil, errors.New("the billing service URL must start with https:// or http://")
	}
	if len(secret) < minSecretLength {
		return nil, fmt.Errorf("the billing service secret needs at least %d characters", minSecretLength)
	}
	httpClient := &http.Client{
		Transport: signingTransport{secret: secret, next: http.DefaultTransport, now: time.Now},
		// A signature covers one path, so a redirected request would be refused anyway.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return &Client{service: billingv1connect.NewMeterServiceClient(httpClient, baseURL)}, nil
}

// Authorize asks whether expensive work may start, and holds its estimated amount. On an error
// there is no answer: cheap work may go ahead, and expensive work must not.
func (c *Client) Authorize(ctx context.Context, request *billingv1.AuthorizeRequest) (*billingv1.AuthorizeResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, authorizeTimeout)
	defer cancel()
	response, err := c.service.Authorize(ctx, connect.NewRequest(request))
	if err != nil {
		return nil, fmt.Errorf("authorize usage: %w", err)
	}
	return response.Msg, nil
}

// Send delivers records to the billing service. Only the outbox worker calls it: product code
// uses Record, which cannot lose usage when the service is down.
func (c *Client) Send(ctx context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
	response, err := c.service.RecordBatch(ctx, connect.NewRequest(&billingv1.RecordBatchRequest{Records: records}))
	if err != nil {
		return nil, fmt.Errorf("send usage: %w", err)
	}
	return response.Msg.GetResults(), nil
}

// Sign returns the signature of a request: "v1=" and the hex HMAC-SHA256 of
// "timestamp.METHOD.path.body". The body is the exact bytes sent, and the path has no query.
func Sign(secret, timestamp, method, path string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = fmt.Fprintf(mac, "%s.%s.%s.", timestamp, method, path)
	_, _ = mac.Write(body)
	return "v1=" + hex.EncodeToString(mac.Sum(nil))
}

// signingTransport signs requests below Connect, because an interceptor sees the message and not
// the bytes that are sent.
type signingTransport struct {
	secret string
	next   http.RoundTripper
	now    func() time.Time
}

func (t signingTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	var body []byte
	if request.Body != nil {
		var err error
		body, err = io.ReadAll(request.Body)
		_ = request.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("read request body: %w", err)
		}
	}
	timestamp := strconv.FormatInt(t.now().Unix(), 10)
	signed := request.Clone(request.Context())
	signed.Body = io.NopCloser(bytes.NewReader(body))
	signed.ContentLength = int64(len(body))
	signed.GetBody = func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(body)), nil }
	signed.Header.Set(TimestampHeader, timestamp)
	signed.Header.Set(SignatureHeader, Sign(t.secret, timestamp, request.Method, request.URL.EscapedPath(), body))
	return t.next.RoundTrip(signed)
}
