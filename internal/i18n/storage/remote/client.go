// Package remote has what the storage adapters of Weblate, Tolgee and Transifex share: an HTTP
// client, and the reading of their settings and languages.
package remote

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	maxErrorBytes = 2048
	maxAttempts   = 7
	// maxWait is the longest that a server can ask us to wait. Weblate counts requests by the hour,
	// and a command that sleeps that long looks broken.
	maxWait = 90 * time.Second
)

// Client calls one server with the same headers each time.
type Client struct {
	// BaseURL has no slash at its end.
	BaseURL string
	Header  http.Header
	HTTP    *http.Client
	// RetryDelay is the first wait before a refused request is sent again. It doubles each time.
	RetryDelay time.Duration
}

// StatusError is a server refusing a request.
type StatusError struct {
	Status int
	Body   string
}

func (e *StatusError) Error() string { return fmt.Sprintf("status %d: %s", e.Status, e.Body) }

// HasStatus reports whether err is a server's refusal with one of these statuses.
func HasStatus(err error, statuses ...int) bool {
	refusal, ok := errors.AsType[*StatusError](err)
	return ok && slices.Contains(statuses, refusal.Status)
}

// Response is an answer that is not a refusal. Location is set for a redirect.
type Response struct {
	Status   int
	Body     []byte
	Location string
}

// NewClient returns a client that never follows a redirect: Go would send a token in a header of its
// own along to another host, and turn a push to http:// into a read of https://.
func NewClient(baseURL string, header http.Header, timeout time.Duration) *Client {
	return &Client{
		BaseURL: baseURL,
		Header:  header,
		HTTP: &http.Client{
			Timeout:       timeout,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		RetryDelay: time.Second,
	}
}

// JSON sends in, unless it is nil, and decodes the answer into out, unless that is nil.
func (c *Client) JSON(ctx context.Context, method, path string, in, out any) error {
	var body []byte
	if in != nil {
		encoded, err := json.Marshal(in)
		if err != nil {
			return fmt.Errorf("encode request: %w", err)
		}
		body = encoded
	}
	response, err := c.Do(ctx, method, path, "application/json", body)
	if err != nil {
		return err
	}
	if response.Location != "" {
		return fmt.Errorf("the server sends requests on to %s; use that address in serverURL", response.Location)
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(response.Body, out); err != nil {
		return fmt.Errorf("decode response: %w", err)
	}
	return nil
}

// Do sends a request, and sends it again while the server says that it is busy.
func (c *Client) Do(ctx context.Context, method, path, contentType string, body []byte) (Response, error) {
	delay := c.RetryDelay
	for attempt := 1; ; attempt++ {
		response, retryAfter, err := c.send(ctx, method, path, contentType, body)
		busy := HasStatus(err, http.StatusTooManyRequests, http.StatusLocked, http.StatusServiceUnavailable)
		wait := max(delay, retryAfter)
		if !busy || attempt == maxAttempts || wait > maxWait {
			return response, err
		}
		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			timer.Stop()
			return Response{}, ctx.Err()
		case <-timer.C:
		}
		delay *= 2
	}
}

func (c *Client) send(ctx context.Context, method, path, contentType string, body []byte) (Response, time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, bytes.NewReader(body))
	if err != nil {
		return Response{}, 0, fmt.Errorf("build request: %w", err)
	}
	for name, values := range c.Header {
		req.Header[name] = values
	}
	if len(body) > 0 {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return Response{}, 0, fmt.Errorf("do request: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 400 {
		message, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBytes))
		seconds, _ := strconv.Atoi(resp.Header.Get("Retry-After"))
		refusal := &StatusError{Status: resp.StatusCode, Body: strings.TrimSpace(string(message))}
		return Response{}, time.Duration(seconds) * time.Second, refusal
	}
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return Response{}, 0, fmt.Errorf("read response: %w", err)
	}
	response := Response{Status: resp.StatusCode, Body: data}
	if resp.StatusCode >= 300 {
		response.Location = resp.Header.Get("Location")
	}
	return response, 0, nil
}

// NextPath turns the address of a next page into a path for Do. The server's own idea of its scheme
// and host is left out: it is often wrong behind a proxy, and the token must not go elsewhere.
func (c *Client) NextPath(next string) (string, error) {
	if next == "" {
		return "", nil
	}
	parsed, err := url.Parse(next)
	if err != nil {
		return "", fmt.Errorf("next page: %w", err)
	}
	base, err := url.Parse(c.BaseURL)
	if err != nil {
		return "", fmt.Errorf("next page: %w", err)
	}
	return strings.TrimPrefix(parsed.RequestURI(), base.EscapedPath()), nil
}
