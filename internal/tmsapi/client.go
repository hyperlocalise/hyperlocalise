// Package tmsapi has one HTTP client per TMS (Crowdin, Phrase, Lokalise and
// Smartling), shared by the CLI and go-svc. A client knows the TMS's paths,
// paging, response envelope and errors. The caller brings the sign-in, because
// the CLI holds API keys and go-svc spends a token the web app minted, and the
// types to decode into, because the two show different fields.
package tmsapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	maxErrorBytes  = 64 << 10
	retryBaseDelay = 250 * time.Millisecond

	// PhraseMaxRetries is how often the CLI sends a refused Phrase request again.
	PhraseMaxRetries = 3
	// SyncMaxRetries is the same for Lokalise, Smartling and POEditor.
	SyncMaxRetries = 5

	// maxResetWait is the longest wait for a rate limit that names its end.
	// Phrase counts over five minutes.
	maxResetWait = 5*time.Minute + 10*time.Second
)

// Doer is the subset of http.Client a client needs.
type Doer interface {
	Do(req *http.Request) (*http.Response, error)
}

// Auth returns the header that signs a request in.
type Auth func(ctx context.Context) (name, value string, err error)

// HeaderAuth signs every request in with the same header.
func HeaderAuth(name, value string) Auth {
	return func(context.Context) (string, string, error) { return name, value, nil }
}

// Config is what every client needs from its caller.
type Config struct {
	// BaseURL is where the API lives. Empty means the TMS's public API.
	BaseURL string
	HTTP    Doer
	Auth    Auth
	// Retries is how often a request is sent again after a network error, a 429
	// or a 5xx. 0 sends it once.
	Retries int
	// RetryWhen narrows down which requests are sent again. nil means ShouldRetry
	// for every method.
	RetryWhen func(method string, res *http.Response, err error) bool
	// MaxJSONBytes caps a JSON response. 0 means no cap.
	MaxJSONBytes int64
}

// Error is a TMS refusing a request.
type Error struct {
	Status int
	// Message is the TMS's own explanation, when it gave one.
	Message string
	// Body is the start of the response. It can hold customer text, so show it
	// to the person who sent the request and keep it out of logs.
	Body string
}

func (e *Error) Error() string {
	if e.Body == "" && e.Message != "" {
		return e.Message
	}
	return fmt.Sprintf("status=%d body=%s", e.Status, e.Body)
}

// Request is one call to a TMS.
type Request struct {
	Method string
	// Path is relative to the client's base URL. It can have a query, which Query
	// adds to.
	Path  string
	Query url.Values
	// JSON is sent as the body when it isn't nil. Body and Stream send other
	// content, of type ContentType. A Stream is read once, so it is never retried.
	JSON        any
	Body        []byte
	Stream      io.Reader
	ContentType string
	Header      http.Header
	// Unsigned leaves out the sign-in header.
	Unsigned bool
	// HTTP replaces the client's own for this call, for example for a longer timeout.
	HTTP Doer
	// Accepts reports a status outside 2xx that is not a refusal.
	Accepts func(status int) bool
}

// client is the part every TMS client shares.
type client struct {
	Config
	// message finds the TMS's own explanation in an error body.
	message func(body []byte) string
}

func newClient(cfg Config, defaultBaseURL string, message func([]byte) string) client {
	cfg.BaseURL = strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if cfg.BaseURL == "" {
		cfg.BaseURL = defaultBaseURL
	}
	if cfg.HTTP == nil {
		cfg.HTTP = http.DefaultClient
	}
	return client{Config: cfg, message: message}
}

// Do sends a request and returns the response, whose body the caller closes.
// A refusal is an *Error.
func (c *client) Do(ctx context.Context, in Request) (*http.Response, error) {
	body, contentType := in.Body, in.ContentType
	if in.JSON != nil {
		encoded, err := json.Marshal(in.JSON)
		if err != nil {
			return nil, fmt.Errorf("encode request: %w", err)
		}
		body, contentType = encoded, "application/json"
	}
	retries := c.Retries
	if in.Stream != nil {
		retries = 0
	}
	for attempt := 0; ; attempt++ {
		res, err := c.send(ctx, in, body, contentType)
		if attempt >= retries || !c.shouldRetry(in.Method, res, err) {
			if err != nil {
				return nil, err
			}
			accepted := res.StatusCode >= 200 && res.StatusCode <= 299 || in.Accepts != nil && in.Accepts(res.StatusCode)
			if accepted {
				return res, nil
			}
			defer func() { _ = res.Body.Close() }()
			return nil, c.refusal(res)
		}
		delay := RetryDelay(attempt, res)
		if res != nil {
			_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, maxErrorBytes))
			_ = res.Body.Close()
		}
		if err := Sleep(ctx, delay); err != nil {
			return nil, err
		}
	}
}

func (c *client) shouldRetry(method string, res *http.Response, err error) bool {
	if c.RetryWhen != nil {
		return c.RetryWhen(method, res, err)
	}
	return ShouldRetry(res, err)
}

