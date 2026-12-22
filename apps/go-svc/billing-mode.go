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
	billingModeTimeout = 3 * time.Second
	// billingModeTTL is how long a workspace's flags are kept, and so how late a change of a flag
	// can reach a charge.
	billingModeTTL = 30 * time.Second
)

// billingModeReader says how a workspace's AI usage is charged.
type billingModeReader interface {
	Mode(ctx context.Context, organizationID string) meter.Mode
}

// billingModeOf reads the mode for one charge. Without a reader it is off.
func billingModeOf(ctx context.Context, reader billingModeReader, organizationID string) meter.Mode {
	if reader == nil {
		return meter.ModeOff
	}
	return reader.Mode(ctx, organizationID)
}

// flagBillingModes reads the mode from the workspace's WorkOS feature flags. Flags that cannot be
// read count as off, so that the work is charged the old way.
type flagBillingModes struct {
	pool dictionaryDB
	// enabledFlags lists the slugs of the flags that are on for a WorkOS organization.
	enabledFlags func(ctx context.Context, workosOrganizationID string) (map[string]bool, error)
	now          func() time.Time

	mu    sync.Mutex
	saved map[string]savedBillingMode
}

type savedBillingMode struct {
	mode  meter.Mode
	until time.Time
}

func newFlagBillingModes(pool dictionaryDB, client *workos.Client) *flagBillingModes {
	return &flagBillingModes{pool: pool, now: time.Now, enabledFlags: func(ctx context.Context, workosOrganizationID string) (map[string]bool, error) {
		enabled := map[string]bool{}
		flags := client.FeatureFlags().ListOrganizationFeatureFlags(ctx, workosOrganizationID, &workos.FeatureFlagsListOrganizationFeatureFlagsParams{})
		for flags.Next() {
			if flag := flags.Current(); flag != nil && flag.Enabled {
				enabled[flag.Slug] = true
			}
		}
		return enabled, flags.Err()
	}}
}

func (m *flagBillingModes) Mode(ctx context.Context, organizationID string) meter.Mode {
	m.mu.Lock()
	saved, ok := m.saved[organizationID]
	m.mu.Unlock()
	if ok && m.now().Before(saved.until) {
		return saved.mode
	}

	readCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), billingModeTimeout)
	defer cancel()
	mode, err := m.read(readCtx, organizationID)
	if err != nil {
		slog.WarnContext(ctx, "billing_mode_unreadable", "organization_id", organizationID, "error", err)
		return meter.ModeOff
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.saved == nil {
		m.saved = map[string]savedBillingMode{}
	}
	m.saved[organizationID] = savedBillingMode{mode: mode, until: m.now().Add(billingModeTTL)}
	return mode
}

func (m *flagBillingModes) read(ctx context.Context, organizationID string) (meter.Mode, error) {
	var workosOrganizationID string
	if err := m.pool.QueryRow(ctx, `select workos_organization_id from organizations where id = $1::uuid`, organizationID).Scan(&workosOrganizationID); err != nil {
		return "", err
	}
	enabled, err := m.enabledFlags(ctx, workosOrganizationID)
	if err != nil {
		return "", err
	}
	return meter.ModeFromFlags(func(slug string) bool { return enabled[slug] }), nil
}
