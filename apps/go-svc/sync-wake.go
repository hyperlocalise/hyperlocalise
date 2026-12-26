package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/internal/valkey"
)

// syncWakeTimeout bounds publishing one request's wake-ups. Harmonia polls every second anyway.
const syncWakeTimeout = 500 * time.Millisecond

type syncWakePublisher interface {
	Publish(ctx context.Context, channel string, messages ...string) error
}

// syncWakeMiddleware tells Harmonia which projects and topics a request changed, so that people
// with them open see the change at once. It publishes after the request, in the background: a save
// never waits for it or fails because of it. It must wrap the mux directly, to read the route.
func syncWakeMiddleware(publisher syncWakePublisher, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, changes := syncwake.Collect(r.Context())
		// In place, because the request log and the traces read the route the mux sets on r.
		*r = *r.WithContext(ctx)
		next.ServeHTTP(w, r)

		names := changes.Names(r.PathValue("projectId"))
		if len(names) == 0 {
			return
		}
		backgroundWork.Go(ctx, background.Task{Name: "sync_wake", Timeout: syncWakeTimeout}, func(ctx context.Context) {
			if err := publisher.Publish(ctx, syncwake.Channel, names...); err != nil && !errors.Is(err, gosvcvalkey.ErrNotConnected) {
				slog.WarnContext(ctx, "sync_wake_failed", "names", len(names), "error", err)
			}
		})
	})
}
