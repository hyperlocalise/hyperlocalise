package harmoniagateway

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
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
)

// frame is one item for a connection's writer: a message, then optionally a close.
type frame struct {
	message *harmoniav1.ServerMessage
	close   *closeRequest
}

type closeRequest struct {
	code   websocket.StatusCode
	reason string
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
	ctx, cancel := context.WithCancel(context.WithoutCancel(r.Context()))
	c := &connection{
		g:      g,
		id:     uuid.NewString(),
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
		CompressionMode:    websocket.CompressionDisabled,
	})
	if err != nil {
		return
	}
	ws.SetReadLimit(g.cfg.MaxFrameBytes)
	c.ws = ws
	c.serve()
}

func (c *connection) serve() {
	log := c.g.log.With("connection_id", c.id)
	defer c.cleanup()

	format, hello, requestID, err := c.readHello()
	if err != nil {
		log.Info("harmonia_connection_rejected", "reason", err.Error())
		return
	}
	c.format = format
	go c.writeLoop()

	if rejected := c.g.cfg.VersionPolicy.CheckHello(hello); rejected != nil {
		c.fail(requestID, rejected, closePolicy, "hello rejected")
		log.Info("harmonia_connection_rejected", "reason", "version", "code", rejected.GetCode().String())
		return
	}
	identity, failure := c.g.authenticate(c.ctx, hello.GetSessionToken())
	if failure != nil {
		code := closePolicy
		if failure.GetRetryable() {
			code = closeTryAgainLater
		}
		c.fail(requestID, failure, code, "authentication failed")
		log.Info("harmonia_connection_rejected", "reason", "auth", "code", failure.GetCode().String())
		return
	}
	if !c.g.admitUser(identity.UserID) {
		c.fail(requestID, protoError(harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, "too many connections for this user", true),
			closeTryAgainLater, "too many connections")
		log.Info("harmonia_connection_rejected", "reason", "user_limit", "user_id", identity.UserID)
		return
	}
	c.mu.Lock()
	c.identity = identity
	c.client = hello.GetClient()
	c.userHeld = true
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
	log.Info("harmonia_connection_opened", "user_id", identity.UserID,
		"client_kind", hello.GetClient().GetKind().String(), "client_version", hello.GetClient().GetVersion())

	go c.recheckLoop()
	if c.g.cfg.Presence != nil {
		go c.presenceLoop()
	}
	c.readLoop()
}

// readHello reads the first frame. Its WebSocket message type picks the encoding.
func (c *connection) readHello() (harmonia.Format, *harmoniav1.Hello, uint64, error) {
	ctx, cancel := context.WithTimeout(context.Background(), c.g.cfg.HelloTimeout)
	defer cancel()
	typ, data, err := c.ws.Read(ctx)
	if err != nil {
		c.closeWith(closePolicy, "no hello")
		return 0, nil, 0, errors.New("no hello")
	}
	format := harmonia.FormatBinary
	if typ == websocket.MessageText {
		if !c.g.cfg.AllowJSON {
			c.closeWith(closeUnsupported, "send binary protobuf frames")
			return 0, nil, 0, errors.New("json frames are disabled")
		}
		format = harmonia.FormatJSON
	}
	var message harmoniav1.ClientMessage
	if err := harmonia.Unmarshal(format, data, &message); err != nil || message.GetHello() == nil {
		c.closeWith(closePolicy, "the first frame must be hello")
		return 0, nil, 0, errors.New("first frame is not hello")
	}
	return format, message.GetHello(), message.GetRequestId(), nil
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
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED, "invalid session token", false)
	}
	if err != nil {
		g.log.WarnContext(ctx, "harmonia_authenticate_failed", "error", err)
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
			if idle && c.ctx.Err() == nil {
				c.g.log.Info("harmonia_connection_idle", "connection_id", c.id)
			}
			return
		}
		if typ != messageType {
			c.fail(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "frames must keep the hello's encoding", false),
				closeUnsupported, "mixed frame encodings")
			return
		}
		var message harmoniav1.ClientMessage
		if err := harmonia.Unmarshal(c.format, data, &message); err != nil {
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
	identity, failure := c.g.authenticate(c.ctx, token)
	if failure != nil {
		if failure.GetRetryable() {
			// The old token still holds until it expires; the client may try again.
			c.sendError(requestID, failure)
			return
		}
		c.fail(requestID, failure, closePolicy, "authentication failed")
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
			closePolicy, "user changed")
		return
	}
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
			closePolicy, "session token expired")
	})
}