// RetryLimited sends a request again only when the TMS refused it for a rate limit.
func RetryLimited(_ string, res *http.Response, err error) bool {
	return err == nil && res != nil && res.StatusCode == http.StatusTooManyRequests
}

// RetrySafely is ShouldRetry, but a POST is sent again only for a rate limit:
// after a network error or a 5xx it may already have created something.
func RetrySafely(method string, res *http.Response, err error) bool {
	if method == http.MethodPost {
		return RetryLimited(method, res, err)
	}
	return ShouldRetry(res, err)
}

func (c *client) send(ctx context.Context, in Request, body []byte, contentType string) (*http.Response, error) {
	var reader io.Reader
	switch {
	case in.Stream != nil:
		reader = in.Stream
	case len(body) > 0:
		reader = bytes.NewReader(body)
	}
	target := c.BaseURL + in.Path
	if len(in.Query) > 0 {
		separator := "?"
		if strings.Contains(in.Path, "?") {
			separator = "&"
		}
		target += separator + in.Query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, in.Method, target, reader)
	if err != nil {
		return nil, err
	}
	for name, values := range in.Header {
		req.Header[name] = values
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	if !in.Unsigned && c.Auth != nil {
		name, value, err := c.Auth(ctx)
		if err != nil {
			return nil, err
		}
		req.Header.Set(name, value)
	}
	doer := in.HTTP
	if doer == nil {
		doer = c.HTTP
	}
	return doer.Do(req)
}

func (c *client) refusal(res *http.Response) *Error {
	raw, _ := io.ReadAll(io.LimitReader(res.Body, maxErrorBytes))
	return &Error{Status: res.StatusCode, Message: strings.TrimSpace(c.message(raw)), Body: truncate(raw)}
}

func truncate(raw []byte) string {
	const limit = 4 << 10
	if len(raw) > limit {
		raw = raw[:limit]
	}
	return strings.TrimSpace(strings.ToValidUTF8(string(raw), ""))
}

// JSON sends a request and decodes the response into out. A nil out ignores the
// response. It returns the response headers.
func (c *client) JSON(ctx context.Context, in Request, out any) (http.Header, error) {
	header := http.Header{"Accept": {"application/json"}}
	for name, values := range in.Header {
		header[name] = values
	}
	in.Header = header
	res, err := c.Do(ctx, in)
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	if out == nil || res.StatusCode == http.StatusNoContent {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, maxErrorBytes))
		return res.Header, nil
	}
	var body io.Reader = res.Body
	if c.MaxJSONBytes > 0 {
		body = io.LimitReader(body, c.MaxJSONBytes)
	}
	if err := json.NewDecoder(body).Decode(out); err != nil {
		return res.Header, fmt.Errorf("decode response: %w", err)
	}
	return res.Header, nil
}

// ShouldRetry reports whether a request can succeed when it is sent again.
func ShouldRetry(res *http.Response, err error) bool {
	if err != nil {
		var netErr net.Error
		return errors.As(err, &netErr)
	}
	return res != nil && (res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= http.StatusInternalServerError)
}

// RetryDelay is how long to wait before sending a request again: what the TMS
// asks for in Retry-After or, as Phrase does, in X-Rate-Limit-Reset, or twice as
// long after each attempt.
func RetryDelay(attempt int, res *http.Response) time.Duration {
	if res != nil {
		seconds, err := strconv.Atoi(strings.TrimSpace(res.Header.Get("Retry-After")))
		if err == nil && seconds > 0 {
			return time.Duration(seconds) * time.Second
		}
		if res.StatusCode == http.StatusTooManyRequests {
			reset, err := strconv.ParseInt(strings.TrimSpace(res.Header.Get("X-Rate-Limit-Reset")), 10, 64)
			// The header has whole seconds, so wait for the end of that second.
			if wait := time.Until(time.Unix(reset+1, 0)); err == nil && wait > 0 && wait <= maxResetWait {
				return wait
			}
		}
	}
	return retryBaseDelay << attempt
}

// Sleep waits for d, or until ctx ends.
func Sleep(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// List controls how a collection is paged.
type List struct {
	Query url.Values
	// Limit is the page size. 0 means the collection's usual one.
	Limit int
	// MaxPages fails a list that goes on for longer. 0 means no limit.
	MaxPages int
	// StopAfter ends the list with the page that reaches this many items. 0 reads all.
	StopAfter int
}

// pages calls fetch for page 0, 1, … until one is not full or was the last.
func (l List) pages(limit int, fetch func(page, limit int, query url.Values) (count int, last bool, err error)) error {
	if l.Limit > 0 {
		limit = l.Limit
	}
	total := 0
	for page := 0; ; page++ {
		if l.MaxPages > 0 && page >= l.MaxPages {
			return fmt.Errorf("pagination exceeded %d pages", l.MaxPages)
		}
		query := url.Values{}
		for name, values := range l.Query {
			query[name] = values
		}
		count, last, err := fetch(page, limit, query)
		if err != nil {
			return err
		}
		total += count
		if last || count < limit || (l.StopAfter > 0 && total >= l.StopAfter) {
			return nil
		}
	}
}
