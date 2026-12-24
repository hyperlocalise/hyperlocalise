package harmoniagateway

import (
	"context"
	"errors"
	"io"
	"mime"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"google.golang.org/protobuf/proto"
)

const (
	contentTypeProtobuf = "application/x-protobuf"
	contentTypeJSON     = "application/json"
)

// ServePull is the HTTP fallback for Subscribe: one request returns a scope's snapshot, or the
// deltas after a cursor. The client stores each cursor and sends the latest in its next pull.
func (g *Gateway) ServePull(w http.ResponseWriter, r *http.Request) {
	format, ok := g.beginHTTP(w, r)
	if !ok {
		return
	}
	defer g.releaseRequest()
	var request harmoniav1.PullRequest
	if !readHTTPBody(w, r, format, g.cfg.MaxFrameBytes, &request) {
		return
	}
	ctx := r.Context()
	identity, failure := g.httpIdentity(ctx, request.GetHello())
	if failure != nil {
		servicelog.NoteContext(ctx, "code", errorCode(failure))
		writePull(w, format, statusFor(failure), errorMessage(0, failure))
		return
	}
	subscribe := request.GetSubscribe()
	id := subscribe.GetSubscriptionId()
	if id == "" || len(id) > maxSubscriptionIDLength {
		failure := protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "subscription_id is required and at most 128 bytes", false)
		writePull(w, format, http.StatusBadRequest, errorMessage(0, failure))
		return
	}
	scope := subscribe.GetScope()
	source, err := g.source(scope)
	if err != nil {
		failure := subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, err.Error(), false, id)
		writePull(w, format, http.StatusBadRequest, errorMessage(0, failure))
		return
	}
	identifyScope(ctx, id, scope)
	if source.Watch != nil {
		failure := subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "this scope needs a WebSocket", true, id)
		servicelog.NoteContext(ctx, "code", errorCode(failure))
		writePull(w, format, statusFor(failure), errorMessage(0, failure))
		return
	}
	authCtx, cancel := context.WithTimeout(ctx, authTimeout)
	err = source.Authorizer.Authorize(authCtx, identity, scope)
	cancel()
	if err != nil {
		failure := accessError(err, id)
		servicelog.NoteContext(ctx, "code", errorCode(failure))
		if failure.GetRetryable() {
			g.log.WarnContext(ctx, "harmonia_authorize_failed", withError(nil, err)...)
		}
		writePull(w, format, statusFor(failure), errorMessage(0, failure))
		return
	}

	var messages []*harmoniav1.ServerMessage
	if subscribe.GetCursor() == "" {
		servicelog.NoteContext(ctx, "mode", "snapshot")
		messages, failure = g.pullSnapshot(ctx, id, source, scope)
	} else {
		servicelog.NoteContext(ctx, "mode", "resume")
		wait := min(time.Duration(request.GetWaitSeconds())*time.Second, g.cfg.MaxPullWait)
		messages, failure = g.pullDeltas(ctx, id, source, scope, subscribe.GetCursor(), wait)
	}
	for _, message := range messages {
		if reset := message.GetReset_(); reset != nil {
			servicelog.NoteContext(ctx, "reset_reason", resetReason(reset.GetReason()))
		}
		if delta := message.GetDelta(); delta != nil {
			servicelog.NoteContext(ctx, "changes", len(delta.GetChanges()))
		}
	}
	if failure != nil {
		servicelog.NoteContext(ctx, "code", errorCode(failure))
		messages = append(messages, errorMessage(0, failure))
		writePull(w, format, statusFor(failure), messages...)
		return
	}
	writePull(w, format, http.StatusOK, messages...)
}

