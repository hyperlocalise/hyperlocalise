package main

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestShutdownBudget(t *testing.T) {
	for _, test := range []struct {
		name      string
		override  string
		telemetry bool
		want      shutdownBudget
	}{
		{"default", "", false, shutdownBudget{total: 10 * time.Second, work: 10 * time.Second, interruptAfter: 8 * time.Second}},
		{"default with telemetry", "", true, shutdownBudget{total: 10 * time.Second, work: 8 * time.Second, interruptAfter: 6 * time.Second}},
		{"longer", "110s", true, shutdownBudget{total: 110 * time.Second, work: 108 * time.Second, interruptAfter: 97 * time.Second}},
	} {
		t.Run(test.name, func(t *testing.T) {
			budget, err := newShutdownBudget(test.override, test.telemetry)
			require.NoError(t, err)
			require.Equal(t, test.want, budget)
		})
	}
	for _, override := range []string{"110", "9s", "2m", "soon"} {
		_, err := newShutdownBudget(override, true)
		require.ErrorContains(t, err, goSvcShutdownTimeoutEnv, override)
	}
}
