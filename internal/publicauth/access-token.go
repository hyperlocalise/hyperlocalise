package publicauth

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/workos/workos-go/v11"
)

const (
	accessTokenClockLeeway = 30 * time.Second
	workOSUserIDPrefix     = "user_"
)

type workosAccessTokenClaims struct {
	jwt.RegisteredClaims
	SessionID      string          `json:"sid"`
	OrganizationID string          `json:"org_id"`
	Act            json.RawMessage `json:"act"`
}

// SessionClaims is who a signed-in person's session or access token names.
type SessionClaims struct {
	UserID    string
	OrgID     string
	SessionID string
	// ExpiresAt is when a bearer access token stops being accepted. Zero for a session cookie.
	ExpiresAt time.Time
}

// SessionError is a rejected session or access token. Any other error means it could not be checked.
type SessionError struct {
	Reason  string
	Message string
}

func (e SessionError) Error() string { return e.Message }

func NewSessionError(reason, message string) error {
	return SessionError{Reason: reason, Message: message}
}

// AccessTokenVerifier checks WorkOS session access tokens against WorkOS's published keys.
type AccessTokenVerifier struct {
	ClientID   string
	APIBaseURL string
	JWKS       *JWKS
}

// NewAccessTokenVerifierFromEnv reads WORKOS_CLIENT_ID and the WorkOS API address. Without a
// client id it rejects every token.
func NewAccessTokenVerifierFromEnv() *AccessTokenVerifier {
	verifier := &AccessTokenVerifier{
		ClientID:   strings.TrimSpace(os.Getenv("WORKOS_CLIENT_ID")),
		APIBaseURL: WorkOSAPIBaseURL(),
	}
	if verifier.ClientID != "" {
		verifier.JWKS = NewJWKS(workos.GetJWKSURL(verifier.APIBaseURL, verifier.ClientID))
	}
	return verifier
}

// VerifyAccessToken checks a WorkOS access token and returns who it names.
func (v *AccessTokenVerifier) VerifyAccessToken(ctx context.Context, accessToken string) (SessionClaims, error) {
	accessToken = strings.TrimSpace(accessToken)
	if accessToken == "" {
		return SessionClaims{}, NewSessionError("missing_access_token", "invalid access token")
	}
	if v.ClientID == "" {
		return SessionClaims{}, NewSessionError("invalid_access_token", "invalid access token")
	}

	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(accessTokenClockLeeway),
	)
	claims := &workosAccessTokenClaims{}
	token, err := parser.ParseWithClaims(accessToken, claims, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		if strings.TrimSpace(kid) == "" {
			return nil, errors.New("missing kid")
		}
		if v.JWKS == nil {
			return nil, errors.New("jwks unavailable")
		}
		return v.JWKS.PublicKey(ctx, kid)
	})
	if err != nil || token == nil || !token.Valid {
		return SessionClaims{}, NewSessionError("invalid_access_token", "invalid access token")
	}

	// `iss` and the JWKS are shared by every WorkOS application in the
	// environment, so they pin the token; `client_id` and `aud` only name the
	// application (web or Iris desktop) and are not checked.
	if !IssuerAllowed(claims.Issuer, v.APIBaseURL, v.ClientID) {
		return SessionClaims{}, NewSessionError("invalid_access_token", "invalid access token")
	}
	if !strings.HasPrefix(claims.Subject, workOSUserIDPrefix) || claims.SessionID == "" {
		return SessionClaims{}, NewSessionError("invalid_access_token", "invalid access token")
	}
	if !actAllowed(claims.Act) {
		return SessionClaims{}, NewSessionError("invalid_access_token", "invalid access token")
	}

	return SessionClaims{
		UserID:    claims.Subject,
		OrgID:     claims.OrganizationID,
		SessionID: claims.SessionID,
		// Required by the parser, so never nil here.
		ExpiresAt: claims.ExpiresAt.Time,
	}, nil
}

// actAllowed accepts a missing `act` claim and the WorkOS impersonation shape,
// where `act.sub` names the impersonating admin (an email, not a user id).
// Agent registration JWTs put the claimed user id (`user_...`) in `act.sub`;
// those stay rejected so agent credentials cannot use this channel.
func actAllowed(raw json.RawMessage) bool {
	if len(raw) == 0 || string(raw) == "null" {
		return true
	}
	var act struct {
		Sub string `json:"sub"`
	}
	if err := json.Unmarshal(raw, &act); err != nil {
		return false
	}
	sub := strings.TrimSpace(act.Sub)
	return sub != "" && !strings.HasPrefix(sub, workOSUserIDPrefix)
}

// IssuerAllowed reports whether a token was issued by this WorkOS environment.
func IssuerAllowed(issuer, apiBaseURL, clientID string) bool {
	issuer = strings.TrimRight(strings.TrimSpace(issuer), "/")
	apiBaseURL = strings.TrimRight(strings.TrimSpace(apiBaseURL), "/")
	if issuer == "" || apiBaseURL == "" {
		return false
	}
	if issuer == apiBaseURL {
		return true
	}
	return issuer == apiBaseURL+"/"+clientID || issuer == apiBaseURL+"/user_management/"+clientID
}
