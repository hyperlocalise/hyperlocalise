package harmoniagateway

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"runtime/debug"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"golang.org/x/time/rate"
	"google.golang.org/protobuf/types/known/durationpb"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	closeNormal        = websocket.StatusNormalClosure
	closeGoingAway     = websocket.StatusGoingAway
	closePolicy        = websocket.StatusPolicyViolation
	closeUnsupported   = websocket.StatusUnsupportedData
	closeTryAgainLater = websocket.StatusTryAgainLater
	closeInternal      = websocket.StatusInternalError

	// authTimeout bounds one token verification or access check.
	authTimeout = 10 * time.Second

	// readEndGrace is how long a failed write waits for the read loop to say why the connection
	// ended.
	readEndGrace = time.Second
)

// frame is one item for a connection's writer: a message or a page of a snapshot, then optionally
// a close.
type frame struct {
	message  *harmoniav1.ServerMessage
	snapshot *sharedSnapshot
	close    *closeRequest
}

func (f frame) marshal(format harmonia.Format) ([]byte, error) {
	if f.snapshot != nil {
		return f.snapshot.marshal(format)
	}
	return harmonia.Marshal(format, f.message)
}

// closeRequest says how to close a connection: the status and reason the client gets, and the
// cause for logs and metrics.
type closeRequest struct {
	code   websocket.StatusCode
	reason string
	cause  string
}

// connection is one WebSocket client.
type connection struct {
	g      *Gateway
	ws     *websocket.Conn
	id     string
	format harmonia.Format
	out    chan frame

	ctx    context.Context // ends when the connection closes
	cancel context.CancelFunc
	done   chan struct{}

	closeOnce sync.Once
	// closeQueued is set when a close waits behind a frame in the writer's queue.
	closeQueued atomic.Bool

	mu       sync.Mutex
	identity Identity
	client   *harmoniav1.ClientInfo
	subs     map[string]*subscription
	expiry   *time.Timer
	userHeld bool
	writing  bool         // the writer runs, so a close can wait behind its queue
	opened   time.Time    // when Welcome was sent
	closed   closeRequest // what closed the connection, once closeOnce ran
	closing  bool

	totals connectionTotals

	// pushMu is held while a push is applied and answered. stopPushes, once set, drops later ones.
	pushMu     sync.Mutex
	stopPushes bool

	// Focus updates waiting for the presence limiter; see updatePresence.
	presenceMu      sync.Mutex
	presenceLimiter *rate.Limiter
	presenceDirty   map[*subscription]struct{}
	presenceTimer   *time.Timer
	presenceFlushMu sync.Mutex
	// When the client last reported its focus, in Unix nanoseconds. Zero for a client that never
	// did, which stays listed while it is connected.
	presenceHeard atomic.Int64
}

