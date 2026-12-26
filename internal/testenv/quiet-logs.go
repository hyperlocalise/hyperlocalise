package testenv

import (
	"io"
	"log"
	"testing"
)

// QuietLogs drops log lines until the benchmark ends. They would break up its result lines.
func QuietLogs(b *testing.B) {
	previous := log.Writer()
	log.SetOutput(io.Discard)
	b.Cleanup(func() { log.SetOutput(previous) })
}
