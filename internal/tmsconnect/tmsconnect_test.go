package tmsconnect

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/jackc/pgx/v5"
)

func TestFailureError(t *testing.T) {
	t.Parallel()

	err := &Failure{Status: http.StatusConflict, Code: "tms_not_connected", Message: "Reconnect Crowdin"}
	if err.Error() != "Reconnect Crowdin" {
		t.Fatalf("Error() = %q", err.Error())
	}
}

func TestHTTPClientStaysOnPublicAddresses(t *testing.T) {
	t.Parallel()
	reached := false
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true }))
	t.Cleanup(srv.Close)
	client := newHTTPClient()
	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, srv.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	res, err := client.Do(req)
	if err == nil {
		_ = res.Body.Close()
	}
	if err == nil || reached {
		t.Fatalf("a loopback address was reached: err = %v", err)
	}
	if err := client.CheckRedirect(req, []*http.Request{req}); !errors.Is(err, http.ErrUseLastResponse) {
		t.Fatalf("CheckRedirect() = %v, want the redirect not to be followed", err)
	}
}

func TestNew(t *testing.T) {
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", "")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	if got := New(""); got != nil {
		t.Fatalf("missing env: %#v", got)
	}

	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.example")
	got := New("cookie-password")
	if got == nil || got.Tokens == nil || got.HTTP == nil {
		t.Fatalf("configured: %#v", got)
	}
}

func TestTokenFailure(t *testing.T) {
	t.Parallel()

	conn := Connection{ProviderKind: "crowdin", DisplayName: "Crowdin"}
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   string
		wantMsg    string
	}{
		{
			name:       "client mint error keeps the web app message",
			err:        &tmsauth.Error{Status: http.StatusUnauthorized, Message: "Credential expired"},
			wantStatus: http.StatusConflict,
			wantCode:   "tms_not_connected",
			wantMsg:    "Credential expired",
		},
		{
			name:       "client mint error without a message asks to reconnect",
			err:        &tmsauth.Error{Status: http.StatusForbidden, Code: "tms_not_connected"},
			wantStatus: http.StatusConflict,
			wantCode:   "tms_not_connected",
			wantMsg:    "Reconnect Crowdin in Integrations, then try again",
		},
		{
			name:       "refused credentials are not a missing connection",
			err:        &tmsauth.Error{Status: http.StatusBadRequest, Code: "smartling_auth_invalid", Message: "Smartling refused the saved credentials."},
			wantStatus: http.StatusConflict,
			wantCode:   "smartling_auth_invalid",
			wantMsg:    "Smartling refused the saved credentials.",
		},
		{
			name:       "server mint error is unreachable",
			err:        &tmsauth.Error{Status: http.StatusBadGateway, Message: "web app down"},
			wantStatus: http.StatusBadGateway,
			wantCode:   "tms_unreachable",
			wantMsg:    "Could not reach Crowdin",
		},
		{
			name:       "plain mint error is unreachable",
			err:        errors.New("dial tcp: i/o timeout"),
			wantStatus: http.StatusBadGateway,
			wantCode:   "tms_unreachable",
			wantMsg:    "Could not reach Crowdin",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			assertFailure(t, tokenFailure(conn, tt.err), tt.wantStatus, tt.wantCode, tt.wantMsg)
		})
	}
}

func TestProviderFailure(t *testing.T) {
	t.Parallel()

	conn := Connection{ProviderKind: "smartling", DisplayName: "Smartling"}
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   string
		wantMsg    string
	}{
		{
			name:       "missing account uid",
			err:        tmscatalog.ErrAccountRequired,
			wantStatus: http.StatusConflict,
			wantCode:   "tms_account_required",
			wantMsg:    "Add your account UID to the Smartling connection in Integrations, then try again",
		},
		{
			name:       "unauthorized becomes not connected",
			err:        &tmscatalog.ProviderError{Status: http.StatusUnauthorized, Message: "Smartling: expired"},
			wantStatus: http.StatusConflict,
			wantCode:   "tms_request_failed",
			wantMsg:    "Smartling: expired",
		},
		{
			name:       "forbidden becomes not connected",
			err:        &tmscatalog.ProviderError{Status: http.StatusForbidden, Message: "Smartling: denied"},
			wantStatus: http.StatusConflict,
			wantCode:   "tms_request_failed",
			wantMsg:    "Smartling: denied",
		},
		{
			name:       "other provider errors stay bad gateway",
			err:        &tmscatalog.ProviderError{Status: http.StatusUnprocessableEntity, Message: "This Smartling glossary has no languages to export"},
			wantStatus: http.StatusBadGateway,
			wantCode:   "tms_request_failed",
			wantMsg:    "This Smartling glossary has no languages to export",
		},
		{
			name:       "transport errors hide internals",
			err:        errors.New("connection reset"),
			wantStatus: http.StatusBadGateway,
			wantCode:   "tms_unreachable",
			wantMsg:    "Could not reach Smartling",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			assertFailure(t, ProviderFailure(conn, tt.err), tt.wantStatus, tt.wantCode, tt.wantMsg)
		})
	}
}

