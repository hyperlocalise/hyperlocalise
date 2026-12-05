package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMemberLastActive(t *testing.T) {
	request := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", nil)

	t.Run("needs member management", func(t *testing.T) {
		pool := &scriptPool{}
		_, _, err := (&memberAPI{pool: pool}).listMembersLastActiveHandler(request, memberUnitActor("translator"))
		requireMemberFailure(t, err, http.StatusForbidden, "forbidden")
		requireScriptDone(t, pool)
	})

	t.Run("keys by WorkOS user id", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQuery, table: [][]any{
			{"user_a", memberUnitCreatedAt},
		}}}}
		value, status, err := (&memberAPI{pool: pool}).listMembersLastActiveHandler(request, memberUnitActor("admin"))
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		body := value.(map[string]any)
		require.Equal(t, map[string]string{"user_a": formatMemberTime(memberUnitCreatedAt)}, body["lastActive"])
		requireScriptDone(t, pool)
	})
}
