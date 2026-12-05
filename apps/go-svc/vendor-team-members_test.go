package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestVendorTeamManagerRemoveMember(t *testing.T) {
	api, scope, _ := memberTestAPI(t, "translator")
	teamID := mustVendorTeam(t, scope)
	_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'manager')`, teamID, scope.UserID)
	require.NoError(t, err)

	addToTeam := func(t *testing.T, role string) (string, string) {
		t.Helper()
		userID, workosUserID, _ := mustActiveMember(t, scope, uniqueTestEmail("vendor-"+role), role)
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, teamID, userID)
		require.NoError(t, err)
		return userID, workosUserID
	}
	stillMember := func(t *testing.T, userID string) bool {
		t.Helper()
		var found bool
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select exists(select 1 from organization_memberships where organization_id=$1 and user_id=$2)`,
			scope.OrganizationID, userID).Scan(&found))
		return found
	}

	for _, role := range []string{"admin", "localization_manager", "developer"} {
		t.Run("refuses a "+role+" moved into the team", func(t *testing.T) {
			userID, workosUserID := addToTeam(t, role)
			list := memberRequest(api, scope, http.MethodGet, scope.OrgPath("/vendor-team/members"), "")
			require.Equal(t, http.StatusOK, list.Code, list.Body.String())

			rec := memberRequest(api, scope, http.MethodDelete, scope.OrgPath("/vendor-team/members/"+workosUserID), "")
			require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
			require.True(t, stillMember(t, userID))
		})
	}

	t.Run("removes a translator they brought in", func(t *testing.T) {
		userID, workosUserID := addToTeam(t, "translator")
		rec := memberRequest(api, scope, http.MethodDelete, scope.OrgPath("/vendor-team/members/"+workosUserID), "")
		require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
		require.False(t, stillMember(t, userID))
	})
}

func TestVendorTeamManagerMayRemoveRole(t *testing.T) {
	require.True(t, vendorTeamManagerMayRemoveRole("translator"))
	require.True(t, vendorTeamManagerMayRemoveRole("reviewer"))
	for _, role := range []string{"admin", "localization_manager", "developer", "member", ""} {
		require.False(t, vendorTeamManagerMayRemoveRole(role), role)
	}
}
