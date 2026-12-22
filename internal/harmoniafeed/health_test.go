package harmoniafeed

import (
	"context"
	"net"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// A database that accepts connections and never answers must not stop the feed: polls time out,
// the loop goes on, and only the age of the last good poll grows.
func TestFeedSurvivesADatabaseThatDoesNotAnswer(t *testing.T) {
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)
	defer func() { _ = listener.Close() }()
	pool, err := pgxpool.New(t.Context(), "postgres://user:password@"+listener.Addr().String()+"/db?sslmode=disable")
	require.NoError(t, err)
	defer pool.Close()

	feed := New(Config{Pool: pool, PollInterval: 10 * time.Millisecond, PollTimeout: 30 * time.Millisecond})
	feed.joining = []*Subscription{{feed: feed, batches: make(chan Batch, 1), projectID: "project"}}
	ctx, cancel := context.WithCancel(t.Context())
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		_ = feed.Run(ctx)
	}()
	require.Eventually(t, func() bool { return feed.PollAge() > 300*time.Millisecond }, 3*time.Second, 5*time.Millisecond)
	require.Eventually(t, func() bool { return feed.LoopAge() < feed.PollAge()/2 }, time.Second, time.Millisecond,
		"failed polls still end")
	cancel()
	select {
	case <-stopped:
	case <-time.After(2 * time.Second):
		t.Fatal("the feed did not stop")
	}
}

func TestIdleFeedCountsAsHealthy(t *testing.T) {
	feed := New(Config{PollInterval: 5 * time.Millisecond}) // no subscriber, so no query
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() { _ = feed.Run(ctx) }()
	time.Sleep(100 * time.Millisecond)
	require.Eventually(t, func() bool { return feed.PollAge() < 50*time.Millisecond }, time.Second, time.Millisecond)
}
