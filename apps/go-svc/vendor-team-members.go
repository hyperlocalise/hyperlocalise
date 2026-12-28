package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// A vendor team's manager runs their own people: they see who is in their team, invite a
// translator or reviewer into it, and remove someone they brought in. Each invitation takes a
// workspace seat like any other. Everything else stays closed to vendors (vendor-access.go).

var vendorTeamInvitableRoles = map[string]struct{}{"translator": {}, "reviewer": {}}

type vendorTeamMember struct {
	WorkosUserID  string  `json:"workosUserId"`
	Email         string  `json:"email"`
	FirstName     *string `json:"firstName"`
	LastName      *string `json:"lastName"`
	DisplayName   string  `json:"displayName"`
	Role          string  `json:"role"`
	TeamRole      string  `json:"teamRole"`
	Status        string  `json:"status"`
	IsCurrentUser bool    `json:"isCurrentUser"`
	CanRemove     bool    `json:"canRemove"`
	CreatedAt     string  `json:"createdAt"`
	// Availability is when they are away or have time, now or soon.
	Availability []availabilityPeriod `json:"availability"`
}

func (api *memberAPI) registerVendorTeam(routeAllowingVendor func(string, func(*http.Request, memberActor) (any, int, error))) {
	vendorTeamMembers := orgRoutePrefix + "/vendor-team/members"
	routeAllowingVendor("GET "+vendorTeamMembers, bindActor(api, (*memberAPI).listVendorTeamMembersHandler))
	routeAllowingVendor("POST "+vendorTeamMembers, bindActor(api, (*memberAPI).inviteVendorTeamMemberHandler))
	routeAllowingVendor("DELETE "+vendorTeamMembers+"/{workosUserId}", bindActor(api, (*memberAPI).removeVendorTeamMemberHandler))
}

type managedVendorTeam struct {
	id, name string
}

// managedVendorTeamFor is the vendor team the actor manages. A person in a vendor team is in
// no other team, so there is at most one.
func (api *memberAPI) managedVendorTeamFor(ctx context.Context, actor memberActor) (managedVendorTeam, error) {
	var team managedVendorTeam
	err := api.pool.QueryRow(ctx, `
        select t.id, t.name
        from team_memberships tm
        join teams t on t.id = tm.team_id
        where tm.user_id = $1 and tm.role = 'manager' and t.is_vendor and t.organization_id = $2
        order by t.created_at
        limit 1`, actor.userID, actor.organizationID).Scan(&team.id, &team.name)
	if errors.Is(err, pgx.ErrNoRows) {
		return managedVendorTeam{}, memberFailure(403, "not_vendor_team_manager", "Only a vendor team's manager can manage its people")
	}
	return team, err
}

