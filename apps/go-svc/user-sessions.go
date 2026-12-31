package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// Where a person is signed in: their WorkOS sessions, one for each browser and each Iris desktop
// app. They can end any but the one they are using. WorkOS holds the sessions; user_session_devices
// holds the computer behind each Iris. See docs/adr/2026-12-30-sign-out-other-devices-design.md.

const (
	userSessionRequestTimeout = 30 * time.Second
	userSessionBodyLimit      = 4 << 10
	maxSessionDeviceNameRunes = 100
	maxSessionPlatformBytes   = 32
	minEraseKeyBytes          = 43 // 32 random bytes in base64url
	maxEraseKeyBytes          = 128
)

type userSessionWorkos interface {
	ListActiveSessions(ctx context.Context, workosUserID string) ([]workosUserSession, error)
	RevokeSession(ctx context.Context, sessionID string) error
}

type userSessionAPI struct {
	pool   dictionaryPool
	workos userSessionWorkos
}

type userSessionDevice struct {
	Name     string `json:"name"`
	Platform string `json:"platform"`
}

type userSession struct {
	ID        string `json:"id"`
	IsCurrent bool   `json:"isCurrent"`
	// Device is the computer an Iris desktop app runs on. Null for a browser, and for an Iris that
	// is too old to say so.
	Device *userSessionDevice `json:"device"`
	// UserAgent is the browser the person signed in with. For Iris that is the browser it opened.
	UserAgent  *string `json:"userAgent"`
	SignedInAt string  `json:"signedInAt"`
}

func (api *userSessionAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET /v1/me/sessions", api.handle(api.list))
	registerAuthenticated(mux, verifier, "POST /v1/me/sessions/sign-out-others", api.handle(api.signOutOthers))
	registerAuthenticated(mux, verifier, "POST /v1/me/sessions/{sessionId}/sign-out", api.handle(api.signOutOne))
	registerAuthenticated(mux, verifier, "PUT /v1/me/session-device", api.handle(api.saveDevice))
	// Without a sign-in: Iris asks this once its session has ended. The key is the credential.
	mux.HandleFunc("POST /v1/ended-sessions/erase-choice", api.eraseChoice)
}

func (api *userSessionAPI) handle(fn func(http.ResponseWriter, *http.Request, AuthClaims)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeUserSessionError(w, http.StatusForbidden, "forbidden", "Cross-origin request denied")
			return
		}
		claims, ok := r.Context().Value(authContextKey{}).(AuthClaims)
		if !ok || claims.UserID == "" || claims.SessionID == "" {
			writeUserSessionError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
			return
		}
		if api.pool == nil || api.workos == nil {
			writeUserSessionError(w, http.StatusServiceUnavailable, "sessions_unavailable", "Sessions are unavailable")
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, userSessionBodyLimit)
		// Someone who closes the page must not leave a sign-out half done.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), userSessionRequestTimeout)
		defer cancel()
		fn(w, r.WithContext(ctx), claims)
	})
}

