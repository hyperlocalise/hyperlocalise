package main

import (
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/browserorigin"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// stuckFeedAge is how long the feed loop may go without finishing a poll, even a failed one,
// before the task asks to be replaced. A poll times out after 5 s.
const stuckFeedAge = time.Minute

var requestLog = servicelog.Options{}

func newHandler(gateway *harmoniagateway.Gateway, health http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /health", health)
	gateway.Register(mux, routePrefix)
	return requestLog.Middleware(cors(mux))
}

// healthCheck fails when a new task would do better: the feed loop is stuck, or this one is
// stopping. An unreachable database is not a reason, or an outage would also restart every task
// and drop every client.
type healthCheck struct {
	draining atomic.Bool
	loopAge  func() time.Duration
}

func (h *healthCheck) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	status, body := http.StatusOK, `{"status":"ok"}`
	switch {
	case h.draining.Load():
		status, body = http.StatusServiceUnavailable, `{"status":"draining"}`
	case h.loopAge() > stuckFeedAge:
		status, body = http.StatusServiceUnavailable, `{"status":"feed_stuck"}`
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write([]byte(body))
}

// cors lets the web app and Iris call the HTTP fallback from another origin. The session token is
// in the body, so no credentials are allowed. A WebSocket needs none of this.
func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		if browserorigin.Allowed(origin, r.Host) {
			header := w.Header()
			header.Set("Access-Control-Allow-Origin", origin)
			header.Add("Vary", "Origin")
			header.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
			header.Set("Access-Control-Allow-Headers", "Content-Type")
			header.Set("Access-Control-Expose-Headers", "Retry-After")
			header.Set("Access-Control-Max-Age", "600")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
