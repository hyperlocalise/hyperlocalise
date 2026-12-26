package harmoniaservice

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

// TokenVerifier checks a session access token. A publicauth.SessionError means the token is bad;
// any other error means it could not be checked.
type TokenVerifier interface {
	VerifyAccessToken(ctx context.Context, accessToken string) (publicauth.SessionClaims, error)
}

// Authenticator verifies the session access token from Hello or Authenticate the same
// way the REST API verifies a bearer token.
type Authenticator struct {
	Verifier TokenVerifier
	DB       contenteditor.DB
}

func (a Authenticator) Authenticate(ctx context.Context, token string) (harmoniagateway.Identity, error) {
	claims, err := a.Verifier.VerifyAccessToken(ctx, token)
	if err != nil {
		var rejected publicauth.SessionError
		if errors.As(err, &rejected) {
			return harmoniagateway.Identity{}, fmt.Errorf("%w: %s", harmoniagateway.ErrUnauthenticated, rejected.Reason)
		}
		return harmoniagateway.Identity{}, err
	}
	if claims.ExpiresAt.IsZero() {
		return harmoniagateway.Identity{}, fmt.Errorf("%w: token has no expiry", harmoniagateway.ErrUnauthenticated)
	}
	var userID string
	err = a.DB.QueryRow(ctx, `select id::text from users where workos_user_id = $1`, claims.UserID).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniagateway.Identity{}, fmt.Errorf("%w: no local user", harmoniagateway.ErrUnauthenticated)
	}
	if err != nil {
		return harmoniagateway.Identity{}, err
	}
	return harmoniagateway.Identity{
		UserID:     userID,
		SessionID:  claims.SessionID,
		ExpiresAt:  claims.ExpiresAt,
		Credential: claims,
	}, nil
}

// People names a person in presence, and says which vendor team they are in. A vendor is in no
// other team (applyVendorTeamJoinRules).
type People struct{ DB contenteditor.DB }

func (p People) Person(ctx context.Context, userID, organizationID string) (harmoniagateway.Person, error) {
	var first, last *string
	var person harmoniagateway.Person
	err := p.DB.QueryRow(ctx, `
        select u.first_name, u.last_name, coalesce((
            select min(t.id::text) from team_memberships tm join teams t on t.id = tm.team_id
            where tm.user_id = u.id and t.organization_id = $2::uuid and t.is_vendor), '')
        from users u where u.id = $1::uuid`, userID, organizationID).Scan(&first, &last, &person.VendorTeamID)
	if err != nil {
		return harmoniagateway.Person{}, err
	}
	person.Name = personName(first, last)
	return person, nil
}

// Authorizer holds a subscription to the editor's read rules for one file in one
// locale (the REST handler): the project's team or an org-wide role reads every file; project
// grants read their languages; and anyone else, a vendor always, reads only the files and
// languages of the open tasks they own (vendor-access.go).
type Authorizer struct {
	Pool       contenteditor.Pool
	Membership publicauth.MembershipLookup
}

func (a Authorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	_, err := a.access(ctx, identity, scope, false)
	return err
}

type fileAccess struct {
	actor      contenteditor.Actor
	project    contenteditor.Project
	sourcePath string
}

// actor is the person as a member of the scope's organization. Without allowVendor a vendor is
// refused. The checks of one recheck pass look the person up once.
func (a Authorizer) actor(ctx context.Context, identity harmoniagateway.Identity, organizationID string, allowVendor bool) (contenteditor.Actor, error) {
	actor, err := harmoniagateway.SharedInPass(ctx, actorKey{organizationID}, func() (contenteditor.Actor, error) {
		return a.resolveActor(ctx, identity, organizationID, allowVendor)
	})
	// Another check of the pass may have allowed a vendor.
	if err == nil && actor.IsVendor() && !allowVendor {
		return contenteditor.Actor{}, harmoniagateway.ErrPermissionDenied
	}
	return actor, err
}

// actorKey and projectKey name what the checks of one recheck pass share.
type (
	actorKey   struct{ organizationID string }
	projectKey struct{ organizationID, projectID string }
)

