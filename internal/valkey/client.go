package valkey

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync/atomic"
	"time"

	valkeygo "github.com/valkey-io/valkey-go"
)

var (
	// ErrNil is returned by Get when the key does not exist.
	ErrNil = errors.New("valkey: nil")
	// ErrNotConnected is returned until a Client from NewReconnecting first connects.
	ErrNotConnected = errors.New("valkey: not connected")
)

// Client is one service's Valkey connection.
type Client struct {
	inner atomic.Pointer[valkeygo.Client]
	stop  context.CancelFunc // ends NewReconnecting's attempts
	done  chan struct{}
}

// NewClient opens a Valkey client from cfg. The caller must Close it.
func NewClient(cfg Config) (*Client, error) {
	opt, err := cfg.ClientOption()
	if err != nil {
		return nil, err
	}
	inner, err := valkeygo.NewClient(opt)
	if err != nil {
		return nil, fmt.Errorf("valkey: connect: %w", err)
	}
	client := &Client{}
	client.inner.Store(&inner)
	return client, nil
}

// NewReconnecting returns at once and connects in the background, trying every interval until it
// succeeds. Until then Inner returns nil and commands return ErrNotConnected. For a service that
// can run without Valkey. The caller must Close it.
func NewReconnecting(cfg Config, interval time.Duration, log *slog.Logger) (*Client, error) {
	if _, err := cfg.ClientOption(); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	client := &Client{stop: cancel, done: make(chan struct{})}
	go func() {
		defer close(client.done)
		for attempt := 1; ; attempt++ {
			connected, err := NewClient(cfg)
			if err == nil {
				client.inner.Store(connected.inner.Load())
				log.Info("valkey_connected", "attempts", attempt)
				return
			}
			log.Warn("valkey_connect_failed", "attempts", attempt, "retry_in_ms", interval.Milliseconds(), "error", err)
			select {
			case <-ctx.Done():
				return
			case <-time.After(interval):
			}
		}
	}()
	return client, nil
}

// Close releases connections. It is safe on a nil Client.
func (c *Client) Close() {
	if c == nil {
		return
	}
	if c.stop != nil {
		c.stop()
		<-c.done
	}
	if inner := c.Inner(); inner != nil {
		inner.Close()
	}
}

// Inner returns the underlying valkey-go client for command builders and Do, or nil when there is
// no connection yet.
func (c *Client) Inner() valkeygo.Client {
	if c == nil {
		return nil
	}
	if inner := c.inner.Load(); inner != nil {
		return *inner
	}
	return nil
}

// Get retrieves a cache value. Missing keys return ErrNil.
func (c *Client) Get(ctx context.Context, key string) (string, error) {
	inner := c.Inner()
	if inner == nil {
		return "", ErrNotConnected
	}
	value, err := inner.Do(ctx, inner.B().Get().Key(key).Build()).ToString()
	if valkeygo.IsValkeyNil(err) {
		return "", ErrNil
	}
	return value, err
}

// GetMany reads several keys in one round trip. The result has no entry for a missing key.
func (c *Client) GetMany(ctx context.Context, keys ...string) (map[string]string, error) {
	inner := c.Inner()
	if inner == nil {
		return nil, ErrNotConnected
	}
	commands := make(valkeygo.Commands, len(keys))
	for i, key := range keys {
		commands[i] = inner.B().Get().Key(key).Build()
	}
	values := make(map[string]string, len(keys))
	for i, result := range inner.DoMulti(ctx, commands...) {
		value, err := result.ToString()
		if valkeygo.IsValkeyNil(err) {
			continue
		}
		if err != nil {
			return nil, err
		}
		values[keys[i]] = value
	}
	return values, nil
}

// Publish sends messages to a channel in one round trip.
func (c *Client) Publish(ctx context.Context, channel string, messages ...string) error {
	inner := c.Inner()
	if inner == nil {
		return ErrNotConnected
	}
	commands := make(valkeygo.Commands, len(messages))
	for i, message := range messages {
		commands[i] = inner.B().Publish().Channel(channel).Message(message).Build()
	}
	for _, result := range inner.DoMulti(ctx, commands...) {
		if err := result.Error(); err != nil {
			return err
		}
	}
	return nil
}

// Set stores a cache value with an expiration in one command.
func (c *Client) Set(ctx context.Context, key, value string, ttl time.Duration) error {
	inner := c.Inner()
	if inner == nil {
		return ErrNotConnected
	}
	return inner.Do(ctx, inner.B().Set().Key(key).Value(value).Px(ttl).Build()).Error()
}

// Incr increments a key by one and returns the new value. Missing keys start at 0.
func (c *Client) Incr(ctx context.Context, key string) (int64, error) {
	inner := c.Inner()
	if inner == nil {
		return 0, ErrNotConnected
	}
	return inner.Do(ctx, inner.B().Incr().Key(key).Build()).AsInt64()
}

// IncrByWithTTL increments a key and assigns its expiry atomically when the key
// is created. This prevents concurrent first writers from overwriting counts.
func (c *Client) IncrByWithTTL(ctx context.Context, key string, units int, ttl time.Duration) (int64, error) {
	inner := c.Inner()
	if inner == nil {
		return 0, ErrNotConnected
	}
	const script = `local value = redis.call('INCRBY', KEYS[1], ARGV[1]); if value == tonumber(ARGV[1]) then redis.call('PEXPIRE', KEYS[1], ARGV[2]); end; return value`
	return inner.Do(ctx, inner.B().Eval().Script(script).Numkeys(1).Key(key).Arg(fmt.Sprint(units), fmt.Sprint(ttl.Milliseconds())).Build()).AsInt64()
}

// Del removes a key. It is safe on a nil Client.
func (c *Client) Del(ctx context.Context, key string) error {
	inner := c.Inner()
	if inner == nil {
		return ErrNotConnected
	}
	return inner.Do(ctx, inner.B().Del().Key(key).Build()).Error()
}

// Ping sends PING and returns a protocol or transport error.
func (c *Client) Ping(ctx context.Context) error {
	inner := c.Inner()
	if inner == nil {
		return ErrNotConnected
	}
	if err := inner.Do(ctx, inner.B().Ping().Build()).Error(); err != nil {
		return fmt.Errorf("valkey: ping: %w", err)
	}
	return nil
}
