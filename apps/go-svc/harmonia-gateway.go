package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/harmoniagateway"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/valkey"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The Harmonia gateway (HL-1100) runs inside go-svc when HARMONIA_GATEWAY_ENABLED is true. It
// lives in the same binary so it shares the token verification and the editor's access rules,
// and deploys as its own service (HL-1103) so long-lived sockets scale and drain on their own.
const (
	harmoniaRoutePrefix = "/v1/harmonia"
	// defaultHarmoniaEpoch names the database's transaction id history until HARMONIA_EPOCH is
	// set. Change HARMONIA_EPOCH after a restore or a replication cutover: transaction ids
	// restart, so every cursor from before must be answered with a reset.
	defaultHarmoniaEpoch = "1"
)

// harmoniaGatewayFromEnv starts the feed reader and returns the gateway, or nil when it is not
// enabled. The feed runs until ctx is done.
func harmoniaGatewayFromEnv(ctx context.Context, pool *pgxpool.Pool, valkey *gosvcvalkey.Client, verifier SessionVerifier, membership organizationMembershipLookup) (*harmoniagateway.Gateway, error) {
	if !envBool("HARMONIA_GATEWAY_ENABLED") {
		return nil, nil
	}
	if pool == nil {
		return nil, errors.New("HARMONIA_GATEWAY_ENABLED needs DATABASE_URL")
	}
	feed := harmoniafeed.New(harmoniafeed.Config{Pool: pool, Valkey: valkey})
	go func() {
		if err := feed.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("harmonia_feed_stopped", "error", err)
		}
	}()
	traced := tracedPool{inner: pool}
	cfg := harmoniagateway.Config{
		Authenticator: harmoniaAuthenticator{verifier: verifier, db: traced},
		Authorizer:    harmoniaAuthorizer{pool: traced, membership: membership},
		Mutator:       harmoniaMutator{pool: traced, membership: membership},
		Store:         harmoniaStore{pool: traced},
		Feed:          harmoniagateway.FromFeed(feed),
		Epoch:         envOr("HARMONIA_EPOCH", defaultHarmoniaEpoch),
		ServerVersion: envOr("DD_VERSION", "dev"),
		AllowJSON:     envBool("HARMONIA_ALLOW_JSON"),
	}
	if valkey != nil {
		cfg.Presence = harmoniafeed.NewPresence(valkey, 0, nil)
		cfg.People = harmoniaPeople{db: traced}
	}
	if limit := envInt("HARMONIA_MAX_CONNECTIONS"); limit > 0 {
		cfg.MaxConnections = limit
	}
	if limit := envInt("HARMONIA_MAX_SUBSCRIPTIONS_PER_ORGANIZATION"); limit > 0 {
		cfg.MaxSubscriptionsPerOrganization = limit
	}
	return harmoniagateway.New(cfg)
}

func envBool(name string) bool {
	value, err := strconv.ParseBool(strings.TrimSpace(os.Getenv(name)))
	return err == nil && value
}

func envOr(name, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(name)); value != "" {
		return value
	}
	return fallback
}

func envInt(name string) int {
	value, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name)))
	if err != nil {
		return 0
	}
	return value
}

func registerHarmoniaRoutes(mux *http.ServeMux, gateway *harmoniagateway.Gateway) {
	if gateway != nil {
		gateway.Register(mux, harmoniaRoutePrefix)
	}
}

// harmoniaAuthenticator verifies the session access token from Hello or Authenticate the same
// way the REST API verifies a bearer token.
type harmoniaAuthenticator struct {
	verifier SessionVerifier
	db       dictionaryDB
}

