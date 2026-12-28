package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const userAppearanceTimezoneMaxLength = 64

// Editor tip ids are short slugs such as "tour" or "nudge:grid+qa". The bounds
// keep one account's list small; the editor has far fewer tips than this.
const (
	userEditorTipsSeenMax    = 256
	userEditorTipIDMaxLength = 64
)

// defaultUserEditorDensity is the editor row size for accounts that save
// preferences for the first time. Rows that existed before the setting were
// backfilled to "comfortable" by the migration that added it.
const defaultUserEditorDensity = "compact"

// defaultUserEditorTextSize is the content editor's text size, in percent, until
// someone picks another.
const defaultUserEditorTextSize = 100

// defaultUserWeekStart leaves the first day of the week to the language in calendars, and to
// Reports' own Monday in Reports.
const defaultUserWeekStart = "auto"

// The web app's USER_WEEK_STARTS. Reports take the same days as `weekStart`.
var userWeekStarts = []string{defaultUserWeekStart, "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}

// The web app's USER_EDITOR_TEXT_SIZES.
var userEditorTextSizes = []int{100, 110, 125, 150, 175, 200}

// The bounds of the saved lists keep one account's row small. The web app has far fewer lists, and
// a list has far fewer columns.
const (
	userTableLayoutsMax          = 100
	userTableLayoutColumnsMax    = 200
	userTableLayoutIDMaxLength   = 128
	userTableLayoutColumnMaxSize = 10_000
)

// userTableLayout is how a person set up the columns of one list. The web app's TableColumnLayout.
type userTableLayout struct {
	// Order holds column ids. A column that is missing here keeps its usual place.
	Order []string `json:"order"`
	// Widths are in pixels, by column id.
	Widths map[string]float64 `json:"widths"`
	Hidden []string           `json:"hidden"`
	// Shown has the columns that are off until a person turns them on.
	Shown []string `json:"shown,omitempty"`
}

// The web app's SUPPORTED_APP_LOCALES; a web unit test compares the two lists.
var supportedUserAppearanceLocales = map[string]struct{}{
	"en":     {},
	"zh-CN":  {},
	"da-DK":  {},
	"nl-NL":  {},
	"fil-PH": {},
	"fr-FR":  {},
	"de-DE":  {},
	"it-IT":  {},
	"ja-JP":  {},
	"ko-KR":  {},
	"pt-BR":  {},
	"es-ES":  {},
	"th-TH":  {},
	"vi-VN":  {},
}

type userAppearancePreferences struct {
	Theme     string `json:"theme"`
	Locale    string `json:"locale"`
	Timezone  string `json:"timezone"`
	HourCycle string `json:"hourCycle"`
	// WeekStart is the first day of the week in calendars and Reports: a day such as "monday", or "auto".
	WeekStart     string `json:"weekStart"`
	EditorDensity string `json:"editorDensity"`
	EditorOneLine bool   `json:"editorOneLine"`
	// EditorTextSize is the size of sources and translations in the editor, in percent.
	EditorTextSize int `json:"editorTextSize"`
	// EditorTipsSeen lists what the person has already been shown, so it doesn't
	// repeat in another browser: content editor tips, and product news such as
	// "news:2026-12-26".
	EditorTipsSeen []string `json:"editorTipsSeen"`
	// TableRowSize is the row height of every list, or nil until the person picks one.
	TableRowSize *string `json:"tableRowSize"`
	// TableLayouts has the columns of the lists that the person changed, by list id.
	TableLayouts map[string]userTableLayout `json:"tableLayouts"`
}

// userAppearancePreferencesPatch is the PATCH body. The first day of the week and the
// editor fields are optional so clients that predate them keep the stored values.
type userAppearancePreferencesPatch struct {
	Theme          string  `json:"theme"`
	Locale         string  `json:"locale"`
	Timezone       string  `json:"timezone"`
	HourCycle      string  `json:"hourCycle"`
	WeekStart      *string `json:"weekStart"`
	EditorDensity  *string `json:"editorDensity"`
	EditorOneLine  *bool   `json:"editorOneLine"`
	EditorTextSize *int    `json:"editorTextSize"`
	// EditorTipsSeen is merged into the saved list, never replacing it, so two
	// browsers marking different tips at once both keep theirs.
	EditorTipsSeen []string `json:"editorTipsSeen"`
	TableRowSize   *string  `json:"tableRowSize"`
	// TableLayouts replaces the lists it names and keeps the others.
	TableLayouts map[string]userTableLayout `json:"tableLayouts"`
}

func (api *sessionAccountAPI) registerAppearance(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "PATCH /v1/me/preferences", http.HandlerFunc(api.patchAppearancePreferences))
}

