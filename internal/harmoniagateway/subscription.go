package harmoniagateway

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"golang.org/x/time/rate"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	// presenceTimeout bounds one presence call. Presence is best effort: a failure never ends a
	// subscription.
	presenceTimeout = 2 * time.Second
	// presenceDebounce merges the presence changes to one scope that arrive this close together
	// into one read of its peers.
	presenceDebounce = 50 * time.Millisecond
	// presenceCrowd is how many subscribers a node tells about each other at that pace. Everyone gets
	// the whole list, so twice the people is four times the work, and the wait grows with it: 200
	// people in one file wait 0.8 seconds. It stops at presenceMaxWait.
	presenceCrowd   = 50
	presenceMaxWait = 20 * time.Second
	// presenceUpdateRate and presenceUpdateBurst limit how often one connection writes its focus.
	presenceUpdateRate  = rate.Limit(10)
	presenceUpdateBurst = 5
)

// subscription streams one scope to one connection.
type subscription struct {
	c           *connection
	id          string
	scope       *harmoniav1.Scope
	source      ScopeSource
	key         string // the scope's key
	presenceKey string // whose peers it shows; only a file has presence

	ctx    context.Context
	cancel context.CancelFunc
	done   chan struct{}

	started time.Time
	// What the subscription has sent. Only run uses them.
	mode     string // "snapshot" or "resume"
	snapshot snapshotSize
	changes  int64
	deltas   int64

	mu           sync.Mutex
	last         *harmoniav1.ServerMessage // sent when the subscription ends, if set
	ended        bool
	cause        string // why it ended, for its closing line
	peer         harmoniafeed.Peer
	present      bool
	away         bool // unlisted because the client went quiet; see updateQuietPresence
	lastPresence string
}

func (c *connection) subscribe(requestID uint64, request *harmoniav1.Subscribe) {
	started := time.Now()
	id := request.GetSubscriptionId()
	// A line of its own: a connection's subscriptions can be in different projects.
	subCtx, _ := servicelog.NewChildLine(c.ctx)
	reject := func(failure *harmoniav1.Error) {
		failure.SubscriptionId = id
		c.g.log.InfoContext(subCtx, "harmonia_subscription_rejected", "code", errorCode(failure),
			"detail", failure.GetMessage(), "duration_ms", time.Since(started).Milliseconds())
		c.sendError(requestID, failure)
	}
	invalid := func(message string) {
		reject(protoError(harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, message, false))
	}
	if id == "" || len(id) > maxSubscriptionIDLength {
		invalid("subscription_id is required and at most 128 bytes")
		return
	}
	scope := request.GetScope()
	source, err := c.g.source(scope)
	if err != nil {
		invalid(err.Error())
		return
	}
	key := scopeKey(scope)
	identifyScope(subCtx, id, scope)

	taken, sameScope, full, identity, ok := c.admitSubscription(id, key)
	if !ok {
		return
	}
	switch {
	case taken:
		invalid("subscription_id is already in use on this connection")
		return
	case sameScope:
		invalid("this connection already subscribes to the scope")
		return
	case full:
		reject(protoError(harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, "too many subscriptions on this connection", false))
		return
	}

	ctx, cancel := context.WithTimeout(subCtx, authTimeout)
	ctx, finish := c.g.cfg.StartSpan(ctx, "harmonia.subscribe")
	err = source.Authorizer.Authorize(ctx, identity, scope)
	finish(err)
	cancel()
	if err != nil {
		if !errors.Is(err, ErrPermissionDenied) && !errors.Is(err, ErrNotFound) {
			c.g.log.WarnContext(subCtx, "harmonia_authorize_failed", withError(nil, err)...)
		}
		reject(accessError(err, id))
		return
	}
	if !c.g.admitOrganization(scope.GetOrganizationId()) {
		reject(protoError(harmoniav1.ErrorCode_ERROR_CODE_RATE_LIMITED, "the workspace has too many open subscriptions", true))
		return
	}

	subCtx, subCancel := context.WithCancel(subCtx)
	sub := &subscription{
		c:           c,
		id:          id,
		scope:       scope,
		source:      source,
		key:         key,
		presenceKey: presenceScopeKey(scope),
		ctx:         subCtx,
		cancel:      subCancel,
		done:        make(chan struct{}),
		started:     started,
		peer:        harmoniafeed.Peer{ConnectionID: c.id, UserID: identity.UserID},
	}
	c.mu.Lock()
	c.subs[id] = sub
	c.mu.Unlock()
	c.totals.subscriptions.Add(1)
	go sub.run(requestID, request.GetCursor())
}

