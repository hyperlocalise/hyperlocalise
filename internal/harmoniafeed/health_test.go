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
	feed.joining = []*Subscription{{feed: feed, batches: make(chan Batch, 1), filter: Filter{ProjectID: "project"}}}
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

func joiningFeed(projects ...string) (*Feed, []*Subscription) {
	feed := New(Config{PollTimeout: 30 * time.Millisecond})
	feed.cursor = "10:10:"
	for _, project := range projects {
		feed.joining = append(feed.joining, &Subscription{feed: feed, filter: Filter{ProjectID: project}, batches: make(chan Batch, 1)})
	}
	return feed, feed.joining
}

// A subscriber whose backlog cannot be read must not keep the others out, and ends with a reset.
func TestSlowJoinDoesNotHoldBackTheOthers(t *testing.T) {
	feed, waiting := joiningFeed("slow", "quick")
	slow, quick := waiting[0], waiting[1]
	feed.readBacklog = func(ctx context.Context, s *Subscription, _ string) ([]Change, error) {
		if s == slow {
			<-ctx.Done()
			return nil, ctx.Err()
		}
		return []Change{{ProjectID: s.filter.ProjectID}}, nil
	}
	require.Equal(t, 1, feed.admit(t.Context(), 2), "the quick one joins while the slow one is read")
	require.Equal(t, []*Subscription{slow}, feed.joining)
	require.Equal(t, 0, feed.admit(t.Context(), 1))
	batch := <-quick.C()
	require.Len(t, batch.Changes, 1)
	require.Equal(t, "10:10:", batch.Cursor)

	_, open := <-slow.C()
	require.False(t, open)
	require.ErrorIs(t, slow.Err(), ErrCursorExpired)
	require.NoError(t, quick.Err())
	require.Empty(t, feed.joining)
}

func TestReconnectBurstIsSpreadOverPolls(t *testing.T) {
	projects := make([]string, 15*joinReaders)
	feed, _ := joiningFeed(projects...)
	feed.pollTimeout = time.Second
	feed.readBacklog = func(context.Context, *Subscription, string) ([]Change, error) {
		time.Sleep(joinBudget / 5)
		return nil, nil
	}
	joined := feed.admit(t.Context(), len(projects))
	require.Positive(t, joined)
	require.Less(t, joined, len(projects))
	require.Len(t, feed.joining, len(projects)-joined)
	require.Len(t, feed.active, joined, "those that joined follow the log already")
	require.Len(t, feed.wake, 1, "the next poll starts right away")
}

// Someone who arrives after the poll took its snapshot can be ahead of it.
func TestLateSubscriberWaitsForTheNextPoll(t *testing.T) {
	feed, waiting := joiningFeed("early", "late")
	feed.readBacklog = func(context.Context, *Subscription, string) ([]Change, error) { return nil, nil }
	require.Equal(t, 1, feed.admit(t.Context(), 1))
	require.Equal(t, waiting[1:], feed.joining)
}
