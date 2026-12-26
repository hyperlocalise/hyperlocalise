package main

import (
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/internal/valkey"
)

// valkeyRetryInterval is how often go-svc tries to connect while Valkey is down at startup.
const valkeyRetryInterval = 15 * time.Second

// configureValkey returns nil until an endpoint URL or address is set. The client connects in the
// background, so go-svc starts while Valkey is down and works without its caches until then.
func configureValkey() (*gosvcvalkey.Client, error) {
	cfg := gosvcvalkey.ConfigFromEnv()
	if !cfg.Enabled() {
		return nil, nil
	}
	return gosvcvalkey.NewReconnecting(cfg, valkeyRetryInterval, slog.Default())
}

// membershipCacheStore returns a nil interface without Valkey. A nil *Client in the interface would
// not equal nil, and the membership lookup would call it.
func membershipCacheStore(client *gosvcvalkey.Client) publicauth.CacheStore {
	if client == nil {
		return nil
	}
	return client
}
