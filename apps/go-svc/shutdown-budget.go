package main

import (
	"fmt"
	"time"
)

const (
	// goSvcShutdownTimeoutEnv is how long a stopping task may take to finish its requests and
	// background work, as a Go duration. Keep it under the time ECS waits before it kills the
	// container (stopTimeout), which is why the two are set together in the task definition.
	goSvcShutdownTimeoutEnv = "GO_SVC_SHUTDOWN_TIMEOUT"

	defaultShutdownTimeout = 10 * time.Second
	// maxShutdownTimeout leaves some of the 120 seconds that ECS waits at most.
	maxShutdownTimeout = 115 * time.Second

	// telemetryShutdownReserve reserves part of the shutdown budget for flushing spans.
	telemetryShutdownReserve = 2 * time.Second
	// minInterruptReserve is the least time background work gets to record that it was cut off.
	minInterruptReserve = 2 * time.Second
)

// shutdownBudget splits the time a stopping task has.
type shutdownBudget struct {
	// total is until the process must have exited.
	total time.Duration
	// work is for requests and background work.
	work time.Duration
	// interruptAfter is when background work that still runs is told to stop, while it can
	// still record that.
	interruptAfter time.Duration
}

// newShutdownBudget splits the time in override, the raw value of goSvcShutdownTimeoutEnv.
func newShutdownBudget(override string, telemetry bool) (shutdownBudget, error) {
	total, err := shutdownTimeout(override)
	if err != nil {
		return shutdownBudget{}, err
	}
	work := total
	if telemetry {
		work -= telemetryShutdownReserve
	}
	return shutdownBudget{total: total, work: work, interruptAfter: work - max(minInterruptReserve, total/10)}, nil
}

func shutdownTimeout(override string) (time.Duration, error) {
	if override == "" {
		return defaultShutdownTimeout, nil
	}
	value, err := time.ParseDuration(override)
	if err != nil || value < defaultShutdownTimeout || value > maxShutdownTimeout {
		return 0, fmt.Errorf("%s must be a duration from %s to %s", goSvcShutdownTimeoutEnv, defaultShutdownTimeout, maxShutdownTimeout)
	}
	return value, nil
}
