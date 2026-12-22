package meter

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestModeFromFlags(t *testing.T) {
	for name, test := range map[string]struct {
		flags                  []string
		mode                   Mode
		records, chargesOldWay bool
	}{
		"no flag":     {mode: ModeOff, chargesOldWay: true},
		"other flags": {flags: []string{"workspace-domains"}, mode: ModeOff, chargesOldWay: true},
		"shadow":      {flags: []string{FlagShadow}, mode: ModeShadow, records: true, chargesOldWay: true},
		"live":        {flags: []string{FlagLive}, mode: ModeLive, records: true},
		"both":        {flags: []string{FlagShadow, FlagLive}, mode: ModeLive, records: true},
	} {
		t.Run(name, func(t *testing.T) {
			mode := ModeFromFlags(func(slug string) bool { return slices.Contains(test.flags, slug) })
			require.Equal(t, test.mode, mode)
			require.Equal(t, test.records, mode.Records())
			require.Equal(t, test.chargesOldWay, mode.ChargesOldWay())
		})
	}
}

func TestParseMode(t *testing.T) {
	for saved, want := range map[string]Mode{"shadow": ModeShadow, "live": ModeLive, "off": ModeOff, "": ModeOff, "on": ModeOff} {
		require.Equal(t, want, ParseMode(saved), saved)
	}
}
