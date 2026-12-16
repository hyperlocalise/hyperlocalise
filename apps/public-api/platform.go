package main

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Some work stays in the web app: rendering a language's translated file, storing an uploaded
// source file and ingesting it, and creating an AI translation job, which reserves its usage and
// queues it. For those routes this service checks the request, then forwards it to the platform's
// own /api/v1 route with the caller's token, so the web app checks access and does the work exactly
// as it does there, and passes the answer back.

const platformRequestTimeout = 5 * time.Minute

// platformClient calls the web app's public API.
type platformClient struct {
	baseURL string
	http    webhookMintDoer
}

func newPlatformClientFromEnv() *platformClient {
	baseURL := strings.TrimRight(webAppBaseURLFromEnv(), "/")
	if baseURL == "" {
		slog.Warn("translation downloads, file uploads, and AI jobs disabled", "reason", "web app URL not configured")
		return nil
	}
	return &platformClient{baseURL: baseURL, http: &http.Client{
		Timeout: platformRequestTimeout,
		// The platform answers directly; a redirect would send the token somewhere else.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func withPlatform(client *platformClient) handlerOption {
	return func(s *apiServer) { s.platform = client }
}

// newRequest builds a request to the platform carrying the caller's token. authenticate accepted
// exactly one X-Api-Key, so this is the caller's own.
func (c *platformClient) newRequest(r *http.Request, method, target string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequestWithContext(r.Context(), method, c.baseURL+target, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Api-Key", r.Header.Get("X-Api-Key"))
	return req, nil
}

// platformAnswered reports whether a platform response is the platform's own answer. A redirect,
// or a 5xx that is not one of its JSON errors (a gateway or crash page), is not.
func platformAnswered(resp *http.Response) bool {
	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		return false
	}
	return resp.StatusCode < 500 || strings.HasPrefix(resp.Header.Get("Content-Type"), "application/json")
}

// relayPlatformResponse copies the named headers and the body of a platform answer to the caller.
func relayPlatformResponse(w http.ResponseWriter, resp *http.Response, headers []string) {
	header := w.Header()
	for _, name := range headers {
		if value := resp.Header.Get(name); value != "" {
			header.Set(name, value)
		}
	}
	header.Set("Cache-Control", "no-store")
	w.WriteHeader(resp.StatusCode)
	if _, err := io.Copy(w, resp.Body); err != nil {
		slog.Warn("relay platform response failed", "error", err)
	}
}

// platformForward describes how one proxied route reaches the platform and answers the caller.
type platformForward struct {
	method string
	// target is the platform path and query, escaped.
	target string
	body   io.Reader
	// contentLength is the body's length when known; -1 or 0 lets the client decide.
	contentLength int64
	contentType   string
	// unavailableCode and unavailableMessage answer 503 when the platform is unset or does not answer.
	unavailableCode    string
	unavailableMessage string
	// headers are the platform response headers passed back to the caller.
	headers []string
	// writeTimeout replaces the server's write timeout for this response.
	writeTimeout time.Duration
	// attachment marks a successful answer as a file download, so browsers never render it.
	attachment bool
	// bodyErr reports an error reading the caller's body; a non-nil answer is written instead of 503.
	bodyErr func() bool
}

// forwardToPlatform sends the request to the platform with the caller's token and relays its
// answer.
func (s apiServer) forwardToPlatform(w http.ResponseWriter, r *http.Request, f platformForward) {
	unavailable := func() {
		writeError(w, http.StatusServiceUnavailable, f.unavailableCode, f.unavailableMessage)
	}
	if s.platform == nil {
		slog.ErrorContext(r.Context(), "platform request not sent", "reason", "web app URL not configured", "code", f.unavailableCode, "route", requestRoute(r), "request_id", requestID(r))
		noteRequest(r, "platform_error", "web app URL not configured")
		unavailable()
		return
	}
	req, err := s.platform.newRequest(r, f.method, f.target, f.body)
	if err != nil {
		slog.ErrorContext(r.Context(), "platform request not built", "error", err, "code", f.unavailableCode, "route", requestRoute(r), "request_id", requestID(r))
		noteRequest(r, "platform_error", err.Error())
		unavailable()
		return
	}
	if f.contentLength > 0 {
		req.ContentLength = f.contentLength
	}
	if f.contentType != "" {
		req.Header.Set("Content-Type", f.contentType)
	}
	req.Header.Set("Accept", "*/*")
	if f.writeTimeout > 0 {
		extendWriteDeadline(w, f.writeTimeout)
	}
	resp, err := s.platform.http.Do(req)
	if err != nil {
		if f.bodyErr != nil && f.bodyErr() {
			return
		}
		slog.WarnContext(r.Context(), "platform request failed", "error", platformErrorText(err), "code", f.unavailableCode, "route", requestRoute(r), "request_id", requestID(r))
		noteRequest(r, "platform_error", platformErrorText(err))
		unavailable()
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if !platformAnswered(resp) {
		slog.WarnContext(r.Context(), "platform did not answer", "status", resp.StatusCode, "content_type", resp.Header.Get("Content-Type"),
			"code", f.unavailableCode, "route", requestRoute(r), "request_id", requestID(r))
		noteRequest(r, "platform_status", resp.StatusCode, "platform_error", "not a platform answer")
		unavailable()
		return
	}
	noteRequest(r, "platform_status", resp.StatusCode)
	if f.attachment && resp.StatusCode == http.StatusOK {
		header := w.Header()
		header.Set("Content-Security-Policy", "default-src 'none'; sandbox;")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("X-Download-Options", "noopen")
	}
	relayPlatformResponse(w, resp, f.headers)
}

// platformErrorText is a failed platform call's error without its URL, whose query carries the
// caller's file paths and locales.
func platformErrorText(err error) string {
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return urlErr.Op + ": " + urlErr.Err.Error()
	}
	return err.Error()
}

// platformJSONHeaders are the response headers of a proxied JSON route.
var platformJSONHeaders = []string{"Content-Type", "Retry-After"}