// admitSubscription checks a new subscription against the connection's open ones. A clash with
// one that is already ending, such as an Unsubscribe sent just before, waits for it to finish
// rather than failing: the server never acknowledges an Unsubscribe, so the client cannot tell
// when its id and scope are free again. Waiting, rather than dropping the old entry early, also
// lets the old subscription leave presence before the new one joins under the same connection.
// A connection at its limit waits in the same way for any subscription that is ending.
// ok is false when the connection closed while waiting.
func (c *connection) admitSubscription(id, key string) (taken, sameScope, full bool, identity Identity, ok bool) {
	for {
		var ending, anyEnding *subscription
		taken, sameScope = false, false
		c.mu.Lock()
		for subID, sub := range c.subs {
			if sub.ctx.Err() != nil {
				anyEnding = sub
			}
			if subID != id && sub.key != key {
				continue
			}
			if sub.ctx.Err() != nil {
				ending = sub
				continue
			}
			if subID == id {
				taken = true
			} else {
				sameScope = true
			}
		}
		full = len(c.subs) >= c.g.cfg.MaxSubscriptionsPerConnection
		identity = c.identity
		c.mu.Unlock()
		if ending == nil && full {
			ending = anyEnding
		}
		if ending == nil || taken || sameScope {
			return taken, sameScope, full, identity, true
		}
		select {
		case <-ending.done:
		case <-c.ctx.Done():
			return false, false, false, Identity{}, false
		}
	}
}

// end stops the subscription. The first cause is the one logged. failure, when set, is the last frame its client gets for it.
func (s *subscription) end(cause string, failure *harmoniav1.Error) {
	var last *harmoniav1.ServerMessage
	if failure != nil {
		last = errorMessage(0, failure)
	}
	s.endWith(cause, last)
}

// endWith is end with any last frame. finish sends it once the subscription is marked as ending,
// because the client may subscribe with its id and scope again as soon as it reads the frame.
func (s *subscription) endWith(cause string, last *harmoniav1.ServerMessage) {
	s.mu.Lock()
	if !s.ended {
		s.ended = true
		s.last = last
		s.cause = cause
	}
	s.mu.Unlock()
	s.cancel()
}

