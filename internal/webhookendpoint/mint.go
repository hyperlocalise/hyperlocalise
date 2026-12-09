package webhookendpoint

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	// MintPath is the web app route that mints a signing secret: only the web app holds the
	// provider credentials master key the delivery worker decrypts it with.
	MintPath = "/api/internal/webhooks/signing-secret"
	// ServiceTokenHeader carries the HMAC of the WorkOS cookie password the web app checks.
	ServiceTokenHeader  = "X-Go-Svc-Research-Token"
	serviceTokenMessage = "go-svc-research"
	// SecretPrefix starts every Standard Webhooks signing secret.
	SecretPrefix     = "whsec_"
	mintTimeout      = 30 * time.Second
	mintMaxBodyBytes = 1 << 20
)

// Minter mints a signing secret and its encrypted form for the database.
type Minter interface {
	Mint(context.Context) (MintedSecret, error)
}

// MintedSecret is the plaintext secret, shown once, and the encrypted copy to store.
type MintedSecret struct {
	Secret    string          `json:"secret"`
	Encrypted json.RawMessage `json:"encrypted"`
}

type encryptedSecret struct {
	Algorithm  string `json:"algorithm"`
	KeyVersion int    `json:"keyVersion"`
	Ciphertext string `json:"ciphertext"`
	IV         string `json:"iv"`
	AuthTag    string `json:"authTag"`
}

// Doer sends the mint request; *http.Client is one.
type Doer interface {
	Do(*http.Request) (*http.Response, error)
}

// MintClient mints secrets from the web app.
type MintClient struct {
	baseURL        string
	cookiePassword string
	http           Doer
}

// MintClientConfig configures NewMintClient. HTTPClient defaults to one that never follows redirects.
type MintClientConfig struct {
	BaseURL        string
	CookiePassword string
	HTTPClient     Doer
}

// NewMintClient fails when the web base URL or the cookie password is missing.
func NewMintClient(cfg MintClientConfig) (*MintClient, error) {
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if baseURL == "" {
		return nil, errors.New("missing web base URL")
	}
	password := strings.TrimSpace(cfg.CookiePassword)
	if password == "" {
		return nil, errors.New("missing cookie password")
	}
	httpClient := cfg.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{
			Timeout: mintTimeout,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		}
	}
	return &MintClient{baseURL: baseURL, cookiePassword: password, http: httpClient}, nil
}

// Mint asks the web app for a new secret.
func (c *MintClient) Mint(ctx context.Context) (MintedSecret, error) {
	if c == nil {
		return MintedSecret{}, ErrSecretEncryptionFailed
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+MintPath, http.NoBody)
	if err != nil {
		return MintedSecret{}, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set(ServiceTokenHeader, ServiceToken(c.cookiePassword))
	res, err := c.http.Do(req)
	if err != nil {
		return MintedSecret{}, err
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, mintMaxBodyBytes))
	if err != nil {
		return MintedSecret{}, err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return MintedSecret{}, fmt.Errorf("web mint HTTP %d", res.StatusCode)
	}
	var minted MintedSecret
	if err := json.Unmarshal(raw, &minted); err != nil {
		return MintedSecret{}, fmt.Errorf("decode webhook secret mint: %w", err)
	}
	if err := minted.Validate(); err != nil {
		return MintedSecret{}, err
	}
	return minted, nil
}

// Validate checks the secret's prefix and that the encrypted copy is AES-256-GCM.
func (m MintedSecret) Validate() error {
	if !strings.HasPrefix(m.Secret, SecretPrefix) || len(m.Secret) <= len(SecretPrefix) {
		return ErrSecretEncryptionFailed
	}
	var stored encryptedSecret
	if err := json.Unmarshal(m.Encrypted, &stored); err != nil {
		return ErrSecretEncryptionFailed
	}
	if stored.Algorithm != "aes-256-gcm" || stored.KeyVersion < 1 ||
		stored.Ciphertext == "" || stored.IV == "" || stored.AuthTag == "" {
		return ErrSecretEncryptionFailed
	}
	return nil
}

// ServiceToken is the header value the web app's internal routes accept from Go services.
func ServiceToken(cookiePassword string) string {
	mac := hmac.New(sha256.New, []byte(cookiePassword))
	_, _ = mac.Write([]byte(serviceTokenMessage))
	return hex.EncodeToString(mac.Sum(nil))
}
