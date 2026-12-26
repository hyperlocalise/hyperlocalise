package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaclient"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// harmoniaNode is one task of the harmonia service: a gateway with its own feed.
func (f taskFixture) harmoniaNode(t *testing.T) (*harmoniagateway.Gateway, string) {
	t.Helper()
	feed := harmoniafeed.New(harmoniafeed.Config{Pool: f.scope.Pool, Valkey: f.scope.Valkey, PollInterval: 200 * time.Millisecond})
	ctx, stop := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		_ = feed.Run(ctx)
	}()
	membership := f.scope.Membership("admin")
	gateway, err := harmoniagateway.New(harmoniagateway.Config{
		Authenticator: harmoniaservice.Authenticator{
			Verifier: harmoniaStubVerifier{claims: AuthClaims{UserID: f.scope.WorkOSUserID, SessionID: "session", ExpiresAt: time.Now().Add(time.Hour)}},
			DB:       f.scope.Pool,
		},
		Authorizer: harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: membership},
		Store:      harmoniaservice.Store{Pool: f.scope.Pool},
		Mutator:    harmoniaservice.Mutator{Pool: f.scope.Pool, Membership: membership, Notify: feed.Notify},
		Feed:       harmoniagateway.FromFeed(feed),
		Epoch:      "test",
	})
	require.NoError(t, err)
	mux := http.NewServeMux()
	gateway.Register(mux, "/v1/harmonia")
	server := httptest.NewServer(mux)
	t.Cleanup(func() {
		drain, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		gateway.Drain(drain, 0)
		server.Close()
		stop()
		<-stopped
	})
	return gateway, server.URL
}

// A deploy stops one node while people edit. Every client must move to the other node, keep every
// edit it made, and end with exactly what the database holds.
func TestHarmoniaDeployUnderLoad(t *testing.T) {
	const clients, editsPerClient = 8, 25
	testenv.HoldSyncCursors(t)
	f := newTaskFixture(t, "admin")
	scope := f.harmoniaScope(t, f.path, "fr")
	keys := []string{f.keyID}
	for i := 1; i < clients; i++ {
		var id string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
            values ($1, $2, $3, $4, 'Hello', 'hello') returning id::text`,
			f.scope.OrganizationID, f.scope.ProjectID, scope.GetFileId(), fmt.Sprintf("load.%d", i)).Scan(&id))
		keys = append(keys, id)
	}

	leaving, leavingURL := f.harmoniaNode(t)
	_, stayingURL := f.harmoniaNode(t)
	var address atomic.Pointer[string]
	address.Store(&leavingURL)
	ctx, cancel := context.WithCancel(t.Context())
	var group sync.WaitGroup
	defer group.Wait()
	defer cancel()
	fleet := make([]*harmoniaclient.Client, clients)
	for i := range fleet {
		fleet[i] = harmoniaclient.New(harmoniaclient.Options{
			URL: func() string { return *address.Load() }, Token: "token", Scope: scope,
		})
		group.Go(func() { fleet[i].Run(ctx) })
	}
	for _, client := range fleet {
		require.Eventually(t, client.Ready, 20*time.Second, 10*time.Millisecond, "%+v", client.Stats())
	}

	// Each client edits its own string, so every edit must be applied. The next edit waits until
	// the client sees its last one, which gives it a base version.
	var edited atomic.Int64
	var editors sync.WaitGroup
	for i, client := range fleet {
		editors.Go(func() {
			for n := 1; n <= editsPerClient && ctx.Err() == nil; n++ {
				text := fmt.Sprintf("client %d edit %d", i, n)
				client.Save(ctx, keys[i], text)
				for ctx.Err() == nil && (client.Pending() > 0 || client.Rows()[keys[i]].Text != text) {
					time.Sleep(5 * time.Millisecond)
				}
				edited.Add(1)
			}
		})
	}
	require.Eventually(t, func() bool { return edited.Load() > clients*editsPerClient/5 }, 30*time.Second, 5*time.Millisecond)
	address.Store(&stayingURL)
	drain, stopDrain := context.WithTimeout(ctx, 15*time.Second)
	defer stopDrain()
	leaving.Drain(drain, time.Second)
	require.Less(t, edited.Load(), int64(clients*editsPerClient), "the drain ran while people were editing")
	require.Zero(t, leaving.Stats().Connections)
	require.NoError(t, drain.Err(), "nobody was cut off")

	finished := make(chan struct{})
	go func() {
		defer close(finished)
		editors.Wait()
	}()
	select {
	case <-finished:
	case <-time.After(60 * time.Second):
		cancel()
		t.Fatalf("clients stopped making progress: %+v", fleet[0].Stats())
	}

	want := map[string]harmoniaclient.Row{}
	for i, key := range keys {
		var row harmoniaclient.Row
		var revisions int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select t.text, t.version, (select count(*) from project_translation_revisions r where r.translation_id = t.id)
            from project_translations t where t.translation_key_id = $1 and t.target_locale = 'fr'`, key).Scan(&row.Text, &row.Version, &revisions))
		require.Equal(t, fmt.Sprintf("client %d edit %d", i, editsPerClient), row.Text)
		require.Equal(t, editsPerClient, revisions, "each edit was applied once")
		want[key] = row
	}
	for i, client := range fleet {
		require.Eventually(t, func() bool {
			rows := client.Rows()
			for key, row := range want {
				if rows[key] != row {
					return false
				}
			}
			return true
		}, 10*time.Second, 10*time.Millisecond, "client %d differs from the database", i)
		stats := client.Stats()
		require.Equal(t, 2, stats.Connections, "%+v", stats)
		require.Equal(t, 1, stats.Restarting, "%+v", stats)
		require.Equal(t, editsPerClient, stats.Applied, "%+v", stats)
		require.Zero(t, stats.Rejected, "%+v", stats)
		require.Zero(t, stats.Duplicates, "%+v", stats)
		require.Zero(t, stats.Resets, "%+v", stats)
	}
}
