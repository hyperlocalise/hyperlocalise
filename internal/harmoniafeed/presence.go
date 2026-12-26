package harmoniafeed

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sort"
	"strconv"
	"time"

	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/internal/valkey"
	valkeygo "github.com/valkey-io/valkey-go"
)

const (
	// DefaultPresenceTTL is how long a peer stays listed without a refresh. Gateways refresh
	// each connection well inside it, so a node that dies drops its peers within one TTL.
	DefaultPresenceTTL = 30 * time.Second
	// PresenceChannel carries the scope whose peers changed, so every node can push a fresh list.
	PresenceChannel = "harmonia:presence"
)

// Peer is one connection in a scope.
type Peer struct {
	ConnectionID string `json:"connectionId"`
	UserID       string `json:"userId"`
	UserName     string `json:"userName,omitempty"`
	// VendorTeamID is the vendor team the person is in, or empty for the workspace's own people.
	VendorTeamID string    `json:"vendorTeamId,omitempty"`
	KeyID        string    `json:"keyId,omitempty"`
	Editing      bool      `json:"editing,omitempty"`
	ExpiresAt    time.Time `json:"expiresAt"`
}

// Presence keeps who is in a scope, and which segment has their focus, in Valkey with TTLs, so
// every node sees the same list. It is never persisted. A scope is the gateway's subscription
// scope, for example a project, file and locale.
//
// Each scope is a hash of connection id to peer and a sorted set of connection id by expiry.
// Both keys share a hash tag, so the scripts work on a cluster.
type Presence struct {
	valkey *gosvcvalkey.Client
	ttl    time.Duration
	now    func() time.Time
	log    *slog.Logger
}

// NewPresence returns a Presence. ttl <= 0 uses DefaultPresenceTTL.
func NewPresence(client *gosvcvalkey.Client, ttl time.Duration, logger *slog.Logger) *Presence {
	if ttl <= 0 {
		ttl = DefaultPresenceTTL
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &Presence{valkey: client, ttl: ttl, now: time.Now, log: logger}
}

func presenceKeys(scope string) []string {
	base := "harmonia:presence:{" + scope + "}"
	return []string{base + ":peers", base + ":expiry"}
}

// putScript stores a peer and its expiry, and keeps both keys alive for one TTL past the newest.
var putScript = valkeygo.NewLuaScript(`
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
redis.call('ZADD', KEYS[2], ARGV[3], ARGV[1])
redis.call('PEXPIRE', KEYS[1], ARGV[4])
redis.call('PEXPIRE', KEYS[2], ARGV[4])
return 1`)

// listScript drops expired peers, then returns the rest.
var listScript = valkeygo.NewLuaScript(`
local expired = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
if #expired > 0 then
	redis.call('HDEL', KEYS[1], unpack(expired))
	redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
end
return redis.call('HVALS', KEYS[1])`)

// Put lists or refreshes a peer for one TTL and tells every node the scope changed.
func (p *Presence) Put(ctx context.Context, scope string, peer Peer) (Peer, error) {
	peer, err := p.put(ctx, scope, peer)
	if err != nil {
		return Peer{}, err
	}
	p.publish(ctx, scope)
	return peer, nil
}

// Touch refreshes a peer for one TTL without telling other nodes. Gateways call it on their
// refresh tick for a peer whose focus did not change, so a quiet scope sends no wake-ups.
func (p *Presence) Touch(ctx context.Context, scope string, peer Peer) (Peer, error) {
	return p.put(ctx, scope, peer)
}

func (p *Presence) put(ctx context.Context, scope string, peer Peer) (Peer, error) {
	if peer.ConnectionID == "" || peer.UserID == "" {
		return Peer{}, fmt.Errorf("harmoniafeed: presence needs a connection and a user")
	}
	peer.ExpiresAt = p.now().Add(p.ttl).UTC().Truncate(time.Millisecond)
	encoded, err := json.Marshal(peer)
	if err != nil {
		return Peer{}, err
	}
	client := p.valkey.Inner()
	if client == nil {
		return Peer{}, gosvcvalkey.ErrNotConnected
	}
	err = putScript.Exec(ctx, client, presenceKeys(scope), []string{
		peer.ConnectionID,
		string(encoded),
		strconv.FormatInt(peer.ExpiresAt.UnixMilli(), 10),
		strconv.FormatInt(p.ttl.Milliseconds(), 10),
	}).Error()
	if err != nil {
		return Peer{}, fmt.Errorf("harmoniafeed: put presence: %w", err)
	}
	return peer, nil
}

// Leave removes a connection from a scope.
func (p *Presence) Leave(ctx context.Context, scope, connectionID string) error {
	client := p.valkey.Inner()
	if client == nil {
		return gosvcvalkey.ErrNotConnected
	}
	keys := presenceKeys(scope)
	results := client.DoMulti(ctx,
		client.B().Hdel().Key(keys[0]).Field(connectionID).Build(),
		client.B().Zrem().Key(keys[1]).Member(connectionID).Build(),
	)
	for _, result := range results {
		if err := result.Error(); err != nil {
			return fmt.Errorf("harmoniafeed: leave presence: %w", err)
		}
	}
	p.publish(ctx, scope)
	return nil
}

// List returns the live peers in a scope, ordered by user then connection.
func (p *Presence) List(ctx context.Context, scope string) ([]Peer, error) {
	client := p.valkey.Inner()
	if client == nil {
		return nil, gosvcvalkey.ErrNotConnected
	}
	now := p.now()
	values, err := listScript.Exec(ctx, client, presenceKeys(scope), []string{
		strconv.FormatInt(now.UnixMilli(), 10),
	}).AsStrSlice()
	if err != nil {
		return nil, fmt.Errorf("harmoniafeed: list presence: %w", err)
	}
	peers := make([]Peer, 0, len(values))
	for _, value := range values {
		var peer Peer
		if err := json.Unmarshal([]byte(value), &peer); err != nil {
			return nil, fmt.Errorf("harmoniafeed: decode presence: %w", err)
		}
		peers = append(peers, peer)
	}
	sort.Slice(peers, func(i, j int) bool {
		if peers[i].UserID != peers[j].UserID {
			return peers[i].UserID < peers[j].UserID
		}
		return peers[i].ConnectionID < peers[j].ConnectionID
	})
	return peers, nil
}

// Watch calls changed with each scope whose peers changed on any node, until ctx is done.
// Expiry is not announced: gateways also re-list on their refresh tick.
func (p *Presence) Watch(ctx context.Context, changed func(scope string)) {
	for ctx.Err() == nil {
		client := p.valkey.Inner()
		if client == nil {
			// The Valkey client logs its own attempts to connect.
			select {
			case <-ctx.Done():
			case <-time.After(valkeyRetryDelay):
			}
			continue
		}
		err := client.Receive(ctx, client.B().Subscribe().Channel(PresenceChannel).Build(), func(msg valkeygo.PubSubMessage) {
			changed(msg.Message)
		})
		if ctx.Err() != nil {
			return
		}
		p.log.WarnContext(ctx, "harmonia_presence_subscribe_failed", "error", err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(valkeyRetryDelay):
		}
	}
}

func (p *Presence) publish(ctx context.Context, scope string) {
	client := p.valkey.Inner()
	if client == nil {
		return
	}
	if err := client.Do(ctx, client.B().Publish().Channel(PresenceChannel).Message(scope).Build()).Error(); err != nil {
		p.log.WarnContext(ctx, "harmonia_presence_publish_failed", "scope", scope, "error", err)
	}
}
