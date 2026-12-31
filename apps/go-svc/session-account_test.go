package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func sessionAccountRequest(api *sessionAccountAPI, claims AuthClaims, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: claims})
	var req *http.Request
	if body == "" {
		req = httptest.NewRequest(method, path, nil)
	} else {
		req = httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
	}
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestSessionAccountGet(t *testing.T) {
	t.Run("unauthenticated", func(t *testing.T) {
		mux := http.NewServeMux()
		(&sessionAccountAPI{}).register(mux, stubSessionVerifier{})
		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("unconfigured database", func(t *testing.T) {
		rec := sessionAccountRequest(&sessionAccountAPI{}, AuthClaims{UserID: "user_1"}, http.MethodGet, "/v1/me", "")
		require.Equal(t, http.StatusServiceUnavailable, rec.Code)
		require.Contains(t, rec.Body.String(), "account_unavailable")
	})

	t.Run("unknown user", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		rec := sessionAccountRequest(&sessionAccountAPI{pool: scope.Pool}, AuthClaims{UserID: "user_missing"}, http.MethodGet, "/v1/me", "")
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), "account_not_found")
	})

	t.Run("returns profile and default preferences", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		rec := sessionAccountRequest(&sessionAccountAPI{pool: scope.Pool}, AuthClaims{UserID: scope.WorkOSUserID}, http.MethodGet, "/v1/me", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Equal(t, scope.UserID, body.ID)
		require.Equal(t, false, body.NotificationPreferences["emailEnabled"])
		require.Equal(t, "digest", body.NotificationPreferences["emailFormat"])
		require.Nil(t, body.Preferences)
		require.WithinDuration(t, time.Now(), body.CreatedAt, time.Hour)
	})
}

func TestSessionAccountPatchPreferences(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}

	rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/notification-preferences", `{"emailEnabled":true,"emailFormat":"immediate"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body sessionAccount
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, true, body.NotificationPreferences["emailEnabled"])
	require.Equal(t, "immediate", body.NotificationPreferences["emailFormat"])

	again := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me", "")
	require.Equal(t, http.StatusOK, again.Code)
	require.NoError(t, json.Unmarshal(again.Body.Bytes(), &body))
	require.Equal(t, true, body.NotificationPreferences["emailEnabled"])
	require.Equal(t, "immediate", body.NotificationPreferences["emailFormat"])

	bad := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/notification-preferences", `{"emailEnabled":true,"emailFormat":"weekly"}`)
	require.Equal(t, http.StatusBadRequest, bad.Code)
}

func TestSessionAccountPatchAppearancePreferences(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}

	rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"dark","locale":"fr-FR","timezone":"Europe/Paris","hourCycle":"h23"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body sessionAccount
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.Preferences)
	require.Equal(t, "dark", body.Preferences.Theme)
	require.Equal(t, "fr-FR", body.Preferences.Locale)
	require.Equal(t, "Europe/Paris", body.Preferences.Timezone)
	require.Equal(t, "h23", body.Preferences.HourCycle)

	again := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me", "")
	require.Equal(t, http.StatusOK, again.Code)
	require.NoError(t, json.Unmarshal(again.Body.Bytes(), &body))
	require.NotNil(t, body.Preferences)
	require.Equal(t, "dark", body.Preferences.Theme)

	for _, locale := range []string{"it-IT", "pt-BR", "es-ES"} {
		saved := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"dark","locale":"`+locale+`","timezone":"UTC","hourCycle":"h23"}`)
		require.Equal(t, http.StatusOK, saved.Code, saved.Body.String())
		require.NoError(t, json.Unmarshal(saved.Body.Bytes(), &body))
		require.Equal(t, locale, body.Preferences.Locale)
	}

	badLocale := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"dark","locale":"sv-SE","timezone":"UTC","hourCycle":"h23"}`)
	require.Equal(t, http.StatusBadRequest, badLocale.Code)

	badZone := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"light","locale":"en","timezone":"Not/AZone","hourCycle":"h12"}`)
	require.Equal(t, http.StatusBadRequest, badZone.Code)
}

func TestSessionAccountPatchEditorPreferences(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}

	t.Run("new accounts start compact", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Preferences)
		require.Equal(t, "compact", body.Preferences.EditorDensity)
		require.False(t, body.Preferences.EditorOneLine)
		require.Equal(t, 100, body.Preferences.EditorTextSize)
	})

	t.Run("saves density, one line and text size", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12","editorDensity":"comfortable","editorOneLine":true,"editorTextSize":150}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		again := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me", "")
		require.Equal(t, http.StatusOK, again.Code)
		var body sessionAccount
		require.NoError(t, json.Unmarshal(again.Body.Bytes(), &body))
		require.NotNil(t, body.Preferences)
		require.Equal(t, "comfortable", body.Preferences.EditorDensity)
		require.True(t, body.Preferences.EditorOneLine)
		require.Equal(t, 150, body.Preferences.EditorTextSize)
	})

	t.Run("clients without editor fields keep the stored values", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"dark","locale":"en","timezone":"UTC","hourCycle":"h12"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Preferences)
		require.Equal(t, "dark", body.Preferences.Theme)
		require.Equal(t, "comfortable", body.Preferences.EditorDensity)
		require.True(t, body.Preferences.EditorOneLine)
		require.Equal(t, 150, body.Preferences.EditorTextSize)
	})

	t.Run("rejects a text size that is not a step", func(t *testing.T) {
		for _, size := range []string{"0", "90", "130", "400", `"large"`} {
			rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12","editorTextSize":`+size+`}`)
			require.Equal(t, http.StatusBadRequest, rec.Code, size)
		}
	})

	t.Run("rejects unknown density", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12","editorDensity":"dense"}`)
		require.Equal(t, http.StatusBadRequest, rec.Code)
	})
}