// ServeWebSocket upgrades a request to a Harmonia connection.
func (g *Gateway) ServeWebSocket(w http.ResponseWriter, r *http.Request) {
	// Not the request's context, which holds the request's trace; see Config.StartSpan. The
	// connection's ids go on its own lines and on the request's access line.
	ctx, _ := servicelog.NewLine(context.Background())
	ctx, cancel := context.WithCancel(ctx)
	id := uuid.NewString()
	servicelog.Identify(ctx, "connection_id", id)
	servicelog.Identify(r.Context(), "connection_id", id)
	c := &connection{
		g:      g,
		id:     id,
		out:    make(chan frame, g.cfg.SendBuffer),
		ctx:    ctx,
		cancel: cancel,
		done:   make(chan struct{}),
		subs:   map[string]*subscription{},

		presenceLimiter: rate.NewLimiter(presenceUpdateRate, presenceUpdateBurst),
		presenceDirty:   map[*subscription]struct{}{},
	}
	defer close(c.done)
	defer cancel()
	if !g.admitConnection(c) {
		servicelog.NoteContext(r.Context(), "reason", "node_full_or_draining")
		w.Header().Set("Retry-After", "5")
		http.Error(w, "too many connections", http.StatusServiceUnavailable)
		return
	}
	defer g.releaseConnection(c)

	// The server's read and write timeouts are for ordinary requests; a hijacked connection
	// keeps the deadlines they set unless they are cleared.
	controller := http.NewResponseController(w)
	_ = controller.SetReadDeadline(time.Time{})
	_ = controller.SetWriteDeadline(time.Time{})
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		// The session token travels in the first frame, never in a cookie, so a page on another
		// origin cannot use a visitor's session: there is nothing for an origin check to protect.
		// The web app and Iris (a file or custom-scheme origin) both connect cross-origin.
		InsecureSkipVerify: true,
		// Snapshots repeat ids and words a lot. Without context takeover a connection keeps no
		// compressor: one is borrowed from a pool while a frame is compressed, and given back before
		// the frame is written, so slow clients hold none. Frames under 512 bytes go as they are, and
		// so does everything to a client that does not offer compression.
		CompressionMode: websocket.CompressionNoContextTakeover,
	})
	if err != nil {
		servicelog.NoteContext(r.Context(), "reason", "upgrade_failed", "error", err.Error())
		return
	}
	ws.SetReadLimit(g.cfg.MaxFrameBytes)
	if !c.attach(ws) {
		return
	}
	// On a goroutine of its own, because Orchestrion also finds the request's trace through the
	// goroutine.
	served := make(chan struct{})
	go func() {
		defer close(served)
		defer c.recoverPanic(c.ctx)
		c.serve()
	}()
	<-served
	servicelog.Identify(r.Context(), "user_id", c.identity.UserID)
}

// recoverPanic keeps a bug hit by one client from stopping the node, as net/http does for a
// handler. Its client reconnects and resumes.
func (c *connection) recoverPanic(ctx context.Context) {
	if recovered := recover(); recovered != nil {
		c.g.log.ErrorContext(ctx, "harmonia_panic", "panic", fmt.Sprint(recovered), "stack", string(debug.Stack()))
		c.closeWith(closeRequest{closeInternal, "internal error", causeInternalError})
	}
}

// attach gives the connection its socket. It reports false when the connection was closed during
// the upgrade, which found no socket to close.
func (c *connection) attach(ws *websocket.Conn) bool {
	c.mu.Lock()
	c.ws = ws
	closing, closed := c.closing, c.closed
	c.mu.Unlock()
	if closing {
		_ = ws.Close(closed.code, closed.reason)
	}
	return !closing
}

// reject logs why a connection never opened.
func (c *connection) reject(cause string, attrs ...any) {
	c.g.log.InfoContext(c.ctx, "harmonia_connection_rejected", append([]any{"reason", cause}, attrs...)...)
	c.g.cfg.Metrics.Count("harmonia.connections.closed", 1, "reason:"+cause)
}

func (c *connection) serve() {
	defer c.cleanup()

	started := time.Now()
	format, hello, requestID, rejection := c.readHello()
	if rejection != nil {
		c.closeWith(*rejection)
		c.reject(c.closeCause(), "detail", rejection.reason)
		return
	}
	c.format = format
	c.mu.Lock()
	c.writing = true
	c.client = hello.GetClient()
	c.mu.Unlock()
	go c.writeLoop()
	client := []any{"client_kind", clientKind(hello.GetClient()), "client_version", hello.GetClient().GetVersion()}
	servicelog.Identify(c.ctx, "client_id", hello.GetClient().GetClientId())

	if rejected := c.g.cfg.VersionPolicy.CheckHello(hello); rejected != nil {
		c.fail(requestID, rejected, closeRequest{closePolicy, "hello rejected", causeVersion})
		c.reject(causeVersion, append(client, "code", errorCode(rejected), "protocol_version", int(hello.GetProtocolVersion()))...)
		return
	}
	identity, failure := c.authenticate(hello.GetSessionToken())
	if failure != nil {
		code := closePolicy
		if failure.GetRetryable() {
			code = closeTryAgainLater
		}
		c.fail(requestID, failure, closeRequest{code, "authentication failed", causeAuthFailed})
		c.reject(causeAuthFailed, append(client, "code", errorCode(failure))...)
		return
	}
	servicelog.Identify(c.ctx, "user_id", identity.UserID, "session_id", identity.SessionID)
	if !c.g.admitUser(identity.UserID) {
		c.fail(requestID, protoError(harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, "too many connections for this user", true),
			closeRequest{closeTryAgainLater, "too many connections", causeUserLimit})
		c.reject(causeUserLimit, append(client, "limit", c.g.cfg.MaxConnectionsPerUser)...)
		return
	}
	c.mu.Lock()
	c.identity = identity
	c.userHeld = true
	c.opened = started
	c.mu.Unlock()
	c.armExpiry(identity.ExpiresAt)

	welcome := &harmoniav1.Welcome{
		ProtocolVersion:   harmonia.ProtocolVersion,
		ServerVersion:     c.g.cfg.ServerVersion,
		ConnectionId:      c.id,
		HeartbeatInterval: durationpb.New(c.g.cfg.HeartbeatInterval),
		Authenticated:     authenticated(identity),
	}
	if !c.send(c.ctx, &harmoniav1.ServerMessage{RequestId: requestID, Body: &harmoniav1.ServerMessage_Welcome{Welcome: welcome}}) {
		return
	}
	c.g.log.InfoContext(c.ctx, "harmonia_connection_opened", append(client,
		"protocol_version", int(hello.GetProtocolVersion()),
		"token_expires_in_ms", time.Until(identity.ExpiresAt).Milliseconds(),
		"handshake_ms", time.Since(started).Milliseconds())...)

	go c.recheckLoop()
	if c.g.cfg.Presence != nil {
		go c.presenceLoop()
	}
	c.readLoop()
}

