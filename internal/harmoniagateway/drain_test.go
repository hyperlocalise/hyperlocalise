package harmoniagateway

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

const secretText = "the customer's text"

// heldMutator applies a push once release is closed.
type heldMutator struct {
	started chan struct{}
	release chan struct{}
	pushes  sync.Map
}

func newHeldMutator() *heldMutator {
	return &heldMutator{started: make(chan struct{}, 8), release: make(chan struct{})}
}

func (m *heldMutator) Push(ctx context.Context, _ Identity, _ *harmoniav1.ClientInfo, push *harmoniav1.Push) (*harmoniav1.PushResult, error) {
	m.started <- struct{}{}
	select {
	case <-m.release:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	result := &harmoniav1.PushResult{}
	for _, mutation := range push.GetMutations() {
		m.pushes.Store(mutation.GetMutationId(), true)
		out := &harmoniav1.MutationResult{MutationId: mutation.GetMutationId()}
		if mutation.GetMutationId() == "refused" {
			out.Outcome = &harmoniav1.MutationResult_Rejected{Rejected: &harmoniav1.Rejected{
				Reason: harmoniav1.RejectReason_REJECT_REASON_CONFLICT, Message: secretText,
			}}
		} else {
			out.Outcome = &harmoniav1.MutationResult_Applied{Applied: &harmoniav1.Applied{Version: 1}}
		}
		result.Results = append(result.Results, out)
	}
	return result, nil
}

func pushFrame(requestID uint64, ids ...string) *harmoniav1.ClientMessage {
	push := &harmoniav1.Push{}
	for i, id := range ids {
		push.Mutations = append(push.Mutations, &harmoniav1.Mutation{
			MutationId: id, Counter: uint64(i + 1),
			Intent: &harmoniav1.Mutation_SaveTranslation{SaveTranslation: &harmoniav1.SaveTranslation{KeyId: "k1", Locale: "fr", Text: secretText}},
		})
	}
	return &harmoniav1.ClientMessage{RequestId: requestID, Body: &harmoniav1.ClientMessage_Push{Push: push}}
}

// drainInBackground returns a channel that closes when the drain ends.
func drainInBackground(g *Gateway, timeout, spread time.Duration) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		ctx, cancel := context.WithTimeout(context.Background(), timeout)
		defer cancel()
		g.Drain(ctx, spread)
	}()
	return done
}

func within(t *testing.T, done <-chan struct{}, limit time.Duration, what string) {
	t.Helper()
	select {
	case <-done:
	case <-time.After(limit):
		t.Fatalf("%s took more than %s", what, limit)
	}
}

func TestDrainAnswersTheRunningPush(t *testing.T) {
	mutator := newHeldMutator()
	h := newHarness(t, func(cfg *Config) { cfg.Mutator = mutator })
	c := h.connect(t, testToken)
	c.write(pushFrame(7, "running"))
	<-mutator.started
	c.write(pushFrame(8, "late")) // waits behind the first; the next node applies it
	drained := drainInBackground(h.gateway, 10*time.Second, 0)
	require.Never(t, func() bool {
		select {
		case <-drained:
			return true
		default:
			return false
		}
	}, 200*time.Millisecond, 20*time.Millisecond, "the drain waits for the push")
	close(mutator.release)

	reply := c.next()
	require.Equal(t, uint64(7), reply.GetRequestId())
	require.NotNil(t, reply.GetPushResult().GetResults()[0].GetApplied())
	require.Equal(t, websocket.StatusGoingAway, c.closed())
	within(t, drained, 3*time.Second, "the drain")
}

func TestDrainRefusesNewClients(t *testing.T) {
	h := newHarness(t, nil)
	within(t, drainInBackground(h.gateway, time.Second, 0), time.Second, "an empty drain")
	response, err := http.Get(h.server.URL + "/v1/harmonia/connect")
	require.NoError(t, err)
	defer func() { _ = response.Body.Close() }()
	require.Equal(t, http.StatusServiceUnavailable, response.StatusCode)
	require.Equal(t, "5", response.Header.Get("Retry-After"))
}

func TestDrainCutsWhatIsLeftAtTheDeadline(t *testing.T) {
	mutator := newHeldMutator() // never released
	h := newHarness(t, func(cfg *Config) { cfg.Mutator = mutator })
	c := h.connect(t, testToken)
	c.write(pushFrame(7, "stuck"))
	<-mutator.started
	within(t, drainInBackground(h.gateway, 300*time.Millisecond, 0), 2*time.Second, "the drain")
	_, err := c.read()
	require.Error(t, err)
	require.Eventually(t, func() bool { return h.gateway.Stats().Connections == 0 }, 2*time.Second, 10*time.Millisecond)
}