func (c *connection) currentIdentity() Identity {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.identity
}

func (c *connection) push(requestID uint64, push *harmoniav1.Push) {
	c.mu.Lock()
	identity, client := c.identity, c.client
	c.mu.Unlock()
	reply := c.g.applyPush(c.ctx, identity, client, push)
	reply.RequestId = requestID
	c.send(c.ctx, reply)
}

// applyPush runs a push through the Mutator, for both transports.
func (g *Gateway) applyPush(ctx context.Context, identity Identity, client *harmoniav1.ClientInfo, push *harmoniav1.Push) *harmoniav1.ServerMessage {
	if g.cfg.Mutator == nil {
		return errorMessage(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "mutations are not served yet; keep the queue", true))
	}
	result, err := g.cfg.Mutator.Push(ctx, identity, client, push)
	if err != nil {
		g.log.WarnContext(ctx, "harmonia_push_failed", "user_id", identity.UserID, "error", err)
		return errorMessage(0, protoError(harmoniav1.ErrorCode_ERROR_CODE_INTERNAL, "push failed; retry it", true))
	}
	return &harmoniav1.ServerMessage{Body: &harmoniav1.ServerMessage_PushResult{PushResult: result}}
}

// recheckLoop checks access to every open subscription again, so a person who lost it stops
// receiving data within one interval.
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
		for _, sub := range c.subscriptions() {
			ctx, cancel := context.WithTimeout(c.ctx, authTimeout)
			err := c.g.cfg.Authorizer.Authorize(ctx, identity, sub.scope)
			cancel()
			if err == nil {
				sub.refreshPerson()
				continue
			}
			if c.ctx.Err() != nil {
				continue
			}
			if !errors.Is(err, ErrPermissionDenied) && !errors.Is(err, ErrNotFound) {
				c.g.log.Warn("harmonia_recheck_failed", "connection_id", c.id, "subscription_id", sub.id, "error", err)
				continue
			}
			c.g.log.Info("harmonia_access_revoked", "connection_id", c.id, "user_id", identity.UserID,
				"subscription_id", sub.id, "project_id", sub.scope.GetProjectId())
			sub.end(accessError(err, sub.id))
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
		sub.end(nil)
	}
}

// send queues a frame for the writer, waiting while the queue is full. It reports false when
// the connection or ctx ended first.
func (c *connection) send(ctx context.Context, message *harmoniav1.ServerMessage) bool {
	select {
	case c.out <- frame{message: message}:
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
func (c *connection) fail(requestID uint64, failure *harmoniav1.Error, code websocket.StatusCode, reason string) {
	select {
	case c.out <- frame{message: errorMessage(requestID, failure), close: &closeRequest{code: code, reason: reason}}:
		c.closeQueued.Store(true)
	default:
		c.closeWith(code, reason)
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
		data, err := harmonia.Marshal(c.format, next.message)
		if err != nil {
			c.g.log.Error("harmonia_marshal_failed", "connection_id", c.id, "error", err)
			c.closeWith(closeInternal, "internal error")
			return
		}
		// Like reads, a write gets its own context; when it ends the library closes the socket.
		ctx, cancel := context.WithTimeout(context.Background(), c.g.cfg.WriteTimeout)
		err = c.ws.Write(ctx, messageType, data)
		timedOut := ctx.Err() != nil
		cancel()
		if err != nil {
			if timedOut && c.ctx.Err() == nil {
				c.g.log.Info("harmonia_connection_slow", "connection_id", c.id)
			}
			c.closeWith(closeTryAgainLater, "write failed")
			return
		}
		if next.close != nil {
			c.closeWith(next.close.code, next.close.reason)
			return
		}
	}
}

// closeWith closes the socket with a status, then ends the connection's context.
func (c *connection) closeWith(code websocket.StatusCode, reason string) {
	c.closeOnce.Do(func() {
		go func() {
			if c.ws != nil {
				_ = c.ws.Close(code, reason)
			}
			c.cancel()
		}()
	})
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
	c.closeWith(closeNormal, "")
	<-c.ctx.Done()
	for _, sub := range c.subscriptions() {
		sub.end(nil)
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
		c.g.log.Info("harmonia_connection_closed", "connection_id", c.id, "user_id", userID)
	}
}

func retryAfter(seconds int) string { return strconv.Itoa(seconds) }
