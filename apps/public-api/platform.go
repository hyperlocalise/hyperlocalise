package main

import (
	"io"
	"log/slog"
	"net/http"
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
