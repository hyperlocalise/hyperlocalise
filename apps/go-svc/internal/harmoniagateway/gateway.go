// Package harmoniagateway is the Harmonia gateway (HL-1100): the production entry point for sync
// clients. It serves the protocol in proto/harmonia/v1 over WebSocket, with HTTP pull and push
// as a fallback where WebSocket is blocked.
//
// A connection opens with Hello, which carries the session access token; the client re-sends
// the token with Authenticate before it expires. A client subscribes to one file in one locale
// (a Scope). The gateway checks access with the editor's rules before it sends anything, sends a
// Snapshot and then Deltas from the feed reader (internal/harmoniafeed), or only the Deltas after
// a cursor the client already holds. Access is checked again every RecheckInterval, so a removed
// member or a vendor whose task ended stops receiving data within one interval.
//
// The gateway does not know the editor's rules or tables. Its caller supplies them through
// Authenticator, Authorizer and Store; go-svc's are in harmonia-gateway.go.
package harmoniagateway

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	// DefaultHeartbeatInterval is how often a client pings when idle. Load balancers close idle
	// connections after 60 s, so it stays well inside that.
	DefaultHeartbeatInterval = 20 * time.Second
	// DefaultIdleTimeout closes a connection that sent nothing, not even a Ping, for this long.
	DefaultIdleTimeout = 60 * time.Second
	// DefaultHelloTimeout is how long a new connection has to send Hello.
	DefaultHelloTimeout = 10 * time.Second
	// DefaultRecheckInterval is how often access is checked again on an open subscription.
	DefaultRecheckInterval = 30 * time.Second
	// DefaultWriteTimeout closes a connection whose socket does not take a frame in this long.
	DefaultWriteTimeout = 15 * time.Second
	// DefaultMaxFrameBytes caps one client frame. A Push of a long offline queue is the largest.
	DefaultMaxFrameBytes = 4 << 20
	// DefaultSendBuffer is how many frames may wait for a connection's socket. A subscription
	// that cannot hand its frames over falls behind the feed, which ends it (backpressure).
	DefaultSendBuffer = 64
	// DefaultSnapshotPageSize is how many records one Snapshot frame carries.
	DefaultSnapshotPageSize = 500
	// DefaultMaxConnections caps the connections and in-flight HTTP requests on one node.
	DefaultMaxConnections = 10000
	// DefaultMaxConnectionsPerUser caps one person's connections on one node: browser tabs and
	// Iris windows.
	DefaultMaxConnectionsPerUser = 32
	// DefaultMaxSubscriptionsPerConnection caps the scopes one connection may hold open.
	DefaultMaxSubscriptionsPerConnection = 64
	// DefaultMaxSubscriptionsPerOrganization caps one organization's subscriptions on one node,
	// so one workspace cannot take a node's capacity from the others.
	DefaultMaxSubscriptionsPerOrganization = 4000
	// DefaultPresenceQuiet leaves room for two lost reports from a client that repeats its focus
	// every 3 s.
	DefaultPresenceQuiet = 8 * time.Second
	// DefaultMaxPullWait caps how long an HTTP pull waits for a change.
	DefaultMaxPullWait = 25 * time.Second

	maxSubscriptionIDLength = 128
	maxScopeFieldLength     = 512
)

var (
	// ErrUnauthenticated is what an Authenticator returns for a token it does not accept.
	ErrUnauthenticated = errors.New("harmoniagateway: unauthenticated")
	// ErrPermissionDenied is what an Authorizer returns when the person may not read the scope.
	ErrPermissionDenied = errors.New("harmoniagateway: permission denied")
	// ErrNotFound is what an Authorizer returns when the scope does not exist.
	ErrNotFound = errors.New("harmoniagateway: not found")
)

// Identity is the person a token belongs to.
type Identity struct {
	// UserID is the local user id, the one records and presence carry.
	UserID    string
	SessionID string
	// ExpiresAt is when the token stops being accepted. The connection closes then unless the
	// client authenticates again.
	ExpiresAt time.Time
	// Credential is what the Authenticator verified, for the Authorizer. Opaque to the gateway.
	Credential any
}