func (api *sessionAccountAPI) patchAppearancePreferences(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{
			"error":   "forbidden",
			"message": "Cross-origin request denied",
		})
		return
	}
	account, ok := api.load(w, r)
	if !ok {
		return
	}
	var body userAppearancePreferencesPatch
	if err := readUserAppearancePreferencesBody(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "invalid_user_preferences_payload",
			"message": "Invalid user preferences payload",
		})
		return
	}
	body.Timezone = strings.TrimSpace(body.Timezone)
	if err := validateUserAppearancePreferences(body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "invalid_user_preferences_payload",
			"message": "Invalid user preferences payload",
		})
		return
	}
	tipsSeen := body.EditorTipsSeen
	if tipsSeen == nil {
		tipsSeen = []string{}
	}
	tableLayouts := body.TableLayouts
	if tableLayouts == nil {
		tableLayouts = map[string]userTableLayout{}
	}
	var saved userAppearancePreferences
	if err := api.pool.QueryRow(r.Context(), `
        insert into user_preferences (user_id, theme, locale, timezone, hour_cycle, editor_density, editor_one_line, editor_text_size, week_start, table_row_size, table_layouts, editor_tips_seen, updated_at)
        values (
            $1, $2, $3, $4, $5, coalesce($6::text, $8), coalesce($7::boolean, false), coalesce($11::integer, $12), coalesce($13::text, $14), $15::text, $16::jsonb,
            array(select distinct tip from unnest($9::text[]) as tip order by tip),
            now()
        )
        on conflict (user_id) do update set
            theme = excluded.theme,
            locale = excluded.locale,
            timezone = excluded.timezone,
            hour_cycle = excluded.hour_cycle,
            editor_density = coalesce($6::text, user_preferences.editor_density),
            editor_one_line = coalesce($7::boolean, user_preferences.editor_one_line),
            editor_text_size = coalesce($11::integer, user_preferences.editor_text_size),
            week_start = coalesce($13::text, user_preferences.week_start),
            table_row_size = coalesce($15::text, user_preferences.table_row_size),
            table_layouts = case
                when (select count(*) from jsonb_object_keys(user_preferences.table_layouts || $16::jsonb)) > $17
                    then user_preferences.table_layouts
                else user_preferences.table_layouts || $16::jsonb
            end,
            editor_tips_seen = array(
                select distinct tip
                from unnest(user_preferences.editor_tips_seen || $9::text[]) as tip
                order by tip
                limit $10
            ),
            updated_at = excluded.updated_at
        returning theme, locale, timezone, hour_cycle, week_start, editor_density, editor_one_line, editor_text_size, editor_tips_seen, table_row_size, table_layouts`,
		account.ID, body.Theme, body.Locale, body.Timezone, body.HourCycle,
		body.EditorDensity, body.EditorOneLine, defaultUserEditorDensity,
		tipsSeen, userEditorTipsSeenMax,
		body.EditorTextSize, defaultUserEditorTextSize,
		body.WeekStart, defaultUserWeekStart,
		body.TableRowSize, tableLayouts, userTableLayoutsMax,
	).Scan(&saved.Theme, &saved.Locale, &saved.Timezone, &saved.HourCycle, &saved.WeekStart, &saved.EditorDensity, &saved.EditorOneLine, &saved.EditorTextSize, &saved.EditorTipsSeen, &saved.TableRowSize, &saved.TableLayouts); err != nil {
		logRequestFailure(r, "session_account_request_failed", "update_appearance_preferences", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "internal_error",
			"message": "An unexpected error occurred",
		})
		return
	}
	account.Preferences = &saved
	writeJSON(w, http.StatusOK, account)
}

