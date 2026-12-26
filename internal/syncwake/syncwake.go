// Package syncwake tells Harmonia that sync_changes has new rows, so that it reads the log at once
// instead of on its next one-second poll.
//
// The packages that log a change (querylog, languagelog and synctag) note it on the request's
// Changes. The service publishes what was noted once the request is over, when its transactions
// have ended. A name that is missed, or published for a write that rolled back, does no harm: the
// poll delivers every change.
package syncwake

import (
	"context"
	"slices"
	"sync"
)

// Channel is the Valkey channel Harmonia listens on. A message is a project id or a topic.
const Channel = "harmonia:feed"

type changesKey struct{}

// Changes is what one request changed in the synced tables. It is safe for concurrent use.
type Changes struct {
	mu     sync.Mutex
	names  []string
	tagged bool
}

// Collect returns a context that gathers what is noted on it, and the Changes to read it from.
func Collect(ctx context.Context) (context.Context, *Changes) {
	changes := &Changes{}
	return context.WithValue(ctx, changesKey{}, changes), changes
}

// Note adds a project id or a topic whose change was logged. It does nothing without Collect.
func Note(ctx context.Context, name string) {
	changes, ok := ctx.Value(changesKey{}).(*Changes)
	if !ok || name == "" {
		return
	}
	changes.mu.Lock()
	defer changes.mu.Unlock()
	if !slices.Contains(changes.names, name) {
		changes.names = append(changes.names, name)
	}
}

// NoteTagged records a write to a table whose triggers fill the log. The writer does not say which
// project it is in, so the request has to. It does nothing without Collect.
func NoteTagged(ctx context.Context) {
	changes, ok := ctx.Value(changesKey{}).(*Changes)
	if !ok {
		return
	}
	changes.mu.Lock()
	defer changes.mu.Unlock()
	changes.tagged = true
}

// Names returns the projects and topics to publish. projectID is the project the request is about,
// or empty; it is included when the request wrote to a table with triggers.
func (c *Changes) Names(projectID string) []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	names := slices.Clone(c.names)
	if c.tagged && projectID != "" && !slices.Contains(names, projectID) {
		names = append(names, projectID)
	}
	return names
}
