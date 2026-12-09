package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
)

// Signing secrets are minted by the web app, which holds the encryption key; see
// internal/webhookendpoint/mint.go. files-upload.go reuses the service token for its own calls.
const (
	webhookSigningSecretMintPath = webhookendpoint.MintPath
	goSvcServiceTokenHeader      = webhookendpoint.ServiceTokenHeader
)

type (
	webhookSecretMinter           = webhookendpoint.Minter
	mintedWebhookSigningSecret    = webhookendpoint.MintedSecret
	webhookMintDoer               = webhookendpoint.Doer
	webhookSecretMintClientConfig = webhookendpoint.MintClientConfig
)

func webAppBaseURLFromEnv() string {
	if value := strings.TrimSpace(os.Getenv("HYPERLOCALISE_WEB_INTERNAL_URL")); value != "" {
		return value
	}
	return strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL"))
}

func newWebhookSecretMinterFromEnv() webhookSecretMinter {
	client, err := newWebhookSecretMintClient(webhookSecretMintClientConfig{
		BaseURL:        webAppBaseURLFromEnv(),
		CookiePassword: os.Getenv("WORKOS_COOKIE_PASSWORD"),
	})
	if err != nil {
		slog.Warn("webhook secret mint disabled", "reason", err.Error())
		return nil
	}
	return client
}

func newWebhookSecretMintClient(cfg webhookSecretMintClientConfig) (*webhookendpoint.MintClient, error) {
	return webhookendpoint.NewMintClient(cfg)
}

func (s *postgresStore) mintWebhookSigningSecret(ctx context.Context) (mintedWebhookSigningSecret, error) {
	if s == nil || s.webhookSecrets == nil {
		return mintedWebhookSigningSecret{}, errWebhookSecretEncryptionFailed
	}
	minted, err := s.webhookSecrets.Mint(ctx)
	if err != nil {
		return mintedWebhookSigningSecret{}, fmt.Errorf("%w: %w", errWebhookSecretEncryptionFailed, err)
	}
	if err := minted.Validate(); err != nil {
		return mintedWebhookSigningSecret{}, err
	}
	return minted, nil
}

func goSvcServiceToken(cookiePassword string) string {
	return webhookendpoint.ServiceToken(cookiePassword)
}
