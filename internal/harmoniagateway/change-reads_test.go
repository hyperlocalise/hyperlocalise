package harmoniagateway

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/coder/websocket"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// countingStore counts the reads of changes. Each one waits for release, when that is set, and then
// calls fail.
type countingStore struct {
	fakeStore
	mu      sync.Mutex
	reads   int
	started chan struct{}
	release chan struct{}
	fail    func() error
}

func (s *countingStore) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	s.mu.Lock()
	s.reads++
	s.mu.Unlock()
	if s.started != nil {
		s.started <- struct{}{}
	}
	if s.release != nil {
		select {
		case <-s.release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	if s.fail != nil {
		if err := s.fail(); err != nil {
			return nil, err
		}
	}
	return s.fakeStore.Changes(ctx, scope, changes)
}

func (s *countingStore) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.reads
}

func keyChange(seq int64, id string) harmoniafeed.Change {
	return harmoniafeed.Change{
		Seq: seq, OrganizationID: testScope.GetOrganizationId(), ProjectID: testScope.GetProjectId(), Branch: testScope.GetBranch(),
		Kind: harmoniafeed.KindTranslationKey, EntityID: id, Version: seq,
	}
}

func TestSubscribersOfAScopeShareOneRead(t *testing.T) {
	store := &countingStore{}
	h := newHarness(t, func(cfg *Config) { cfg.Store = store })
	clients := make([]*client, 5)
	feeds := make([]*fakeFeedSub, len(clients))
	for i := range clients {
		clients[i] = h.connect(t, testToken)
		clients[i].write(subscribe(2, "s1", cursor(t, testCursorA)))
		feeds[i] = h.feed.next(t)
		require.Empty(t, clients[i].next().GetDelta().GetChanges())
	}
	batch := harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{keyChange(7, "k1")}}
	for _, feed := range feeds {
		feed.send(batch)
	}
	for _, c := range clients {
		changes := c.next().GetDelta().GetChanges()
		require.Len(t, changes, 1)
		require.Equal(t, int64(7), changes[0].GetUpsert().GetKey().GetVersion())
	}
	require.Equal(t, 1, store.count())
}

func TestChangeReadIsNotSharedForOtherChanges(t *testing.T) {
	store := &countingStore{}
	g := newHarness(t, func(cfg *Config) { cfg.Store = store }).gateway
	source := g.sources[kindFile]
	one, err := g.readChanges(t.Context(), source, testScope, testCursorB, []harmoniafeed.Change{keyChange(7, "k1")})
	require.NoError(t, err)
	two, err := g.readChanges(t.Context(), source, testScope, testCursorB, []harmoniafeed.Change{keyChange(6, "k2"), keyChange(7, "k1")})
	require.NoError(t, err)
	require.Len(t, one, 1)
	require.Len(t, two, 2, "someone who catches up from an older cursor gets all they missed")
	require.Equal(t, 2, store.count())
}

func TestChangeReadOutlivesTheClientThatStartedIt(t *testing.T) {
	store := &countingStore{started: make(chan struct{}, 1), release: make(chan struct{})}
	g := newHarness(t, func(cfg *Config) { cfg.Store = store }).gateway
	source, changes := g.sources[kindFile], []harmoniafeed.Change{keyChange(7, "k1")}
	first, leave := context.WithCancel(t.Context())
	left := make(chan error, 1)
	go func() {
		_, err := g.readChanges(first, source, testScope, testCursorB, changes)
		left <- err
	}()
	<-store.started
	leave()
	require.ErrorIs(t, <-left, context.Canceled)
	close(store.release)
	out, err := g.readChanges(t.Context(), source, testScope, testCursorB, changes)
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Equal(t, 1, store.count())
}

func TestFailedChangeReadIsTriedAgain(t *testing.T) {
	broken := errors.New("broken")
	fails := []func() error{func() error { return broken }, func() error { panic("broken") }, func() error { return nil }}
	store := &countingStore{fail: func() error {
		next := fails[0]
		fails = fails[1:]
		return next()
	}}
	g := newHarness(t, func(cfg *Config) { cfg.Store = store }).gateway
	source, changes := g.sources[kindFile], []harmoniafeed.Change{keyChange(7, "k1")}
	_, err := g.readChanges(t.Context(), source, testScope, testCursorB, changes)
	require.ErrorIs(t, err, broken)
	_, err = g.readChanges(t.Context(), source, testScope, testCursorB, changes)
	require.ErrorIs(t, err, errChangeReadFailed)
	out, err := g.readChanges(t.Context(), source, testScope, testCursorB, changes)
	require.NoError(t, err)
	require.Len(t, out, 1)
}

func TestLargeFramesAreCompressed(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.Store = longStore{} })
	received := func(mode websocket.CompressionMode) (int64, *harmoniav1.Snapshot) {
		counter := &countingTransport{}
		ws, response, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(h.server.URL, "http")+"/v1/harmonia/connect",
			&websocket.DialOptions{CompressionMode: mode, HTTPClient: &http.Client{Transport: counter}})
		require.NoError(t, err)
		defer func() { _ = ws.CloseNow() }()
		require.Equal(t, mode != websocket.CompressionDisabled, response.Header.Get("Sec-WebSocket-Extensions") != "")
		c := &client{t: t, ws: ws}
		c.write(hello(testToken))
		c.next()
		c.write(subscribe(2, "s1", ""))
		snapshot := c.next().GetSnapshot()
		return counter.read.Load(), snapshot
	}
	plain, want := received(websocket.CompressionDisabled)
	compressed, got := received(websocket.CompressionNoContextTakeover)
	require.Equal(t, want.GetRecords()[0].GetKey().GetSourceText(), got.GetRecords()[0].GetKey().GetSourceText())
	require.Less(t, compressed, plain/2)
}

type longStore struct{ fakeStore }

func (longStore) Snapshot(_ context.Context, _ *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	record := keyRecord("k1", 1)
	record.GetKey().SourceText = strings.Repeat("Add your team to the project. ", 200)
	return testCursorA, emit([]*harmoniav1.Record{record})
}

// countingTransport counts the bytes that arrive on its connections.
type countingTransport struct{ read atomic.Int64 }

func (c *countingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	transport := &http.Transport{DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
		conn, err := (&net.Dialer{}).DialContext(ctx, network, address)
		return countingConn{conn, &c.read}, err
	}}
	return transport.RoundTrip(r)
}

type countingConn struct {
	net.Conn
	read *atomic.Int64
}

func (c countingConn) Read(p []byte) (int, error) {
	n, err := c.Conn.Read(p)
	c.read.Add(int64(n))
	return n, err
}
