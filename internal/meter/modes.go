package meter

import (
	"fmt"
	"strings"
)

// ModesEnv names the setting that moves call sites to the meter one at a time, for example
// "iris-chat=shadow,guideline-check=live". The web app reads the same setting.
const ModesEnv = "USAGE_METER_MODES"

// Mode says how one call site charges for its work.
type Mode string

const (
	// ModeOff charges the old way only. It is the default.
	ModeOff Mode = "off"
	// ModeShadow records usage, and still charges the old way.
	ModeShadow Mode = "shadow"
	// ModeLive records usage, and no longer charges the old way.
	ModeLive Mode = "live"
)

// Records reports whether the call site calls Record.
func (m Mode) Records() bool { return m == ModeShadow || m == ModeLive }

// ChargesOldWay reports whether the call site still charges as it did before the meter.
func (m Mode) ChargesOldWay() bool { return m != ModeLive }

// Modes is the mode of each call site.
type Modes map[string]Mode

// For returns the mode of a call site, which is ModeOff when it is not set.
func (m Modes) For(callSite string) Mode {
	if mode, ok := m[callSite]; ok {
		return mode
	}
	return ModeOff
}

// ParseModes reads the value of ModesEnv. It refuses a value it does not understand, because a
// guess could charge twice or not at all.
func ParseModes(value string) (Modes, error) {
	modes := Modes{}
	for entry := range strings.SplitSeq(value, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		site, rawMode, _ := strings.Cut(entry, "=")
		site, mode := strings.TrimSpace(site), Mode(strings.TrimSpace(rawMode))
		if site == "" || (mode != ModeOff && mode != ModeShadow && mode != ModeLive) {
			return nil, fmt.Errorf("%s: %q must be call-site=off, shadow or live", ModesEnv, entry)
		}
		if _, ok := modes[site]; ok {
			return nil, fmt.Errorf("%s: %q is set twice", ModesEnv, site)
		}
		modes[site] = mode
	}
	return modes, nil
}
