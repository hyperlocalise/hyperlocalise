package harmoniagateway

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// scriptedStore counts the snapshots that start, and reads them with snapshot.
type scriptedStore struct {
	fakeStore
	reads    atomic.Int32
	snapshot func(ctx context.Context, emit func([]*harmoniav1.Record) error) (string, error)
}

func (s *scriptedStore) Snapshot(ctx context.Context, _ *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	s.reads.Add(1)
	return s.snapshot(ctx, emit)
}

func recordIDs(t *testing.T, c *client) []string {
	t.Helper()
	var ids []string
	for {
		message := c.next()
		snapshot := message.GetSnapshot()
		require.NotNil(t, snapshot, "%v", message)
		require.Equal(t, uint64(2), message.GetRequestId())
		require.Equal(t, "s1", snapshot.GetSubscriptionId())
		for _, record := range snapshot.GetRecords() {
			ids = append(ids, record.GetKey().GetId())
		}
		if snapshot.GetComplete() {
			require.NotEmpty(t, snapshot.GetCursor())
			return ids
		}
	}
}

func TestPeopleWhoOpenAScopeTogetherShareOneSnapshot(t *testing.T) {
	half := make(chan struct{})
	rest := make(chan struct{})
	store := &scriptedStore{snapshot: func(_ context.Context, emit func([]*harmoniav1.Record) error) (string, error) {
		if err := emit([]*harmoniav1.Record{keyRecord("k1", 1), keyRecord("k2", 1)}); err != nil {
			return "", err
		}
		half <- struct{}{}
		<-rest
		return testCursorA, emit([]*harmoniav1.Record{keyRecord("k3", 1)})
	}}
	h := newHarness(t, func(cfg *Config) { cfg.Store = store })
	first := h.connect(t, testToken)
	first.write(subscribe(2, "s1", ""))
	<-half
	late := h.connect(t, testToken)
	late.write(subscribe(2, "s1", ""))
	require.Eventually(t, func() bool { return readersOf(h.gateway) == 2 }, 2*time.Second, time.Millisecond)
	close(rest)

	want := []string{"k1", "k2", "k3"}
	require.Equal(t, want, recordIDs(t, first))
	require.Equal(t, want, recordIDs(t, late), "who joins halfway gets the first page too")
	require.Equal(t, int32(1), store.reads.Load())

	go func() { <-half }()
	next := h.connect(t, testToken)
	next.write(subscribe(2, "s1", ""))
	require.Equal(t, want, recordIDs(t, next))
	require.Equal(t, int32(2), store.reads.Load(), "a finished read is not used again")
}

func readersOf(g *Gateway) int {
	g.mu.Lock()
	defer g.mu.Unlock()
	readers := 0
	for _, load := range g.snapshotLoads {
		load.mu.Lock()
		readers += len(load.readers)
		load.mu.Unlock()
	}
	return readers
}

func shareInBackground(ctx context.Context, g *Gateway, store Store, emit func(*snapshotPage) error) <-chan error {
	result := make(chan error, 1)
	go func() {
		_, err := g.shareSnapshot(ctx, ScopeSource{Store: store}, testScope, harmonia.FormatBinary, emit)
		result <- err
	}()
	return result
}

func TestSnapshotLoadOutlivesTheClientThatStartedIt(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	stopped := make(chan error, 1)
	store := &scriptedStore{snapshot: func(ctx context.Context, emit func([]*harmoniav1.Record) error) (string, error) {
		started <- struct{}{}
		select {
		case <-release:
			return testCursorA, emit([]*harmoniav1.Record{keyRecord("k1", 1)})
		case <-ctx.Done():
			stopped <- ctx.Err()
			return "", ctx.Err()
		}
	}}
	g := newHarness(t, nil).gateway
	ignore := func(*snapshotPage) error { return nil }

	ctx, cancel := context.WithCancel(t.Context())
	first := shareInBackground(ctx, g, store, ignore)
	<-started
	second := shareInBackground(t.Context(), g, store, ignore)
	require.Eventually(t, func() bool { return readersOf(g) == 2 }, 2*time.Second, time.Millisecond)
	cancel()
	require.ErrorIs(t, <-first, context.Canceled)
	close(release)
	require.NoError(t, <-second)

	// With nobody left, the read stops.
	release = make(chan struct{})
	ctx, cancel = context.WithCancel(t.Context())
	alone := shareInBackground(ctx, g, store, ignore)
	<-started
	cancel()
	require.ErrorIs(t, <-alone, context.Canceled)
	require.ErrorIs(t, <-stopped, context.Canceled)
	require.Eventually(t, func() bool { return len(g.snapshots) == 0 }, 2*time.Second, time.Millisecond, "its place is free again")
}