// readHello reads the first frame. Its WebSocket message type picks the encoding.
func (c *connection) readHello() (harmonia.Format, *harmoniav1.Hello, uint64, *closeRequest) {
	ctx, cancel := context.WithTimeout(context.Background(), c.g.cfg.HelloTimeout)
	defer cancel()
	typ, data, err := c.ws.Read(ctx)
	if err != nil {
		return 0, nil, 0, &closeRequest{closePolicy, "no hello", causeNoHello}
	}
	format := harmonia.FormatBinary
	if typ == websocket.MessageText {
		if !c.g.cfg.AllowJSON {
			return 0, nil, 0, &closeRequest{closeUnsupported, "send binary protobuf frames", causeProtocolError}
		}
		format = harmonia.FormatJSON
	}
	var message harmoniav1.ClientMessage
	if err := harmonia.Unmarshal(format, data, &message); err != nil || message.GetHello() == nil {
		return 0, nil, 0, &closeRequest{closePolicy, "the first frame must be hello", causeProtocolError}
	}
	return format, message.GetHello(), message.GetRequestId(), nil
}

func (c *connection) authenticate(token string) (Identity, *harmoniav1.Error) {
	ctx, finish := c.g.cfg.StartSpan(c.ctx, "harmonia.authenticate")
	defer finish(nil)
	return c.g.authenticate(ctx, token)
}

// authenticate verifies a token, or returns the error frame to answer it with.
func (g *Gateway) authenticate(ctx context.Context, token string) (Identity, *harmoniav1.Error) {
	if token == "" {
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "session token is required", false)
	}
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	identity, err := g.cfg.Authenticator.Authenticate(ctx, token)
	if errors.Is(err, ErrUnauthenticated) {
		g.log.InfoContext(ctx, "harmonia_token_rejected", "detail", err.Error())
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "invalid session token", false)
	}
	if err != nil {
		g.log.WarnContext(ctx, "harmonia_authenticate_failed", withError(nil, err)...)
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not verify the session token", true)
	}
	if identity.UserID == "" || !identity.ExpiresAt.After(time.Now()) {
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "invalid session token", false)
	}
	return identity, nil
}

func authenticated(identity Identity) *harmoniav1.Authenticated {
	return &harmoniav1.Authenticated{UserId: identity.UserID, ExpiresAt: timestamppb.New(identity.ExpiresAt)}
}

