package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Who can reach which project, for the project People panel and the Members page. It follows the
// read gate (project-access.go): admins and localization managers reach every project; anyone
// else through the owning team (or the default team for a project with none), or a grant to them
// or a non-vendor team they are in. People in a vendor team reach no project this way.

// projectAccessEdgesSQL lists one row per way a workspace member reaches a project without an
// org-wide role. $1 is the organization.
const projectAccessEdgesSQL = `
    select m.user_id, p.id as project_id, 'owning_team' as via, t.id::text as team_id, t.name as team_name,
           null::text as role, p.owning_team_locales as locales
    from projects p
    join teams t on t.organization_id = p.organization_id
      and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
    join team_memberships m on m.team_id = t.id
    where p.organization_id = $1
    union all
    select g.user_id, g.project_id, 'direct_grant', null, null, g.role::text, g.locales
    from project_access_grants g
    where g.organization_id = $1 and g.user_id is not null
    union all
    select tm.user_id, g.project_id, 'team_grant', t.id::text, t.name, g.role::text, g.locales
    from project_access_grants g
    join teams t on t.id = g.team_id and t.organization_id = g.organization_id and not t.is_vendor
    join team_memberships tm on tm.team_id = t.id
    where g.organization_id = $1`

// projectAccessEdgesForMembersSQL keeps the edges of workspace members. People in a vendor team
// reach only the tasks given to them (vendor-access.go), so they have none.
const projectAccessEdgesForMembersSQL = `
    select e.* from (` + projectAccessEdgesSQL + `) e
    join organization_memberships om on om.user_id = e.user_id and om.organization_id = $1
    where not exists (
        select 1 from team_memberships vm join teams vt on vt.id = vm.team_id
        where vm.user_id = e.user_id and vt.organization_id = $1 and vt.is_vendor
    )`

func isOrgWideProjectRole(role string) bool {
	return role == "admin" || role == "localization_manager"
}

// projectAccessPath is one way someone reaches a project.
type projectAccessPath struct {
	// Kind is workspace_role, owning_team, direct_grant or team_grant.
	Kind     string  `json:"kind"`
	TeamID   *string `json:"teamId,omitempty"`
	TeamName *string `json:"teamName,omitempty"`
	// Role is the grant role, for grants only.
	Role *string `json:"role,omitempty"`
	// Locales are the languages this path covers. Empty means every language.
	Locales []string `json:"locales"`
}

type projectAccessPerson struct {
	WorkosUserID  string              `json:"workosUserId"`
	Email         string              `json:"email"`
	FirstName     *string             `json:"firstName"`
	LastName      *string             `json:"lastName"`
	AvatarURL     *string             `json:"avatarUrl"`
	WorkspaceRole string              `json:"workspaceRole"`
	Access        []projectAccessPath `json:"access"`
}

func scanProjectAccessPath(via string, teamID, teamName, role *string, locales []string) projectAccessPath {
	if locales == nil {
		locales = []string{}
	}
	return projectAccessPath{Kind: via, TeamID: teamID, TeamName: teamName, Role: role, Locales: locales}
}

// listProjectAccessPeopleHandler lists everyone who can see a project and how, for those who may
// share it.
func (api *teamAPI) listProjectAccessPeopleHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	people, err := loadProjectAccessPeople(ctx, api.pool, actor.organizationID, project.id)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"people": people}, 200, nil
}