func (s *subscription) run(requestID uint64, cursor string) {
	g := s.c.g
	defer close(s.done)
	defer s.finish()
	defer s.c.recoverPanic(s.ctx)

	var feed FeedSubscription
	var err error
	if s.source.Watch != nil {
		if feed, err = s.source.Watch(s.ctx, s.scope); err != nil {
			s.failFeed(requestID, err)
			return
		}
		defer feed.Close()
		cursor = ""
	}
	snapshot, ok := s.start(requestID, cursor)
	if !ok {
		return
	}
	if feed == nil {
		if feed, err = g.follow(s.ctx, s.source, s.scope, snapshot); err != nil {
			s.failFeed(requestID, err)
			return
		}
		defer feed.Close()
	}
	s.joinPresence()

	first := true
	for {
		var batch harmoniafeed.Batch
		var open bool
		select {
		case <-s.ctx.Done():
			return
		case batch, open = <-feed.C():
		}
		if !open {
			s.failFeed(0, feed.Err())
			return
		}
		message, reset, err := s.delta(batch)
		if err != nil {
			if s.ctx.Err() == nil {
				g.log.WarnContext(s.ctx, "harmonia_delta_failed", withError([]any{"batch_changes", len(batch.Changes)}, err)...)
				s.end(causeReadFailed, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not read changes; resubscribe from your cursor", true, s.id))
			}
			return
		}
		if reset {
			s.reset(0, harmoniav1.ResetReason_RESET_REASON_BULK_CHANGE)
			return
		}
		// A batch with nothing for this scope still moves the cursor on the first (join) batch
		// and on the feed's periodic empty batch, so a quiet client's cursor keeps up.
		if len(message.GetDelta().GetChanges()) == 0 && !first && len(batch.Changes) > 0 {
			continue
		}
		if !s.send(message) {
			return
		}
		sent := int64(len(message.GetDelta().GetChanges()))
		s.changes += sent
		s.c.totals.changes.Add(sent)
		if sent > 0 {
			s.deltas++
		}
		if first {
			s.logOpened()
		}
		first = false
	}
}

// start sends the snapshot when the client has no cursor, and returns the feed cursor to
// continue from. It reports false when the subscription is over.
func (s *subscription) start(requestID uint64, cursor string) (string, bool) {
	g := s.c.g
	s.mode = "snapshot"
	if cursor != "" {
		s.mode = "resume"
		snapshot, reason := g.decodeClientCursor(cursor)
		if reason != harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED {
			s.reset(requestID, reason)
			return "", false
		}
		return snapshot, true
	}
	var pending *snapshotPage
	send := func(page *snapshotPage, rest *harmoniav1.Snapshot) bool {
		rest.SubscriptionId = s.id
		return s.c.sendFrame(s.ctx, frame{snapshot: &sharedSnapshot{requestID: requestID, page: page, rest: rest}})
	}
	ctx, finish := g.cfg.StartSpan(s.ctx, "harmonia.snapshot")
	snapshot, err := g.shareSnapshot(ctx, s.source, s.scope, s.c.format, func(page *snapshotPage) error {
		if pending != nil && !send(pending, &harmoniav1.Snapshot{}) {
			return context.Canceled
		}
		pending = page
		s.snapshot.addPage(page)
		return nil
	})
	finish(err)
	if err != nil {
		if s.ctx.Err() == nil {
			g.log.WarnContext(s.ctx, "harmonia_snapshot_failed", withError([]any{"rows", s.snapshot.rows}, err)...)
			s.end(causeReadFailed, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not read the snapshot; subscribe again", true, s.id))
		}
		return "", false
	}
	encoded, err := encodeCursor(g.cfg.Epoch, snapshot)
	if err != nil {
		g.log.ErrorContext(s.ctx, "harmonia_cursor_failed", "error", err)
		s.end(causeReadFailed, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_INTERNAL, "could not encode the cursor", true, s.id))
		return "", false
	}
	if pending == nil {
		pending = &snapshotPage{}
	}
	g.measureSnapshot(s.snapshot)
	return snapshot, send(pending, &harmoniav1.Snapshot{Complete: true, Cursor: encoded})
}

// failFeed ends the subscription for a feed error: a Reset for a cursor the feed cannot serve,
// and a closed connection for a client that fell behind or a node that is stopping. Either way
// the client resumes from the last cursor it stored.
func (s *subscription) failFeed(requestID uint64, err error) {
	if s.ctx.Err() != nil {
		return
	}
	if reason := feedResetReason(err); reason != harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED {
		s.reset(requestID, reason)
		return
	}
	switch {
	case errors.Is(err, harmoniafeed.ErrSlowSubscriber):
		s.end(causeSlowClient, nil)
		s.c.closeWith(closeRequest{closeTryAgainLater, "client fell behind; resume from your cursor", causeSlowClient})
	case errors.Is(err, harmoniafeed.ErrClosed):
		s.end(causeFeedClosed, nil)
		s.c.closeWith(closeRequest{closeGoingAway, "server restarting", causeFeedClosed})
	default:
		s.c.g.log.WarnContext(s.ctx, "harmonia_feed_failed", withError(nil, err)...)
		s.end(causeReadFailed, subscriptionError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not follow changes; resubscribe from your cursor", true, s.id))
	}
}

// reset tells the client to drop what it has and subscribe again without a cursor.
func (s *subscription) reset(requestID uint64, reason harmoniav1.ResetReason) {
	s.c.g.log.InfoContext(s.ctx, "harmonia_subscription_reset", "reason", resetReason(reason), "mode", s.mode,
		"open_ms", time.Since(s.started).Milliseconds())
	s.c.totals.resets.Add(1)
	s.endWith(causeReset, resetMessage(requestID, s.id, reason))
}

// logOpened records that the client is caught up and now follows the feed live.
func (s *subscription) logOpened() {
	latency := time.Since(s.started)
	s.c.g.cfg.Metrics.Histogram("harmonia.subscribe.latency", latency.Seconds())
	attrs := []any{"mode", s.mode, "latency_ms", latency.Milliseconds(), "changes", s.changes}
	if s.mode == "snapshot" {
		attrs = append(attrs, "rows", s.snapshot.rows, "bytes", s.snapshot.bytes)
	}
	s.c.g.log.InfoContext(s.ctx, "harmonia_subscription_opened", attrs...)
}

// finish sends the subscription's last frame, if any, and then removes it from its connection. In
// that order, a new subscription with its id waits in admitSubscription and never gets the frame.
func (s *subscription) finish() {
	s.cancel()
	c := s.c
	c.g.releaseOrganization(s.scope.GetOrganizationId())
	s.leavePresence()
	s.mu.Lock()
	last, cause := s.last, s.cause
	s.mu.Unlock()
	if cause == "" {
		cause = causeConnectionClosed
	}
	c.g.log.InfoContext(s.ctx, "harmonia_subscription_closed", "reason", cause,
		"duration_ms", time.Since(s.started).Milliseconds(), "changes_delivered", s.changes, "deltas", s.deltas)
	if last != nil {
		c.send(c.ctx, last)
	}
	c.mu.Lock()
	if c.subs[s.id] == s {
		delete(c.subs, s.id)
	}
	c.mu.Unlock()
}

func (s *subscription) send(message *harmoniav1.ServerMessage) bool {
	return s.c.send(s.ctx, message)
}

func (s *subscription) delta(batch harmoniafeed.Batch) (*harmoniav1.ServerMessage, bool, error) {
	if len(batch.Changes) == 0 { // reads nothing
		return s.c.g.delta(s.ctx, s.id, s.source, s.scope, batch)
	}
	ctx, finish := s.c.g.cfg.StartSpan(s.ctx, "harmonia.delta")
	message, reset, err := s.c.g.delta(ctx, s.id, s.source, s.scope, batch)
	finish(err)
	return message, reset, err
}

// delta turns a feed batch into the Delta for a scope. reset reports a reset marker that covers
// the scope; the client must then re-snapshot.
func (g *Gateway) delta(ctx context.Context, subscriptionID string, source ScopeSource, scope *harmoniav1.Scope, batch harmoniafeed.Batch) (*harmoniav1.ServerMessage, bool, error) {
	changes, reset := splitBatch(source, scope, batch.Changes)
	if reset {
		return nil, true, nil
	}
	cursor, err := encodeCursor(g.cfg.Epoch, batch.Cursor)
	if err != nil {
		return nil, false, err
	}
	var out []*harmoniav1.Change
	if len(changes) > 0 {
		if out, err = g.readChanges(ctx, source, scope, batch.Cursor, changes); err != nil {
			return nil, false, err
		}
	}
	return &harmoniav1.ServerMessage{Body: &harmoniav1.ServerMessage_Delta{Delta: &harmoniav1.Delta{
		SubscriptionId: subscriptionID,
		Changes:        out,
		Cursor:         cursor,
	}}}, false, nil
}

func snapshotMessage(requestID uint64, snapshot *harmoniav1.Snapshot) *harmoniav1.ServerMessage {
	return &harmoniav1.ServerMessage{RequestId: requestID, Body: &harmoniav1.ServerMessage_Snapshot{Snapshot: snapshot}}
}

func resetMessage(requestID uint64, subscriptionID string, reason harmoniav1.ResetReason) *harmoniav1.ServerMessage {
	return &harmoniav1.ServerMessage{RequestId: requestID, Body: &harmoniav1.ServerMessage_Reset_{Reset_: &harmoniav1.Reset{
		SubscriptionId: subscriptionID,
		Reason:         reason,
	}}}
}

func subscriptionError(code harmoniav1.ErrorCode, message string, retryable bool, subscriptionID string) *harmoniav1.Error {
	failure := protoError(code, message, retryable)
	failure.SubscriptionId = subscriptionID
	return failure
}

// joinPresence lists the connection in its scope and sends the scope's peers. Only a file has
// presence: it says who is on which string. Whoever follows some of its strings has it through the
// file's activity.
func (s *subscription) joinPresence() {
	g := s.c.g
	if g.cfg.Presence == nil || s.scope.GetKind() != kindFile && s.scope.GetKind() != kindFileActivity {
		return
	}
	person, err := s.person()
	if err != nil {
		// Without it, this person could see someone they may not, so they stay out of presence
		// until they subscribe again.
		if s.ctx.Err() == nil {
			g.log.WarnContext(s.ctx, "harmonia_presence_person_failed", "error", err)
		}
		return
	}
	// Before the subscription is in presenceLocal: from then on a refresh can send it the scope's
	// peers, and without a vendor team it would get all of them.
	s.mu.Lock()
	s.present = true
	s.peer.UserName, s.peer.VendorTeamID = person.Name, person.VendorTeamID
	peer := s.peer
	s.mu.Unlock()
	g.mu.Lock()
	local := g.presenceLocal[s.presenceKey]
	if local == nil {
		local = map[*subscription]struct{}{}
		g.presenceLocal[s.presenceKey] = local
	}
	local[s] = struct{}{}
	g.mu.Unlock()
	ctx, cancel := context.WithTimeout(s.ctx, presenceTimeout)
	defer cancel()
	if _, err := g.cfg.Presence.Put(ctx, s.presenceKey, peer); err != nil {
		g.log.WarnContext(s.ctx, "harmonia_presence_failed", "error", err)
	}
	s.pushPresence()
}

func (s *subscription) person() (Person, error) {
	ctx, cancel := context.WithTimeout(s.ctx, presenceTimeout)
	defer cancel()
	return s.c.g.cfg.People.Person(ctx, s.peer.UserID, s.scope.GetOrganizationId())
}

// refreshPerson looks the person up again, since they can join or leave a vendor team while
// connected.
func (s *subscription) refreshPerson() {
	g := s.c.g
	if g.cfg.Presence == nil {
		return
	}
	s.mu.Lock()
	present := s.present
	s.mu.Unlock()
	if !present {
		return
	}
	person, err := s.person()
	if err != nil {
		if s.ctx.Err() == nil {
			g.log.WarnContext(s.ctx, "harmonia_presence_person_failed", "error", err)
		}
		return
	}
	s.mu.Lock()
	changed := s.peer.UserName != person.Name || s.peer.VendorTeamID != person.VendorTeamID
	s.peer.UserName, s.peer.VendorTeamID = person.Name, person.VendorTeamID
	s.mu.Unlock()
	if changed {
		s.putPresence()
		s.pushPresence()
	}
}

// putPresence lists the subscription's latest peer, unless it left or went quiet.
func (s *subscription) putPresence() {
	s.mu.Lock()
	peer, listed := s.peer, s.present && !s.away
	s.mu.Unlock()
	if !listed || s.ctx.Err() != nil {
		return
	}
	g := s.c.g
	ctx, cancel := context.WithTimeout(s.ctx, presenceTimeout)
	defer cancel()
	if _, err := g.cfg.Presence.Put(ctx, s.presenceKey, peer); err != nil && s.ctx.Err() == nil {
		g.log.WarnContext(s.ctx, "harmonia_presence_failed", "error", err)
	}
}

func (s *subscription) leavePresence() {
	g := s.c.g
	if g.cfg.Presence == nil {
		return
	}
	s.mu.Lock()
	present := s.present
	s.present = false
	s.mu.Unlock()
	if !present {
		return
	}
	g.mu.Lock()
	if local := g.presenceLocal[s.presenceKey]; local != nil {
		delete(local, s)
		if len(local) == 0 {
			delete(g.presenceLocal, s.presenceKey)
		}
	}
	g.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), presenceTimeout)
	defer cancel()
	if err := g.cfg.Presence.Leave(ctx, s.presenceKey, s.c.id); err != nil {
		g.log.WarnContext(s.ctx, "harmonia_presence_failed", "error", err)
	}
}

