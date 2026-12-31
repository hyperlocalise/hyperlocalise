package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Project access grants: share a project with a team or a person beyond its owning team, with a
// role and the languages it covers (project-access.go). Admins and localization managers manage
// them for any project; a manager of the owning team for that team's projects. Vendor teams and
// people in them are never given a grant.

const projectGrantMaxLocales = 200

type projectGrantPrincipal struct {
	Kind         string  `json:"kind"`
	TeamID       *string `json:"teamId,omitempty"`
	TeamName     *string `json:"teamName,omitempty"`
	WorkosUserID *string `json:"workosUserId,omitempty"`
	Email        *string `json:"email,omitempty"`
	FirstName    *string `json:"firstName,omitempty"`
	LastName     *string `json:"lastName,omitempty"`
}

type projectGrantRecord struct {
	ID        string                `json:"id"`
	Principal projectGrantPrincipal `json:"principal"`
	Role      string                `json:"role"`
	Locales   []string              `json:"locales"`
	CreatedAt string                `json:"createdAt"`
	UpdatedAt string                `json:"updatedAt"`
}

type projectGrantProject struct {
	id                string
	teamID            *string
	targetLocales     []string
	owningTeamLocales []string
}

func (api *teamAPI) registerProjectGrants(route func(string, func(*http.Request, teamActor) (any, int, error))) {
	g := orgRoutePrefix + "/projects/{projectId}/access-grants"
	route("GET "+g, bindActor(api, (*teamAPI).listProjectGrantsHandler))
	route("POST "+g, bindActor(api, (*teamAPI).createProjectGrantHandler))
	route("PATCH "+g+"/{grantId}", bindActor(api, (*teamAPI).updateProjectGrantHandler))
	route("DELETE "+g+"/{grantId}", bindActor(api, (*teamAPI).deleteProjectGrantHandler))
	route("GET "+orgRoutePrefix+"/teams/{teamId}/project-grants", bindActor(api, (*teamAPI).listTeamProjectGrantsHandler))
	route("GET "+orgRoutePrefix+"/projects/{projectId}/access-people", bindActor(api, (*teamAPI).listProjectAccessPeopleHandler))
	route("PUT "+orgRoutePrefix+"/projects/{projectId}/owning-team-locales", bindActor(api, (*teamAPI).updateOwningTeamLocalesHandler))
}

// manageableGrantProject loads a native or provider project the actor may share: any project
// for admins and localization managers, the owning team's projects for its managers.
func (api *teamAPI) manageableGrantProject(ctx context.Context, actor teamActor, rawProjectID string) (projectGrantProject, error) {
	projectID := normalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return projectGrantProject{}, teamFailure(404, "project_not_found")
	}
	var project projectGrantProject
	var locales []byte
	err := api.pool.QueryRow(ctx, `
        select p.id, p.team_id, coalesce(p.target_locales, '[]'::jsonb), p.owning_team_locales
        from projects p
        where p.id = $1 and p.organization_id = $2
          and ($3 or exists (
            select 1 from team_memberships m
            join teams t on t.id = m.team_id
            where m.user_id = $4 and m.role = 'manager' and t.organization_id = $2
              and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
          ))`, projectID, actor.organizationID, actor.canManageTeams(), actor.userID).
		Scan(&project.id, &project.teamID, &locales, &project.owningTeamLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectGrantProject{}, teamFailure(404, "project_not_found")
	}
	if err != nil {
		return projectGrantProject{}, err
	}
	if err := json.Unmarshal(locales, &project.targetLocales); err != nil {
		project.targetLocales = nil
	}
	return project, nil
}

