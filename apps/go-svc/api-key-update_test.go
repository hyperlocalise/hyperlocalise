package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAPIKeyUpdatePermissions(t *testing.T) {
	env := newAPIKeyTestEnv(t, "admin")
	key := env.mustCreate(t, env.owner, `{"name":"CI","permissions":["jobs:read","jobs:write"]}`).APIKey
	rec := env.request(env.owner, http.MethodPatch, "/"+key.ID, `{"permissions":["jobs:read"]}`)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	list := env.request(env.owner, http.MethodGet, "", "")
	keys := decodeAPIKeyBody[struct {
		APIKeys []struct {
			Permissions []string `json:"permissions"`
		} `json:"apiKeys"`
	}](t, list)
	require.Len(t, keys.APIKeys, 1)
	require.Equal(t, []string{"jobs:read"}, keys.APIKeys[0].Permissions)
	for _, body := range []string{`{}`, `{"permissions":null}`, `{"permissions":["unknown"]}`} {
		rec = env.request(env.owner, http.MethodPatch, "/"+key.ID, body)
		require.Equal(t, http.StatusBadRequest, rec.Code)
	}
	other := env.addMember(t, "member")
	rec = env.request(other, http.MethodPatch, "/"+key.ID, `{"permissions":["jobs:read"]}`)
	require.Equal(t, http.StatusNotFound, rec.Code)
}