func (a harmoniaAuthenticator) Authenticate(ctx context.Context, token string) (harmoniagateway.Identity, error) {
	claims, err := a.verifier.VerifyAccessToken(ctx, token)
	if err != nil {
		var rejected authError
		if errors.As(err, &rejected) {
			return harmoniagateway.Identity{}, harmoniagateway.ErrUnauthenticated
		}
		return harmoniagateway.Identity{}, err
	}
	if claims.ExpiresAt.IsZero() {
		return harmoniagateway.Identity{}, harmoniagateway.ErrUnauthenticated
	}
	var userID string
	err = a.db.QueryRow(ctx, `select id::text from users where workos_user_id = $1`, claims.UserID).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniagateway.Identity{}, harmoniagateway.ErrUnauthenticated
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

// harmoniaPeople names a person in presence, and says which vendor team they are in. A vendor is
// in no other team (applyVendorTeamJoinRules).
type harmoniaPeople struct{ db dictionaryDB }

func (p harmoniaPeople) Person(ctx context.Context, userID, organizationID string) (harmoniagateway.Person, error) {
	var first, last *string
	var person harmoniagateway.Person
	err := p.db.QueryRow(ctx, `
        select u.first_name, u.last_name, coalesce((
            select min(t.id::text) from team_memberships tm join teams t on t.id = tm.team_id
            where tm.user_id = u.id and t.organization_id = $2::uuid and t.is_vendor), '')
        from users u where u.id = $1::uuid`, userID, organizationID).Scan(&first, &last, &person.VendorTeamID)
	if err != nil {
		return harmoniagateway.Person{}, err
	}
	person.Name = harmoniaPersonName(first, last)
	return person, nil
}

// harmoniaAuthorizer holds a subscription to the editor's read rules for one file in one
// locale (editorCatAPI.handle): the project's team or an org-wide role reads every file; project
// grants read their languages; and anyone else, a vendor always, reads only the files and
// languages of the open tasks they own (vendor-access.go).
type harmoniaAuthorizer struct {
	pool       dictionaryPool
	membership organizationMembershipLookup
}

func (a harmoniaAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	_, err := a.access(ctx, identity, scope, false)
	return err
}

type harmoniaAccess struct {
	actor      editorCatActor
	project    editorCatProject
	sourcePath string
}

// taskEdit allows a task to supplement a read-only grant for saves and comments.
func (a harmoniaAuthorizer) access(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope, taskEdit bool) (harmoniaAccess, error) {
	claims, ok := identity.Credential.(AuthClaims)
	if !ok {
		return harmoniaAccess{}, harmoniagateway.ErrPermissionDenied
	}
	if _, err := uuid.Parse(scope.GetOrganizationId()); err != nil {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	if _, err := uuid.Parse(scope.GetFileId()); err != nil {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	var slug string
	err := a.pool.QueryRow(ctx, `select slug from organizations where id = $1::uuid`, scope.GetOrganizationId()).Scan(&slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return harmoniaAccess{}, err
	}
	resolved, vendor, err := resolveOrganizationActorAllowingVendorIf(ctx, a.pool, a.membership, claims, slug, true)
	if err != nil {
		var access *publicauth.AccessError
		if errors.As(err, &access) && access.Status < http.StatusInternalServerError {
			return harmoniaAccess{}, harmoniagateway.ErrPermissionDenied
		}
		return harmoniaAccess{}, err
	}
	actor := editorCatActor{
		userID:           resolved.userID,
		organizationID:   resolved.organizationID,
		organizationSlug: slug,
		role:             resolved.role,
		vendor:           vendor,
	}

	// The file, on the scope's branch, in the scope's project.
	var sourcePath, branch string
	err = a.pool.QueryRow(ctx, `
        select source_path, branch_name from repository_source_files
        where id = $1::uuid and organization_id = $2 and project_id = $3`,
		scope.GetFileId(), actor.organizationID, scope.GetProjectId()).Scan(&sourcePath, &branch)
	if errors.Is(err, pgx.ErrNoRows) {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return harmoniaAccess{}, err
	}
	if branch != scope.GetBranch() {
		return harmoniaAccess{}, harmoniagateway.ErrNotFound
	}

	api := &editorCatAPI{pool: a.pool}
	locale := scope.GetLocale()
	// The team rule first. A vendor never passes it.
	if !actor.isVendor() && actor.canRead() {
		project, err := api.ownedProject(ctx, actor, scope.GetProjectId())
		var missing *editorCatError
		switch {
		case err == nil:
			if project.Source != "native" {
				return harmoniaAccess{}, harmoniagateway.ErrNotFound
			}
			if project.viaTeam || actor.hasOrgWideProjectAccess() {
				return harmoniaAccess{actor, project, sourcePath}, nil
			}
			grants, err := loadProjectGrantScope(ctx, a.pool, actor.organizationID, actor.userID, project.ID, actor.role)
			if err != nil {
				return harmoniaAccess{}, err
			}
			actor.grantScope = grants
			if grants == nil || (grants.allowsLocale(projectGrantRead, locale) && (!taskEdit || actor.canEditLocale(locale))) {
				return harmoniaAccess{actor, project, sourcePath}, nil
			}
			// Grants on other languages must not lock the owner of a task out of it.
		case errors.As(err, &missing) && missing.code == "project_not_found":
		default:
			return harmoniaAccess{}, err
		}
	}

	// Through an open task they own: its file and languages only.
	project, tasks, err := api.taskScopedProject(ctx, actor, scope.GetProjectId())
	if err != nil {
		return harmoniaAccess{}, err
	}
	if tasks == nil || !tasks.allows(sourcePath, branch, locale) {
		return harmoniaAccess{}, harmoniagateway.ErrPermissionDenied
	}
	actor.taskScope = tasks
	actor.branch = branch
	actor.grantScope = nil
	if !actor.canRead() || project.Source != "native" {
		return harmoniaAccess{}, harmoniagateway.ErrPermissionDenied
	}
	return harmoniaAccess{actor, project, sourcePath}, nil
}

// harmoniaShutdown closes open sync connections before the HTTP server stops, so clients
// reconnect elsewhere and resume from their cursors.
func harmoniaShutdown(ctx context.Context, gateway *harmoniagateway.Gateway) {
	if gateway == nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	gateway.Shutdown(ctx)
}
