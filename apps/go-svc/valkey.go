package main

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/internal/valkey"
)

// configureValkey returns nil until an endpoint URL or address is set.
func configureValkey(ctx context.Context) (*gosvcvalkey.Client, error) {
	cfg := gosvcvalkey.ConfigFromEnv()
	if !cfg.Enabled() {
		return nil, nil
	}
	client, err := gosvcvalkey.NewClient(cfg)
	if err != nil {
		return nil, err
	}
	if err := client.Ping(ctx); err != nil {
		client.Close()
		return nil, err
	}
	return client, nil
}

// membershipCacheStore returns a nil interface without Valkey. A nil *Client in the interface would
// not equal nil, and the membership lookup would call it.
func membershipCacheStore(client *gosvcvalkey.Client) publicauth.CacheStore {
	if client == nil {
		return nil
	}
	return client
}
