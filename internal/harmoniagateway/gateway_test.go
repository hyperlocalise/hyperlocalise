package harmoniagateway

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

const (
	testEpoch   = "test"
	testToken   = "token-ada"
	otherToken  = "token-bob"
	shortToken  = "token-short"
	testCursorA = "10:12:"
	testCursorB = "12:14:"
)

var testScope = &harmoniav1.Scope{
	OrganizationId: "org-1",
	ProjectId:      "project-1",
	Branch:         "main",
	FileId:         "file-1",
	Locale:         "fr",
}

type fakeAuthenticator struct{}

func (fakeAuthenticator) Authenticate(_ context.Context, token string) (Identity, error) {
	switch token {
	case testToken:
		return Identity{UserID: "ada", ExpiresAt: time.Now().Add(time.Hour)}, nil
	case otherToken:
		return Identity{UserID: "bob", ExpiresAt: time.Now().Add(time.Hour)}, nil
	case shortToken:
		return Identity{UserID: "ada", ExpiresAt: time.Now().Add(300 * time.Millisecond)}, nil
	default:
		return Identity{}, ErrUnauthenticated
	}
}

// fakeAuthorizer allows every scope until deny is set.
type fakeAuthorizer struct {
	mu   sync.Mutex
	deny error
}

func (a *fakeAuthorizer) Authorize(context.Context, Identity, *harmoniav1.Scope) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.deny
}

func (a *fakeAuthorizer) set(err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.deny = err
}

// fakeStore has three keys and turns every change into a key upsert at its version.
type fakeStore struct{}

func (fakeStore) Snapshot(_ context.Context, _ *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	var page []*harmoniav1.Record
	for _, id := range []string{"k1", "k2", "k3"} {
		page = append(page, keyRecord(id, 1))
		if len(page) == pageSize {
			if err := emit(page); err != nil {
				return "", err
			}
			page = nil
		}
	}
	if len(page) > 0 {
		if err := emit(page); err != nil {
			return "", err
		}
	}
	return testCursorA, nil
}

func (fakeStore) Changes(_ context.Context, _ *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	var out []*harmoniav1.Change
	for _, c := range changes {
		out = append(out, &harmoniav1.Change{Change: &harmoniav1.Change_Upsert{Upsert: keyRecord(c.EntityID, c.Version)}})
	}
	return out, nil
}

func keyRecord(id string, version int64) *harmoniav1.Record {
	return &harmoniav1.Record{Entity: &harmoniav1.Record_Key{Key: &harmoniav1.Key{Id: id, Version: version}}}
}

// fakeFeed hands out subscriptions the test feeds by hand.
type fakeFeed struct {
	mu      sync.Mutex
	subs    []*fakeFeedSub
	cursors []string
	filters []harmoniafeed.Filter
	fail    error
	created chan *fakeFeedSub
}

func newFakeFeed() *fakeFeed { return &fakeFeed{created: make(chan *fakeFeedSub, 16)} }

func (f *fakeFeed) Subscribe(ctx context.Context, filter harmoniafeed.Filter, cursor string) (FeedSubscription, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.fail != nil {
		return nil, f.fail
	}
	sub := &fakeFeedSub{batches: make(chan harmoniafeed.Batch, 8)}
	f.subs = append(f.subs, sub)
	f.cursors = append(f.cursors, cursor)
	f.filters = append(f.filters, filter)
	// Like the real feed, the first batch catches up from the cursor.
	sub.batches <- harmoniafeed.Batch{Cursor: cursor}
	context.AfterFunc(ctx, sub.Close)
	f.created <- sub
	return sub, nil
}

func (f *fakeFeed) next(t *testing.T) *fakeFeedSub {
	t.Helper()
	select {
	case sub := <-f.created:
		return sub
	case <-time.After(2 * time.Second):
		t.Fatal("no feed subscription")
		return nil
	}
}

type fakeFeedSub struct {
	mu      sync.Mutex
	batches chan harmoniafeed.Batch
	err     error
	closed  bool
}

func (s *fakeFeedSub) C() <-chan harmoniafeed.Batch { return s.batches }

func (s *fakeFeedSub) Err() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.err
}

func (s *fakeFeedSub) Close() { s.end(context.Canceled) }

func (s *fakeFeedSub) end(err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.closed {
		s.closed = true
		s.err = err
		close(s.batches)
	}
}

func (s *fakeFeedSub) send(batch harmoniafeed.Batch) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.closed {
		s.batches <- batch
	}
}

type harness struct {
	gateway    *Gateway
	server     *httptest.Server
	authorizer *fakeAuthorizer
	feed       *fakeFeed
}

func newHarness(t *testing.T, tweak func(*Config)) *harness {
	t.Helper()
	h := &harness{authorizer: &fakeAuthorizer{}, feed: newFakeFeed()}
	cfg := Config{
		Authenticator:    fakeAuthenticator{},
		Authorizer:       h.authorizer,
		Store:            fakeStore{},
		Feed:             h.feed,
		Epoch:            testEpoch,
		AllowJSON:        true,
		SnapshotPageSize: 2,
	}
	if tweak != nil {
		tweak(&cfg)
	}
	gateway, err := New(cfg)
	require.NoError(t, err)
	h.gateway = gateway
	mux := http.NewServeMux()
	gateway.Register(mux, "/v1/harmonia")
	h.server = httptest.NewServer(mux)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		gateway.Drain(ctx, 0)
		h.server.Close()
	})
	return h
}

type client struct {
	t  *testing.T
	ws *websocket.Conn
}

func (h *harness) dial(t *testing.T) *client {
	t.Helper()
	url := "ws" + strings.TrimPrefix(h.server.URL, "http") + "/v1/harmonia/connect"
	ws, _, err := websocket.Dial(t.Context(), url, nil)
	require.NoError(t, err)
	t.Cleanup(func() { _ = ws.CloseNow() })
	return &client{t: t, ws: ws}
}