func (c *connection) readLoop() {
	messageType := websocket.MessageBinary
	if c.format == harmonia.FormatJSON {
		messageType = websocket.MessageText
	}
	for {
		// A context of its own: when it ends the library closes the socket, which is the idle
		// timeout. The connection's context must not reach it, or a graceful close would race it.
		ctx, cancel := context.WithTimeout(context.Background(), c.g.cfg.IdleTimeout)
		typ, data, err := c.ws.Read(ctx)
		idle := ctx.Err() != nil
		cancel()
		if err != nil {
			if !c.closeQueued.Load() {
				c.closeWith(readEndCause(err, idle))
			}
			return
		}
		if typ != messageType {
			c.fail(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "frames must keep the hello's encoding", false),
				closeRequest{closeUnsupported, "mixed frame encodings", causeProtocolError})
			return
		}
		var message harmoniav1.ClientMessage
		if err := harmonia.Unmarshal(c.format, data, &message); err != nil {
			if c.totals.malformed.Add(1) == 1 { // later ones are only counted
				c.g.log.InfoContext(c.ctx, "harmonia_frame_malformed", "bytes", len(data))
			}
			c.sendError(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "malformed frame", false))
			continue
		}
		c.handle(&message)
		if c.ctx.Err() != nil {
			return
		}
	}
}

func (c *connection) handle(message *harmoniav1.ClientMessage) {
	requestID := message.GetRequestId()
	switch body := message.GetBody().(type) {
	case *harmoniav1.ClientMessage_Ping:
		c.send(c.ctx, &harmoniav1.ServerMessage{
			RequestId: requestID,
			Body:      &harmoniav1.ServerMessage_Pong{Pong: &harmoniav1.Pong{Nonce: body.Ping.GetNonce()}},
		})
	case *harmoniav1.ClientMessage_Authenticate:
		c.reauthenticate(requestID, body.Authenticate.GetSessionToken())
	case *harmoniav1.ClientMessage_Subscribe:
		c.subscribe(requestID, body.Subscribe)
	case *harmoniav1.ClientMessage_Unsubscribe:
		c.unsubscribe(body.Unsubscribe.GetSubscriptionId())
	case *harmoniav1.ClientMessage_Push:
		c.push(requestID, body.Push)
	case *harmoniav1.ClientMessage_PresenceUpdate:
		c.updatePresence(body.PresenceUpdate)
	case *harmoniav1.ClientMessage_Hello:
		c.sendError(requestID, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "hello was already sent", false))
	default:
		c.sendError(requestID, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "empty frame", false))
	}
}

// reauthenticate replaces the connection's token. A token for another person, or one that is
// not accepted, closes the connection.
func (c *connection) reauthenticate(requestID uint64, token string) {
	identity, failure := c.authenticate(token)
	if failure != nil {
		if failure.GetRetryable() {
			// The old token still holds until it expires; the client may try again.
			c.sendError(requestID, failure)
			return
		}
		c.fail(requestID, failure, closeRequest{closePolicy, "authentication failed", causeAuthFailed})
		return
	}
	c.mu.Lock()
	same := identity.UserID == c.identity.UserID
	if same {
		c.identity = identity
	}
	c.mu.Unlock()
	if !same {
		c.fail(requestID, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "the token belongs to another user", false),
			closeRequest{closePolicy, "user changed", causeAuthFailed})
		return
	}
	c.totals.reauthentications.Add(1)
	c.armExpiry(identity.ExpiresAt)
	c.send(c.ctx, &harmoniav1.ServerMessage{
		RequestId: requestID,
		Body:      &harmoniav1.ServerMessage_Authenticated{Authenticated: authenticated(identity)},
	})
}

// armExpiry closes the connection when its token expires, unless the client sends a new one.
func (c *connection) armExpiry(expiresAt time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.expiry != nil {
		c.expiry.Stop()
	}
	c.expiry = time.AfterFunc(time.Until(expiresAt), func() {
		c.fail(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "session token expired", false),
			closeRequest{closePolicy, "session token expired", causeTokenExpired})
	})
}

func (c *connection) currentIdentity() Identity {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.identity
}

func (c *connection) push(requestID uint64, push *harmoniav1.Push) {
	c.pushMu.Lock()
	defer c.pushMu.Unlock()
	if c.stopPushes {
		return
	}
	c.mu.Lock()
	identity, client := c.identity, c.client
	c.mu.Unlock()
	ctx, finish := c.g.cfg.StartSpan(c.ctx, "harmonia.push")
	reply, applied, rejected := c.g.applyPush(ctx, identity, client, push)
	finish(nil)
	c.totals.applied.Add(int64(applied))
	c.totals.rejected.Add(int64(rejected))
	reply.RequestId = requestID
	c.send(c.ctx, reply)
}