func loadProjectAccessPeople(ctx context.Context, db dictionaryDB, organizationID, projectID string) ([]projectAccessPerson, error) {
	rows, err := db.Query(ctx, `
        select u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url, om.role,
               'workspace_role', null::text, null::text, null::text, '{}'::text[]
        from organization_memberships om
        join users u on u.id = om.user_id
        where om.organization_id = $1 and om.role in ('admin', 'localization_manager')
        union all
        select u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url, om.role,
               e.via, e.team_id, e.team_name, e.role, e.locales
        from (`+projectAccessEdgesForMembersSQL+`) e
        join organization_memberships om on om.user_id = e.user_id and om.organization_id = $1
        join users u on u.id = e.user_id
        where e.project_id = $2 and om.role not in ('admin', 'localization_manager')`, organizationID, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byUser := map[string]*projectAccessPerson{}
	order := []string{}
	for rows.Next() {
		var person projectAccessPerson
		var via string
		var teamID, teamName, role *string
		var locales []string
		if err := rows.Scan(&person.WorkosUserID, &person.Email, &person.FirstName, &person.LastName, &person.AvatarURL, &person.WorkspaceRole,
			&via, &teamID, &teamName, &role, &locales); err != nil {
			return nil, err
		}
		existing, ok := byUser[person.WorkosUserID]
		if !ok {
			person.Access = []projectAccessPath{}
			existing = &person
			byUser[person.WorkosUserID] = existing
			order = append(order, person.WorkosUserID)
		}
		existing.Access = append(existing.Access, scanProjectAccessPath(via, teamID, teamName, role, locales))
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	people := make([]projectAccessPerson, 0, len(order))
	for _, id := range order {
		people = append(people, *byUser[id])
	}
	sortProjectAccessPeople(people)
	return people, nil
}

// sortProjectAccessPeople puts org-wide roles first, then sorts by name or email.
func sortProjectAccessPeople(people []projectAccessPerson) {
	sort.SliceStable(people, func(i, j int) bool {
		a, b := isOrgWideProjectRole(people[i].WorkspaceRole), isOrgWideProjectRole(people[j].WorkspaceRole)
		if a != b {
			return a
		}
		return strings.ToLower(projectAccessPersonName(people[i])) < strings.ToLower(projectAccessPersonName(people[j]))
	})
}

func projectAccessPersonName(person projectAccessPerson) string {
	name := strings.TrimSpace(derefString(person.FirstName) + " " + derefString(person.LastName))
	if name == "" {
		return person.Email
	}
	return name
}

type owningTeamLocalesBody struct {
	Locales *[]string `json:"locales"`
}

// updateOwningTeamLocalesHandler sets the languages the owning team works on. An empty list
// means every language of the project, including ones added later.
func (api *teamAPI) updateOwningTeamLocalesHandler(r *http.Request, actor teamActor) (any, int, error) {
	ctx := r.Context()
	project, err := api.manageableGrantProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var body owningTeamLocalesBody
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil || body.Locales == nil {
		return nil, 0, teamFailureWithMessage(400, "invalid_owning_team_locales", "Invalid owning team languages")
	}
	locales, err := normalizeGrantLocales(*body.Locales, project.targetLocales)
	if err != nil {
		var failure *teamError
		// Every invalid language is refused under this route's own code, including one the
		// project does not translate into (invalid_project_grant_locale on the grant routes).
		if errors.As(err, &failure) && (failure.code == "invalid_project_grant" || failure.code == "invalid_project_grant_locale") {
			return nil, 0, teamFailureWithMessage(400, "invalid_owning_team_locales", failure.message)
		}
		return nil, 0, err
	}
	payload := map[string]any{"projectId": project.id, "principalKind": "owning_team", "locales": locales}
	if project.teamID != nil {
		payload["teamId"] = *project.teamID
	}
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
        update projects set owning_team_locales = $3, updated_at = now()
        where id = $1 and organization_id = $2`, project.id, actor.organizationID, locales); err != nil {
			return err
		}
		return recordActivityEvent(ctx, api.activityLog, "project", tx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "project_access_updated",
			OrganizationID: actor.organizationID,
			Payload:        payload,
			TargetID:       project.id,
			TargetKind:     "project",
		})
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"owningTeamLocales": locales}, 200, nil
}

type memberProjectAccessSummary struct {
	AllProjects  bool `json:"allProjects"`
	ProjectCount int  `json:"projectCount"`
}

// listMembersProjectAccessHandler returns how many projects each member reaches, keyed by WorkOS
// user id, for those who manage members.
func (api *memberAPI) listMembersProjectAccessHandler(r *http.Request, actor memberActor) (any, int, error) {
	if !actor.canManageMembers() {
		return nil, 0, memberFailure(403, "forbidden", "Insufficient permissions")
	}
	ctx := r.Context()
	var totalProjects int
	if err := api.pool.QueryRow(ctx, `select count(*) from projects where organization_id = $1`, actor.organizationID).Scan(&totalProjects); err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(ctx, `
        select u.workos_user_id, om.role, coalesce(c.project_count, 0)
        from organization_memberships om
        join users u on u.id = om.user_id
        left join (
            select e.user_id, count(distinct e.project_id) as project_count
            from (`+projectAccessEdgesForMembersSQL+`) e
            group by e.user_id
        ) c on c.user_id = om.user_id
        where om.organization_id = $1`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	access := map[string]memberProjectAccessSummary{}
	for rows.Next() {
		var workosUserID, role string
		var count int
		if err := rows.Scan(&workosUserID, &role, &count); err != nil {
			return nil, 0, err
		}
		if isOrgWideProjectRole(role) {
			access[workosUserID] = memberProjectAccessSummary{AllProjects: true, ProjectCount: totalProjects}
			continue
		}
		access[workosUserID] = memberProjectAccessSummary{ProjectCount: count}
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"projectAccess": access, "totalProjects": totalProjects}, 200, nil
}

type memberProjectAccess struct {
	ProjectID   string              `json:"projectId"`
	ProjectName string              `json:"projectName"`
	Access      []projectAccessPath `json:"access"`
}

// getMemberProjectAccessHandler lists the projects one member reaches and how.
func (api *memberAPI) getMemberProjectAccessHandler(r *http.Request, actor memberActor) (any, int, error) {
	if !actor.canManageMembers() {
		return nil, 0, memberFailure(403, "forbidden", "Insufficient permissions")
	}
	ctx := r.Context()
	workosUserID := strings.TrimSpace(r.PathValue("workosUserId"))
	var userID, role string
	err := api.pool.QueryRow(ctx, `
        select u.id, om.role from organization_memberships om
        join users u on u.id = om.user_id
        where om.organization_id = $1 and u.workos_user_id = $2`, actor.organizationID, workosUserID).Scan(&userID, &role)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, memberFailure(404, "member_not_found", "Member not found")
	}
	if err != nil {
		return nil, 0, err
	}
	var totalProjects int
	if err := api.pool.QueryRow(ctx, `select count(*) from projects where organization_id = $1`, actor.organizationID).Scan(&totalProjects); err != nil {
		return nil, 0, err
	}
	projects := []memberProjectAccess{}
	if isOrgWideProjectRole(role) {
		return map[string]any{"allProjects": true, "totalProjects": totalProjects, "projects": projects}, 200, nil
	}
	rows, err := api.pool.Query(ctx, `
        select p.id, p.name, e.via, e.team_id, e.team_name, e.role, e.locales
        from (`+projectAccessEdgesForMembersSQL+`) e
        join projects p on p.id = e.project_id and p.organization_id = $1
        where e.user_id = $2
        order by lower(p.name), p.id`, actor.organizationID, userID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID, projectName, via string
		var teamID, teamName, grantRole *string
		var locales []string
		if err := rows.Scan(&projectID, &projectName, &via, &teamID, &teamName, &grantRole, &locales); err != nil {
			return nil, 0, err
		}
		path := scanProjectAccessPath(via, teamID, teamName, grantRole, locales)
		if n := len(projects); n > 0 && projects[n-1].ProjectID == projectID {
			projects[n-1].Access = append(projects[n-1].Access, path)
			continue
		}
		projects = append(projects, memberProjectAccess{ProjectID: projectID, ProjectName: projectName, Access: []projectAccessPath{path}})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"allProjects": false, "totalProjects": totalProjects, "projects": projects}, 200, nil
}
