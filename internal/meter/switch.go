package meter

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// Mode says how a workspace's AI usage is charged.
type Mode string

const (
	// ModeOff charges the old way only.
	ModeOff Mode = "off"
	// ModeShadow records usage, and still charges the old way.
	ModeShadow Mode = "shadow"
	// ModeLive records usage, and no longer charges the old way.
	ModeLive Mode = "live"
)

// Records reports whether the caller calls Record.
func (m Mode) Records() bool { return m == ModeShadow || m == ModeLive }

// ChargesOldWay reports whether the caller still charges as it did before the meter.
func (m Mode) ChargesOldWay() bool { return m != ModeLive }

// Querier is the part of a pgx transaction that ModeFor needs.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// ModeFor reads the usage_meter_switch row for one workspace. The web app reads the same row.
//
// Call it for every new charge, in the transaction that writes the charge's usage_events and
// usage_outbox rows, and do not cache it: the switch has to change everywhere at once. Save the
// mode in usage_events.meter_mode. A retry follows the saved mode and never asks again, or it
// could charge twice.
//
// It holds a shared lock on the row until the transaction ends. A change of the switch waits for
// the charges that already read the old mode, so none of them can write its records afterwards.
func ModeFor(ctx context.Context, tx Querier, organizationID string) (Mode, error) {
	var mode Mode
	err := tx.QueryRow(ctx, `
		SELECT CASE WHEN organization_ids IS NULL OR $1::uuid = ANY (organization_ids) THEN mode ELSE 'off' END
		FROM usage_meter_switch
		FOR SHARE`, organizationID).Scan(&mode)
	if errors.Is(err, pgx.ErrNoRows) {
		return ModeOff, nil
	}
	if err != nil {
		return "", fmt.Errorf("read the usage meter switch: %w", err)
	}
	if mode != ModeOff && !mode.Records() {
		return "", fmt.Errorf("usage meter switch: unknown mode %q", mode)
	}
	return mode, nil
}
