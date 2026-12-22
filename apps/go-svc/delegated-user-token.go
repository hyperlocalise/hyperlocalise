package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"time"
)

// A delegated user token lets the web app call go-svc for a person it has already signed in some
// other way, such as an MCP client. The web app mints it for one request
// (apps/hyperlocalise-web/src/lib/go-svc/go-svc-delegated-user-token.ts), and go-svc then applies
// that person's own role, team, project and locale access, as it does for a WorkOS session.
//
// It works only on routes of the workspace it names. authMiddleware is the only reader, so the
// sync gateway and the server-only routes never accept one.
const (
	delegatedUserTokenPrefix     = "hlu1."
	delegatedUserTokenKeyMessage = "go-svc-delegated-user"
	delegatedUserTokenMaxTTL     = 5 * time.Minute
	// delegatedUserTokenClockLeeway allows for the web app's clock running ahead of this one.
	delegatedUserTokenClockLeeway = 30 * time.Second
)

type delegatedUserToken struct {
	WorkOSUserID     string `json:"sub"`
	OrganizationSlug string `json:"org"`
	ExpiresAt        int64  `json:"exp"`
}

func isDelegatedUserToken(token string) bool {
	return strings.HasPrefix(token, delegatedUserTokenPrefix)
}

func delegatedUserTokenSignature(secret, encodedPayload string) []byte {
	key := hmac.New(sha256.New, []byte(secret))
	_, _ = key.Write([]byte(delegatedUserTokenKeyMessage))
	mac := hmac.New(sha256.New, key.Sum(nil))
	_, _ = mac.Write([]byte(encodedPayload))
	return mac.Sum(nil)
}

// verifyDelegatedUserToken checks the token and that the request is for the workspace it names.
func verifyDelegatedUserToken(r *http.Request, raw string, now time.Time) (AuthClaims, error) {
	invalid := newAuthError("invalid_delegated_token", "invalid access token")
	secret := os.Getenv("WORKOS_COOKIE_PASSWORD")
	encoded, signature, ok := strings.Cut(strings.TrimPrefix(raw, delegatedUserTokenPrefix), ".")
	if secret == "" || !ok || encoded == "" {
		return AuthClaims{}, invalid
	}
	provided, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || !hmac.Equal(provided, delegatedUserTokenSignature(secret, encoded)) {
		return AuthClaims{}, invalid
	}
	payload, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return AuthClaims{}, invalid
	}
	var token delegatedUserToken
	if err := json.Unmarshal(payload, &token); err != nil {
		return AuthClaims{}, invalid
	}
	expiresAt := time.Unix(token.ExpiresAt, 0)
	if !now.Before(expiresAt) || expiresAt.Sub(now) > delegatedUserTokenMaxTTL+delegatedUserTokenClockLeeway {
		return AuthClaims{}, newAuthError("delegated_token_expired", "invalid access token")
	}
	if !strings.HasPrefix(token.WorkOSUserID, "user_") {
		return AuthClaims{}, invalid
	}
	if token.OrganizationSlug == "" || r.PathValue("organizationSlug") != token.OrganizationSlug {
		return AuthClaims{}, newAuthError("delegated_token_wrong_workspace", "invalid access token")
	}
	return AuthClaims{UserID: token.WorkOSUserID, ExpiresAt: expiresAt}, nil
}
