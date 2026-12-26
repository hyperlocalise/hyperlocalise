// Package tmsconnect connects to the TMS of a workspace: it finds the connected one, gets a token for
// it from the web app and says what went wrong in words for the person.
package tmsconnect

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicnet"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/jackc/pgx/v5"
)

// requestTimeout covers the export of a large resource.
const requestTimeout = 10 * time.Minute

// DB is a pool or a transaction.
type DB interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// TokenMinter is tmsauth.Client; tests replace it.

type TokenMinter interface {
	Mint(ctx context.Context, request tmsauth.MintRequest) (*tmsauth.AccessToken, error)
}

// Client connects to the TMS of a workspace.
type Client struct {
	Tokens TokenMinter
	HTTP   tmscatalog.HTTPDoer
}

// New returns nil when the web app can't be reached for tokens. Provider then says that TMS imports
// are unavailable. cookiePassword is WORKOS_COOKIE_PASSWORD.
func New(cookiePassword string) *Client {
	client, err := tmsauth.NewClient(tmsauth.Config{
		BaseURL:        tmsauth.BaseURLFromEnv(),
		CookiePassword: cookiePassword,
	})
	if err != nil {
		slog.Warn("tms_imports_disabled", "reason", err.Error())
		return nil
	}
	return &Client{Tokens: client, HTTP: newHTTPClient()}
}

// newHTTPClient calls the TMS. A workspace chooses its TMS's address, and the
// TMS answers with links to download from, so only public addresses are dialled
// and a redirect is returned as the response instead of followed.
func newHTTPClient() *http.Client {
	return &http.Client{
		Timeout:       requestTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{
			DialContext:         publicnet.DialContext,
			ForceAttemptHTTP2:   true,
			IdleConnTimeout:     90 * time.Second,
			TLSHandshakeTimeout: 10 * time.Second,
		},
	}
}

// Connection is a TMS credential of a workspace.
type Connection struct {
	CredentialID string `json:"credentialId"`
	ProviderKind string `json:"providerKind"`
	DisplayName  string `json:"displayName"`
}

// Failure is a TMS problem before a resource-specific failure wraps it.
type Failure struct {
	// Status is the HTTP status of a request that failed for it.
	Status        int
	Code, Message string
}

func (e *Failure) Error() string { return e.Message }

// Active is the workspace's most recently updated TMS credential,
// which is the one the web app treats as active. Nil when none is connected.
func Active(ctx context.Context, db DB, organizationID string) (*Connection, error) {
	var conn Connection
	err := db.QueryRow(ctx, `select id::text, provider_kind::text, display_name from organization_external_tms_provider_credentials where organization_id=$1 order by updated_at desc limit 1`, organizationID).Scan(&conn.CredentialID, &conn.ProviderKind, &conn.DisplayName)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &conn, nil
}

// Provider mints a token as the acting user (Crowdin can hold per-user
// connections) and returns the catalog for the connected TMS.
func (t *Client) Provider(ctx context.Context, db DB, conn Connection, organizationID, userID string) (tmscatalog.Provider, error) {
	if t == nil {
		return nil, &Failure{http.StatusServiceUnavailable, "tms_unavailable", "TMS imports are unavailable on this server"}
	}
	if !tmscatalog.Supported(conn.ProviderKind) {
		return nil, &Failure{http.StatusNotImplemented, "tms_provider_unsupported", fmt.Sprintf("Importing from %s isn't supported yet", conn.DisplayName)}
	}
	credentials, err := t.Credentials(ctx, db, conn, organizationID, userID)
	if err != nil {
		return nil, err
	}
	return tmscatalog.New(conn.ProviderKind, credentials, t.HTTP)
}

// Credentials mints a short-lived token from the web app as the acting user.
// Our Go services never hold the stored credential or the key that encrypts it.
func (t *Client) Credentials(ctx context.Context, db DB, conn Connection, organizationID, userID string) (tmscatalog.Credentials, error) {
	token, err := t.Tokens.Mint(ctx, tmsauth.MintRequest{
		OrganizationID: organizationID,
		ProviderKind:   conn.ProviderKind,
		CredentialID:   conn.CredentialID,
		ActorUserID:    userID,
	})
	if err != nil {
		return tmscatalog.Credentials{}, tokenFailure(conn, err)
	}
	credentials := tmscatalog.Credentials{
		BaseURL:     token.BaseURL,
		HeaderName:  token.HeaderName,
		HeaderValue: token.HeaderValue,
		AuthMode:    token.AuthMode,
	}
	if token.AccountID != nil {
		credentials.AccountID = strings.TrimSpace(*token.AccountID)
	}
	if strings.EqualFold(conn.ProviderKind, "smartling") && credentials.AccountID == "" {
		credentials.AccountID, credentials.ProjectID, err = smartlingProjectAccount(ctx, db, organizationID)
		if err != nil {
			return tmscatalog.Credentials{}, err
		}
	}
	return credentials, nil
}

// smartlingProjectAccount reads a synced Smartling project, as the web app does
// when the credential has no account UID: its cached accountUid, or its project
// ID for Smartling to resolve.
func smartlingProjectAccount(ctx context.Context, db DB, organizationID string) (accountID, projectID string, err error) {
	err = db.QueryRow(ctx, `select coalesce(provider_metadata->>'accountUid', ''), coalesce(external_project_id, '') from projects where organization_id=$1 and external_provider_kind='smartling' order by (provider_metadata->>'accountUid' is null), created_at desc limit 1`, organizationID).Scan(&accountID, &projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return accountID, projectID, err
}

func tokenFailure(conn Connection, err error) error {
	var mintErr *tmsauth.Error
	if errors.As(err, &mintErr) && mintErr.Status >= 400 && mintErr.Status < 500 {
		message := strings.TrimSpace(mintErr.Message)
		if message == "" {
			message = fmt.Sprintf("Reconnect %s in Integrations, then try again", conn.DisplayName)
		}
		// Kept apart from "no TMS": the lists of a workspace with no TMS are simply empty, but
		// one whose saved credentials stopped working has to be told.
		if strings.HasSuffix(mintErr.Code, "_auth_invalid") {
			return &Failure{http.StatusConflict, mintErr.Code, message}
		}
		return &Failure{http.StatusConflict, "tms_not_connected", message}
	}
	slog.Error("tms_token_mint_failed", "provider", conn.ProviderKind, "error", err)
	return &Failure{http.StatusBadGateway, "tms_unreachable", fmt.Sprintf("Could not reach %s", conn.DisplayName)}
}

// ProviderFailure keeps the TMS's own message when it refused us, and hides
// transport details otherwise.
func ProviderFailure(conn Connection, err error) error {
	if errors.Is(err, tmscatalog.ErrAccountRequired) {
		return &Failure{http.StatusConflict, "tms_account_required", fmt.Sprintf("Add your account UID to the %s connection in Integrations, then try again", conn.DisplayName)}
	}
	if providerErr, ok := errors.AsType[*tmscatalog.ProviderError](err); ok {
		status := http.StatusBadGateway
		if providerErr.Status == http.StatusUnauthorized || providerErr.Status == http.StatusForbidden {
			status = http.StatusConflict
		}
		return &Failure{status, "tms_request_failed", providerErr.Error()}
	}
	slog.Error("tms_request_failed", "provider", conn.ProviderKind, "error", err)
	return &Failure{http.StatusBadGateway, "tms_unreachable", fmt.Sprintf("Could not reach %s", conn.DisplayName)}
}