// pushPresence reads the scope's peers and sends them when they changed since the last frame.
func (s *subscription) pushPresence() {
	g := s.c.g
	ctx, cancel := context.WithTimeout(s.ctx, presenceTimeout)
	defer cancel()
	peers, err := g.cfg.Presence.List(ctx, s.presenceKey)
	if err != nil {
		if s.ctx.Err() == nil {
			g.log.WarnContext(s.ctx, "harmonia_presence_failed", "error", err)
		}
		return
	}
	s.applyPresence(peers)
}

// applyPresence sends a scope's peers when they changed since the last frame.
func (s *subscription) applyPresence(peers []harmoniafeed.Peer) {
	if s.ctx.Err() != nil {
		return
	}
	s.mu.Lock()
	viewer := s.peer
	s.mu.Unlock()
	frame := &harmoniav1.Presence{SubscriptionId: s.id}
	var signature strings.Builder
	for _, peer := range peers {
		if !maySeePeer(viewer, peer) {
			continue
		}
		frame.Peers = append(frame.Peers, &harmoniav1.Peer{
			ConnectionId: peer.ConnectionID,
			UserId:       peer.UserID,
			UserName:     peer.UserName,
			KeyId:        peer.KeyID,
			Editing:      peer.Editing,
			ExpiresAt:    timestamppb.New(peer.ExpiresAt),
		})
		// Expiry moves on every refresh; only who is where counts as a change.
		signature.WriteString(peer.ConnectionID + "\x00" + peer.UserID + "\x00" + peer.UserName + "\x00" + peer.KeyID)
		if peer.Editing {
			signature.WriteString("\x00e")
		}
		signature.WriteString("\x01")
	}
	s.mu.Lock()
	changed := signature.String() != s.lastPresence
	s.lastPresence = signature.String()
	s.mu.Unlock()
	if changed {
		s.c.trySend(&harmoniav1.ServerMessage{Body: &harmoniav1.ServerMessage_Presence{Presence: frame}})
	}
}