func TestSessionAccountPatchWeekStart(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	base := `"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12"`
	save := func(t *testing.T, extra string) string {
		t.Helper()
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+extra+`}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Preferences)
		return body.Preferences.WeekStart
	}

	require.Equal(t, "auto", save(t, ""), "a first save without the field starts on automatic")
	require.Equal(t, "saturday", save(t, `,"weekStart":"saturday"`))
	require.Equal(t, "saturday", save(t, ""), "a client that predates the setting keeps the day")
	require.Equal(t, "auto", save(t, `,"weekStart":"auto"`))

	bad := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+`,"weekStart":"funday"}`)
	require.Equal(t, http.StatusBadRequest, bad.Code)
}

func TestSessionAccountPatchTableLayouts(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	base := `"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12"`
	save := func(t *testing.T, extra string) userAppearancePreferences {
		t.Helper()
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+extra+`}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Preferences)
		return *body.Preferences
	}

	first := save(t, "")
	require.Nil(t, first.TableRowSize, "nothing is picked yet")
	require.Empty(t, first.TableLayouts)

	jobs := userTableLayout{Order: []string{"due", "status"}, Widths: map[string]float64{"name": 320.5}, Hidden: []string{}}
	saved := save(t, `,"tableRowSize":"comfortable","tableLayouts":{"jobs":{"order":["due","status"],"widths":{"name":320.5},"hidden":[]}}`)
	require.Equal(t, "comfortable", *saved.TableRowSize)
	require.Equal(t, map[string]userTableLayout{"jobs": jobs}, saved.TableLayouts)

	saved = save(t, `,"tableLayouts":{"projects":{"order":[],"widths":{},"hidden":["due"]}}`)
	require.Equal(t, jobs, saved.TableLayouts["jobs"], "a list that is not named keeps its columns")
	require.Equal(t, []string{"due"}, saved.TableLayouts["projects"].Hidden)

	saved = save(t, `,"tableLayouts":{"projects":{"order":[],"widths":{},"hidden":["due"],"shown":["words"]}}`)
	require.Equal(t, []string{"words"}, saved.TableLayouts["projects"].Shown)

	saved = save(t, "")
	require.Len(t, saved.TableLayouts, 2, "a client that predates the setting keeps them")
	require.Equal(t, "comfortable", *saved.TableRowSize)

	saved = save(t, `,"tableLayouts":{"jobs":{"order":[],"widths":{},"hidden":[]}}`)
	require.Contains(t, saved.TableLayouts, "jobs", "a list that was reset stays, so other browsers reset it too")
	require.Empty(t, saved.TableLayouts["jobs"].Order)

	for name, extra := range map[string]string{
		"row size":  `,"tableRowSize":"huge"`,
		"width":     `,"tableLayouts":{"jobs":{"widths":{"name":-1}}}`,
		"list id":   `,"tableLayouts":{"":{}}`,
		"column id": `,"tableLayouts":{"jobs":{"order":[""]}}`,
		"shown id":  `,"tableLayouts":{"jobs":{"shown":[""]}}`,
		"shape":     `,"tableLayouts":{"jobs":[]}`,
	} {
		bad := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+extra+`}`)
		require.Equal(t, http.StatusBadRequest, bad.Code, name)
	}
}

func TestSessionAccountPatchAppearancePreferencesFromIris(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	body := `{"theme":"dark","locale":"fr-FR","timezone":"Europe/Paris","hourCycle":"h23"}`

	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: claims})

	iris := httptest.NewRequest(http.MethodPatch, "/v1/me/preferences", strings.NewReader(body))
	iris.Header.Set("Content-Type", "application/json")
	iris.Header.Set("Authorization", "Bearer session-access-token")
	iris.Header.Set("Origin", "null")
	iris.Header.Set("Sec-Fetch-Site", "cross-site")
	irisRec := httptest.NewRecorder()
	mux.ServeHTTP(irisRec, iris)
	require.Equal(t, http.StatusOK, irisRec.Code, irisRec.Body.String())

	blocked := httptest.NewRequest(http.MethodPatch, "/v1/me/preferences", strings.NewReader(body))
	blocked.Header.Set("Content-Type", "application/json")
	blocked.Header.Set("Authorization", "Bearer session-access-token")
	blocked.Header.Set("Origin", "null")
	blocked.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	blockedRec := httptest.NewRecorder()
	mux.ServeHTTP(blockedRec, blocked)
	require.Equal(t, http.StatusForbidden, blockedRec.Code)
	require.Contains(t, blockedRec.Body.String(), "Cross-origin request denied")
}