func TestDrainSpreadsTheCloses(t *testing.T) {
	h := newHarness(t, func(cfg *Config) { cfg.MaxConnectionsPerUser = 100 })
	const connections = 2*drainMinimumBatch + 5
	for range connections {
		h.connect(t, testToken)
	}
	started := time.Now()
	// The clients do not read, so nothing completes a close; only the pace of the batches counts.
	drainInBackground(h.gateway, 2*time.Second, time.Second)
	closing := func() int {
		h.gateway.mu.Lock()
		defer h.gateway.mu.Unlock()
		n := 0
		for c := range h.gateway.connections {
			if c.closeCause() != "" {
				n++
			}
		}
		return n + connections - len(h.gateway.connections)
	}
	require.Eventually(t, func() bool { return closing() >= drainMinimumBatch }, time.Second, 5*time.Millisecond)
	require.Less(t, closing(), connections, "not all at once")
	require.Eventually(t, func() bool { return closing() == connections }, 2*time.Second, 5*time.Millisecond)
	require.GreaterOrEqual(t, time.Since(started), 2*drainTick)
}

func TestDrainAnswersAWaitingPull(t *testing.T) {
	h := newHarness(t, nil)
	go func() {
		h.feed.next(t)
		time.Sleep(50 * time.Millisecond) // the pull has its first batch and waits for a change
		h.gateway.Drain(context.Background(), 0)
	}()
	started := time.Now()
	status, response := pull(t, h, pullRequest(testToken, cursor(t, testCursorA), 20))
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, cursor(t, testCursorA), response.GetMessages()[0].GetDelta().GetCursor())
	require.Less(t, time.Since(started), 3*time.Second)
}

// A connection can be told to close while its upgrade is still running and it has no socket.
func TestCloseDuringTheUpgrade(t *testing.T) {
	h := newHarness(t, nil)
	accepted := make(chan *websocket.Conn, 1)
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		ws, err := websocket.Accept(w, r, nil)
		if err == nil {
			accepted <- ws
			<-r.Context().Done()
		}
	})
	h.server.Config.Handler = mux
	client := h.dial(t)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	c := &connection{g: h.gateway, ctx: ctx, cancel: cancel, done: make(chan struct{})}
	c.closeWith(closeRequest{closeGoingAway, "server restarting", causeDraining})
	attached := make(chan bool, 1)
	go func() { attached <- c.attach(<-accepted) }()
	require.Equal(t, websocket.StatusGoingAway, client.closed())
	require.False(t, <-attached)
}

// logCapture collects JSON log lines.
type logCapture struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logCapture) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *logCapture) text() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

func (l *logCapture) logger() *slog.Logger {
	return slog.New(servicelog.NewHandler(slog.NewJSONHandler(l, nil), servicelog.Resource{Name: "harmonia"}))
}

func (l *logCapture) event(t *testing.T, name string) map[string]any {
	t.Helper()
	var found map[string]any
	require.Eventually(t, func() bool {
		for line := range strings.Lines(l.text()) {
			var fields map[string]any
			if json.Unmarshal([]byte(line), &fields) == nil && fields["msg"] == name {
				found = fields
				return true
			}
		}
		return false
	}, 3*time.Second, 10*time.Millisecond, "no %s line", name)
	return found
}

type countedMetrics struct {
	mu     sync.Mutex
	counts map[string]int64
	values map[string]int
}

func newCountedMetrics() *countedMetrics {
	return &countedMetrics{counts: map[string]int64{}, values: map[string]int{}}
}

func (m *countedMetrics) Count(name string, value int64, tags ...string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.counts[name+"|"+strings.Join(tags, ",")] += value
}

func (m *countedMetrics) Histogram(name string, _ float64, _ ...string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.values[name]++
}