func (api *memberAPI) listVendorTeamMembersHandler(r *http.Request, actor memberActor) (any, int, error) {
	ctx := r.Context()
	team, err := api.managedVendorTeamFor(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(ctx, `
        select u.id::text, u.workos_user_id, u.email, u.first_name, u.last_name, m.role, tm.role, m.workos_membership_id, m.created_at
        from team_memberships tm
        join users u on u.id = tm.user_id
        join organization_memberships m on m.user_id = u.id and m.organization_id = $2
        where tm.team_id = $1
        order by tm.role, u.email`, team.id, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	members := []vendorTeamMember{}
	userIDs := []string{}
	for rows.Next() {
		var member vendorTeamMember
		var userID string
		var workosMembershipID *string
		var createdAt time.Time
		if err := rows.Scan(&userID, &member.WorkosUserID, &member.Email, &member.FirstName, &member.LastName,
			&member.Role, &member.TeamRole, &workosMembershipID, &createdAt); err != nil {
			return nil, 0, err
		}
		member.DisplayName = formatMemberDisplayName(derefString(member.FirstName), derefString(member.LastName), member.Email)
		member.Status = resolveMemberStatus(workosMembershipID)
		member.IsCurrentUser = member.WorkosUserID == actor.workosUserID
		member.CanRemove = !member.IsCurrentUser && member.TeamRole != "manager" && vendorTeamManagerMayRemoveRole(member.Role)
		member.CreatedAt = formatMemberTime(createdAt)
		members = append(members, member)
		userIDs = append(userIDs, userID)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()
	availability, err := loadShownAvailability(ctx, api.pool, userIDs)
	if err != nil {
		return nil, 0, err
	}
	for i, userID := range userIDs {
		members[i].Availability = availabilityOf(availability, userID)
	}
	return map[string]any{
		"team":    map[string]string{"id": team.id, "name": team.name},
		"members": members,
		"roles":   []string{"translator", "reviewer"},
	}, 200, nil
}

func (api *memberAPI) inviteVendorTeamMemberHandler(r *http.Request, actor memberActor) (any, int, error) {
	ctx := r.Context()
	team, err := api.managedVendorTeamFor(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	body, err := decodeInviteMemberBody(r)
	if err != nil {
		return nil, 0, err
	}
	body.Role = strings.TrimSpace(body.Role)
	if _, ok := vendorTeamInvitableRoles[body.Role]; !ok {
		return nil, 0, memberFailure(403, "forbidden", "A vendor team manager can invite translators and reviewers only")
	}
	teamID := team.id
	body.TeamID = &teamID
	return api.inviteMemberWith(ctx, actor, body, func(existing *organizationMember) error {
		// Only a pending invitation into their own team may be sent again.
		inTeam, err := api.isInTeam(ctx, team.id, existing.localUserID)
		if err != nil {
			return err
		}
		if !inTeam {
			return memberFailure(403, "forbidden", "This person was invited by someone else")
		}
		return nil
	})
}

func (api *memberAPI) removeVendorTeamMemberHandler(r *http.Request, actor memberActor) (any, int, error) {
	ctx := r.Context()
	team, err := api.managedVendorTeamFor(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	workosUserID := strings.TrimSpace(r.PathValue("workosUserId"))
	if workosUserID == "" || len(workosUserID) > memberWorkosUserIDMaxLen {
		return nil, 0, memberFailure(404, "member_not_found", "Workspace member not found")
	}
	if workosUserID == actor.workosUserID {
		return nil, 0, memberFailure(403, "forbidden", "Use Leave workspace to remove yourself")
	}
	status, err := api.deleteMemberWith(ctx, actor, workosUserID, func(member organizationMember) error {
		var teamRole string
		err := api.pool.QueryRow(ctx, `select role from team_memberships where team_id = $1 and user_id = $2`,
			team.id, member.localUserID).Scan(&teamRole)
		if errors.Is(err, pgx.ErrNoRows) {
			return memberFailure(404, "member_not_found", "Workspace member not found")
		}
		if err != nil {
			return err
		}
		if teamRole == "manager" {
			return memberFailure(403, "forbidden", "Managers of the team are removed by the workspace's admins")
		}
		// Removal takes the person out of the whole workspace, so it is limited to the roles a
		// vendor team manager may invite. An admin can move someone with a higher workspace role
		// into the team; only the workspace's admins may remove them.
		if !vendorTeamManagerMayRemoveRole(member.role) {
			return memberFailure(403, "forbidden", "This person is removed by the workspace's admins")
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	return nil, status, nil
}

// vendorTeamManagerMayRemoveRole is true for a workspace role a vendor team manager may remove
// from the workspace: the roles they may invite.
func vendorTeamManagerMayRemoveRole(role string) bool {
	_, ok := vendorTeamInvitableRoles[role]
	return ok
}

func (api *memberAPI) isInTeam(ctx context.Context, teamID, userID string) (bool, error) {
	var found bool
	err := api.pool.QueryRow(ctx, `select exists(select 1 from team_memberships where team_id = $1 and user_id = $2)`,
		teamID, userID).Scan(&found)
	return found, err
}
