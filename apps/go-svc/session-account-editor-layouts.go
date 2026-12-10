package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// userEditorLayoutBodyLimit caps a saved layout. A layout is a small tree of
// tabsets; anything near this size isn't one.
const userEditorLayoutBodyLimit = 256 << 10

// userEditorLayoutMaxHiddenViews and userEditorLayoutMaxViewIDLength bound the
// hidden panel list; the editor has a few dozen panels at most.
const (
	userEditorLayoutMaxHiddenViews  = 64
	userEditorLayoutMaxViewIDLength = 64
)

var supportedUserEditorLayoutFamilies = map[string]struct{}{
	"strings": {},
	"visual":  {},
}

// userEditorLayout is someone's content editor layout for one family. Model is
// the dockable workspace's model as the browser saved it; the browser
// normalizes it on every read, so the server only checks that it's an object.
type userEditorLayout struct {
	Family      string          `json:"family"`
	Model       json.RawMessage `json:"model"`
	HiddenViews []string        `json:"hiddenViews"`
	UpdatedAt   time.Time       `json:"updatedAt"`
}

type userEditorLayoutPut struct {
	Model       json.RawMessage `json:"model"`
	HiddenViews []string        `json:"hiddenViews"`
}

func (api *sessionAccountAPI) registerEditorLayouts(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET /v1/me/editor-layouts/{family}", http.HandlerFunc(api.getEditorLayout))
	registerAuthenticated(mux, verifier, "PUT /v1/me/editor-layouts/{family}", http.HandlerFunc(api.putEditorLayout))
}

func (api *sessionAccountAPI) getEditorLayout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	family, ok := editorLayoutFamily(w, r)
	if !ok {
		return
	}
	userID, ok := api.loadUserID(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	layout := userEditorLayout{Family: family}
	var hiddenViews []byte
	err := api.pool.QueryRow(ctx, `
        select model, hidden_views, updated_at
        from user_editor_layouts
        where user_id = $1 and family = $2`,
		userID, family,
	).Scan(&layout.Model, &hiddenViews, &layout.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusOK, map[string]any{"layout": nil})
		return
	}
	if err != nil {
		logRequestFailure(r, "session_account_request_failed", "get_editor_layout", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "internal_error",
			"message": "An unexpected error occurred",
		})
		return
	}
	layout.HiddenViews = parseStoredHiddenViews(hiddenViews)
	writeJSON(w, http.StatusOK, map[string]any{"layout": layout})
}

func (api *sessionAccountAPI) putEditorLayout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{
			"error":   "forbidden",
			"message": "Cross-origin request denied",
		})
		return
	}
	family, ok := editorLayoutFamily(w, r)
	if !ok {
		return
	}
	userID, ok := api.loadUserID(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, userEditorLayoutBodyLimit)
	var body userEditorLayoutPut
	if err := readUserEditorLayoutBody(r, &body); err != nil || validateUserEditorLayout(body) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "invalid_editor_layout_payload",
			"message": "Invalid editor layout payload",
		})
		return
	}
	hiddenViews := body.HiddenViews
	if hiddenViews == nil {
		hiddenViews = []string{}
	}
	hiddenViewsJSON, err := json.Marshal(hiddenViews)
	if err != nil {
		logRequestFailure(r, "session_account_request_failed", "put_editor_layout", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "internal_error",
			"message": "An unexpected error occurred",
		})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	layout := userEditorLayout{Family: family, HiddenViews: hiddenViews}
	if err := api.pool.QueryRow(ctx, `
        insert into user_editor_layouts (user_id, family, model, hidden_views, updated_at)
        values ($1, $2, $3::jsonb, $4::jsonb, now())
        on conflict (user_id, family) do update set
            model = excluded.model,
            hidden_views = excluded.hidden_views,
            updated_at = excluded.updated_at
        returning model, updated_at`,
		userID, family, string(body.Model), string(hiddenViewsJSON),
	).Scan(&layout.Model, &layout.UpdatedAt); err != nil {
		logRequestFailure(r, "session_account_request_failed", "put_editor_layout", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "internal_error",
			"message": "An unexpected error occurred",
		})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"layout": layout})
}

func editorLayoutFamily(w http.ResponseWriter, r *http.Request) (string, bool) {
	family := r.PathValue("family")
	if _, ok := supportedUserEditorLayoutFamilies[family]; !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{
			"error":   "editor_layout_family_not_found",
			"message": "Editor layout family not found",
		})
		return "", false
	}
	return family, true
}

// loadUserID resolves the session's internal user id without loading the
// whole account, which layout reads and writes don't need.
func (api *sessionAccountAPI) loadUserID(w http.ResponseWriter, r *http.Request) (string, bool) {
	claims, ok := api.claims(w, r)
	if !ok {
		return "", false
	}
	if api.pool == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{
			"error":   "account_unavailable",
			"message": "Account is unavailable",
		})
		return "", false
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	var userID string
	err := api.pool.QueryRow(ctx, `select id::text from users where workos_user_id = $1`, claims.UserID).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{
			"error":   "account_not_found",
			"message": "Account not found",
		})
		return "", false
	}
	if err != nil {
		logRequestFailure(r, "session_account_request_failed", "load_user_id", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "internal_error",
			"message": "An unexpected error occurred",
		})
		return "", false
	}
	return userID, true
}

func readUserEditorLayoutBody(r *http.Request, dest *userEditorLayoutPut) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(dest); err != nil {
		return err
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return errors.New("trailing json")
	}
	return nil
}

func validateUserEditorLayout(body userEditorLayoutPut) error {
	var model map[string]json.RawMessage
	if len(body.Model) == 0 || json.Unmarshal(body.Model, &model) != nil || model == nil {
		return errors.New("model must be an object")
	}
	if len(body.HiddenViews) > userEditorLayoutMaxHiddenViews {
		return errors.New("too many hidden views")
	}
	for _, view := range body.HiddenViews {
		if view == "" || utf8.RuneCountInString(view) > userEditorLayoutMaxViewIDLength {
			return errors.New("invalid hidden view")
		}
	}
	return nil
}

func parseStoredHiddenViews(raw []byte) []string {
	views := []string{}
	if len(raw) == 0 {
		return views
	}
	if err := json.Unmarshal(raw, &views); err != nil || views == nil {
		return []string{}
	}
	return views
}