func (c *client) write(message *harmoniav1.ClientMessage) {
	c.t.Helper()
	data, err := harmonia.Marshal(harmonia.FormatBinary, message)
	require.NoError(c.t, err)
	require.NoError(c.t, c.ws.Write(c.t.Context(), websocket.MessageBinary, data))
}

// read returns the next frame, or the close error.
func (c *client) read() (*harmoniav1.ServerMessage, error) {
	ctx, cancel := context.WithTimeout(c.t.Context(), 3*time.Second)
	defer cancel()
	_, data, err := c.ws.Read(ctx)
	if err != nil {
		return nil, err
	}
	var message harmoniav1.ServerMessage
	require.NoError(c.t, harmonia.Unmarshal(harmonia.FormatBinary, data, &message))
	return &message, nil
}

func (c *client) next() *harmoniav1.ServerMessage {
	c.t.Helper()
	message, err := c.read()
	require.NoError(c.t, err)
	return message
}

// closed waits for the server to close the connection and returns its status.
func (c *client) closed() websocket.StatusCode {
	c.t.Helper()
	for {
		_, err := c.read()
		if err != nil {
			return websocket.CloseStatus(err)
		}
	}
}

func hello(token string) *harmoniav1.ClientMessage {
	return &harmoniav1.ClientMessage{RequestId: 1, Body: &harmoniav1.ClientMessage_Hello{Hello: &harmoniav1.Hello{
		ProtocolVersion: harmonia.ProtocolVersion,
		Client:          &harmoniav1.ClientInfo{Kind: harmoniav1.ClientKind_CLIENT_KIND_WEB, Version: "1.0.0", ClientId: "tab-1"},
		SessionToken:    token,
	}}}
}

func subscribe(requestID uint64, id, cursor string) *harmoniav1.ClientMessage {
	return &harmoniav1.ClientMessage{RequestId: requestID, Body: &harmoniav1.ClientMessage_Subscribe{Subscribe: &harmoniav1.Subscribe{
		SubscriptionId: id,
		Scope:          testScope,
		Cursor:         cursor,
	}}}
}

func (h *harness) connect(t *testing.T, token string) *client {
	t.Helper()
	c := h.dial(t)
	c.write(hello(token))
	welcome := c.next().GetWelcome()
	require.NotNil(t, welcome)
	require.Equal(t, "ada", welcome.GetAuthenticated().GetUserId())
	return c
}

func cursor(t *testing.T, snapshot string) string {
	t.Helper()
	encoded, err := encodeCursor(testEpoch, snapshot)
	require.NoError(t, err)
	return encoded
}

func TestHelloAndPing(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(&harmoniav1.ClientMessage{RequestId: 9, Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{Nonce: 42}}})
	pong := c.next()
	require.Equal(t, uint64(9), pong.GetRequestId())
	require.Equal(t, uint64(42), pong.GetPong().GetNonce())
}

func TestHelloRejectsBadToken(t *testing.T) {
	h := newHarness(t, nil)
	c := h.dial(t)
	c.write(hello("nope"))
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, c.next().GetError().GetCode())
	require.Equal(t, websocket.StatusPolicyViolation, c.closed())
}

func TestHelloRejectsOldClient(t *testing.T) {
	h := newHarness(t, func(cfg *Config) {
		cfg.VersionPolicy = harmonia.VersionPolicy{MinimumClientVersions: map[harmoniav1.ClientKind]string{
			harmoniav1.ClientKind_CLIENT_KIND_WEB: "2.0.0",
		}}
	})
	c := h.dial(t)
	c.write(hello(testToken))
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED, c.next().GetError().GetCode())
	require.Equal(t, websocket.StatusPolicyViolation, c.closed())
}

func TestFirstFrameMustBeHello(t *testing.T) {
	h := newHarness(t, nil)
	c := h.dial(t)
	c.write(subscribe(1, "s1", ""))
	require.Equal(t, websocket.StatusPolicyViolation, c.closed())
}

func TestJSONDebugMode(t *testing.T) {
	h := newHarness(t, nil)
	c := h.dial(t)
	data, err := harmonia.Marshal(harmonia.FormatJSON, hello(testToken))
	require.NoError(t, err)
	require.NoError(t, c.ws.Write(t.Context(), websocket.MessageText, data))
	typ, reply, err := c.ws.Read(t.Context())
	require.NoError(t, err)
	require.Equal(t, websocket.MessageText, typ)
	require.Contains(t, string(reply), `"welcome"`)
}

func TestJSONRefusedOutsideDevelopment(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.AllowJSON = false })
	c := h.dial(t)
	data, err := harmonia.Marshal(harmonia.FormatJSON, hello(testToken))
	require.NoError(t, err)
	require.NoError(t, c.ws.Write(t.Context(), websocket.MessageText, data))
	require.Equal(t, websocket.StatusUnsupportedData, c.closed())
}

func TestSubscribeSendsSnapshotThenDeltas(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", ""))

	first := c.next()
	require.Equal(t, uint64(2), first.GetRequestId())
	require.Len(t, first.GetSnapshot().GetRecords(), 2)
	require.False(t, first.GetSnapshot().GetComplete())
	last := c.next().GetSnapshot()
	require.Len(t, last.GetRecords(), 1)
	require.True(t, last.GetComplete())
	require.Equal(t, cursor(t, testCursorA), last.GetCursor())

	sub := h.feed.next(t)
	require.Equal(t, []string{testCursorA}, h.feed.cursors, "the feed continues from the snapshot")
	join := c.next().GetDelta()
	require.Equal(t, "s1", join.GetSubscriptionId())
	require.Empty(t, join.GetChanges())

	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslation, EntityID: "other-locale", Locale: "de", Version: 2},
		{Kind: harmoniafeed.KindTranslationKey, EntityID: "k1", Branch: "main", Version: 2},
	}})
	delta := c.next().GetDelta()
	require.Equal(t, cursor(t, testCursorB), delta.GetCursor())
	require.Len(t, delta.GetChanges(), 1, "the other locale's change is dropped")
	require.Equal(t, "k1", delta.GetChanges()[0].GetUpsert().GetKey().GetId())
}

