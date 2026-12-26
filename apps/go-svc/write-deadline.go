package main

import (
	"errors"
	"log/slog"
	"net/http"
	"time"
)

// writeDeadlineSlack leaves a handler that used all of its time enough to write its answer.
const writeDeadlineSlack = 10 * time.Second

// extendWriteDeadline lets a handler that may run for timeout still answer when that is longer than
// serverWriteTimeout. Past the write deadline the client gets a closed connection while the handler
// goes on, and writing the answer reports no error, so nothing is logged either.
//
// The load balancer also closes a connection that carries no bytes for its idle timeout
// (idle_timeout_seconds in the infra repository), so that has to be longer than timeout.
func extendWriteDeadline(w http.ResponseWriter, timeout time.Duration) {
	if timeout+writeDeadlineSlack <= serverWriteTimeout {
		return
	}
	deadline := time.Now().Add(timeout + writeDeadlineSlack)
	if err := http.NewResponseController(w).SetWriteDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.Warn("extend_write_deadline_failed", "error", err)
	}
}