// Authenticator verifies a session access token.
type Authenticator interface {
	// Authenticate returns ErrUnauthenticated for a token it does not accept.
	Authenticate(ctx context.Context, token string) (Identity, error)
}

// Authorizer decides whether a person may read a scope, with the editor's access rules.
type Authorizer interface {
	// Authorize returns nil, ErrPermissionDenied or ErrNotFound. Any other error is a failure to
	// decide; the gateway treats it as retryable and, on an open subscription, keeps the
	// subscription until a check succeeds or denies.
	Authorize(ctx context.Context, identity Identity, scope *harmoniav1.Scope) error
}

// Store reads a scope's rows.
type Store interface {
	// Snapshot reads every record in the scope and the Postgres snapshot (pg_current_snapshot())
	// it read them at, in one REPEATABLE READ transaction. It calls emit with pages of at most
	// pageSize records.
	Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error)
	// Changes turns feed changes of the scope's project into the scope's changes, in order. The
	// gateway has already handled reset markers and dropped changes for other locales.
	Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error)
}

// Feed is the feed reader (harmoniafeed.Feed, through FromFeed).
type Feed interface {
	Subscribe(ctx context.Context, organizationID, projectID, cursor string) (FeedSubscription, error)
}

// FeedSubscription is a harmoniafeed.Subscription.
type FeedSubscription interface {
	C() <-chan harmoniafeed.Batch
	Err() error
	Close()
}

// FromFeed adapts a harmoniafeed.Feed.
func FromFeed(feed *harmoniafeed.Feed) Feed { return feedAdapter{feed} }

type feedAdapter struct{ feed *harmoniafeed.Feed }

func (a feedAdapter) Subscribe(ctx context.Context, organizationID, projectID, cursor string) (FeedSubscription, error) {
	sub, err := a.feed.Subscribe(ctx, organizationID, projectID, cursor)
	if err != nil {
		return nil, err
	}
	return sub, nil
}

// Mutator applies pushed mutations. Without one, a push is answered with a retryable
// ERROR_CODE_UNAVAILABLE and clients keep their queues.
type Mutator interface {
	Push(ctx context.Context, identity Identity, client *harmoniav1.ClientInfo, push *harmoniav1.Push) (*harmoniav1.PushResult, error)
}

// Presence is harmoniafeed.Presence.
type Presence interface {
	Put(ctx context.Context, scope string, peer harmoniafeed.Peer) (harmoniafeed.Peer, error)
	Touch(ctx context.Context, scope string, peer harmoniafeed.Peer) (harmoniafeed.Peer, error)
	Leave(ctx context.Context, scope, connectionID string) error
	List(ctx context.Context, scope string) ([]harmoniafeed.Peer, error)
	Watch(ctx context.Context, changed func(scope string))
}

// Person is what presence shows of someone, and what decides whom they see in it.
type Person struct {
	// Name is empty when they have none. Never an email address: vendors read it.
	Name string
	// VendorTeamID is the vendor team they are in, or empty for the workspace's own people.
	VendorTeamID string
}

// People looks up a person in a workspace.
type People interface {
	Person(ctx context.Context, userID, organizationID string) (Person, error)
}