func (a Authorizer) resolveActor(ctx context.Context, identity harmoniagateway.Identity, organizationID string, allowVendor bool) (contenteditor.Actor, error) {
	claims, ok := identity.Credential.(publicauth.SessionClaims)
	if !ok {
		return contenteditor.Actor{}, harmoniagateway.ErrPermissionDenied
	}
	if _, err := uuid.Parse(organizationID); err != nil {
		return contenteditor.Actor{}, harmoniagateway.ErrNotFound
	}
	var slug string
	err := a.Pool.QueryRow(ctx, `select slug from organizations where id = $1::uuid`, organizationID).Scan(&slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return contenteditor.Actor{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return contenteditor.Actor{}, err
	}
	resolved, vendor, err := contenteditor.ResolveOrganizationActorAllowingVendorIf(ctx, a.Pool, a.Membership, claims, slug, allowVendor)
	if err != nil {
		var access *publicauth.AccessError
		if errors.As(err, &access) && access.Status < http.StatusInternalServerError {
			return contenteditor.Actor{}, harmoniagateway.ErrPermissionDenied
		}
		return contenteditor.Actor{}, err
	}
	return contenteditor.Actor{
		UserID:           resolved.UserID,
		OrganizationID:   resolved.OrganizationID,
		OrganizationSlug: slug,
		Role:             resolved.Role,
		Vendor:           vendor,
	}, nil
}

// taskEdit allows a task to supplement a read-only grant for saves and comments.
func (a Authorizer) access(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope, taskEdit bool) (fileAccess, error) {
	if _, err := uuid.Parse(scope.GetFileId()); err != nil {
		return fileAccess{}, harmoniagateway.ErrNotFound
	}
	actor, err := a.actor(ctx, identity, scope.GetOrganizationId(), true)
	if err != nil {
		return fileAccess{}, err
	}

	// The file, on the scope's branch, in the scope's project.
	var sourcePath, branch string
	err = a.Pool.QueryRow(ctx, `
        select source_path, branch_name from repository_source_files
        where id = $1::uuid and organization_id = $2 and project_id = $3`,
		scope.GetFileId(), actor.OrganizationID, scope.GetProjectId()).Scan(&sourcePath, &branch)
	if errors.Is(err, pgx.ErrNoRows) {
		return fileAccess{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return fileAccess{}, err
	}
	if branch != scope.GetBranch() {
		return fileAccess{}, harmoniagateway.ErrNotFound
	}

	api := &contenteditor.Editor{Pool: a.Pool}
	locale := scope.GetLocale()
	// The team rule first. A vendor never passes it.
	if !actor.IsVendor() && actor.CanRead() {
		project, err := api.OwnedProject(ctx, actor, scope.GetProjectId())
		var missing *contenteditor.Error
		switch {
		case err == nil:
			if project.Source != "native" {
				return fileAccess{}, harmoniagateway.ErrNotFound
			}
			if project.ViaTeam || actor.HasOrgWideProjectAccess() {
				return fileAccess{actor, project, sourcePath}, nil
			}
			grants, err := contenteditor.LoadProjectGrantScope(ctx, a.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
			if err != nil {
				return fileAccess{}, err
			}
			actor.GrantScope = grants
			if grants == nil || (grants.AllowsLocale(contenteditor.ProjectGrantRead, locale) && (!taskEdit || actor.CanEditLocale(locale))) {
				return fileAccess{actor, project, sourcePath}, nil
			}
			// Grants on other languages must not lock the owner of a task out of it.
		case errors.As(err, &missing) && missing.Code == "project_not_found":
		default:
			return fileAccess{}, err
		}
	}

	// Through an open task they own: its file and languages only.
	project, tasks, err := api.TaskScopedProject(ctx, actor, scope.GetProjectId())
	if err != nil {
		return fileAccess{}, err
	}
	if tasks == nil || !tasks.Allows(sourcePath, branch, locale) {
		return fileAccess{}, harmoniagateway.ErrPermissionDenied
	}
	actor.TaskScope = tasks
	actor.Branch = branch
	actor.GrantScope = nil
	if !actor.CanRead() || project.Source != "native" {
		return fileAccess{}, harmoniagateway.ErrPermissionDenied
	}
	return fileAccess{actor, project, sourcePath}, nil
}