func TestSubscribeWithCursorSkipsSnapshot(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorB)))
	h.feed.next(t)
	require.Equal(t, []string{testCursorB}, h.feed.cursors)
	require.NotNil(t, c.next().GetDelta())
}

func TestCursorResets(t *testing.T) {
	other, err := encodeCursor("restored", testCursorA)
	require.NoError(t, err)
	tests := []struct {
		name   string
		cursor string
		fail   error
		want   harmoniav1.ResetReason
	}{
		{"malformed", "garbage", nil, harmoniav1.ResetReason_RESET_REASON_INVALID_CURSOR},
		{"other epoch", other, nil, harmoniav1.ResetReason_RESET_REASON_EPOCH_CHANGED},
		{"past retention", cursor(t, testCursorA), harmoniafeed.ErrCursorExpired, harmoniav1.ResetReason_RESET_REASON_CURSOR_EXPIRED},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			h := newHarness(t, nil)
			h.feed.fail = test.fail
			c := h.connect(t, testToken)
			c.write(subscribe(2, "s1", test.cursor))
			reset := c.next().GetReset_()
			require.Equal(t, "s1", reset.GetSubscriptionId())
			require.Equal(t, test.want, reset.GetReason())
			// The subscription is over, so its id can be used again.
			h.feed.fail = nil
			c.write(subscribe(3, "s1", ""))
			require.NotNil(t, c.next().GetSnapshot())
		})
	}
}

func TestResetMarkerEndsSubscription(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	c.next() // join delta
	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindReset, Branch: "other-branch"},
	}})
	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindReset, Branch: "main"},
	}})
	require.Equal(t, harmoniav1.ResetReason_RESET_REASON_BULK_CHANGE, c.next().GetReset_().GetReason(),
		"a reset of another branch is skipped; this branch's resets the scope")
	// The client subscribes again as soon as it reads the reset, with the same id and scope.
	c.write(subscribe(3, "s1", ""))
	require.NotNil(t, c.next().GetSnapshot())
}

func TestSubscribeDenied(t *testing.T) {
	h := newHarness(t, nil)
	h.authorizer.set(ErrPermissionDenied)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", ""))
	failure := c.next()
	require.Equal(t, uint64(2), failure.GetRequestId())
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_PERMISSION_DENIED, failure.GetError().GetCode())
	require.Equal(t, "s1", failure.GetError().GetSubscriptionId())
}

func TestLosingAccessEndsSubscription(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.RecheckInterval = 50 * time.Millisecond })
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	c.next() // join delta

	h.authorizer.set(ErrPermissionDenied)
	failure := c.next().GetError()
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_PERMISSION_DENIED, failure.GetCode())
	require.Equal(t, "s1", failure.GetSubscriptionId())

	require.Eventually(t, func() bool { return sub.Err() != nil }, 2*time.Second, 10*time.Millisecond,
		"the feed subscription is closed")
	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{{Kind: harmoniafeed.KindTranslationKey, EntityID: "k1", Branch: "main"}}})
	c.write(&harmoniav1.ClientMessage{RequestId: 5, Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{}}})
	require.NotNil(t, c.next().GetPong(), "no data arrives after the denial; the connection stays open")
}

func TestUnavailableRecheckKeepsSubscription(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.RecheckInterval = 20 * time.Millisecond })
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	c.next() // join delta
	h.authorizer.set(errors.New("database down"))
	time.Sleep(100 * time.Millisecond)
	h.authorizer.set(nil)
	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{{Kind: harmoniafeed.KindTranslationKey, EntityID: "k1", Branch: "main", Version: 3}}})
	require.Len(t, c.next().GetDelta().GetChanges(), 1)
}

func TestUnsubscribe(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	c.next()
	c.write(&harmoniav1.ClientMessage{RequestId: 3, Body: &harmoniav1.ClientMessage_Unsubscribe{Unsubscribe: &harmoniav1.Unsubscribe{SubscriptionId: "s1"}}})
	require.Eventually(t, func() bool { return sub.Err() != nil }, 2*time.Second, 10*time.Millisecond)
	require.Eventually(t, func() bool { return h.gateway.Stats().Subscriptions == 0 }, 2*time.Second, 10*time.Millisecond)
}

func TestSubscribeValidation(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.MaxSubscriptionsPerConnection = 1 })
	c := h.connect(t, testToken)
	c.write(&harmoniav1.ClientMessage{RequestId: 2, Body: &harmoniav1.ClientMessage_Subscribe{Subscribe: &harmoniav1.Subscribe{
		SubscriptionId: "s1",
		Scope:          &harmoniav1.Scope{OrganizationId: "org-1"},
	}}})
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, c.next().GetError().GetCode())

	c.write(subscribe(3, "s1", cursor(t, testCursorA)))
	h.feed.next(t)
	c.next()
	c.write(subscribe(4, "s1", cursor(t, testCursorA)))
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, c.next().GetError().GetCode(), "id in use")
	c.write(subscribe(5, "s2", cursor(t, testCursorA)))
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, c.next().GetError().GetCode(), "same scope twice")
}

func TestSubscriptionLimits(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.MaxSubscriptionsPerOrganization = 1 })
	first := h.connect(t, testToken)
	first.write(subscribe(2, "s1", cursor(t, testCursorA)))
	h.feed.next(t)
	first.next()

	second := h.connect(t, testToken)
	second.write(subscribe(2, "s1", cursor(t, testCursorA)))
	failure := second.next().GetError()
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, failure.GetCode())
	require.True(t, failure.GetRetryable())
}