func (g *Gateway) pullSnapshot(ctx context.Context, id string, source ScopeSource, scope *harmoniav1.Scope) ([]*harmoniav1.ServerMessage, *harmoniav1.Error) {
	var messages []*harmoniav1.ServerMessage
	snapshot, err := source.Store.Snapshot(ctx, scope, g.cfg.SnapshotPageSize, func(records []*harmoniav1.Record) error {
		messages = append(messages, snapshotMessage(0, &harmoniav1.Snapshot{SubscriptionId: id, Records: records}))
		return nil
	})
	if err != nil {
		g.log.WarnContext(ctx, "harmonia_snapshot_failed", withError(nil, err)...)
		return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not read the snapshot", true, id)
	}
	cursor, err := encodeCursor(g.cfg.Epoch, snapshot)
	if err != nil {
		return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_INTERNAL, "could not encode the cursor", true, id)
	}
	if len(messages) == 0 {
		messages = append(messages, snapshotMessage(0, &harmoniav1.Snapshot{SubscriptionId: id}))
	}
	last := messages[len(messages)-1].GetSnapshot()
	last.Complete = true
	last.Cursor = cursor
	var size snapshotSize
	for _, message := range messages {
		size.add(message.GetSnapshot())
	}
	g.measureSnapshot(size)
	servicelog.NoteContext(ctx, "rows", size.rows, "snapshot_bytes", size.bytes)
	return messages, nil
}

// pullDeltas returns the changes after cursor. When there are none it waits up to wait for
// some, then returns an empty Delta that carries the newest cursor.
func (g *Gateway) pullDeltas(ctx context.Context, id string, source ScopeSource, scope *harmoniav1.Scope, cursor string, wait time.Duration) ([]*harmoniav1.ServerMessage, *harmoniav1.Error) {
	snapshot, reason := g.decodeClientCursor(cursor)
	if reason != harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED {
		return []*harmoniav1.ServerMessage{resetMessage(0, id, reason)}, nil
	}
	feedCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	feed, err := g.follow(feedCtx, source, scope, snapshot)
	if err != nil {
		if reason := feedResetReason(err); reason != harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED {
			return []*harmoniav1.ServerMessage{resetMessage(0, id, reason)}, nil
		}
		return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not follow changes", true, id)
	}
	defer feed.Close()

	// The wait starts once the feed has caught up from the cursor (its first batch), so the
	// answer always carries a cursor.
	var timeout <-chan time.Time
	var latest *harmoniav1.ServerMessage
	draining := g.draining
	for {
		select {
		case <-ctx.Done():
			return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "request ended", true, id)
		case <-draining:
			// The next pull goes to another node. The first batch comes at once, so it is worth
			// waiting for when it is still due.
			if latest != nil {
				return []*harmoniav1.ServerMessage{latest}, nil
			}
			draining, wait = nil, 0
		case <-timeout:
			return []*harmoniav1.ServerMessage{latest}, nil
		case batch, open := <-feed.C():
			if !open {
				if reason := feedResetReason(feed.Err()); reason != harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED {
					return []*harmoniav1.ServerMessage{resetMessage(0, id, reason)}, nil
				}
				if latest != nil {
					return []*harmoniav1.ServerMessage{latest}, nil
				}
				return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not follow changes", true, id)
			}
			message, reset, err := g.delta(ctx, id, source, scope, batch)
			if err != nil {
				g.log.WarnContext(ctx, "harmonia_delta_failed", withError(nil, err)...)
				return nil, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not read changes", true, id)
			}
			if reset {
				return []*harmoniav1.ServerMessage{resetMessage(0, id, harmoniav1.ResetReason_RESET_REASON_BULK_CHANGE)}, nil
			}
			if len(message.GetDelta().GetChanges()) > 0 || wait <= 0 {
				return []*harmoniav1.ServerMessage{message}, nil
			}
			if latest == nil {
				timer := time.NewTimer(wait)
				defer timer.Stop()
				timeout = timer.C
			}
			latest = message
		}
	}
}

// ServePush is the HTTP fallback for Push.
func (g *Gateway) ServePush(w http.ResponseWriter, r *http.Request) {
	format, ok := g.beginHTTP(w, r)
	if !ok {
		return
	}
	defer g.releaseRequest()
	var request harmoniav1.PushRequest
	if !readHTTPBody(w, r, format, g.cfg.MaxFrameBytes, &request) {
		return
	}
	identity, failure := g.httpIdentity(r.Context(), request.GetHello())
	if failure != nil {
		servicelog.NoteContext(r.Context(), "code", errorCode(failure))
		writeHTTP(w, format, statusFor(failure), &harmoniav1.PushResponse{Message: errorMessage(0, failure)})
		return
	}
	reply, applied, rejected := g.applyPush(r.Context(), identity, request.GetHello().GetClient(), request.GetPush())
	servicelog.NoteContext(r.Context(), "mutations", len(request.GetPush().GetMutations()),
		"mutations_applied", applied, "mutations_rejected", rejected)
	status := http.StatusOK
	if reply.GetError() != nil {
		status = statusFor(reply.GetError())
	}
	writeHTTP(w, format, status, &harmoniav1.PushResponse{Message: reply})
}

