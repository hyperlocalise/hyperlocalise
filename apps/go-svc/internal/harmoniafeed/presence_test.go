package harmoniafeed

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestPresenceIsSharedAcrossNodes(t *testing.T) {
	_, client := testenv.Open(t)
	scope := "project:" + uuid.NewString() + ":file:fr"
	nodeA := NewPresence(client, time.Minute, nil)
	nodeB := NewPresence(client, time.Minute, nil)

	changed := make(chan string, 8)
	watchCtx, stopWatch := context.WithCancel(t.Context())
	defer stopWatch()
	go nodeB.Watch(watchCtx, func(s string) {
		if s == scope {
			changed <- s
		}
	})
	// Receive subscribes asynchronously; keep announcing until node B hears it.
	require.Eventually(t, func() bool {
		_, err := nodeA.Put(t.Context(), scope, Peer{ConnectionID: "conn-1", UserID: "user-1", KeyID: "key-1", Editing: true})
		require.NoError(t, err)
		select {
		case <-changed:
			return true
		default:
			return false
		}
	}, 5*time.Second, 50*time.Millisecond)

	_, err := nodeB.Put(t.Context(), scope, Peer{ConnectionID: "conn-2", UserID: "user-2"})
	require.NoError(t, err)

	peers, err := nodeB.List(t.Context(), scope)
	require.NoError(t, err)
	require.Len(t, peers, 2)
	require.Equal(t, "conn-1", peers[0].ConnectionID)
	require.Equal(t, "key-1", peers[0].KeyID)
	require.True(t, peers[0].Editing)
	require.WithinDuration(t, time.Now().Add(time.Minute), peers[0].ExpiresAt, 5*time.Second)
	require.Equal(t, "conn-2", peers[1].ConnectionID)

	require.NoError(t, nodeA.Leave(t.Context(), scope, "conn-1"))
	peers, err = nodeA.List(t.Context(), scope)
	require.NoError(t, err)
	require.Len(t, peers, 1)
	require.Equal(t, "user-2", peers[0].UserID)
}

func TestPresenceExpires(t *testing.T) {
	_, client := testenv.Open(t)
	scope := "project:" + uuid.NewString()
	presence := NewPresence(client, time.Minute, nil)
	now := time.Now()
	presence.now = func() time.Time { return now }

	_, err := presence.Put(t.Context(), scope, Peer{ConnectionID: "stale", UserID: "user-1"})
	require.NoError(t, err)
	now = now.Add(30 * time.Second)
	_, err = presence.Put(t.Context(), scope, Peer{ConnectionID: "fresh", UserID: "user-2"})
	require.NoError(t, err)

	now = now.Add(45 * time.Second) // stale expired 15 s ago, fresh has 15 s left
	peers, err := presence.List(t.Context(), scope)
	require.NoError(t, err)
	require.Len(t, peers, 1)
	require.Equal(t, "fresh", peers[0].ConnectionID)
}

func TestPresenceRequiresConnectionAndUser(t *testing.T) {
	presence := &Presence{ttl: time.Minute, now: time.Now}
	_, err := presence.Put(t.Context(), "scope", Peer{UserID: "user-1"})
	require.Error(t, err)
}
