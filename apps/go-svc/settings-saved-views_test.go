package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func savedViewFrom(t *testing.T, rec *httptest.ResponseRecorder) savedViewRecord {
	t.Helper()
	var body struct {
		SavedView savedViewRecord `json:"savedView"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body.SavedView
}

func savedViewNames(t *testing.T, rec *httptest.ResponseRecorder) []string {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		SavedViews []savedViewRecord `json:"savedViews"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	names := []string{}
	for _, view := range body.SavedViews {
		names = append(names, view.Name)
	}
	return names
}

func TestParseSavedView(t *testing.T) {
	t.Parallel()
	for _, list := range []string{"queries", "content-editor", "tm-entries2"} {
		_, err := parseSavedViewList(list)
		require.NoError(t, err, list)
	}
	for _, list := range []string{"", "Queries", "a b", "-a", "a-", strings.Repeat("a", savedViewListMaxLength+1)} {
		_, err := parseSavedViewList(list)
		require.Error(t, err, list)
	}

	name, err := parseSavedViewName("  Übersetzt  ")
	require.NoError(t, err)
	require.Equal(t, "Übersetzt", name)
	_, err = parseSavedViewName(strings.Repeat("é", savedViewNameMaxLength))
	require.NoError(t, err, "the limit counts characters, not bytes")
	for _, raw := range []string{"", "  ", strings.Repeat("a", savedViewNameMaxLength+1)} {
		_, err := parseSavedViewName(raw)
		require.Error(t, err)
	}

	_, err = parseSavedViewDescription(strings.Repeat("é", savedViewDescriptionMaxLength))
	require.NoError(t, err)
	_, err = parseSavedViewDescription(strings.Repeat("a", savedViewDescriptionMaxLength+1))
	require.Error(t, err)

	state, err := parseSavedViewState(json.RawMessage(`{ "status": "open" }`))
	require.NoError(t, err)
	require.JSONEq(t, `{"status":"open"}`, state)
	for _, raw := range []string{"", "null", "[]", `"text"`, `{"a":"\u0000"}`, `{"a":"` + strings.Repeat("a", savedViewStateMaxBytes) + `"}`} {
		_, err := parseSavedViewState(json.RawMessage(raw))
		require.Error(t, err)
	}
}

func TestSettingsSavedViewLifecycle(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
	api, _ := newSettingsTestAPI(scope, "translator")
	path := scope.OrgPath("/saved-views")
	create := func(body map[string]any) *httptest.ResponseRecorder {
		return settingsRequest(api, scope, http.MethodPost, path, body)
	}

	rec := settingsRequest(api, scope, http.MethodGet, path+"?list=queries", nil)
	require.Empty(t, savedViewNames(t, rec))
	require.Equal(t, http.StatusBadRequest, settingsRequest(api, scope, http.MethodGet, path, nil).Code)

	rec = create(map[string]any{"list": "queries", "name": " Urgent ", "state": map[string]any{"priority": "P0", "later": []int{1}}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	view := savedViewFrom(t, rec)
	require.Equal(t, "Urgent", view.Name)
	require.Nil(t, view.ProjectID)
	require.JSONEq(t, `{"priority":"P0","later":[1]}`, string(view.State), "the state comes back as it was sent")

	// A name is taken in its own list only, whatever its case.
	rec = create(map[string]any{"list": "queries", "name": "urgent", "state": map[string]any{}})
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "saved_view_name_taken", settingsBody(t, rec)["error"])
	require.Equal(t, http.StatusCreated, create(map[string]any{"list": "jobs", "name": "Urgent", "state": map[string]any{}}).Code)
	rec = create(map[string]any{"list": "queries", "projectId": scope.ProjectID, "name": "Urgent", "state": map[string]any{}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, scope.ProjectID, *savedViewFrom(t, rec).ProjectID)
	rec = create(map[string]any{"list": "queries", "projectId": "missing", "name": "Lost", "state": map[string]any{}})
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	require.Equal(t, http.StatusCreated, create(map[string]any{"list": "queries", "name": "Mine", "state": map[string]any{"assignee": "me"}}).Code)
	require.Equal(t, []string{"Urgent", "Mine"}, savedViewNames(t, settingsRequest(api, scope, http.MethodGet, path+"?list=queries", nil)))
	require.Equal(t, []string{"Urgent"}, savedViewNames(t, settingsRequest(api, scope, http.MethodGet, path+"?list=queries&projectId="+scope.ProjectID, nil)))

	// A rename keeps the state, and a new state keeps the name.
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+view.ID, map[string]any{"name": "Very urgent"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"priority":"P0","later":[1]}`, string(savedViewFrom(t, rec).State))
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+view.ID, map[string]any{"state": map[string]any{"priority": "P1"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "Very urgent", savedViewFrom(t, rec).Name)
	require.JSONEq(t, `{"priority":"P1"}`, string(savedViewFrom(t, rec).State))
	require.Equal(t, http.StatusConflict, settingsRequest(api, scope, http.MethodPatch, path+"/"+view.ID, map[string]any{"name": "MINE"}).Code)
	require.Equal(t, http.StatusBadRequest, settingsRequest(api, scope, http.MethodPatch, path+"/"+view.ID, map[string]any{}).Code)

	require.Equal(t, http.StatusNoContent, settingsRequest(api, scope, http.MethodDelete, path+"/"+view.ID, nil).Code)
	require.Equal(t, http.StatusNotFound, settingsRequest(api, scope, http.MethodDelete, path+"/"+view.ID, nil).Code)
	require.Equal(t, http.StatusNotFound, settingsRequest(api, scope, http.MethodDelete, path+"/not-an-id", nil).Code)
	require.Equal(t, []string{"Mine"}, savedViewNames(t, settingsRequest(api, scope, http.MethodGet, path+"?list=queries", nil)))
}

func TestSettingsSavedViewIconAndDescription(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	api, _ := newSettingsTestAPI(scope, "translator")
	path := scope.OrgPath("/saved-views")
	icon := map[string]any{"type": "icon", "name": "bug", "color": "rose"}

	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{
		"list": "queries", "name": "Bugs", "description": " Found by QA ", "icon": icon, "state": map[string]any{},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	view := savedViewFrom(t, rec)
	require.Equal(t, "Found by QA", view.Description)
	require.Equal(t, &projectIcon{Type: "icon", Name: "bug", Color: "rose"}, view.Icon)

	update := func(body map[string]any) *httptest.ResponseRecorder {
		return settingsRequest(api, scope, http.MethodPatch, path+"/"+view.ID, body)
	}
	// What the body leaves out stays.
	changed := savedViewFrom(t, update(map[string]any{"name": "All bugs"}))
	require.Equal(t, "Found by QA", changed.Description)
	require.Equal(t, view.Icon, changed.Icon)
	changed = savedViewFrom(t, update(map[string]any{"description": ""}))
	require.Empty(t, changed.Description)
	require.Equal(t, view.Icon, changed.Icon)
	changed = savedViewFrom(t, update(map[string]any{"icon": map[string]any{"type": "emoji", "emoji": "🐛", "color": "mint"}}))
	require.Equal(t, &projectIcon{Type: "emoji", Emoji: "🐛", Color: "mint"}, changed.Icon)
	changed = savedViewFrom(t, update(map[string]any{"icon": nil}))
	require.Nil(t, changed.Icon)
	require.Equal(t, "All bugs", changed.Name)

	icon["color"] = "neon"
	require.Equal(t, http.StatusBadRequest, update(map[string]any{"icon": icon}).Code)
}

func TestSettingsSavedViewsArePrivate(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/saved-views")

	// A teammate's view in the same workspace.
	teammateID, viewID := uuid.NewString(), uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		teammateID, "user_"+teammateID, teammateID+"@example.com")
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = scope.Pool.Exec(context.Background(), `delete from users where id = $1`, teammateID)
	})
	_, err = scope.Pool.Exec(t.Context(), `insert into saved_views (id, organization_id, user_id, list, name, state)
		values ($1, $2, $3, 'queries', 'Theirs', '{}')`, viewID, scope.OrganizationID, teammateID)
	require.NoError(t, err)

	require.Empty(t, savedViewNames(t, settingsRequest(api, scope, http.MethodGet, path+"?list=queries", nil)))
	require.Equal(t, http.StatusNotFound, settingsRequest(api, scope, http.MethodPatch, path+"/"+viewID, map[string]any{"name": "Mine now"}).Code)
	require.Equal(t, http.StatusNotFound, settingsRequest(api, scope, http.MethodDelete, path+"/"+viewID, nil).Code)
}

func TestSettingsSavedViewLimit(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/saved-views")
	for i := range savedViewMaxPerList {
		rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"list": "queries", "name": fmt.Sprintf("View %d", i), "state": map[string]any{}})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	}
	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"list": "queries", "name": "One more", "state": map[string]any{}})
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "saved_view_limit_reached", settingsBody(t, rec)["error"])
}