func (api *teamAPI) listProjectGrantsHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	grants, err := loadProjectGrants(ctx, api.pool, actor.organizationID, "g.project_id = $2", project.id)
	if err != nil {
		return nil, 0, err
	}
	var owningTeam any
	var teamID, teamName, teamSlug string
	err = api.pool.QueryRow(ctx, `
        select t.id, t.name, t.slug from projects p
        join teams t on t.organization_id = p.organization_id
          and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
        where p.id = $1 and p.organization_id = $2
        limit 1`, project.id, actor.organizationID).Scan(&teamID, &teamName, &teamSlug)
	switch {
	case err == nil:
		owningTeam = map[string]string{"id": teamID, "name": teamName, "slug": teamSlug}
	case !errors.Is(err, pgx.ErrNoRows):
		return nil, 0, err
	}
	targetLocales := project.targetLocales
	if targetLocales == nil {
		targetLocales = []string{}
	}
	owningTeamLocales := project.owningTeamLocales
	if owningTeamLocales == nil {
		owningTeamLocales = []string{}
	}
	return map[string]any{
		"grants": grants, "owningTeam": owningTeam, "owningTeamLocales": owningTeamLocales, "targetLocales": targetLocales,
	}, 200, nil
}

// listTeamProjectGrantsHandler lists the projects shared with a team, for anyone who can see it.
func (api *teamAPI) listTeamProjectGrantsHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	teamID := r.PathValue("teamId")
	if !validTeamID(teamID) {
		return nil, 0, teamFailure(404, "team_not_found")
	}
	if _, err := api.accessibleTeam(ctx, actor, teamID); err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(ctx, `
        select g.id, p.id, p.name, g.role::text, g.locales
        from project_access_grants g
        join projects p on p.id = g.project_id and p.organization_id = g.organization_id
        where g.organization_id = $1 and g.team_id = $2
        order by p.name, p.id`, actor.organizationID, teamID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	projects := []map[string]any{}
	for rows.Next() {
		var grantID, projectID, projectName, role string
		var locales []string
		if err := rows.Scan(&grantID, &projectID, &projectName, &role, &locales); err != nil {
			return nil, 0, err
		}
		if locales == nil {
			locales = []string{}
		}
		projects = append(projects, map[string]any{
			"grantId": grantID, "projectId": projectID, "projectName": projectName, "role": role, "locales": locales,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"projects": projects}, 200, nil
}

func loadProjectGrants(ctx context.Context, db dictionaryDB, organizationID, where string, args ...any) ([]projectGrantRecord, error) {
	rows, err := db.Query(ctx, `
        select g.id, g.role::text, g.locales, g.created_at, g.updated_at,
               t.id, t.name, u.workos_user_id, u.email, u.first_name, u.last_name
        from project_access_grants g
        left join teams t on t.id = g.team_id
        left join users u on u.id = g.user_id
        where g.organization_id = $1 and `+where+`
        order by g.created_at, g.id`, append([]any{organizationID}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	grants := []projectGrantRecord{}
	for rows.Next() {
		var record projectGrantRecord
		var createdAt, updatedAt time.Time
		var principal projectGrantPrincipal
		if err := rows.Scan(&record.ID, &record.Role, &record.Locales, &createdAt, &updatedAt,
			&principal.TeamID, &principal.TeamName, &principal.WorkosUserID, &principal.Email, &principal.FirstName, &principal.LastName); err != nil {
			return nil, err
		}
		principal.Kind = "user"
		if principal.TeamID != nil {
			principal.Kind = "team"
		}
		if record.Locales == nil {
			record.Locales = []string{}
		}
		record.Principal = principal
		record.CreatedAt = formatTeamTime(createdAt)
		record.UpdatedAt = formatTeamTime(updatedAt)
		grants = append(grants, record)
	}
	return grants, rows.Err()
}

type projectGrantBody struct {
	TeamID       *string   `json:"teamId"`
	WorkosUserID *string   `json:"workosUserId"`
	Role         *string   `json:"role"`
	Locales      *[]string `json:"locales"`
}

func parseProjectGrantBody(r *http.Request) (projectGrantBody, error) {
	var body projectGrantBody
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil {
		return body, teamFailureWithMessage(400, "invalid_project_grant", "Invalid project access payload")
	}
	if body.Role != nil {
		if _, ok := grantRoleActions[*body.Role]; !ok {
			return body, teamFailureWithMessage(400, "invalid_project_grant", "Unknown project role")
		}
	}
	return body, nil
}

// normalizeGrantLocales keeps each language once and refuses one the project does not target.
func normalizeGrantLocales(requested []string, targetLocales []string) ([]string, error) {
	if len(requested) > projectGrantMaxLocales {
		return nil, teamFailureWithMessage(400, "invalid_project_grant", "Too many languages")
	}
	locales := []string{}
	for _, raw := range requested {
		locale := strings.TrimSpace(raw)
		if locale == "" || slices.Contains(locales, locale) {
			continue
		}
		if !slices.Contains(targetLocales, locale) {
			return nil, teamFailureWithMessage(400, "invalid_project_grant_locale", "The project does not translate into "+locale)
		}
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	return locales, nil
}

func (api *teamAPI) createProjectGrantHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	body, err := parseProjectGrantBody(r)
	if err != nil {
		return nil, 0, err
	}
	if (body.TeamID == nil) == (body.WorkosUserID == nil) {
		return nil, 0, teamFailureWithMessage(400, "invalid_project_grant", "Choose a team or a person")
	}
	role := "translator"
	if body.Role != nil {
		role = *body.Role
	}
	var requested []string
	if body.Locales != nil {
		requested = *body.Locales
	}
	locales, err := normalizeGrantLocales(requested, project.targetLocales)
	if err != nil {
		return nil, 0, err
	}

	var teamID, userID *string
	if body.TeamID != nil {
		id := strings.TrimSpace(*body.TeamID)
		if !validTeamID(id) {
			return nil, 0, teamFailure(404, "team_not_found")
		}
		var isVendor bool
		var slug string
		err := api.pool.QueryRow(ctx, `select is_vendor, slug from teams where id = $1 and organization_id = $2`, id, actor.organizationID).Scan(&isVendor, &slug)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, teamFailure(404, "team_not_found")
		}
		if err != nil {
			return nil, 0, err
		}
		if isVendor {
			return nil, 0, teamFailureWithMessage(409, "vendor_team_not_allowed", "Vendor teams reach only the jobs given to them, so a project cannot be shared with one.")
		}
		if (project.teamID != nil && *project.teamID == id) || (project.teamID == nil && slug == "default") {
			return nil, 0, teamFailureWithMessage(409, "owning_team_grant", "This team already owns the project.")
		}
		teamID = &id
	} else {
		var id string
		var inVendor bool
		err := api.pool.QueryRow(ctx, `
            select u.id, exists (
                select 1 from team_memberships vm join teams vt on vt.id = vm.team_id
                where vm.user_id = u.id and vt.organization_id = $2 and vt.is_vendor
            )
            from users u
            join organization_memberships m on m.user_id = u.id and m.organization_id = $2
            where u.workos_user_id = $1`, strings.TrimSpace(*body.WorkosUserID), actor.organizationID).Scan(&id, &inVendor)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, teamFailure(404, "organization_member_not_found")
		}
		if err != nil {
			return nil, 0, err
		}
		if inVendor {
			return nil, 0, teamFailureWithMessage(409, "vendor_member_not_allowed", "People in vendor teams reach only the jobs given to them, so a project cannot be shared with them.")
		}
		userID = &id
	}

	var grant projectGrantRecord
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		var grantID string
		if err := tx.QueryRow(ctx, `
        insert into project_access_grants (organization_id, project_id, team_id, user_id, role, locales, created_by_user_id)
        values ($1, $2, $3, $4, $5::project_grant_role, $6, $7)
        returning id`, actor.organizationID, project.id, teamID, userID, role, locales, actor.userID).Scan(&grantID); err != nil {
			return err
		}
		var err error
		grant, err = api.recordProjectGrantChange(ctx, tx, actor, "project_access_granted", project.id, grantID)
		return err
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return nil, 0, teamFailureWithMessage(409, "project_grant_exists", "This project is already shared with them.")
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"grant": grant}, 201, nil
}

func (api *teamAPI) updateProjectGrantHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	grantID := r.PathValue("grantId")
	if !validTeamID(grantID) {
		return nil, 0, teamFailure(404, "project_grant_not_found")
	}
	body, err := parseProjectGrantBody(r)
	if err != nil {
		return nil, 0, err
	}
	if body.TeamID != nil || body.WorkosUserID != nil {
		return nil, 0, teamFailureWithMessage(400, "invalid_project_grant", "Who a grant is for cannot change")
	}
	var locales *[]string
	if body.Locales != nil {
		normalized, err := normalizeGrantLocales(*body.Locales, project.targetLocales)
		if err != nil {
			return nil, 0, err
		}
		locales = &normalized
	}
	var grant projectGrantRecord
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
        update project_access_grants
        set role = coalesce($4::project_grant_role, role),
            locales = coalesce($5::text[], locales),
            updated_at = now()
        where id = $1 and organization_id = $2 and project_id = $3`,
			grantID, actor.organizationID, project.id, body.Role, locales)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return teamFailure(404, "project_grant_not_found")
		}
		grant, err = api.recordProjectGrantChange(ctx, tx, actor, "project_access_updated", project.id, grantID)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"grant": grant}, 200, nil
}

func (api *teamAPI) deleteProjectGrantHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	grantID := r.PathValue("grantId")
	if !validTeamID(grantID) {
		return nil, 0, teamFailure(404, "project_grant_not_found")
	}
	grants, err := loadProjectGrants(ctx, api.pool, actor.organizationID, "g.id = $2 and g.project_id = $3", grantID, project.id)
	if err != nil {
		return nil, 0, err
	}
	if len(grants) == 0 {
		return nil, 0, teamFailure(404, "project_grant_not_found")
	}
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `delete from project_access_grants where id = $1 and organization_id = $2 and project_id = $3`,
			grantID, actor.organizationID, project.id)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return teamFailure(404, "project_grant_not_found")
		}
		return api.recordProjectGrantActivity(ctx, tx, actor, "project_access_revoked", project.id, grants[0])
	})
	if err != nil {
		return nil, 0, err
	}
	return nil, 204, nil
}

// recordProjectGrantChange records a grant that tx has just saved, and returns it.
func (api *teamAPI) recordProjectGrantChange(ctx context.Context, tx pgx.Tx, actor teamActor, eventType, projectID, grantID string) (projectGrantRecord, error) {
	grants, err := loadProjectGrants(ctx, tx, actor.organizationID, "g.id = $2", grantID)
	if err != nil {
		return projectGrantRecord{}, err
	}
	if len(grants) == 0 {
		return projectGrantRecord{}, errors.New("saved project grant was not found")
	}
	return grants[0], api.recordProjectGrantActivity(ctx, tx, actor, eventType, projectID, grants[0])
}

// recordProjectGrantActivity logs opaque ids only: no names or emails.
func (api *teamAPI) recordProjectGrantActivity(ctx context.Context, tx pgx.Tx, actor teamActor, eventType, projectID string, grant projectGrantRecord) error {
	payload := map[string]any{
		"projectId": projectID, "grantId": grant.ID, "role": grant.Role, "locales": grant.Locales,
		"principalKind": grant.Principal.Kind,
	}
	if grant.Principal.TeamID != nil {
		payload["teamId"] = *grant.Principal.TeamID
	}
	if grant.Principal.WorkosUserID != nil {
		payload["workosUserId"] = *grant.Principal.WorkosUserID
	}
	return recordActivityEvent(ctx, api.activityLog, "project", tx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        payload,
		TargetID:       projectID,
		TargetKind:     "project",
	})
}