// Config configures a Gateway. Presence needs People. Authenticator, Authorizer, Store, Feed and Epoch are required.
type Config struct {
	Authenticator Authenticator
	Authorizer    Authorizer
	Store         Store
	Feed          Feed
	Mutator       Mutator
	Presence      Presence
	People        People
	// Epoch names the database's transaction id history. Change it after a restore or a
	// replication cutover, so clients holding older cursors re-snapshot.
	Epoch         string
	VersionPolicy harmonia.VersionPolicy
	// ServerVersion is sent in Welcome, for logs and bug reports.
	ServerVersion string
	// AllowJSON accepts the JSON debug encoding. Development only.
	AllowJSON bool

	HeartbeatInterval               time.Duration
	IdleTimeout                     time.Duration
	HelloTimeout                    time.Duration
	RecheckInterval                 time.Duration
	WriteTimeout                    time.Duration
	MaxFrameBytes                   int64
	SendBuffer                      int
	SnapshotPageSize                int
	MaxConnections                  int
	MaxConnectionsPerUser           int
	MaxSubscriptionsPerConnection   int
	MaxSubscriptionsPerOrganization int
	MaxPullWait                     time.Duration
	// PresenceRefresh is how often a connection's presence is refreshed and its scopes'
	// lists are re-read. Zero uses a third of harmoniafeed.DefaultPresenceTTL.
	PresenceRefresh time.Duration
	// PresenceQuiet is how long a client that reports its focus may go without repeating it
	// before its peers stop seeing it. The socket of a lost connection can stay open much longer.
	PresenceQuiet time.Duration
	Logger        *slog.Logger
}

// Gateway serves Harmonia clients. Mount ServeWebSocket, ServePull and ServePush, and call
// Shutdown before the process exits: http.Server.Shutdown does not close hijacked connections.
type Gateway struct {
	cfg Config
	log *slog.Logger

	mu            sync.Mutex
	closing       bool
	connections   map[*connection]struct{}
	requests      int // in-flight HTTP pulls and pushes
	perUser       map[string]int
	perOrg        map[string]int
	presenceLocal map[string]map[*subscription]struct{}
	// presenceRefreshes holds the scopes with a re-read of their peers pending; see
	// presenceChanged.
	presenceRefreshes map[string]*presenceRefresh
	watchCancel       context.CancelFunc
}

// New returns a Gateway. It starts watching presence when Presence is set.
func New(cfg Config) (*Gateway, error) {
	if cfg.Authenticator == nil || cfg.Authorizer == nil || cfg.Store == nil || cfg.Feed == nil {
		return nil, errors.New("harmoniagateway: authenticator, authorizer, store and feed are required")
	}
	if cfg.Presence != nil && cfg.People == nil {
		return nil, errors.New("harmoniagateway: presence needs people")
	}
	if _, err := (harmonia.Cursor{Epoch: cfg.Epoch, Snapshot: "1:1:"}).Encode(); err != nil {
		return nil, fmt.Errorf("harmoniagateway: epoch: %w", err)
	}
	if cfg.VersionPolicy.MinimumProtocol == harmoniav1.ProtocolVersion_PROTOCOL_VERSION_UNSPECIFIED {
		cfg.VersionPolicy.MinimumProtocol = harmonia.ProtocolVersion
	}
	setDefault(&cfg.HeartbeatInterval, DefaultHeartbeatInterval)
	setDefault(&cfg.IdleTimeout, DefaultIdleTimeout)
	setDefault(&cfg.HelloTimeout, DefaultHelloTimeout)
	setDefault(&cfg.RecheckInterval, DefaultRecheckInterval)
	setDefault(&cfg.WriteTimeout, DefaultWriteTimeout)
	setDefault(&cfg.MaxFrameBytes, DefaultMaxFrameBytes)
	setDefault(&cfg.SendBuffer, DefaultSendBuffer)
	setDefault(&cfg.SnapshotPageSize, DefaultSnapshotPageSize)
	setDefault(&cfg.MaxConnections, DefaultMaxConnections)
	setDefault(&cfg.MaxConnectionsPerUser, DefaultMaxConnectionsPerUser)
	setDefault(&cfg.MaxSubscriptionsPerConnection, DefaultMaxSubscriptionsPerConnection)
	setDefault(&cfg.MaxSubscriptionsPerOrganization, DefaultMaxSubscriptionsPerOrganization)
	setDefault(&cfg.MaxPullWait, DefaultMaxPullWait)
	setDefault(&cfg.PresenceRefresh, harmoniafeed.DefaultPresenceTTL/3)
	setDefault(&cfg.PresenceQuiet, DefaultPresenceQuiet)
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	g := &Gateway{
		cfg:           cfg,
		log:           cfg.Logger,
		connections:   map[*connection]struct{}{},
		perUser:       map[string]int{},
		perOrg:        map[string]int{},
		presenceLocal: map[string]map[*subscription]struct{}{},

		presenceRefreshes: map[string]*presenceRefresh{},
	}
	if cfg.Presence != nil {
		ctx, cancel := context.WithCancel(context.Background())
		g.watchCancel = cancel
		go cfg.Presence.Watch(ctx, g.presenceChanged)
	}
	return g, nil
}