// maySeePeer keeps the workspace's people, and other vendors, from a vendor: they see only the
// people in their own vendor team. Everyone else sees all of a file's readers.
func maySeePeer(viewer, peer harmoniafeed.Peer) bool {
	return viewer.VendorTeamID == "" || viewer.VendorTeamID == peer.VendorTeamID
}

// presenceRefresh is the one pending re-read of a scope's peers on this node.
type presenceRefresh struct {
	dirty bool // a change arrived after the current read started
}

// presenceChanged is called with a scope whose peers changed on any node. Changes to one scope
// are merged: one goroutine per scope waits presenceDebounce, reads the list once and hands it to
// every local subscriber, and reads again if more changes arrived meanwhile.
func (g *Gateway) presenceChanged(scope string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if len(g.presenceLocal[scope]) == 0 {
		return
	}
	if refresh := g.presenceRefreshes[scope]; refresh != nil {
		refresh.dirty = true
		return
	}
	refresh := &presenceRefresh{}
	g.presenceRefreshes[scope] = refresh
	go g.refreshPresence(scope, refresh)
}

// presencePace is how long changes to a scope with this many local subscribers are merged.
func presencePace(subscribers int) time.Duration {
	wait := presenceDebounce * time.Duration(subscribers*subscribers) / (presenceCrowd * presenceCrowd)
	return min(max(wait, presenceDebounce), presenceMaxWait)
}