func readUserAppearancePreferencesBody(r *http.Request, dest *userAppearancePreferencesPatch) error {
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

func validateUserAppearancePreferences(body userAppearancePreferencesPatch) error {
	switch body.Theme {
	case "light", "dark", "system":
	default:
		return errors.New("invalid theme")
	}
	if _, ok := supportedUserAppearanceLocales[body.Locale]; !ok {
		return errors.New("invalid locale")
	}
	switch body.HourCycle {
	case "h12", "h23":
	default:
		return errors.New("invalid hour cycle")
	}
	if body.WeekStart != nil && !slices.Contains(userWeekStarts, *body.WeekStart) {
		return errors.New("invalid week start")
	}
	if body.EditorDensity != nil {
		switch *body.EditorDensity {
		case "comfortable", "compact":
		default:
			return errors.New("invalid editor density")
		}
	}
	if body.TableRowSize != nil {
		switch *body.TableRowSize {
		case "comfortable", "compact":
		default:
			return errors.New("invalid table row size")
		}
	}
	if err := validateUserTableLayouts(body.TableLayouts); err != nil {
		return err
	}
	if body.EditorTextSize != nil && !slices.Contains(userEditorTextSizes, *body.EditorTextSize) {
		return errors.New("invalid editor text size")
	}
	if len(body.EditorTipsSeen) > userEditorTipsSeenMax {
		return errors.New("too many editor tips")
	}
	for _, tip := range body.EditorTipsSeen {
		if !isUserEditorTipID(tip) {
			return errors.New("invalid editor tip")
		}
	}
	timezone := strings.TrimSpace(body.Timezone)
	if timezone == "" || utf8.RuneCountInString(timezone) > userAppearanceTimezoneMaxLength {
		return errors.New("invalid timezone")
	}
	if _, err := time.LoadLocation(timezone); err != nil {
		return err
	}
	return nil
}

func validateUserTableLayouts(layouts map[string]userTableLayout) error {
	if len(layouts) > userTableLayoutsMax {
		return errors.New("too many table layouts")
	}
	isID := func(id string) bool { return id != "" && len(id) <= userTableLayoutIDMaxLength }
	for list, layout := range layouts {
		if !isID(list) {
			return errors.New("invalid table id")
		}
		if max(len(layout.Order), len(layout.Hidden), len(layout.Shown), len(layout.Widths)) > userTableLayoutColumnsMax {
			return errors.New("too many table columns")
		}
		for column, width := range layout.Widths {
			if !isID(column) || width <= 0 || width > userTableLayoutColumnMaxSize {
				return errors.New("invalid table column width")
			}
		}
		for _, column := range slices.Concat(layout.Order, layout.Hidden, layout.Shown) {
			if !isID(column) {
				return errors.New("invalid table column id")
			}
		}
	}
	return nil
}

// isUserEditorTipID accepts lowercase slugs with the separators nudge ids use
// ("nudge:grid+qa"), so nothing else ends up in the list.
func isUserEditorTipID(tip string) bool {
	if tip == "" || len(tip) > userEditorTipIDMaxLength {
		return false
	}
	for _, c := range tip {
		switch {
		case c >= 'a' && c <= 'z', c >= '0' && c <= '9':
		case c == '_' || c == '-' || c == ':' || c == '+' || c == '.':
		default:
			return false
		}
	}
	return true
}

func loadUserAppearancePreferences(ctx context.Context, db dictionaryDB, userID string) (*userAppearancePreferences, error) {
	var preferences userAppearancePreferences
	err := db.QueryRow(ctx, `
        select theme, locale, timezone, hour_cycle, week_start, editor_density, editor_one_line, editor_text_size, editor_tips_seen, table_row_size, table_layouts
        from user_preferences
        where user_id = $1`,
		userID,
	).Scan(&preferences.Theme, &preferences.Locale, &preferences.Timezone, &preferences.HourCycle, &preferences.WeekStart, &preferences.EditorDensity, &preferences.EditorOneLine, &preferences.EditorTextSize, &preferences.EditorTipsSeen, &preferences.TableRowSize, &preferences.TableLayouts)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &preferences, nil
}