// list returns every place the person is signed in: this one first, then the newest.
func (api *userSessionAPI) list(w http.ResponseWriter, r *http.Request, claims AuthClaims) {
	active, ok := api.active(w, r, claims)
	if !ok {
		return
	}
	devices, err := api.devices(r.Context(), claims.UserID)
	if err != nil {
		writeUserSessionFailure(w, r, "devices", err)
		return
	}
	sessions := make([]userSession, 0, len(active))
	for _, session := range active {
		item := userSession{
			ID:         session.ID,
			IsCurrent:  session.ID == claims.SessionID,
			UserAgent:  session.UserAgent,
			SignedInAt: formatMemberTime(session.CreatedAt),
		}
		if device, found := devices[session.ID]; found {
			item.Device = &device
		}
		if item.IsCurrent {
			sessions = append([]userSession{item}, sessions...)
		} else {
			sessions = append(sessions, item)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

type signOutRequest struct {
	// EraseUnsent also deletes the changes that Iris has not sent yet.
	EraseUnsent bool `json:"eraseUnsent"`
}

func (api *userSessionAPI) signOutOne(w http.ResponseWriter, r *http.Request, claims AuthClaims) {
	var body signOutRequest
	if !readUserSessionBody(w, r, &body) {
		return
	}
	id := r.PathValue("sessionId")
	if id == claims.SessionID {
		writeUserSessionError(w, http.StatusConflict, "current_session", "Use Sign out to end the session you are using")
		return
	}
	active, ok := api.active(w, r, claims)
	if !ok {
		return
	}
	// Someone else's session looks like one that is not there.
	for _, session := range active {
		if session.ID != id {
			continue
		}
		if err := api.end(r.Context(), claims.UserID, id, body.EraseUnsent); err != nil {
			writeWorkosUnavailable(w, r, "sign_out", err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeUserSessionError(w, http.StatusNotFound, "session_not_found", "Session not found")
}

// signOutOthers ends every session but this one, and disconnects the person's MCP agents in every
// workspace.
func (api *userSessionAPI) signOutOthers(w http.ResponseWriter, r *http.Request, claims AuthClaims) {
	var body signOutRequest
	if !readUserSessionBody(w, r, &body) {
		return
	}
	active, ok := api.active(w, r, claims)
	if !ok {
		return
	}
	if _, err := api.pool.Exec(r.Context(), `
        update mcp_sessions set revoked_at = now(), updated_at = now()
        where revoked_at is null and user_id = (select id from users where workos_user_id = $1)`,
		claims.UserID); err != nil {
		writeUserSessionFailure(w, r, "disconnect_agents", err)
		return
	}
	var failed []error
	for _, session := range active {
		if session.ID == claims.SessionID {
			continue
		}
		if err := api.end(r.Context(), claims.UserID, session.ID, body.EraseUnsent); err != nil {
			failed = append(failed, err)
		}
	}
	if len(failed) > 0 {
		writeWorkosUnavailable(w, r, "sign_out_others", errors.Join(failed...))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// end revokes a session. What to erase is saved first, because Iris can ask as soon as its session
// ends, and is taken back when the session could not be ended: a later expiry must erase nothing.
func (api *userSessionAPI) end(ctx context.Context, workosUserID, sessionID string, eraseUnsent bool) error {
	if eraseUnsent {
		if err := api.setErase(ctx, workosUserID, sessionID, true); err != nil {
			return err
		}
	}
	err := api.workos.RevokeSession(ctx, sessionID)
	// It ended by itself a moment ago.
	if err == nil || isWorkosNotFoundError(err) {
		return nil
	}
	if eraseUnsent {
		// The request may have run out of time, and this must still happen.
		undo, cancel := context.WithTimeout(context.WithoutCancel(ctx), userSessionRequestTimeout)
		defer cancel()
		err = errors.Join(err, api.setErase(undo, workosUserID, sessionID, false))
	}
	return err
}

func (api *userSessionAPI) setErase(ctx context.Context, workosUserID, sessionID string, erase bool) error {
	_, err := api.pool.Exec(ctx, `
        update user_session_devices
        set erase_requested_at = case when $3 then now() end, updated_at = now()
        where workos_session_id = $2 and user_id = (select id from users where workos_user_id = $1)`,
		workosUserID, sessionID, erase)
	return err
}

func (api *userSessionAPI) active(w http.ResponseWriter, r *http.Request, claims AuthClaims) ([]workosUserSession, bool) {
	sessions, err := api.workos.ListActiveSessions(r.Context(), claims.UserID)
	if err != nil {
		writeWorkosUnavailable(w, r, "list", err)
		return nil, false
	}
	return sessions, true
}

func (api *userSessionAPI) devices(ctx context.Context, workosUserID string) (map[string]userSessionDevice, error) {
	rows, err := api.pool.Query(ctx, `
        select d.workos_session_id, d.device_name, d.platform
        from user_session_devices d
        join users u on u.id = d.user_id
        where u.workos_user_id = $1`, workosUserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	devices := map[string]userSessionDevice{}
	for rows.Next() {
		var id string
		var device userSessionDevice
		if err := rows.Scan(&id, &device.Name, &device.Platform); err != nil {
			return nil, err
		}
		devices[id] = device
	}
	return devices, rows.Err()
}

type saveSessionDeviceRequest struct {
	Name     string `json:"name"`
	Platform string `json:"platform"`
	EraseKey string `json:"eraseKey"`
}

// saveDevice is called by Iris after it signs in. It names the computer behind its session.
func (api *userSessionAPI) saveDevice(w http.ResponseWriter, r *http.Request, claims AuthClaims) {
	var body saveSessionDeviceRequest
	if !readUserSessionBody(w, r, &body) {
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" || utf8.RuneCountInString(name) > maxSessionDeviceNameRunes ||
		body.Platform == "" || len(body.Platform) > maxSessionPlatformBytes || !isEraseKey(body.EraseKey) {
		writeUserSessionError(w, http.StatusBadRequest, "invalid_session_device_payload", "Invalid session device payload")
		return
	}
	saved, err := api.pool.Exec(r.Context(), `
        insert into user_session_devices (workos_session_id, user_id, device_name, platform, erase_key_hash)
        select $2, id, $3, $4, $5 from users where workos_user_id = $1
        on conflict (workos_session_id) do update set
            device_name = excluded.device_name,
            platform = excluded.platform,
            erase_key_hash = excluded.erase_key_hash,
            updated_at = now()
        where user_session_devices.user_id = excluded.user_id`,
		claims.UserID, claims.SessionID, name, body.Platform, hashEraseKey(body.EraseKey))
	if err != nil {
		writeUserSessionFailure(w, r, "save_device", err)
		return
	}
	if saved.RowsAffected() == 0 {
		writeUserSessionError(w, http.StatusNotFound, "account_not_found", "Account not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// eraseChoice tells an Iris whose session ended whether the person chose to erase its unsent
// changes, and whose they are: other people's changes on that computer stay. An unknown key gets the
// same answer as "no".
func (api *userSessionAPI) eraseChoice(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.pool == nil {
		writeUserSessionError(w, http.StatusServiceUnavailable, "sessions_unavailable", "Sessions are unavailable")
		return
	}
	var body struct {
		EraseKey string `json:"eraseKey"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, userSessionBodyLimit)
	if !readUserSessionBody(w, r, &body) {
		return
	}
	if !isEraseKey(body.EraseKey) {
		writeUserSessionError(w, http.StatusBadRequest, "invalid_erase_key", "Invalid erase key")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), userSessionRequestTimeout)
	defer cancel()
	// The person's id, or null to keep everything.
	var eraseUserID *string
	err := api.pool.QueryRow(ctx, `
        select user_id::text from user_session_devices
        where erase_key_hash = $1 and erase_requested_at is not null`,
		hashEraseKey(body.EraseKey)).Scan(&eraseUserID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		writeUserSessionFailure(w, r, "erase_choice", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]*string{"eraseUserId": eraseUserID})
}

func isEraseKey(key string) bool {
	return len(key) >= minEraseKeyBytes && len(key) <= maxEraseKeyBytes
}

func hashEraseKey(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:])
}

func readUserSessionBody(w http.ResponseWriter, r *http.Request, out any) bool {
	if err := json.NewDecoder(r.Body).Decode(out); err != nil {
		writeUserSessionError(w, http.StatusBadRequest, "invalid_session_payload", "Invalid session payload")
		return false
	}
	return true
}

func writeUserSessionError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": code, "message": message})
}

func writeWorkosUnavailable(w http.ResponseWriter, r *http.Request, phase string, err error) {
	logRequestFailure(r, "user_session_request_failed", phase, err)
	writeUserSessionError(w, http.StatusBadGateway, "sign_in_service_unavailable", "The sign-in service could not be reached")
}

func writeUserSessionFailure(w http.ResponseWriter, r *http.Request, phase string, err error) {
	logRequestFailure(r, "user_session_request_failed", phase, err)
	writeUserSessionError(w, http.StatusInternalServerError, "internal_error", "Internal server error")
}