func TestConnectionLimits(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.MaxConnectionsPerUser = 1 })
	h.connect(t, testToken)
	c := h.dial(t)
	c.write(hello(testToken))
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, c.next().GetError().GetCode())
	require.Equal(t, websocket.StatusTryAgainLater, c.closed())

	full := newHarness(t, func(cfg *Config) { cfg.MaxConnections = 1 })
	full.connect(t, testToken)
	url := "ws" + strings.TrimPrefix(full.server.URL, "http") + "/v1/harmonia/connect"
	_, response, err := websocket.Dial(t.Context(), url, nil)
	require.Error(t, err)
	require.Equal(t, http.StatusServiceUnavailable, response.StatusCode)
}

func TestTokenExpiryClosesConnection(t *testing.T) {
	h := newHarness(t, nil)
	c := h.dial(t)
	c.write(hello(shortToken))
	require.NotNil(t, c.next().GetWelcome())
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, c.next().GetError().GetCode())
	require.Equal(t, websocket.StatusPolicyViolation, c.closed())
}

func TestReauthenticateExtendsConnection(t *testing.T) {
	h := newHarness(t, nil)
	c := h.dial(t)
	c.write(hello(shortToken))
	require.NotNil(t, c.next().GetWelcome())
	c.write(&harmoniav1.ClientMessage{RequestId: 2, Body: &harmoniav1.ClientMessage_Authenticate{Authenticate: &harmoniav1.Authenticate{SessionToken: testToken}}})
	authenticated := c.next()
	require.Equal(t, uint64(2), authenticated.GetRequestId())
	require.True(t, authenticated.GetAuthenticated().GetExpiresAt().AsTime().After(time.Now().Add(time.Minute)))
	time.Sleep(500 * time.Millisecond)
	c.write(&harmoniav1.ClientMessage{RequestId: 3, Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{}}})
	require.NotNil(t, c.next().GetPong(), "the first token's expiry no longer closes the connection")
}

func TestReauthenticateAsAnotherUserCloses(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(&harmoniav1.ClientMessage{RequestId: 2, Body: &harmoniav1.ClientMessage_Authenticate{Authenticate: &harmoniav1.Authenticate{SessionToken: otherToken}}})
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, c.next().GetError().GetCode())
	require.Equal(t, websocket.StatusPolicyViolation, c.closed())
}

func TestIdleConnectionCloses(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.IdleTimeout = 100 * time.Millisecond })
	c := h.connect(t, testToken)
	_, err := c.read()
	require.Error(t, err)
	require.Eventually(t, func() bool { return h.gateway.Stats().Connections == 0 }, 2*time.Second, 10*time.Millisecond)
}

func TestSlowSubscriberDisconnects(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	c.next()
	sub.end(harmoniafeed.ErrSlowSubscriber)
	require.Equal(t, websocket.StatusTryAgainLater, c.closed(), "the client resumes from its cursor")
}

func TestPushWithoutMutator(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	c.write(&harmoniav1.ClientMessage{RequestId: 4, Body: &harmoniav1.ClientMessage_Push{Push: &harmoniav1.Push{}}})
	reply := c.next()
	require.Equal(t, uint64(4), reply.GetRequestId())
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, reply.GetError().GetCode())
	require.True(t, reply.GetError().GetRetryable(), "the client keeps its queue")
}

func TestShutdownSaysGoingAway(t *testing.T) {
	h := newHarness(t, nil)
	c := h.connect(t, testToken)
	go h.gateway.Drain(context.Background(), 0)
	require.Equal(t, websocket.StatusGoingAway, c.closed())
}

func pull(t *testing.T, h *harness, request *harmoniav1.PullRequest) (int, *harmoniav1.PullResponse) {
	t.Helper()
	data, err := harmonia.Marshal(harmonia.FormatBinary, request)
	require.NoError(t, err)
	response, err := http.Post(h.server.URL+"/v1/harmonia/pull", contentTypeProtobuf, bytes.NewReader(data))
	require.NoError(t, err)
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	require.NoError(t, err)
	var out harmoniav1.PullResponse
	require.NoError(t, harmonia.Unmarshal(harmonia.FormatBinary, body, &out))
	return response.StatusCode, &out
}

func pullRequest(token, cursor string, wait uint32) *harmoniav1.PullRequest {
	return &harmoniav1.PullRequest{
		Hello:       hello(token).GetHello(),
		Subscribe:   &harmoniav1.Subscribe{SubscriptionId: "s1", Scope: testScope, Cursor: cursor},
		WaitSeconds: wait,
	}
}

func TestPullSnapshot(t *testing.T) {
	h := newHarness(t, nil)
	status, response := pull(t, h, pullRequest(testToken, "", 0))
	require.Equal(t, http.StatusOK, status)
	require.Len(t, response.GetMessages(), 2)
	last := response.GetMessages()[1].GetSnapshot()
	require.True(t, last.GetComplete())
	require.Equal(t, cursor(t, testCursorA), last.GetCursor())
}

// manyKeysStore has a file of 500 strings.
type manyKeysStore struct{ fakeStore }

func (manyKeysStore) Snapshot(_ context.Context, _ *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	page := make([]*harmoniav1.Record, 500)
	for i := range page {
		page[i] = keyRecord(fmt.Sprintf("screen.%d.title", i), 1)
	}
	return testCursorA, emit(page)
}

