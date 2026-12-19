package publicauth

import (
	"context"
	"errors"
	"net/http"
	"os"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
	"github.com/workos/workos-go/v11"
)

// WorkOSProductionAPIURL is the WorkOS API origin outside the local emulator.
const WorkOSProductionAPIURL = "https://api.workos.com"

// MembershipLookup fetches a WorkOS organization membership by id.
type MembershipLookup func(context.Context, string) (*workos.UserOrganizationMembership, error)

// NewWorkOSMembershipLookup reads memberships from the WorkOS API. It returns nil without an
// API key, and every membership check then fails as unverifiable.
func NewWorkOSMembershipLookup(apiKey string) MembershipLookup {
	apiKey = strings.TrimSpace(apiKey)
	if apiKey == "" {
		return nil
	}
	client := workos.NewClient(apiKey, workos.WithBaseURL(WorkOSAPIBaseURL()))
	return func(ctx context.Context, id string) (*workos.UserOrganizationMembership, error) {
		return client.OrganizationMembership().Get(ctx, id)
	}
}

// WorkOSAPIBaseURL is the WorkOS API origin, overridden by WORKOS_API_HOSTNAME,
// WORKOS_API_HTTPS and WORKOS_API_PORT for the local emulator.
func WorkOSAPIBaseURL() string {
	host := strings.TrimSpace(os.Getenv("WORKOS_API_HOSTNAME"))
	if host == "" {
		return WorkOSProductionAPIURL
	}

	scheme := "https"
	if strings.EqualFold(strings.TrimSpace(os.Getenv("WORKOS_API_HTTPS")), "false") {
		scheme = "http"
	}

	base := scheme + "://" + host
	if port := strings.TrimSpace(os.Getenv("WORKOS_API_PORT")); port != "" {
		base += ":" + port
	}
	return strings.TrimRight(base, "/")
}

// Actor is a user acting in a workspace with the role WorkOS reports for them.
type Actor struct {
	UserID, OrganizationID, Role string
}

// AccessError is a workspace membership failure with the response it maps to.
type AccessError struct {
	Status        int
	Code, Message string
}

func (e *AccessError) Error() string { return e.Code }

// AccessDenied reports that the user is not an active member of the workspace.
func AccessDenied() error {
	return &AccessError{http.StatusForbidden, "organization_access_denied", "Organization access denied"}
}

// MembershipLookupFailed reports that WorkOS could not confirm the membership.
func MembershipLookupFailed() error {
	return &AccessError{http.StatusServiceUnavailable, "workos_membership_lookup_failed", "Organization membership could not be verified"}
}

// VendorTeamMemberSQL is true when the person (the users row, aliased u) is in a vendor team of
// the workspace (the organizations row, aliased o). A vendor reaches nothing in the workspace but
// the open tasks they own, whatever their role, so every way in that does not open a route to
// vendors on purpose refuses them. Keep in step with vendorTeamMemberSql in the web app
// (src/lib/workos/vendor-membership.ts).
var VendorTeamMemberSQL = VendorTeamMemberSQLFor("u.id", "o.id")

// VendorTeamMemberSQLFor is VendorTeamMemberSQL for other expressions naming the person's user
// id and the workspace's id.
func VendorTeamMemberSQLFor(userID, organizationID string) string {
	return `exists (select 1 from team_memberships vtm join teams vt on vt.id = vtm.team_id
        where vtm.user_id = ` + userID + ` and vt.organization_id = ` + organizationID + ` and vt.is_vendor)`
}

// ResolveActorByID confirms that a local user is an active member of a local workspace, first
// in the database and then live in WorkOS, and returns the role WorkOS holds for them. A vendor
// is refused: tokens, agents and the other callers never act for one.
func ResolveActorByID(ctx context.Context, db DB, lookup MembershipLookup, localUserID, organizationID string) (Actor, error) {
	var actor Actor
	var workosUserID, membershipID, workosOrg, localRole string
	var vendor bool
	err := db.QueryRow(ctx, `select u.id, o.id, u.workos_user_id, m.workos_membership_id, o.workos_organization_id, m.role::text,
            `+VendorTeamMemberSQL+`
        from users u join organization_memberships m on m.user_id=u.id join organizations o on o.id=m.organization_id
        where u.id=$1 and o.id=$2 and o.lifecycle_status='active'
        and m.workos_membership_id is not null and m.workos_membership_id not in ('', 'replacing')
        and m.workos_membership_id not like 'replacing:%'`,
		localUserID, organizationID).Scan(&actor.UserID, &actor.OrganizationID, &workosUserID, &membershipID, &workosOrg, &localRole, &vendor)
	if errors.Is(err, pgx.ErrNoRows) {
		return Actor{}, AccessDenied()
	}
	if err != nil {
		return Actor{}, err
	}
	if strings.HasPrefix(workosUserID, "invited_user_") || vendor {
		return Actor{}, AccessDenied()
	}
	actor.Role, err = VerifyLiveMembershipWithRole(ctx, lookup, membershipID, workosUserID, workosOrg, localRole)
	if err != nil {
		return Actor{}, err
	}
	return actor, nil
}

// VerifyLiveMembershipWithRole is VerifyLiveMembership for a membership whose role the database
// also holds (organization_memberships.role). The database changes with every role change, in
// go-svc, the web app and the WorkOS webhook, while the membership lookup may serve a role it
// cached before the change. So when the two disagree it reads WorkOS live, and if they still
// disagree (WorkOS not told yet, or the webhook not in yet) it takes the less privileged role.
// A role change then applies on the person's next request.
func VerifyLiveMembershipWithRole(ctx context.Context, lookup MembershipLookup, membershipID, workosUserID, workosOrganizationID, localRole string) (string, error) {
	role, err := VerifyLiveMembership(ctx, lookup, membershipID, workosUserID, workosOrganizationID)
	if err != nil || localRole == "" || role == localRole || !authz.IsKnownRole(localRole) {
		return role, err
	}
	role, err = VerifyLiveMembership(WithFreshMembership(ctx), lookup, membershipID, workosUserID, workosOrganizationID)
	if err != nil || role == localRole {
		return role, err
	}
	return lessPrivilegedRole(role, localRole), nil
}

func lessPrivilegedRole(a, b string) string {
	if slices.Index(authz.Roles, a) > slices.Index(authz.Roles, b) {
		return a
	}
	return b
}

// VerifyLiveMembership checks that the WorkOS membership is active and belongs to the user and
// organization, and returns its role.
func VerifyLiveMembership(ctx context.Context, lookup MembershipLookup, membershipID, workosUserID, workosOrganizationID string) (string, error) {
	if lookup == nil {
		return "", MembershipLookupFailed()
	}
	member, err := lookup(ctx, membershipID)
	if err != nil {
		var apiErr *workos.APIError
		if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound {
			return "", AccessDenied()
		}
		return "", MembershipLookupFailed()
	}
	if member == nil || member.ID != membershipID || member.UserID != workosUserID || member.OrganizationID != workosOrganizationID || member.Status != "active" || member.Role == nil || !authz.IsKnownRole(member.Role.Slug) {
		return "", AccessDenied()
	}
	return member.Role.Slug, nil
}