// applyPush runs a push through the Mutator, for both transports, and counts the outcomes. The
// Mutator logs each mutation.
func (g *Gateway) applyPush(ctx context.Context, identity Identity, client *harmoniav1.ClientInfo, push *harmoniav1.Push) (reply *harmoniav1.ServerMessage, applied, rejected int) {
	if g.cfg.Mutator == nil {
		return errorMessage(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "mutations are not served yet; keep the queue", true)), 0, 0
	}
	result, err := g.cfg.Mutator.Push(ctx, identity, client, push)
	if err != nil {
		g.log.WarnContext(ctx, "harmonia_push_failed", withError([]any{"mutations", len(push.GetMutations())}, err)...)
		return errorMessage(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_INTERNAL, "push failed; retry it", true)), 0, 0
	}
	for _, mutation := range result.GetResults() {
		if refusal := mutation.GetRejected(); refusal != nil {
			rejected++
			g.cfg.Metrics.Count("harmonia.mutations.rejected", 1, "reason:"+enumSlug(refusal.GetReason().String(), "REJECT_REASON_"))
		} else {
			applied++
		}
	}
	return &harmoniav1.ServerMessage{Body: &harmoniav1.ServerMessage_PushResult{PushResult: result}}, applied, rejected
}

// recheckLoop checks access to every open subscription again, so a person who lost it stops
// receiving data within one interval. The checks of one pass share what they find.
func (c *connection) recheckLoop() {
	ticker := time.NewTicker(c.g.cfg.RecheckInterval)
	defer ticker.Stop()
	for {
		select {
		case <-c.ctx.Done():
			return
		case <-ticker.C:
		}
		identity := c.currentIdentity()
		pass := newAccessPass()
		for _, sub := range c.subscriptions() {
			ctx, cancel := context.WithTimeout(withPass(sub.ctx, pass), authTimeout)
			ctx, finish := c.g.cfg.StartSpan(ctx, "harmonia.recheck")
			err := sub.source.Authorizer.Authorize(ctx, identity, sub.scope)
			finish(err)
			cancel()
			if err == nil {
				sub.refreshPerson()
				continue
			}
			if sub.ctx.Err() != nil {
				continue
			}
			if !errors.Is(err, ErrPermissionDenied) && !errors.Is(err, ErrNotFound) {
				c.g.log.WarnContext(sub.ctx, "harmonia_recheck_failed", withError(nil, err)...)
				continue
			}
			revoked := accessError(err, sub.id)
			c.g.log.InfoContext(sub.ctx, "harmonia_access_revoked", "code", errorCode(revoked))
			sub.end(causeAccessRevoked, revoked)
		}
	}
}

func (c *connection) subscriptions() []*subscription {
	c.mu.Lock()
	defer c.mu.Unlock()
	subs := make([]*subscription, 0, len(c.subs))
	for _, sub := range c.subs {
		subs = append(subs, sub)
	}
	return subs
}

func (c *connection) unsubscribe(subscriptionID string) {
	c.mu.Lock()
	sub := c.subs[subscriptionID]
	c.mu.Unlock()
	if sub != nil {
		sub.end(causeUnsubscribed, nil)
	}
}

// send queues a frame for the writer, waiting while the queue is full. It reports false when
// the connection or ctx ended first.
func (c *connection) send(ctx context.Context, message *harmoniav1.ServerMessage) bool {
	return c.sendFrame(ctx, frame{message: message})
}

func (c *connection) sendFrame(ctx context.Context, next frame) bool {
	select {
	case c.out <- next:
		return true
	case <-ctx.Done():
		return false
	case <-c.ctx.Done():
		return false
	}
}

// trySend queues a frame only if there is room. For presence, which the next refresh repeats.
func (c *connection) trySend(message *harmoniav1.ServerMessage) {
	select {
	case c.out <- frame{message: message}:
	default:
	}
}