func TestPullIsCompressed(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.Store = manyKeysStore{} })
	data, err := harmonia.Marshal(harmonia.FormatBinary, pullRequest(testToken, "", 0))
	require.NoError(t, err)
	size := func(acceptEncoding, contentEncoding string) int {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, h.server.URL+"/v1/harmonia/pull", bytes.NewReader(data))
		require.NoError(t, err)
		request.Header.Set("Content-Type", contentTypeProtobuf)
		// Setting the header also stops Go's client from decompressing the body.
		request.Header.Set("Accept-Encoding", acceptEncoding)
		response, err := http.DefaultClient.Do(request)
		require.NoError(t, err)
		defer func() { _ = response.Body.Close() }()
		require.Equal(t, contentEncoding, response.Header.Get("Content-Encoding"))
		body, err := io.ReadAll(response.Body)
		require.NoError(t, err)
		return len(body)
	}
	require.Less(t, size("gzip", "gzip"), size("identity", "")/2)

	_, response := pull(t, h, pullRequest(testToken, "", 0))
	require.Len(t, response.GetMessages()[0].GetSnapshot().GetRecords(), 500)
}

func TestPullDeltasWaitsForChange(t *testing.T) {
	h := newHarness(t, nil)
	go func() {
		sub := h.feed.next(t)
		time.Sleep(50 * time.Millisecond)
		sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{{Kind: harmoniafeed.KindTranslationKey, EntityID: "k2", Branch: "main", Version: 4}}})
	}()
	status, response := pull(t, h, pullRequest(testToken, cursor(t, testCursorA), 5))
	require.Equal(t, http.StatusOK, status)
	require.Len(t, response.GetMessages(), 1)
	delta := response.GetMessages()[0].GetDelta()
	require.Equal(t, cursor(t, testCursorB), delta.GetCursor())
	require.Len(t, delta.GetChanges(), 1)
}

func TestPullDeltasTimesOutWithCursor(t *testing.T) {
	h := newHarness(t, nil)
	started := time.Now()
	_, response := pull(t, h, pullRequest(testToken, cursor(t, testCursorA), 1))
	require.GreaterOrEqual(t, time.Since(started), time.Second)
	delta := response.GetMessages()[0].GetDelta()
	require.Empty(t, delta.GetChanges())
	require.Equal(t, cursor(t, testCursorA), delta.GetCursor())
}

func TestPullRejections(t *testing.T) {
	h := newHarness(t, nil)
	status, response := pull(t, h, pullRequest("nope", "", 0))
	require.Equal(t, http.StatusUnauthorized, status)
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, response.GetMessages()[0].GetError().GetCode())

	h.authorizer.set(ErrPermissionDenied)
	status, response = pull(t, h, pullRequest(testToken, "", 0))
	require.Equal(t, http.StatusForbidden, status)
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_PERMISSION_DENIED, response.GetMessages()[0].GetError().GetCode())

	h.authorizer.set(nil)
	_, response = pull(t, h, pullRequest(testToken, "garbage", 0))
	require.Equal(t, harmoniav1.ResetReason_RESET_REASON_INVALID_CURSOR, response.GetMessages()[0].GetReset_().GetReason())

	plain, err := http.Post(h.server.URL+"/v1/harmonia/pull", "text/plain", strings.NewReader("x"))
	require.NoError(t, err)
	_ = plain.Body.Close()
	require.Equal(t, http.StatusUnsupportedMediaType, plain.StatusCode)
}

func TestPushOverHTTP(t *testing.T) {
	h := newHarness(t, nil)
	data, err := harmonia.Marshal(harmonia.FormatBinary, &harmoniav1.PushRequest{Hello: hello(testToken).GetHello(), Push: &harmoniav1.Push{}})
	require.NoError(t, err)
	response, err := http.Post(h.server.URL+"/v1/harmonia/push", contentTypeProtobuf, bytes.NewReader(data))
	require.NoError(t, err)
	defer func() { _ = response.Body.Close() }()
	require.Equal(t, http.StatusServiceUnavailable, response.StatusCode)
	body, err := io.ReadAll(response.Body)
	require.NoError(t, err)
	var out harmoniav1.PushResponse
	require.NoError(t, harmonia.Unmarshal(harmonia.FormatBinary, body, &out))
	require.True(t, out.GetMessage().GetError().GetRetryable())
}

func TestSplitBatch(t *testing.T) {
	changes := []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslation, Locale: "fr"},
		{Kind: harmoniafeed.KindTranslation, Locale: "de"},
		{Kind: harmoniafeed.KindTranslationKey, Branch: "main"},
		{Kind: harmoniafeed.KindTranslationKey, Branch: "feature"},
		{Kind: harmoniafeed.KindSegmentLock, Locale: "fr"},
		{Kind: harmoniafeed.KindTranslationComment, Locale: "fr", Deleted: true},
	}
	sources, err := scopeSources(Config{})
	require.NoError(t, err)
	file := sources[kindFile]
	kept, reset := splitBatch(file, testScope, changes)
	require.False(t, reset)
	require.Len(t, kept, 4)

	for _, test := range []struct {
		name   string
		marker harmoniafeed.Change
		reset  bool
	}{
		{"a project or organization", harmoniafeed.Change{}, true},
		{"the editor's rows", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor}, true},
		{"this branch", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, Branch: "main"}, true},
		{"another branch", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, Branch: "feature"}, false},
		{"other rows", harmoniafeed.Change{ResetFamily: "queries"}, false},
		{"a deleted project", harmoniafeed.Change{ResetFamily: "queries", Deleted: true}, true},
		{"this file", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{"file-2", "FILE-1"}}, true},
		{"other files", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{"file-2"}}, false},
		{"no file", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{}}, false},
		{"this language", harmoniafeed.Change{ResetFamily: harmoniafeed.FamilyEditor, ResetLocales: []string{"de", "fr"}}, true},
		{"another language of this file", harmoniafeed.Change{
			ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{"file-1"}, ResetLocales: []string{"de"},
		}, false},
	} {
		test.marker.Kind = harmoniafeed.KindReset
		_, reset = splitBatch(file, testScope, []harmoniafeed.Change{test.marker})
		require.Equal(t, test.reset, reset, test.name)
	}
}

