package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestDecodeProjectIcon(t *testing.T) {
	valid := map[string]projectIcon{
		`{"type":"icon","name":"rocket","color":"mint"}`:               {Type: "icon", Name: "rocket", Color: "mint"},
		`{"type":"icon","name":"globe-hemisphere-west","color":"sky"}`: {Type: "icon", Name: "globe-hemisphere-west", Color: "sky"},
		`{"type":"emoji","emoji":"🚀","color":"peach"}`:                 {Type: "emoji", Emoji: "🚀", Color: "peach"},
	}
	for raw, want := range valid {
		icon, ok := decodeProjectIcon(json.RawMessage(raw))
		require.True(t, ok, raw)
		require.Equal(t, want, *icon, raw)
	}

	icon, ok := decodeProjectIcon(json.RawMessage(`null`))
	require.True(t, ok)
	require.Nil(t, icon)

	for _, raw := range []string{
		`{"type":"icon","name":"rocket","color":"neon"}`,
		`{"type":"icon","name":"Rocket","color":"mint"}`,
		`{"type":"icon","name":"","color":"mint"}`,
		`{"type":"icon","name":"rocket","emoji":"🚀","color":"mint"}`,
		`{"type":"emoji","emoji":"","color":"mint"}`,
		`{"type":"emoji","emoji":"🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀","color":"mint"}`,
		`{"type":"image","name":"rocket","color":"mint"}`,
		`{"type":"icon","name":"rocket"}`,
		`"rocket"`,
	} {
		_, ok := decodeProjectIcon(json.RawMessage(raw))
		require.False(t, ok, raw)
	}
}

func TestUpdateProjectIcon(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID)

	type iconBody struct {
		Project struct {
			Icon *projectIcon `json:"icon"`
		} `json:"project"`
	}

	rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"icon": map[string]any{"type": "emoji", "emoji": "🌸", "color": "blush"},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp iconBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, &projectIcon{Type: "emoji", Emoji: "🌸", Color: "blush"}, resp.Project.Icon)

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"icon": nil})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	resp = iconBody{}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Nil(t, resp.Project.Icon)

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"icon": map[string]any{"type": "icon", "name": "rocket", "color": "neon"},
	})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}
