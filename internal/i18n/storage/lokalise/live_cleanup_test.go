package lokalise

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

// liveTestKeyRegistry tracks key names created during a single live test run and
// deletes only those keys on cleanup.
type liveTestKeyRegistry struct {
	names map[string]struct{}
}

func newLiveTestKeyRegistry(t *testing.T, client *HTTPClient, projectID string) *liveTestKeyRegistry {
	t.Helper()
	registry := &liveTestKeyRegistry{names: make(map[string]struct{})}
	t.Cleanup(func() {
		registry.cleanup(t, client, projectID)
	})
	return registry
}

func (r *liveTestKeyRegistry) Track(names ...string) {
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		r.names[name] = struct{}{}
	}
}

func (r *liveTestKeyRegistry) cleanup(t *testing.T, client *HTTPClient, projectID string) {
	if client == nil || strings.TrimSpace(projectID) == "" || len(r.names) == 0 {
		return
	}

	ctx := context.Background()
	keys, err := client.listRemoteKeys(ctx, projectID, false)
	if err != nil {
		t.Logf("live cleanup: list keys: %v", err)
		return
	}
	var ids []int64
	for _, key := range keys {
		if _, ok := r.names[string(key.Name)]; ok {
			ids = append(ids, key.ID)
		}
	}
	if len(ids) == 0 {
		return
	}
	if err := client.tms.Send(ctx, http.MethodDelete, lokaliseProjectPath(projectID, "keys"), map[string]any{"keys": ids}, nil); err != nil {
		t.Logf("live cleanup: delete %d keys: %v", len(ids), err)
	}
}