func TestFailedSnapshotLoadIsTriedAgain(t *testing.T) {
	fail := func() error { return errors.New("down") }
	store := &scriptedStore{snapshot: func(context.Context, func([]*harmoniav1.Record) error) (string, error) {
		return testCursorA, fail()
	}}
	g := newHarness(t, nil).gateway
	ignore := func(*snapshotPage) error { return nil }
	require.ErrorContains(t, <-shareInBackground(t.Context(), g, store, ignore), "down")
	fail = func() error { panic("boom") }
	require.ErrorIs(t, <-shareInBackground(t.Context(), g, store, ignore), errSnapshotLoadFailed)
	fail = func() error { return nil }
	require.NoError(t, <-shareInBackground(t.Context(), g, store, ignore))
	require.Eventually(t, func() bool { return len(g.snapshots) == 0 }, 2*time.Second, time.Millisecond)
}

func TestLargeSnapshotWaitsForItsSlowestReader(t *testing.T) {
	const pages = 5
	page := []*harmoniav1.Record{keyRecord(string(make([]byte, snapshotWindow/2)), 1)}
	var emitted atomic.Int32
	store := &scriptedStore{snapshot: func(_ context.Context, emit func([]*harmoniav1.Record) error) (string, error) {
		for range pages {
			if err := emit(page); err != nil {
				return "", err
			}
			emitted.Add(1)
		}
		return testCursorA, nil
	}}
	g := newHarness(t, nil).gateway
	step := make(chan struct{})
	got := 0
	slow := shareInBackground(t.Context(), g, store, func(*snapshotPage) error {
		<-step
		got++
		return nil
	})
	require.Eventually(t, func() bool {
		g.mu.Lock()
		defer g.mu.Unlock()
		for _, load := range g.snapshotLoads {
			load.mu.Lock()
			defer load.mu.Unlock()
			return load.closed
		}
		return false
	}, 10*time.Second, time.Millisecond, "the window is full")
	require.Never(t, func() bool { return emitted.Load() > 3 }, 100*time.Millisecond, 10*time.Millisecond, "only a window is held")

	// The first page may be gone, so someone new gets a read of their own.
	other := 0
	require.NoError(t, <-shareInBackground(t.Context(), g, store, func(*snapshotPage) error { other++; return nil }))
	require.Equal(t, pages, other)
	close(step)
	require.NoError(t, <-slow)
	require.Equal(t, pages, got)
	require.Equal(t, int32(2), store.reads.Load())
}

func TestSharedSnapshotEncodesLikeTheMessage(t *testing.T) {
	records := []*harmoniav1.Record{keyRecord("k1", 1), keyRecord("k2", 4)}
	want := snapshotMessage(9, &harmoniav1.Snapshot{SubscriptionId: "s1", Records: records, Complete: true, Cursor: "c"})
	for _, format := range []harmonia.Format{harmonia.FormatBinary, harmonia.FormatJSON} {
		page, err := newSnapshotPage(format, records)
		require.NoError(t, err)
		data, err := (&sharedSnapshot{requestID: 9, page: page, rest: &harmoniav1.Snapshot{SubscriptionId: "s1", Complete: true, Cursor: "c"}}).marshal(format)
		require.NoError(t, err)
		var got harmoniav1.ServerMessage
		require.NoError(t, harmonia.Unmarshal(format, data, &got))
		require.True(t, proto.Equal(want, &got), "%s: %v", format, &got)
	}
}