func TestAConnectionCanBeFollowedInTheLogs(t *testing.T) {
	logs, metrics, mutator := &logCapture{}, newCountedMetrics(), newHeldMutator()
	close(mutator.release)
	h := newHarness(t, func(cfg *Config) {
		cfg.Logger, cfg.Metrics, cfg.Mutator = logs.logger(), metrics, mutator
	})
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", ""))
	feed := h.feed.next(t)
	logs.event(t, "harmonia_subscription_opened")
	feed.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslationKey, EntityID: "k2", Branch: "main", Version: 4},
	}})
	c.write(pushFrame(3, "ok", "refused"))
	for pushed, changed := false, false; !pushed || !changed; {
		message := c.next()
		pushed = pushed || message.GetPushResult() != nil
		changed = changed || len(message.GetDelta().GetChanges()) > 0
	}
	require.NoError(t, c.ws.Close(websocket.StatusNormalClosure, ""))

	opened := logs.event(t, "harmonia_connection_opened")
	require.Equal(t, "ada", opened["user_id"])
	require.Equal(t, "tab-1", opened["client_id"])
	require.Equal(t, "web", opened["client_kind"])

	subscribed := logs.event(t, "harmonia_subscription_opened")
	require.Equal(t, opened["connection_id"], subscribed["connection_id"])
	for field, want := range map[string]any{
		"organization_id": "org-1", "project_id": "project-1", "file_id": "file-1", "locale": "fr",
		"subscription_id": "s1", "mode": "snapshot", "rows": float64(3),
	} {
		require.Equal(t, want, subscribed[field], field)
	}

	ended := logs.event(t, "harmonia_subscription_closed")
	require.Equal(t, causeConnectionClosed, ended["reason"])
	require.Equal(t, float64(1), ended["changes_delivered"])

	closed := logs.event(t, "harmonia_connection_closed")
	require.Equal(t, causeClientClosed, closed["reason"])
	require.Equal(t, float64(1000), closed["close_code"])
	require.Equal(t, float64(1), closed["mutations_applied"])
	require.Equal(t, float64(1), closed["mutations_rejected"])
	require.Equal(t, float64(1), closed["subscriptions"])
	require.NotContains(t, closed, "project_id", "a connection is not in one project")

	require.NotContains(t, logs.text(), secretText)
	require.NotContains(t, logs.text(), testToken)
	metrics.mu.Lock()
	defer metrics.mu.Unlock()
	require.Equal(t, int64(1), metrics.counts["harmonia.connections.closed|reason:client_closed"])
	require.Equal(t, int64(1), metrics.counts["harmonia.mutations.rejected|reason:conflict"])
	require.Equal(t, 1, metrics.values["harmonia.subscribe.latency"])
	require.Equal(t, 1, metrics.values["harmonia.snapshot.rows"])
}

// TestAFailedWriteLetsTheReadLoopNameTheClose plays the read loop itself, so the write always fails
// between the client's close frame and the read loop's closeWith.
func TestAFailedWriteLetsTheReadLoopNameTheClose(t *testing.T) {
	accepted := make(chan *websocket.Conn, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ws, err := websocket.Accept(w, r, nil)
		if err == nil {
			accepted <- ws
		}
	}))
	t.Cleanup(server.Close)

	for name, test := range map[string]struct {
		readLoopCloses bool
		want           string
	}{
		"the client closed":          {readLoopCloses: true, want: causeClientClosed},
		"the read loop says nothing": {want: causeConnectionLost},
	} {
		t.Run(name, func(t *testing.T) {
			peer, _, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(server.URL, "http"), nil)
			require.NoError(t, err)
			t.Cleanup(func() { _ = peer.CloseNow() })
			ctx, cancel := context.WithCancel(t.Context())
			t.Cleanup(cancel)
			c := &connection{
				g: &Gateway{cfg: Config{WriteTimeout: DefaultWriteTimeout}}, ws: <-accepted,
				format: harmonia.FormatBinary, out: make(chan frame, 1), ctx: ctx, cancel: cancel,
			}

			go func() { _ = peer.Close(websocket.StatusNormalClosure, "") }()
			_, _, readErr := c.ws.Read(t.Context())
			require.Equal(t, websocket.StatusNormalClosure, websocket.CloseStatus(readErr))

			c.out <- frame{message: errorMessage(0, nil)}
			written := make(chan struct{})
			go func() {
				defer close(written)
				c.writeLoop()
			}()
			if test.readLoopCloses {
				require.Never(t, func() bool { return c.closeCause() != "" }, readEndGrace/5, 5*time.Millisecond)
				c.closeWith(readEndCause(readErr, false))
			}
			within(t, written, 2*readEndGrace, "the writer")
			require.Equal(t, test.want, c.closeCause())
		})
	}
}

func TestRejectionsSayWhyInTheLogs(t *testing.T) {
	logs := &logCapture{}
	h := newHarness(t, func(cfg *Config) { cfg.Logger = logs.logger() })
	c := h.dial(t)
	c.write(hello("nope"))
	c.closed()
	rejected := logs.event(t, "harmonia_connection_rejected")
	require.Equal(t, causeAuthFailed, rejected["reason"])
	require.Equal(t, "unauthenticated", rejected["code"])

	h.authorizer.set(ErrPermissionDenied)
	c = h.connect(t, testToken)
	c.write(subscribe(2, "s1", ""))
	c.next()
	denied := logs.event(t, "harmonia_subscription_rejected")
	require.Equal(t, "permission_denied", denied["code"])
	require.Equal(t, "project-1", denied["project_id"])
	require.NotContains(t, logs.text(), "harmonia_subscription_closed")
}