func (g *Gateway) refreshPresence(scope string, refresh *presenceRefresh) {
	for {
		g.mu.Lock()
		crowd := len(g.presenceLocal[scope])
		g.mu.Unlock()
		time.Sleep(presencePace(crowd))
		g.mu.Lock()
		refresh.dirty = false
		subs := make([]*subscription, 0, len(g.presenceLocal[scope]))
		for sub := range g.presenceLocal[scope] {
			subs = append(subs, sub)
		}
		if len(subs) == 0 {
			delete(g.presenceRefreshes, scope)
			g.mu.Unlock()
			return
		}
		g.mu.Unlock()

		ctx, cancel := context.WithTimeout(context.Background(), presenceTimeout)
		peers, err := g.cfg.Presence.List(ctx, scope)
		cancel()
		if err != nil {
			g.log.Warn("harmonia_presence_failed", "subscriptions", len(subs), "error", err)
		} else {
			for _, sub := range subs {
				sub.applyPresence(peers)
			}
		}

		g.mu.Lock()
		if !refresh.dirty {
			delete(g.presenceRefreshes, scope)
			g.mu.Unlock()
			return
		}
		g.mu.Unlock()
	}
}

// updatePresence records a client's focus, which clients repeat while the page is in view: see
// updateQuietPresence. An update that changes nothing is dropped, and
// writes are limited per connection: over the limit, the latest focus of each subscription is
// written once the limiter allows.
func (c *connection) updatePresence(update *harmoniav1.PresenceUpdate) {
	if c.g.cfg.Presence == nil {
		return
	}
	c.presenceHeard.Store(time.Now().UnixNano())
	c.mu.Lock()
	sub := c.subs[update.GetSubscriptionId()]
	c.mu.Unlock()
	if sub == nil {
		return
	}
	keyID := update.GetKeyId()
	editing := update.GetEditing() && keyID != ""
	sub.mu.Lock()
	changed := sub.peer.KeyID != keyID || sub.peer.Editing != editing
	sub.peer.KeyID = keyID
	sub.peer.Editing = editing
	present := sub.present
	sub.mu.Unlock()
	if !changed || !present {
		return // joinPresence lists the latest state
	}

	c.presenceMu.Lock()
	c.presenceDirty[sub] = struct{}{}
	if c.presenceTimer != nil {
		c.presenceMu.Unlock()
		return // the pending write takes the latest focus
	}
	if delay := c.presenceLimiter.Reserve().Delay(); delay > 0 {
		c.presenceTimer = time.AfterFunc(delay, c.flushPresence)
		c.presenceMu.Unlock()
		return
	}
	c.presenceMu.Unlock()
	c.flushPresence()
}

