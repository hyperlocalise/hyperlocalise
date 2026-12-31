package main

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

const (
	// activityLogHistoryFeatureID is how many days of activity a plan shows. A plan without it, or
	// with less than one day, shows everything.
	activityLogHistoryFeatureID = "activity_log_history_days"
	activityLogHistoryTimeout   = 3 * time.Second
	// activityLogHistoryTTL is how long a workspace's answer is kept. One that hides entries is kept
	// shorter, so that they are back soon after an upgrade.
	activityLogHistoryTTL        = time.Minute
	activityLogLimitedHistoryTTL = 10 * time.Second
)

// activityLogHistory reads how far back a workspace's plan shows its activity. It never deletes or
// refuses anything: older entries are left out of the answer until the plan shows them again.
type activityLogHistory struct {
	// customer reads the workspace from the billing provider. Nil means there are no plans, as in
	// local development, and then everything shows.
	customer func(ctx context.Context, organizationID string) (autumn.Customer, error)
	now      func() time.Time

	mu    sync.Mutex
	saved map[string]savedActivityLogHistory
}

type savedActivityLogHistory struct {
	days  *int
	until time.Time
}

func newActivityLogHistory(client *autumn.Client) *activityLogHistory {
	return &activityLogHistory{now: time.Now, customer: func(ctx context.Context, organizationID string) (autumn.Customer, error) {
		return client.GetCustomer(ctx, organizationID)
	}}
}

// activityLogWindow is what one request may show.
type activityLogWindow struct {
	// days is null when there is no limit.
	days *int
	// since is the oldest moment that shows. Nil when there is no limit.
	since *time.Time
}

func (w activityLogWindow) hides(at time.Time) bool {
	return w.since != nil && at.Before(*w.since)
}

// window never fails: when the plan can't be read it is the last one known, or everything, so that a
// billing outage doesn't keep anyone from an audit.
func (h *activityLogHistory) window(ctx context.Context, organizationID string) activityLogWindow {
	if h == nil || h.customer == nil {
		return activityLogWindow{}
	}
	days := h.days(ctx, organizationID)
	if days == nil {
		return activityLogWindow{}
	}
	since := h.now().Add(-time.Duration(*days) * 24 * time.Hour)
	return activityLogWindow{days: days, since: &since}
}

func (h *activityLogHistory) days(ctx context.Context, organizationID string) *int {
	h.mu.Lock()
	saved, ok := h.saved[organizationID]
	h.mu.Unlock()
	if ok && h.now().Before(saved.until) {
		return saved.days
	}

	readCtx, cancel := context.WithTimeout(ctx, activityLogHistoryTimeout)
	defer cancel()
	customer, err := h.customer(readCtx, organizationID)
	if err != nil && !autumn.IsNotFound(err) {
		slog.WarnContext(ctx, "activity_log_history_unreadable", "organization_id", organizationID, "error", err)
		return saved.days
	}

	var days *int
	ttl := activityLogHistoryTTL
	if balance, ok := customer.Balances[activityLogHistoryFeatureID]; ok && !balance.Unlimited {
		if granted := int(derefFloat(balance.Granted)); granted > 0 {
			days, ttl = &granted, activityLogLimitedHistoryTTL
		}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.saved == nil {
		h.saved = map[string]savedActivityLogHistory{}
	}
	h.saved[organizationID] = savedActivityLogHistory{days: days, until: h.now().Add(ttl)}
	return days
}
