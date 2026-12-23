// Package testgrowth checks that work takes time in proportion to its size. Code that looks at
// every earlier item again for each item passes tests with small inputs, and then needs a minute
// on a large customer's file.
package testgrowth

import (
	"runtime"
	"runtime/debug"
	"testing"
	"time"
)

const (
	factor = 8
	// Eight times the size takes about 8 times as long, or 64 times when every item looks at all
	// the others. The limit is three times away from both, so a busy machine does not fail a test.
	maxSlowdown = 24
	runs        = 3
	// A run shorter than this says more about the clock than the code.
	minMeasured = 500 * time.Microsecond
)

// Require fails the test when eight times the size takes more than 24 times as long. prepare
// makes the input for a size, which is not timed, and returns the work to time.
func Require(t *testing.T, size int, prepare func(size int) (run func())) {
	t.Helper()
	smallRun, largeRun := prepare(size), prepare(factor*size)
	// Growth can only look too fast when the short run was disturbed or the long one was, so
	// measure again before failing.
	for attempt := 1; ; attempt++ {
		small, large := fastest(smallRun), fastest(largeRun)
		t.Logf("size %d: %s, size %d: %s", size, small, factor*size, large)
		if large <= maxSlowdown*max(small, minMeasured) {
			return
		}
		if attempt == 3 {
			t.Fatalf("%d times the size took %.0f times as long, more than %d", factor, float64(large)/float64(small), maxSlowdown)
		}
	}
}

// fastest collects garbage between the runs and not during them. A short run can end before the
// collector starts and a long one cannot, so a linear writer once took 26 times as long.
func fastest(run func()) time.Duration {
	defer debug.SetGCPercent(debug.SetGCPercent(-1))
	var best time.Duration
	for i := range runs {
		runtime.GC()
		started := time.Now()
		run()
		if elapsed := time.Since(started); i == 0 || elapsed < best {
			best = elapsed
		}
	}
	return best
}