func setDefault[T int | int64 | time.Duration](value *T, fallback T) {
	if *value <= 0 {
		*value = fallback
	}
}

// Register mounts the gateway's routes under prefix, for example "/v1/harmonia".
func (g *Gateway) Register(mux *http.ServeMux, prefix string) {
	mux.HandleFunc("GET "+prefix+"/connect", g.ServeWebSocket)
	mux.HandleFunc("POST "+prefix+"/pull", g.ServePull)
	mux.HandleFunc("POST "+prefix+"/push", g.ServePush)
}

// Shutdown stops taking connections and closes the open ones with "going away", so their
// clients reconnect to another node and resume from their cursors. It waits for them to close
// until ctx is done.
func (g *Gateway) Shutdown(ctx context.Context) {
	g.mu.Lock()
	g.closing = true
	open := make([]*connection, 0, len(g.connections))
	for c := range g.connections {
		open = append(open, c)
	}
	if g.watchCancel != nil {
		g.watchCancel()
	}
	g.mu.Unlock()
	for _, c := range open {
		c.closeWith(closeGoingAway, "server restarting")
	}
	for _, c := range open {
		select {
		case <-c.done:
		case <-ctx.Done():
			return
		}
	}
}

// Stats is a node's load, for health checks and metrics.
type Stats struct {
	Connections   int
	Requests      int
	Subscriptions int
}

// Stats reports the node's current load.
func (g *Gateway) Stats() Stats {
	g.mu.Lock()
	defer g.mu.Unlock()
	stats := Stats{Connections: len(g.connections), Requests: g.requests}
	for _, n := range g.perOrg {
		stats.Subscriptions += n
	}
	return stats
}

// admitRequest counts an HTTP request against the node's capacity.
func (g *Gateway) admitRequest() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.closing || len(g.connections)+g.requests >= g.cfg.MaxConnections {
		return false
	}
	g.requests++
	return true
}

func (g *Gateway) releaseRequest() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.requests--
}

// admitConnection counts a connection against the node's capacity, before the upgrade.
func (g *Gateway) admitConnection(c *connection) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.closing || len(g.connections)+g.requests >= g.cfg.MaxConnections {
		return false
	}
	g.connections[c] = struct{}{}
	return true
}

func (g *Gateway) releaseConnection(c *connection) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.connections, c)
}

// admitUser counts an authenticated connection against its person's limit.
func (g *Gateway) admitUser(userID string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.perUser[userID] >= g.cfg.MaxConnectionsPerUser {
		return false
	}
	g.perUser[userID]++
	return true
}

func (g *Gateway) releaseUser(userID string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.perUser[userID]--; g.perUser[userID] <= 0 {
		delete(g.perUser, userID)
	}
}

func (g *Gateway) admitOrganization(organizationID string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.perOrg[organizationID] >= g.cfg.MaxSubscriptionsPerOrganization {
		return false
	}
	g.perOrg[organizationID]++
	return true
}

func (g *Gateway) releaseOrganization(organizationID string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.perOrg[organizationID]--; g.perOrg[organizationID] <= 0 {
		delete(g.perOrg, organizationID)
	}
}