// slowStore's first snapshot outlives its context by a while, like a database call that is slow
// to notice a cancel.
type slowStore struct {
	fakeStore
	calls   *int
	callsMu *sync.Mutex
}

func (s slowStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	s.callsMu.Lock()
	*s.calls++
	first := *s.calls == 1
	s.callsMu.Unlock()
	if first {
		<-ctx.Done()
		time.Sleep(200 * time.Millisecond)
		return "", ctx.Err()
	}
	return s.fakeStore.Snapshot(ctx, scope, pageSize, emit)
}

func TestSubscribeRightAfterUnsubscribe(t *testing.T) {
	store := slowStore{calls: new(int), callsMu: &sync.Mutex{}}
	h := newHarness(t, func(cfg *Config) {
		cfg.Store = store
	})
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", ""))
	require.Eventually(t, func() bool {
		store.callsMu.Lock()
		defer store.callsMu.Unlock()
		return *store.calls == 1
	}, 2*time.Second, time.Millisecond, "the first snapshot is being read")
	c.write(&harmoniav1.ClientMessage{RequestId: 3, Body: &harmoniav1.ClientMessage_Unsubscribe{Unsubscribe: &harmoniav1.Unsubscribe{SubscriptionId: "s1"}}})
	c.write(subscribe(4, "s1", ""))

	message := c.next()
	require.Nil(t, message.GetError(), "the same id and scope are free once the old subscription ends")
	require.Equal(t, uint64(4), message.GetRequestId())
	require.Equal(t, "s1", message.GetSnapshot().GetSubscriptionId())
}

// fakePresence keeps peers in memory, announces Put and Leave like the Valkey publish, and
// counts calls.
type fakePresence struct {
	mu      sync.Mutex
	peers   map[string]map[string]harmoniafeed.Peer
	puts    int
	lists   int
	changed func(scope string)
}

func newFakePresence() *fakePresence {
	return &fakePresence{peers: map[string]map[string]harmoniafeed.Peer{}}
}

func (p *fakePresence) Put(_ context.Context, scope string, peer harmoniafeed.Peer) (harmoniafeed.Peer, error) {
	peer, _ = p.Touch(context.Background(), scope, peer)
	p.mu.Lock()
	p.puts++
	changed := p.changed
	p.mu.Unlock()
	if changed != nil {
		changed(scope)
	}
	return peer, nil
}

func (p *fakePresence) Touch(_ context.Context, scope string, peer harmoniafeed.Peer) (harmoniafeed.Peer, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.peers[scope] == nil {
		p.peers[scope] = map[string]harmoniafeed.Peer{}
	}
	peer.ExpiresAt = time.Now().Add(time.Minute)
	p.peers[scope][peer.ConnectionID] = peer
	return peer, nil
}

func (p *fakePresence) Leave(_ context.Context, scope, connectionID string) error {
	p.mu.Lock()
	delete(p.peers[scope], connectionID)
	changed := p.changed
	p.mu.Unlock()
	if changed != nil {
		changed(scope)
	}
	return nil
}

func (p *fakePresence) List(_ context.Context, scope string) ([]harmoniafeed.Peer, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.lists++
	var peers []harmoniafeed.Peer
	for _, peer := range p.peers[scope] {
		peers = append(peers, peer)
	}
	return peers, nil
}

func (p *fakePresence) Watch(ctx context.Context, changed func(scope string)) {
	p.mu.Lock()
	p.changed = changed
	p.mu.Unlock()
	<-ctx.Done()
}

func (p *fakePresence) counts() (puts, lists int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.puts, p.lists
}

func (p *fakePresence) only(scope string) harmoniafeed.Peer {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, peer := range p.peers[scope] {
		return peer
	}
	return harmoniafeed.Peer{}
}

// slowLeave holds every Leave until release closes, so a subscription stays between its end and
// its last frame.
type slowLeave struct {
	*fakePresence
	leaving chan struct{}
	release chan struct{}
}

func (p slowLeave) Leave(ctx context.Context, scope, connectionID string) error {
	select {
	case p.leaving <- struct{}{}:
	default:
	}
	<-p.release
	return p.fakePresence.Leave(ctx, scope, connectionID)
}

// slowLeaveClient has the subscription s1 to testScope, on a connection that may have only one.
func slowLeaveClient(t *testing.T) (*client, *fakeFeedSub, slowLeave) {
	t.Helper()
	presence := slowLeave{newFakePresence(), make(chan struct{}, 1), make(chan struct{})}
	h := newHarness(t, func(cfg *Config) {
		cfg.Presence = presence
		cfg.People = fakePeople{Person{Name: "Ada Lovelace"}}
		cfg.MaxSubscriptionsPerConnection = 1
	})
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	sub := h.feed.next(t)
	require.Eventually(t, func() bool { return presence.only(scopeKey(testScope)).ConnectionID != "" }, 2*time.Second, 5*time.Millisecond)
	return c, sub, presence
}

// nextOf returns the next message that is neither a presence frame nor a delta.
func nextOf(c *client) *harmoniav1.ServerMessage {
	for {
		if message := c.next(); message.GetPresence() == nil && message.GetDelta() == nil {
			return message
		}
	}
}

func TestResetComesBeforeTheNextSubscriptionWithItsID(t *testing.T) {
	c, sub, presence := slowLeaveClient(t)
	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{{Kind: harmoniafeed.KindReset, Branch: "main"}}})
	<-presence.leaving
	c.write(&harmoniav1.ClientMessage{RequestId: 3, Body: &harmoniav1.ClientMessage_Unsubscribe{Unsubscribe: &harmoniav1.Unsubscribe{SubscriptionId: "s1"}}})
	c.write(subscribe(4, "s1", ""))
	time.AfterFunc(100*time.Millisecond, func() { close(presence.release) })

	require.NotNil(t, nextOf(c).GetReset_(), "a reset after the new snapshot would make the client drop it")
	require.Equal(t, uint64(4), nextOf(c).GetRequestId())
}

