package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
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

	t.Run("shows when someone is away", func(t *testing.T) {
		userID, _ := addToTeam(t, "translator")
		_, err := scope.Pool.Exec(t.Context(), `
            insert into user_availability_periods (user_id, kind, starts_on, ends_on, timezone)
            values ($1, 'away', current_date + 1, current_date + 2, 'UTC')`, userID)
		require.NoError(t, err)
		list := memberRequest(api, scope, http.MethodGet, scope.OrgPath("/vendor-team/members"), "")
		require.Equal(t, http.StatusOK, list.Code, list.Body.String())
		require.Contains(t, list.Body.String(), `"kind":"away"`)
	})

	t.Run("removes a translator they brought in", func(t *testing.T) {
		userID, workosUserID := addToTeam(t, "translator")
		rec := memberRequest(api, scope, http.MethodDelete, scope.OrgPath("/vendor-team/members/"+workosUserID), "")
		require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
		require.False(t, stillMember(t, userID))
	})
}

func TestVendorTeamManagerInvitesMember(t *testing.T) {
	setup := func(t *testing.T, teamRole string) (*memberAPI, *testenv.Scope, *stubMemberWorkos, string) {
		t.Helper()
		api, scope, workos := memberTestAPI(t, "translator")
		teamID := mustVendorTeam(t, scope)
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, $3)`, teamID, scope.UserID, teamRole)
		require.NoError(t, err)
		return api, scope, workos, teamID
	}
	invite := func(api *memberAPI, scope *testenv.Scope, body string) *httptest.ResponseRecorder {
		return memberRequest(api, scope, http.MethodPost, scope.OrgPath("/vendor-team/members"), body)
	}
	// teamsAndRole is every team of the person with this email, and their workspace role.
	teamsAndRole := func(t *testing.T, scope *testenv.Scope, email string) ([]string, string) {
		t.Helper()
		var teams []string
		var role string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select array(select tm.team_id::text from team_memberships tm where tm.user_id = u.id), m.role
            from users u join organization_memberships m on m.user_id = u.id and m.organization_id = $1
            where u.email = $2`, scope.OrganizationID, email).Scan(&teams, &role))
		return teams, role
	}
	forgetInvited := func(t *testing.T, scope *testenv.Scope, email string) {
		t.Helper()
		t.Cleanup(func() {
			_, _ = scope.Pool.Exec(context.Background(), `delete from organization_memberships where user_id in (select id from users where email = $1)`, email)
			_, _ = scope.Pool.Exec(context.Background(), `delete from users where email = $1`, email)
		})
	}

	for _, role := range []string{"translator", "reviewer"} {
		t.Run("a "+role+" joins the manager's own team, whatever team is named", func(t *testing.T) {
			api, scope, workos, teamID := setup(t, "manager")
			platform := scope.MustTeam(t, "platform", "Platform", "")
			email := uniqueTestEmail("invited")
			forgetInvited(t, scope, email)

			rec := invite(api, scope, `{"email":"`+email+`","role":"`+role+`","teamId":"`+platform+`"}`)
			require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
			teams, workspaceRole := teamsAndRole(t, scope, email)
			require.Equal(t, []string{teamID}, teams)
			require.Equal(t, role, workspaceRole)
			require.Equal(t, 1, workos.sendCalls)

			// The manager sees the invitation, and may send it again.
			list := memberRequest(api, scope, http.MethodGet, scope.OrgPath("/vendor-team/members"), "")
			require.Equal(t, http.StatusOK, list.Code, list.Body.String())
			require.Contains(t, list.Body.String(), email)
			rec = invite(api, scope, `{"email":"`+email+`","role":"`+role+`"}`)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			teams, _ = teamsAndRole(t, scope, email)
			require.Equal(t, []string{teamID}, teams)
		})
	}

	t.Run("refuses every other role", func(t *testing.T) {
		api, scope, workos, _ := setup(t, "manager")
		for _, role := range []string{"admin", "localization_manager", "developer"} {
			rec := invite(api, scope, `{"email":"`+uniqueTestEmail("invited")+`","role":"`+role+`"}`)
			require.Equal(t, http.StatusForbidden, rec.Code, "%s: %s", role, rec.Body.String())
		}
		require.Zero(t, workos.sendCalls)
	})

	t.Run("refuses a member of the team", func(t *testing.T) {
		api, scope, workos, _ := setup(t, "member")
		rec := invite(api, scope, `{"email":"`+uniqueTestEmail("invited")+`","role":"translator"}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "not_vendor_team_manager")
		require.Zero(t, workos.sendCalls)
	})

	t.Run("refuses the manager of a team that is no vendor", func(t *testing.T) {
		api, scope, workos := memberTestAPI(t, "translator")
		scope.MustTeam(t, "platform", "Platform", "manager")
		rec := invite(api, scope, `{"email":"`+uniqueTestEmail("invited")+`","role":"translator"}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "not_vendor_team_manager")
		require.Zero(t, workos.sendCalls)
	})

	t.Run("does not take over an invitation someone else sent", func(t *testing.T) {
		api, scope, workos, _ := setup(t, "manager")
		email := uniqueTestEmail("pending")
		mustInvitedMember(t, scope, email, "localization_manager")
		rec := invite(api, scope, `{"email":"`+email+`","role":"translator"}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		teams, role := teamsAndRole(t, scope, email)
		require.Empty(t, teams)
		require.Equal(t, "localization_manager", role)
		require.Zero(t, workos.sendCalls)
	})

	t.Run("does not move a member into the team", func(t *testing.T) {
		api, scope, workos, _ := setup(t, "manager")
		email := uniqueTestEmail("active")
		mustActiveMember(t, scope, email, "developer")
		rec := invite(api, scope, `{"email":"`+email+`","role":"translator"}`)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "member_already_exists")
		teams, role := teamsAndRole(t, scope, email)
		require.Empty(t, teams)
		require.Equal(t, "developer", role)
		require.Zero(t, workos.sendCalls)
	})
}

func TestVendorTeamManagerMayRemoveRole(t *testing.T) {
	require.True(t, vendorTeamManagerMayRemoveRole("translator"))
	require.True(t, vendorTeamManagerMayRemoveRole("reviewer"))
	for _, role := range []string{"admin", "localization_manager", "developer", "member", ""} {
		require.False(t, vendorTeamManagerMayRemoveRole(role), role)
	}
}
