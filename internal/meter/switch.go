package meter

// Mode says how a workspace's AI usage is charged.
//
// Feature flags of the workspace decide it. Read them once for a charge, before the transaction
// that saves it, and save the mode in usage_events.meter_mode. A retry follows the saved mode and
// never asks again, or it could charge twice.
type Mode string

const (
	// ModeOff charges the old way only.
	ModeOff Mode = "off"
	// ModeShadow records usage, and still charges the old way.
	ModeShadow Mode = "shadow"
	// ModeLive records usage, and no longer charges the old way.
	ModeLive Mode = "live"
)

const (
	// FlagLive is the feature flag that turns the new billing on for a workspace.
	FlagLive = "workspace-usage-billing"
	// FlagShadow is the feature flag that only records a workspace's usage.
	FlagShadow = "workspace-usage-billing-shadow"
)

// ModeFromFlags is the mode of a workspace. Live wins when both flags are on.
func ModeFromFlags(enabled func(slug string) bool) Mode {
	switch {
	case enabled(FlagLive):
		return ModeLive
	case enabled(FlagShadow):
		return ModeShadow
	default:
		return ModeOff
	}
}

// ParseMode reads a saved mode. Anything it does not know is off, which charges the old way.
func ParseMode(saved string) Mode {
	if mode := Mode(saved); mode.Records() {
		return mode
	}
	return ModeOff
}

// Records reports whether the caller calls Record.
func (m Mode) Records() bool { return m == ModeShadow || m == ModeLive }

// ChargesOldWay reports whether the caller still charges as it did before the meter.
func (m Mode) ChargesOldWay() bool { return m != ModeLive }