func TestEndingSubscriptionDoesNotUseUpTheConnectionLimit(t *testing.T) {
	c, _, presence := slowLeaveClient(t)
	c.write(&harmoniav1.ClientMessage{RequestId: 3, Body: &harmoniav1.ClientMessage_Unsubscribe{Unsubscribe: &harmoniav1.Unsubscribe{SubscriptionId: "s1"}}})
	<-presence.leaving
	other := subscribe(4, "s2", "")
	other.GetSubscribe().Scope = &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-2", Branch: "main", FileId: "file-1", Locale: "fr"}
	c.write(other)
	time.AfterFunc(100*time.Millisecond, func() { close(presence.release) })

	message := nextOf(c)
	require.Nil(t, message.GetError())
	require.Equal(t, "s2", message.GetSnapshot().GetSubscriptionId())
}

func presenceUpdate(keyID string, editing bool) *harmoniav1.ClientMessage {
	return &harmoniav1.ClientMessage{Body: &harmoniav1.ClientMessage_PresenceUpdate{PresenceUpdate: &harmoniav1.PresenceUpdate{
		SubscriptionId: "s1",
		KeyId:          keyID,
		Editing:        editing,
	}}}
}

// fakePeople gives everyone the same name and vendor team.
type fakePeople struct{ person Person }

func (p fakePeople) Person(context.Context, string, string) (Person, error) { return p.person, nil }

// presenceHarness opens one connection subscribed to testScope and waits until it is listed.
func presenceHarness(t *testing.T) (*harness, *fakePresence, *client) {
	t.Helper()
	return presenceHarnessFor(t, fakePeople{Person{Name: "Ada Lovelace"}}, 0)
}

func presenceHarnessFor(t *testing.T, people People, quiet time.Duration) (*harness, *fakePresence, *client) {
	t.Helper()
	presence := newFakePresence()
	h := newHarness(t, func(cfg *Config) {
		cfg.Presence = presence
		cfg.People = people
		cfg.PresenceQuiet = quiet
	})
	require.Eventually(t, func() bool {
		presence.mu.Lock()
		defer presence.mu.Unlock()
		return presence.changed != nil
	}, 2*time.Second, 5*time.Millisecond)
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	h.feed.next(t)
	require.Eventually(t, func() bool { return presence.only(scopeKey(testScope)).ConnectionID != "" }, 2*time.Second, 5*time.Millisecond)
	return h, presence, c
}

func TestPresenceUpdateSkipsUnchangedFocus(t *testing.T) {
	_, presence, c := presenceHarness(t)
	scope := scopeKey(testScope)
	c.write(presenceUpdate("k1", true))
	require.Eventually(t, func() bool { return presence.only(scope).KeyID == "k1" }, 2*time.Second, 5*time.Millisecond)
	before, _ := presence.counts()

	for range 20 {
		c.write(presenceUpdate("k1", true))
	}
	// A Ping answered means every update before it was handled.
	c.write(&harmoniav1.ClientMessage{RequestId: 9, Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{}}})
	for c.next().GetPong() == nil {
	}
	after, _ := presence.counts()
	require.Equal(t, before, after)
}

func TestPresenceUpdatesAreThrottled(t *testing.T) {
	_, presence, c := presenceHarness(t)
	scope := scopeKey(testScope)
	before, _ := presence.counts()

	const updates = 100
	for i := range updates {
		c.write(presenceUpdate("k"+string(rune('a'+i%2)), false))
	}
	c.write(presenceUpdate("final", true))
	c.write(&harmoniav1.ClientMessage{RequestId: 9, Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{}}})
	for c.next().GetPong() == nil {
	}
	puts, _ := presence.counts()
	require.LessOrEqual(t, puts-before, presenceUpdateBurst+2, "a burst writes at most the limiter's burst")

	require.Eventually(t, func() bool {
		peer := presence.only(scope)
		return peer.KeyID == "final" && peer.Editing
	}, 2*time.Second, 10*time.Millisecond, "the latest focus is written once the limiter allows")
}

func TestPresenceChangesAreMergedPerScope(t *testing.T) {
	h, presence, _ := presenceHarness(t)
	scope := scopeKey(testScope)
	require.Eventually(t, func() bool {
		h.gateway.mu.Lock()
		defer h.gateway.mu.Unlock()
		return len(h.gateway.presenceRefreshes) == 0
	}, 2*time.Second, 5*time.Millisecond)
	_, before := presence.counts()

	for range 200 {
		h.gateway.presenceChanged(scope)
	}
	require.Eventually(t, func() bool {
		h.gateway.mu.Lock()
		defer h.gateway.mu.Unlock()
		return len(h.gateway.presenceRefreshes) == 0
	}, 2*time.Second, 5*time.Millisecond)
	_, after := presence.counts()
	require.Equal(t, 1, after-before, "a burst of changes reads the scope once")
}

// peersUntil reads frames until a Presence whose peers match, and returns them.
func (c *client) peersUntil(match func(peers []*harmoniav1.Peer) bool) []*harmoniav1.Peer {
	c.t.Helper()
	for {
		if frame := c.next().GetPresence(); frame != nil && match(frame.GetPeers()) {
			return frame.GetPeers()
		}
	}
}

func TestPresenceNamesPeople(t *testing.T) {
	_, presence, c := presenceHarness(t)
	_, err := presence.Put(t.Context(), scopeKey(testScope), harmoniafeed.Peer{
		ConnectionID: "other", UserID: "grace", UserName: "Grace Hopper", KeyID: "k2", Editing: true,
	})
	require.NoError(t, err)
	names := map[string]string{}
	for _, peer := range c.peersUntil(func(peers []*harmoniav1.Peer) bool { return len(peers) == 2 }) {
		names[peer.GetUserId()] = peer.GetUserName()
	}
	require.Equal(t, map[string]string{"ada": "Ada Lovelace", "grace": "Grace Hopper"}, names)
}

