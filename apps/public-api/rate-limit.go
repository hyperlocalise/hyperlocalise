package main

import (
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"
)

const (
	// defaultRequestsPerMinute is each token's request budget in a one-minute window.
	defaultRequestsPerMinute = 1200
	// requestsPerMinuteEnv overrides defaultRequestsPerMinute; 0 turns the limit off.
	requestsPerMinuteEnv   = "PUBLIC_API_REQUESTS_PER_MINUTE"
	maxRequestsPerMinute   = 100_000
	rateLimitWindow        = time.Minute
	rateLimitPruneInterval = 10 * time.Minute
)

// rateLimiter gives each token a fixed budget of authenticated requests a minute and reports it
// in X-RateLimit-Limit, X-RateLimit-Remaining and X-RateLimit-Reset (seconds until the window
// resets). Each server process counts on its own, so the budget is approximate. Narrower limits
// (job creation, reports, concurrent uploads) still apply on top of it. A nil limiter admits
// every request and sets no headers.
type rateLimiter struct {
	limit int
	now   func() time.Time

	mu        sync.Mutex
	windows   map[string]*rateWindow
	lastPrune time.Time
}

type rateWindow struct {
	start time.Time
	count int
}

func newRateLimiter(limit int) *rateLimiter {
	if limit <= 0 {
		return nil
	}
	return &rateLimiter{limit: limit, now: time.Now, windows: map[string]*rateWindow{}}
}

// requestsPerMinuteFromEnv parses requestsPerMinuteEnv; empty uses defaultRequestsPerMinute.
func requestsPerMinuteFromEnv(value string) (int, error) {
	if value == "" {
		return defaultRequestsPerMinute, nil
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < 0 || n > maxRequestsPerMinute {
		return 0, fmt.Errorf("%s must be between 0 and %d", requestsPerMinuteEnv, maxRequestsPerMinute)
	}
	return n, nil
}

// withRateLimit sets each token's requests a minute; 0 turns the limit off.
func withRateLimit(limit int) handlerOption {
	return func(s *apiServer) { s.rateLimits = newRateLimiter(limit) }
}

// admit counts a request against key's window and sets the rate limit headers. Over the budget
// it answers 429 with Retry-After and returns false.
func (l *rateLimiter) admit(w http.ResponseWriter, key string) bool {
	if l == nil {
		return true
	}
	now := l.now()
	l.mu.Lock()
	if now.Sub(l.lastPrune) >= rateLimitPruneInterval {
		for k, window := range l.windows {
			if now.Sub(window.start) >= rateLimitWindow {
				delete(l.windows, k)
			}
		}
		l.lastPrune = now
	}
	window, found := l.windows[key]
	if !found || now.Sub(window.start) >= rateLimitWindow {
		window = &rateWindow{start: now}
		l.windows[key] = window
	}
	allowed := window.count < l.limit
	if allowed {
		window.count++
	}
	remaining := l.limit - window.count
	reset := window.start.Add(rateLimitWindow).Sub(now)
	l.mu.Unlock()

	resetSeconds := strconv.Itoa(max(1, int((reset+time.Second-1)/time.Second)))
	w.Header().Set("X-RateLimit-Limit", strconv.Itoa(l.limit))
	w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
	w.Header().Set("X-RateLimit-Reset", resetSeconds)
	if !allowed {
		w.Header().Set("Retry-After", resetSeconds)
		writeError(w, http.StatusTooManyRequests, "rate_limited",
			"This token sent too many requests; retry after the time in Retry-After")
	}
	return allowed
}

// rateLimitKey is the budget a principal's requests count against: its token, or its user in its
// workspace for credentials without a token id.
func rateLimitKey(p principal) string {
	if p.TokenID != "" {
		return "token:" + p.TokenID
	}
	return "user:" + p.OrganizationID + ":" + p.UserID
}