// beginHTTP admits a request and picks its encoding from Content-Type.
func (g *Gateway) beginHTTP(w http.ResponseWriter, r *http.Request) (harmonia.Format, bool) {
	w.Header().Set("Cache-Control", "no-store")
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	var format harmonia.Format
	switch {
	case mediaType == contentTypeProtobuf || mediaType == "application/protobuf":
		format = harmonia.FormatBinary
	case mediaType == contentTypeJSON && g.cfg.AllowJSON:
		format = harmonia.FormatJSON
	default:
		http.Error(w, "send "+contentTypeProtobuf, http.StatusUnsupportedMediaType)
		return 0, false
	}
	if !g.admitRequest() {
		w.Header().Set("Retry-After", retryAfter(5))
		http.Error(w, "too many connections", http.StatusServiceUnavailable)
		return 0, false
	}
	return format, true
}

func readHTTPBody(w http.ResponseWriter, r *http.Request, format harmonia.Format, limit int64, message proto.Message) bool {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			http.Error(w, "request body too large", http.StatusRequestEntityTooLarge)
			return false
		}
		http.Error(w, "could not read the request body", http.StatusBadRequest)
		return false
	}
	if err := harmonia.Unmarshal(format, data, message); err != nil {
		http.Error(w, "malformed request body", http.StatusBadRequest)
		return false
	}
	return true
}

// httpIdentity checks a request's Hello: the client's version and its session token.
func (g *Gateway) httpIdentity(ctx context.Context, hello *harmoniav1.Hello) (Identity, *harmoniav1.Error) {
	if hello == nil {
		return Identity{}, protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, "hello is required", false)
	}
	if rejected := g.cfg.VersionPolicy.CheckHello(hello); rejected != nil {
		return Identity{}, rejected
	}
	servicelog.NoteContext(ctx, "client_kind", clientKind(hello.GetClient()), "client_version", hello.GetClient().GetVersion())
	servicelog.Identify(ctx, "client_id", hello.GetClient().GetClientId())
	identity, failure := g.authenticate(ctx, hello.GetSessionToken())
	servicelog.Identify(ctx, "user_id", identity.UserID, "session_id", identity.SessionID)
	return identity, failure
}

func writePull(w http.ResponseWriter, format harmonia.Format, status int, messages ...*harmoniav1.ServerMessage) {
	writeHTTP(w, format, status, &harmoniav1.PullResponse{Messages: messages})
}

func writeHTTP(w http.ResponseWriter, format harmonia.Format, status int, message proto.Message) {
	data, err := harmonia.Marshal(format, message)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	contentType := contentTypeProtobuf
	if format == harmonia.FormatJSON {
		contentType = contentTypeJSON
	}
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

// statusFor is the HTTP status that goes with an error frame, for proxies and logs. Clients
// read the frame.
func statusFor(failure *harmoniav1.Error) int {
	switch failure.GetCode() {
	case harmoniav1.ErrorCode_ERROR_CODE_UNAUTHENTICATED:
		return http.StatusUnauthorized
	case harmoniav1.ErrorCode_ERROR_CODE_PERMISSION_DENIED:
		return http.StatusForbidden
	case harmoniav1.ErrorCode_ERROR_CODE_NOT_FOUND:
		return http.StatusNotFound
	case harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT:
		return http.StatusBadRequest
	case harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED:
		return http.StatusUpgradeRequired
	case harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED:
		return http.StatusTooManyRequests
	case harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE:
		return http.StatusServiceUnavailable
	default:
		return http.StatusInternalServerError
	}
}