func TestMaySeePeer(t *testing.T) {
	member := harmoniafeed.Peer{UserID: "member"}
	vendor := harmoniafeed.Peer{UserID: "vendor", VendorTeamID: "team-1"}
	teammate := harmoniafeed.Peer{UserID: "teammate", VendorTeamID: "team-1"}
	otherVendor := harmoniafeed.Peer{UserID: "other", VendorTeamID: "team-2"}
	require.True(t, maySeePeer(member, vendor))
	require.True(t, maySeePeer(member, member))
	require.True(t, maySeePeer(vendor, teammate))
	require.False(t, maySeePeer(vendor, member))
	require.False(t, maySeePeer(vendor, otherVendor))
}

func TestPresenceHidesOthersFromVendors(t *testing.T) {
	_, presence, c := presenceHarnessFor(t, fakePeople{Person{Name: "Ada Lovelace", VendorTeamID: "team-1"}}, 0)
	scope := scopeKey(testScope)
	for id, team := range map[string]string{"member": "", "other-vendor": "team-2", "teammate": "team-1"} {
		_, err := presence.Put(t.Context(), scope, harmoniafeed.Peer{ConnectionID: id, UserID: id, VendorTeamID: team})
		require.NoError(t, err)
	}
	var users []string
	for _, peer := range c.peersUntil(func(peers []*harmoniav1.Peer) bool { return len(peers) > 1 }) {
		users = append(users, peer.GetUserId())
	}
	require.ElementsMatch(t, []string{"ada", "teammate"}, users)
}

// A refresh sends the scope's peers to every subscription in presenceLocal, so a vendor's must have
// its team before it is there.
func TestJoinPresenceSetsTheVendorTeamFirst(t *testing.T) {
	h, _, _ := presenceHarnessFor(t, fakePeople{Person{Name: "Ada Lovelace", VendorTeamID: "team-1"}}, 0)
	ctx, cancel := context.WithCancel(t.Context())
	sub := &subscription{
		c:           &connection{g: h.gateway, id: "vendor"},
		scope:       testScope,
		presenceKey: "another file",
		ctx:         ctx,
		cancel:      cancel,
	}
	isListed := func() bool {
		h.gateway.mu.Lock()
		defer h.gateway.mu.Unlock()
		return len(h.gateway.presenceLocal[sub.presenceKey]) > 0
	}
	// Holds the subscription where it is about to get its team.
	sub.mu.Lock()
	joined := make(chan struct{})
	go func() {
		defer close(joined)
		sub.joinPresence()
	}()
	require.Never(t, isListed, 100*time.Millisecond, 5*time.Millisecond, "listed before its vendor team was known")
	cancel() // so that it sends nothing on a connection that is not open
	sub.mu.Unlock()
	<-joined
	require.True(t, isListed())
	require.Equal(t, "team-1", sub.peer.VendorTeamID)
}

func TestQuietClientLeavesPresence(t *testing.T) {
	_, presence, c := presenceHarnessFor(t, fakePeople{}, 80*time.Millisecond)
	scope := scopeKey(testScope)
	time.Sleep(200 * time.Millisecond)
	require.NotEmpty(t, presence.only(scope).ConnectionID, "a client that never reports its focus stays listed")

	c.write(presenceUpdate("k1", true))
	require.Eventually(t, func() bool { return presence.only(scope).KeyID == "k1" }, 2*time.Second, 5*time.Millisecond)
	require.Eventually(t, func() bool { return presence.only(scope).ConnectionID == "" }, 2*time.Second, 5*time.Millisecond,
		"it stopped repeating its focus")

	c.write(presenceUpdate("k1", true))
	require.Eventually(t, func() bool { return presence.only(scope).KeyID == "k1" }, 2*time.Second, 5*time.Millisecond,
		"it is listed again, though its focus did not change")
}

// blockingStore holds every snapshot until release is closed.
type blockingStore struct {
	fakeStore
	started chan struct{}
	release chan struct{}
}

func (s blockingStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	s.started <- struct{}{}
	<-s.release
	return s.fakeStore.Snapshot(ctx, scope, pageSize, emit)
}

func TestSnapshotsWaitForAPlace(t *testing.T) {
	store := blockingStore{started: make(chan struct{}, 3), release: make(chan struct{})}
	h := newHarness(t, func(cfg *Config) {
		cfg.Store = store
		cfg.MaxSnapshots = 2
	})
	clients := make([]*client, 3)
	for i := range clients {
		clients[i] = h.connect(t, testToken)
		message := subscribe(2, "s1", "")
		scope := proto.CloneOf(testScope) // people in one file share a snapshot
		scope.FileId = fmt.Sprintf("40000000-0000-4000-8000-%012d", i)
		message.GetSubscribe().Scope = scope
		clients[i].write(message)
	}
	<-store.started
	<-store.started
	select {
	case <-store.started:
		t.Fatal("a third snapshot started while two were running")
	case <-time.After(100 * time.Millisecond):
	}
	close(store.release)
	for _, c := range clients {
		require.NotNil(t, c.next().GetSnapshot(), "the snapshot that waited is sent too")
	}
}

func TestPresencePaceSlowsWithTheCrowd(t *testing.T) {
	require.Equal(t, presenceDebounce, presencePace(1))
	require.Equal(t, presenceDebounce, presencePace(presenceCrowd))
	require.Equal(t, 800*time.Millisecond, presencePace(200))
	require.Equal(t, presenceMaxWait, presencePace(5000))
}
