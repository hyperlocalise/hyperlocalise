package contenteditor

import (
	"context"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
)

type OrganizationActor struct {
	UserID, OrganizationID, Role string
}

// ResolveOrganizationActorAllowingVendorIf is for the few handlers a vendor may call; it reports
// whether the person is one. Each handler that passes allowVendor must then limit a vendor to
// their own open tasks (vendor-access.go). A vendor keeps their role, which decides what they may
// do inside a task.
func ResolveOrganizationActorAllowingVendorIf(
	ctx context.Context,
	db DB,
	lookup publicauth.MembershipLookup,
	claims publicauth.SessionClaims,
	slug string,
	allowVendor bool,
) (OrganizationActor, bool, error) {
	var actor OrganizationActor
	if strings.HasPrefix(claims.UserID, "invited_user_") {
		return actor, false, publicauth.AccessDenied()
	}
	var membershipID, workosOrg, localRole string
	var vendor bool
	err := db.QueryRow(ctx, `select u.id, o.id, m.workos_membership_id, o.workos_organization_id, m.role::text,
            `+publicauth.VendorTeamMemberSQL+`
        from users u join organization_memberships m on m.user_id=u.id join organizations o on o.id=m.organization_id
        where u.workos_user_id=$1 and o.slug=$2 and o.lifecycle_status='active'
        and m.workos_membership_id is not null and m.workos_membership_id not in ('', 'replacing')
        and m.workos_membership_id not like 'replacing:%'`,
		claims.UserID, slug).Scan(&actor.UserID, &actor.OrganizationID, &membershipID, &workosOrg, &localRole, &vendor)
	if errors.Is(err, pgx.ErrNoRows) {
		return actor, false, publicauth.AccessDenied()
	}
	if err != nil {
		return actor, false, err
	}
	// Every workspace route comes through here, so each one's log lines name the organization.
	servicelog.Identify(ctx, "organization_id", actor.OrganizationID)
	if vendor && !allowVendor {
		return actor, false, publicauth.AccessDenied()
	}
	actor.Role, err = publicauth.VerifyLiveMembershipWithRole(ctx, lookup, membershipID, claims.UserID, workosOrg, localRole)
	return actor, vendor, err
}