// validateScope checks that a scope names one file in one locale.
func validateScope(scope *harmoniav1.Scope) error {
	if scope == nil {
		return errors.New("scope is required")
	}
	fields := []struct{ name, value string }{
		{"organization_id", scope.GetOrganizationId()},
		{"project_id", scope.GetProjectId()},
		{"branch", scope.GetBranch()},
		{"file_id", scope.GetFileId()},
		{"locale", scope.GetLocale()},
	}
	for _, field := range fields {
		if field.value == "" {
			return fmt.Errorf("scope.%s is required", field.name)
		}
		if len(field.value) > maxScopeFieldLength {
			return fmt.Errorf("scope.%s is too long", field.name)
		}
	}
	return nil
}

// presenceScope is the Valkey presence key for a scope. Braces would break the key's hash tag.
func presenceScope(scope *harmoniav1.Scope) string {
	return fmt.Sprintf("%s/%s/%s/%s/%s", scope.GetOrganizationId(), scope.GetProjectId(),
		scope.GetBranch(), scope.GetFileId(), scope.GetLocale())
}

func protoError(code harmoniav1.ErrorCode, message string, retryable bool) *harmoniav1.Error {
	return &harmoniav1.Error{Code: code, Message: message, Retryable: retryable}
}

// accessError maps an Authorizer's answer to the frame a client gets.
func accessError(err error, subscriptionID string) *harmoniav1.Error {
	var out *harmoniav1.Error
	switch {
	case errors.Is(err, ErrPermissionDenied):
		out = protoError(harmoniav1.ErrorCode_ERROR_CODE_PERMISSION_DENIED, "you may not read this scope", false)
	case errors.Is(err, ErrNotFound):
		out = protoError(harmoniav1.ErrorCode_ERROR_CODE_NOT_FOUND, "scope not found", false)
	default:
		out = protoError(harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, "could not check access", true)
	}
	out.SubscriptionId = subscriptionID
	return out
}

func encodeCursor(epoch, snapshot string) (string, error) {
	return harmonia.Cursor{Epoch: epoch, Snapshot: snapshot}.Encode()
}

// decodeClientCursor reads a client's cursor, or says which Reset to answer it with.
func (g *Gateway) decodeClientCursor(value string) (string, harmoniav1.ResetReason) {
	cursor, err := harmonia.DecodeCursor(value)
	if err != nil {
		return "", harmoniav1.ResetReason_RESET_REASON_INVALID_CURSOR
	}
	if cursor.Epoch != g.cfg.Epoch {
		return "", harmoniav1.ResetReason_RESET_REASON_EPOCH_CHANGED
	}
	return cursor.Snapshot, harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED
}

// feedResetReason maps a feed error to the Reset a client gets, or UNSPECIFIED for none.
func feedResetReason(err error) harmoniav1.ResetReason {
	switch {
	case errors.Is(err, harmoniafeed.ErrCursorExpired):
		return harmoniav1.ResetReason_RESET_REASON_CURSOR_EXPIRED
	case errors.Is(err, harmoniafeed.ErrInvalidCursor):
		return harmoniav1.ResetReason_RESET_REASON_INVALID_CURSOR
	default:
		return harmoniav1.ResetReason_RESET_REASON_UNSPECIFIED
	}
}

// splitBatch takes a batch apart for one scope: the changes that may concern it, and whether a
// reset marker covers it. Locale-bound changes for other locales and keys of other branches are
// dropped here; the Store decides the rest.
func splitBatch(scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]harmoniafeed.Change, bool) {
	var out []harmoniafeed.Change
	for _, c := range changes {
		switch c.Kind {
		case harmoniafeed.KindReset:
			if c.Branch == "" || c.Branch == scope.GetBranch() {
				return nil, true
			}
		case harmoniafeed.KindTranslationKey:
			if c.Branch == "" || c.Branch == scope.GetBranch() {
				out = append(out, c)
			}
		case harmoniafeed.KindTranslation, harmoniafeed.KindTranslationComment, harmoniafeed.KindSegmentLock:
			if c.Locale == scope.GetLocale() {
				out = append(out, c)
			}
		}
	}
	return out, false
}