func (c *connection) sendError(requestID uint64, failure *harmoniav1.Error) {
	c.send(c.ctx, errorMessage(requestID, failure))
}

func errorMessage(requestID uint64, failure *harmoniav1.Error) *harmoniav1.ServerMessage {
	return &harmoniav1.ServerMessage{RequestId: requestID, Body: &harmoniav1.ServerMessage_Error{Error: failure}}
}

// fail sends an error, then closes the connection once the writer has sent it.
func (c *connection) fail(requestID uint64, failure *harmoniav1.Error, closing closeRequest) {
	select {
	case c.out <- frame{message: errorMessage(requestID, failure), close: &closing}:
		c.closeQueued.Store(true)
	default:
		c.closeWith(closing)
	}
}

func (c *connection) writeLoop() {
	messageType := websocket.MessageBinary
	if c.format == harmonia.FormatJSON {
		messageType = websocket.MessageText
	}
	for {
		var next frame
		select {
		case <-c.ctx.Done():
			return
		case next = <-c.out:
		}
		if next.message == nil && next.snapshot == nil {
			c.closeWith(*next.close)
			return
		}
		data, err := next.marshal(c.format)
		if err != nil {
			c.g.log.ErrorContext(c.ctx, "harmonia_marshal_failed", "error", err)
			c.closeWith(closeRequest{closeInternal, "internal error", causeInternalError})
			return
		}
		// Like reads, a write gets its own context; when it ends the library closes the socket.
		ctx, cancel := context.WithTimeout(context.Background(), c.g.cfg.WriteTimeout)
		err = c.ws.Write(ctx, messageType, data)
		timedOut := ctx.Err() != nil
		cancel()
		if err != nil {
			cause := causeSlowClient
			if !timedOut {
				c.awaitReadEnd()
				cause = causeConnectionLost
			}
			c.closeWith(closeRequest{closeTryAgainLater, "write failed", cause})
			return
		}
		if next.close != nil {
			c.closeWith(*next.close)
			return
		}
	}
}

// awaitReadEnd gives the read loop time to close the connection after a write failed. Writes also
// fail once the client's close frame was read, and only the read loop knows that the client closed.
func (c *connection) awaitReadEnd() {
	if c.closeQueued.Load() {
		return // the read loop leaves the close to the writer
	}
	timer := time.NewTimer(readEndGrace)
	defer timer.Stop()
	select {
	case <-c.ctx.Done():
	case <-timer.C:
	}
}

// closeWith closes the socket with a status, then ends the connection's context. The first call
// wins.
func (c *connection) closeWith(closing closeRequest) {
	c.closeOnce.Do(func() {
		ws := c.recordClose(closing)
		go func() {
			if ws != nil {
				_ = ws.Close(closing.code, closing.reason)
			}
			c.cancel()
		}()
	})
}

// recordClose keeps what closed the connection and returns its socket, or nil before attach.
func (c *connection) recordClose(closing closeRequest) *websocket.Conn {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.closing, c.closed = true, closing
	return c.ws
}

func (c *connection) closeCause() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.closed.cause
}

// cleanup ends every subscription and releases the connection's counts.
func (c *connection) cleanup() {
	if c.closeQueued.Load() {
		// Let the writer send the error and close with its status.
		select {
		case <-c.ctx.Done():
		case <-time.After(c.g.cfg.WriteTimeout):
		}
	}
	c.closeWith(closeRequest{code: closeNormal, cause: causeConnectionLost})
	<-c.ctx.Done()
	for _, sub := range c.subscriptions() {
		sub.end(causeConnectionClosed, nil)
		<-sub.done
	}
	c.presenceMu.Lock()
	if c.presenceTimer != nil {
		c.presenceTimer.Stop()
	}
	c.presenceMu.Unlock()
	c.mu.Lock()
	if c.expiry != nil {
		c.expiry.Stop()
	}
	userHeld, userID := c.userHeld, c.identity.UserID
	c.userHeld = false
	c.mu.Unlock()
	if userHeld {
		c.g.releaseUser(userID)
		c.logConnectionEnd()
	}
}

func retryAfter(seconds int) string { return strconv.Itoa(seconds) }