// flushPresence writes the latest focus of every subscription with an unwritten update. Writes
// are serialized, so an older focus never lands after a newer one.
func (c *connection) flushPresence() {
	c.presenceFlushMu.Lock()
	defer c.presenceFlushMu.Unlock()
	c.presenceMu.Lock()
	dirty := c.presenceDirty
	c.presenceDirty = map[*subscription]struct{}{}
	c.presenceTimer = nil
	c.presenceMu.Unlock()
	for sub := range dirty {
		if sub.ctx.Err() != nil {
			continue
		}
		sub.putPresence()
	}
}

// updateQuietPresence unlists a client that stopped reporting its focus, and lists it again when
// it resumes. A lost connection is noticed this way long before its socket times out.
func (c *connection) updateQuietPresence() {
	heard := c.presenceHeard.Load()
	if heard == 0 {
		return
	}
	quiet := time.Since(time.Unix(0, heard)) > c.g.cfg.PresenceQuiet
	for _, sub := range c.subscriptions() {
		sub.mu.Lock()
		changed := sub.present && sub.away != quiet
		if changed {
			sub.away = quiet
		}
		sub.mu.Unlock()
		if !changed {
			continue
		}
		if !quiet {
			sub.putPresence()
			continue
		}
		ctx, cancel := context.WithTimeout(sub.ctx, presenceTimeout)
		err := c.g.cfg.Presence.Leave(ctx, sub.presenceKey, c.id)
		cancel()
		if err != nil && sub.ctx.Err() == nil {
			c.g.log.WarnContext(sub.ctx, "harmonia_presence_failed", "error", err)
		}
	}
}

// presenceLoop keeps the connection listed and re-reads its scopes, which also notices peers
// that expired on a node that died.
func (c *connection) presenceLoop() {
	ticker := time.NewTicker(c.g.cfg.PresenceRefresh)
	defer ticker.Stop()
	// On this goroutine too, so a refresh never lists a peer again just after it went quiet.
	quiet := time.NewTicker(c.g.cfg.PresenceQuiet / 4)
	defer quiet.Stop()
	for {
		select {
		case <-c.ctx.Done():
			return
		case <-quiet.C:
			c.updateQuietPresence()
			continue
		case <-ticker.C:
		}
		for _, sub := range c.subscriptions() {
			sub.mu.Lock()
			peer, listed := sub.peer, sub.present && !sub.away
			sub.mu.Unlock()
			if !listed {
				continue
			}
			ctx, cancel := context.WithTimeout(sub.ctx, presenceTimeout)
			_, err := c.g.cfg.Presence.Touch(ctx, sub.presenceKey, peer)
			cancel()
			if err != nil && sub.ctx.Err() == nil {
				c.g.log.WarnContext(sub.ctx, "harmonia_presence_failed", "error", err)
			}
			// Merged with the other connections in the scope, which come round as often.
			c.g.presenceChanged(sub.presenceKey)
		}
	}
}
