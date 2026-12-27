package main

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	"github.com/workos/workos-go/v11"
)

const (
	usageBillingFlagTimeout = 3 * time.Second
	// usageBillingFlagTTL is how long a workspace's flag is kept, and so how late a change of the
	// flag can reach a charge.
	usageBillingFlagTTL = 30 * time.Second
)

// usageBillingFlag says whether the billing service charges a workspace's AI usage.
type usageBillingFlag interface {
	Enabled(ctx context.Context, organizationID string) bool
}

// usageBillingEnabled reads the flag for one charge. Without a reader it is off.
func usageBillingEnabled(ctx context.Context, flag usageBillingFlag, organizationID string) bool {
	return flag != nil && flag.Enabled(ctx, organizationID)
}

// workosUsageBillingFlag reads the workspace's WorkOS feature flag. A flag that cannot be read
// counts as off, so that the work is charged the old way.
type workosUsageBillingFlag struct {
	pool dictionaryDB
	// read reports whether the flag is on for a WorkOS organization.
	read func(ctx context.Context, workosOrganizationID string) (bool, error)
	now  func() time.Time

	mu    sync.Mutex
	saved map[string]savedUsageBillingFlag
}

type savedUsageBillingFlag struct {
	enabled bool
	until   time.Time
}

func newWorkosUsageBillingFlag(pool dictionaryDB, client *workos.Client) *workosUsageBillingFlag {
	return &workosUsageBillingFlag{pool: pool, now: time.Now, read: func(ctx context.Context, workosOrganizationID string) (bool, error) {
		flags := client.FeatureFlags().ListOrganizationFeatureFlags(ctx, workosOrganizationID, &workos.FeatureFlagsListOrganizationFeatureFlagsParams{})
		for flags.Next() {
			if flag := flags.Current(); flag != nil && flag.Slug == meter.BillingFlag {
				return flag.Enabled, nil
			}
		}
		return false, flags.Err()
	}}
}

func (f *workosUsageBillingFlag) Enabled(ctx context.Context, organizationID string) bool {
	f.mu.Lock()
	saved, ok := f.saved[organizationID]
	f.mu.Unlock()
	if ok && f.now().Before(saved.until) {
		return saved.enabled
	}

	readCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), usageBillingFlagTimeout)
	defer cancel()
	var workosOrganizationID string
	err := f.pool.QueryRow(readCtx, `select workos_organization_id from organizations where id = $1::uuid`, organizationID).Scan(&workosOrganizationID)
	enabled := false
	if err == nil {
		enabled, err = f.read(readCtx, workosOrganizationID)
	}
	if err != nil {
		slog.WarnContext(ctx, "usage_billing_flag_unreadable", "organization_id", organizationID, "error", err)
		return false
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.saved == nil {
		f.saved = map[string]savedUsageBillingFlag{}
	}
	f.saved[organizationID] = savedUsageBillingFlag{enabled: enabled, until: f.now().Add(usageBillingFlagTTL)}
	return enabled
}