func TestSmartlingProjectAccount(t *testing.T) {
	t.Parallel()

	accountID, projectID, err := smartlingProjectAccount(t.Context(), stubDB{row: scanRow{err: pgx.ErrNoRows}}, "org-1")
	if err != nil || accountID != "" || projectID != "" {
		t.Fatalf("no rows: %q %q %v", accountID, projectID, err)
	}
	accountID, projectID, err = smartlingProjectAccount(t.Context(), stubDB{row: scanRow{values: []any{"acc-1", "proj-1"}}}, "org-1")
	if err != nil || accountID != "acc-1" || projectID != "proj-1" {
		t.Fatalf("row: %q %q %v", accountID, projectID, err)
	}
}

func TestProvider(t *testing.T) {
	t.Parallel()

	conn := Connection{CredentialID: "cred-1", ProviderKind: "crowdin", DisplayName: "Crowdin"}
	_, err := (*Client)(nil).Provider(t.Context(), nil, conn, "org-1", "user-1")
	assertFailure(t, err, http.StatusServiceUnavailable, "tms_unavailable", "TMS imports are unavailable on this server")

	unavailable := &Client{Tokens: stubMinter{}}
	_, err = unavailable.Provider(t.Context(), nil, Connection{ProviderKind: "lokalise", DisplayName: "Lokalise"}, "org-1", "user-1")
	assertFailure(t, err, http.StatusNotImplemented, "tms_provider_unsupported", "Importing from Lokalise isn't supported yet")

	mintFail := &Client{Tokens: stubMinter{err: &tmsauth.Error{Status: http.StatusUnauthorized, Message: "Reconnect Crowdin"}}}
	_, err = mintFail.Provider(t.Context(), nil, conn, "org-1", "user-1")
	assertFailure(t, err, http.StatusConflict, "tms_not_connected", "Reconnect Crowdin")

	ok := &Client{Tokens: stubMinter{token: &tmsauth.AccessToken{
		BaseURL:     "https://api.crowdin.com/api/v2",
		HeaderName:  "Authorization",
		HeaderValue: "Bearer token",
	}}, HTTP: http.DefaultClient}
	provider, err := ok.Provider(t.Context(), nil, conn, "org-1", "user-1")
	if err != nil {
		t.Fatalf("supported: %v", err)
	}
	if provider == nil {
		t.Fatal("expected a Crowdin provider")
	}
}

func TestProviderSmartlingAccountBackfill(t *testing.T) {
	t.Parallel()

	conn := Connection{CredentialID: "cred-1", ProviderKind: "smartling", DisplayName: "Smartling"}
	accountID := "acc-token"
	withAccount := &Client{Tokens: stubMinter{token: &tmsauth.AccessToken{
		BaseURL:     "https://api.smartling.com",
		HeaderName:  "Authorization",
		HeaderValue: "Bearer token",
		AccountID:   &accountID,
	}}, HTTP: http.DefaultClient}
	provider, err := withAccount.Provider(t.Context(), stubDB{row: scanRow{err: errors.New("should not query projects")}}, conn, "org-1", "user-1")
	if err != nil || provider == nil {
		t.Fatalf("token account: %v %#v", err, provider)
	}

	missingAccount := &Client{Tokens: stubMinter{token: &tmsauth.AccessToken{
		BaseURL:     "https://api.smartling.com",
		HeaderName:  "Authorization",
		HeaderValue: "Bearer token",
	}}, HTTP: http.DefaultClient}
	_, err = missingAccount.Provider(t.Context(), stubDB{row: scanRow{err: errors.New("db down")}}, conn, "org-1", "user-1")
	if err == nil || err.Error() != "db down" {
		t.Fatalf("project lookup error: %v", err)
	}

	provider, err = missingAccount.Provider(t.Context(), stubDB{row: scanRow{values: []any{"acc-1", "proj-1"}}}, conn, "org-1", "user-1")
	if err != nil || provider == nil {
		t.Fatalf("backfill: %v %#v", err, provider)
	}

	provider, err = missingAccount.Provider(t.Context(), stubDB{row: scanRow{err: pgx.ErrNoRows}}, conn, "org-1", "user-1")
	if err != nil || provider == nil {
		t.Fatalf("no synced project: %v %#v", err, provider)
	}
}

func assertFailure(t *testing.T, err error, status int, code, message string) {
	t.Helper()
	var failure *Failure
	if !errors.As(err, &failure) || failure.Status != status || failure.Code != code || failure.Message != message {
		t.Fatalf("err = %#v (%v), want status=%d code=%q message=%q", failure, err, status, code, message)
	}
}

type stubMinter struct {
	token *tmsauth.AccessToken
	err   error
}

func (s stubMinter) Mint(context.Context, tmsauth.MintRequest) (*tmsauth.AccessToken, error) {
	return s.token, s.err
}

type scanRow struct {
	err    error
	values []any
}

func (r scanRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	if len(dest) != len(r.values) {
		return fmt.Errorf("scan dest %d values %d", len(dest), len(r.values))
	}
	for i, d := range dest {
		s, ok := r.values[i].(string)
		if !ok {
			return fmt.Errorf("scan dest %d: want string, got %T", i, r.values[i])
		}
		ptr, ok := d.(*string)
		if !ok {
			return fmt.Errorf("scan dest %d: want *string, got %T", i, d)
		}
		*ptr = s
	}
	return nil
}

type stubDB struct {
	row pgx.Row
}

func (db stubDB) QueryRow(context.Context, string, ...any) pgx.Row { return db.row }