func TestSessionAccountDelete(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	rec := sessionAccountRequest(&sessionAccountAPI{pool: scope.Pool}, AuthClaims{UserID: scope.WorkOSUserID}, http.MethodDelete, "/v1/me", "")
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "account_deletion_not_supported")
}

func TestSessionAccountPatchEditorTipsSeen(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	base := `"theme":"light","locale":"en","timezone":"UTC","hourCycle":"h12"`

	rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+`,"editorTipsSeen":["tour","first_run","tour"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body sessionAccount
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, []string{"first_run", "tour"}, body.Preferences.EditorTipsSeen)

	t.Run("merges with tips seen in another browser", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+`,"editorTipsSeen":["nudge:grid+qa"]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body sessionAccount
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Equal(t, []string{"first_run", "nudge:grid+qa", "tour"}, body.Preferences.EditorTipsSeen)
	})

	t.Run("clients without the field keep the list", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+`}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		again := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me", "")
		var body sessionAccount
		require.NoError(t, json.Unmarshal(again.Body.Bytes(), &body))
		require.Equal(t, []string{"first_run", "nudge:grid+qa", "tour"}, body.Preferences.EditorTipsSeen)
	})

	t.Run("rejects tip ids that aren't slugs", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPatch, "/v1/me/preferences", `{`+base+`,"editorTipsSeen":["Tour <b>"]}`)
		require.Equal(t, http.StatusBadRequest, rec.Code)
	})
}

func TestSessionAccountEditorLayouts(t *testing.T) {
	t.Run("unauthenticated", func(t *testing.T) {
		mux := http.NewServeMux()
		(&sessionAccountAPI{}).register(mux, stubSessionVerifier{})
		req := httptest.NewRequest(http.MethodGet, "/v1/me/editor-layouts/strings", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("unknown family", func(t *testing.T) {
		rec := sessionAccountRequest(&sessionAccountAPI{}, AuthClaims{UserID: "user_1"}, http.MethodGet, "/v1/me/editor-layouts/popout", "")
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), "editor_layout_family_not_found")
	})

	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}

	t.Run("no saved layout", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me/editor-layouts/strings", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"layout":null}`, rec.Body.String())
	})

	t.Run("saves and reads a layout per family", func(t *testing.T) {
		rec := sessionAccountRequest(api, claims, http.MethodPut, "/v1/me/editor-layouts/strings", `{"model":{"version":1,"root":{"type":"row"}},"hiddenViews":["qa"]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		again := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me/editor-layouts/strings", "")
		require.Equal(t, http.StatusOK, again.Code, again.Body.String())
		var body struct {
			Layout userEditorLayout `json:"layout"`
		}
		require.NoError(t, json.Unmarshal(again.Body.Bytes(), &body))
		require.Equal(t, "strings", body.Layout.Family)
		require.JSONEq(t, `{"version":1,"root":{"type":"row"}}`, string(body.Layout.Model))
		require.Equal(t, []string{"qa"}, body.Layout.HiddenViews)
		require.False(t, body.Layout.UpdatedAt.IsZero())

		other := sessionAccountRequest(api, claims, http.MethodGet, "/v1/me/editor-layouts/visual", "")
		require.JSONEq(t, `{"layout":null}`, other.Body.String())
	})

	t.Run("rejects a model that isn't an object", func(t *testing.T) {
		for _, payload := range []string{`{"model":[1]}`, `{"model":"x"}`, `{}`, `{"model":{},"hiddenViews":[""]}`} {
			rec := sessionAccountRequest(api, claims, http.MethodPut, "/v1/me/editor-layouts/strings", payload)
			require.Equal(t, http.StatusBadRequest, rec.Code, payload)
		}
	})
}

func TestValidateUserEditorLayout(t *testing.T) {
	require.NoError(t, validateUserEditorLayout(userEditorLayoutPut{Model: json.RawMessage(`{"root":{}}`)}))
	require.Error(t, validateUserEditorLayout(userEditorLayoutPut{Model: json.RawMessage(`null`)}))
	require.Error(t, validateUserEditorLayout(userEditorLayoutPut{Model: json.RawMessage(`[]`)}))
	tooMany := make([]string, userEditorLayoutMaxHiddenViews+1)
	for i := range tooMany {
		tooMany[i] = "qa"
	}
	require.Error(t, validateUserEditorLayout(userEditorLayoutPut{Model: json.RawMessage(`{}`), HiddenViews: tooMany}))
}

func TestIsUserEditorTipID(t *testing.T) {
	require.True(t, isUserEditorTipID("nudge:grid+qa"))
	require.True(t, isUserEditorTipID("first_run"))
	require.False(t, isUserEditorTipID(""))
	require.False(t, isUserEditorTipID("Tour"))
	require.False(t, isUserEditorTipID(strings.Repeat("a", userEditorTipIDMaxLength+1)))
}
