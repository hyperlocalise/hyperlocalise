package main

import (
	"net/http"
	"time"
)

// memberLastActiveWindow bounds the activity-log read behind Last active on the Members page:
// someone with nothing newer shows as having no recent activity.
const memberLastActiveWindow = "180 days"

// listMembersLastActiveHandler returns each member's latest activity-log event, keyed by WorkOS
// user id, for those who manage members. The Members page asks for it only when someone opens
// it, so the member list itself stays one cheap read.
func (api *memberAPI) listMembersLastActiveHandler(r *http.Request, actor memberActor) (any, int, error) {
	if !actor.canManageMembers() {
		return nil, 0, memberFailure(403, "forbidden", "Insufficient permissions")
	}
	rows, err := api.pool.Query(r.Context(), `
        select u.workos_user_id, activity.last_active_at
        from organization_memberships m
        join users u on u.id = m.user_id
        join lateral (
            -- One index lookup per member (idx_organization_activity_events_org_actor_created_at).
            select e.created_at as last_active_at
            from organization_activity_events e
            where e.organization_id = $1 and e.actor_user_id = u.id
              and e.created_at > now() - interval '`+memberLastActiveWindow+`'
            order by e.created_at desc
            limit 1
        ) activity on true
        where m.organization_id = $1`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	lastActive := map[string]string{}
	for rows.Next() {
		var workosUserID string
		var at time.Time
		if err := rows.Scan(&workosUserID, &at); err != nil {
			return nil, 0, err
		}
		lastActive[workosUserID] = formatMemberTime(at)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"lastActive": lastActive}, 200, nil
}
