package contenteditor

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// projectGrantAccessSQLTemplate is true when a grant names the user, directly or through a
// non-vendor team they are in, on the project. %[1]s is the project id expression, %[2]s the
// user parameter, %[3]s the organization parameter and %[4]s an extra condition on the grant g.
const projectGrantAccessSQLTemplate = `exists (
            select 1 from project_access_grants g
            where g.project_id = %[1]s and g.organization_id = %[3]s%[4]s
              and (
                g.user_id = %[2]s
                or g.team_id in (
                    select gtm.team_id from team_memberships gtm
                    join teams gt on gt.id = gtm.team_id
                    where gtm.user_id = %[2]s and gt.organization_id = %[3]s and not gt.is_vendor
                )
              )
              and not exists (
                select 1 from team_memberships gvm
                join teams gvt on gvt.id = gvm.team_id
                where gvm.user_id = %[2]s and gvt.organization_id = %[3]s and gvt.is_vendor
              )
        )`

// ProjectGrantAccessSQL is the grant clause for a project id expression such as "p.id", with
// the user and organization given as SQL expressions such as "$4" and "$2".
func ProjectGrantAccessSQL(projectIDExpr, userExpr, orgExpr string) string {
	return fmt.Sprintf(projectGrantAccessSQLTemplate, projectIDExpr, userExpr, orgExpr, "")
}

// ProjectGrantLocaleAccessSQL is ProjectGrantAccessSQL for grants that also cover a language,
// given as a SQL expression. It must not use the aliases g, gtm, gt, gvm or gvt.
func ProjectGrantLocaleAccessSQL(projectIDExpr, userExpr, orgExpr, localeExpr string) string {
	return fmt.Sprintf(projectGrantAccessSQLTemplate, projectIDExpr, userExpr, orgExpr,
		" and (cardinality(g.locales) = 0 or "+localeExpr+" = any(g.locales))")
}

// ProjectGrantAllLocalesAccessSQL is ProjectGrantAccessSQL for grants on every language.
func ProjectGrantAllLocalesAccessSQL(projectIDExpr, userExpr, orgExpr string) string {
	return fmt.Sprintf(projectGrantAccessSQLTemplate, projectIDExpr, userExpr, orgExpr, " and cardinality(g.locales) = 0")
}

// FormatProjectReadAccessSQL is the read gate for a project aliased p: the team gate, or a
// project access grant. What a grant-only reader may change is checked where they change it.
func FormatProjectReadAccessSQL(orgWideParam, userParam, orgParam int) string {
	return "(" + FormatQaProjectTeamAccessSQL(orgWideParam, userParam, orgParam) + " or " +
		ProjectGrantAccessSQLParams("p.id", userParam, orgParam) + ")"
}

// FormatProjectManageAccessSQL is the gate for changing a project aliased p as a whole: the team
// gate, or a manager grant on every language. The caller has checked that the person's workspace
// role may change projects, which a grant never raises. It is AllowsAllLocales(ProjectGrantManage)
// in SQL.
func FormatProjectManageAccessSQL(orgWideParam, userParam, orgParam int) string {
	grant := fmt.Sprintf(projectGrantAccessSQLTemplate, "p.id", fmt.Sprintf("$%d", userParam), fmt.Sprintf("$%d", orgParam),
		" and g.role = 'manager' and cardinality(g.locales) = 0")
	return "(" + FormatQaProjectTeamAccessSQL(orgWideParam, userParam, orgParam) + " or " + grant + ")"
}

// ProjectGrantAccessSQLParams is ProjectGrantAccessSQL for numbered parameters.
func ProjectGrantAccessSQLParams(projectIDExpr string, userParam, orgParam int) string {
	return ProjectGrantAccessSQL(projectIDExpr, fmt.Sprintf("$%d", userParam), fmt.Sprintf("$%d", orgParam))
}

type ProjectGrantAction int

const (
	ProjectGrantRead ProjectGrantAction = iota
	ProjectGrantEdit
	ProjectGrantApprove
	ProjectGrantManage
)

// GrantRoleActions is what each grant role allows before the workspace role ceiling.
var GrantRoleActions = map[string][]ProjectGrantAction{
	"viewer":     {ProjectGrantRead},
	"translator": {ProjectGrantRead, ProjectGrantEdit},
	"reviewer":   {ProjectGrantRead, ProjectGrantEdit, ProjectGrantApprove},
	"manager":    {ProjectGrantRead, ProjectGrantEdit, ProjectGrantApprove, ProjectGrantManage},
}

// workspaceRoleAllowsGrantAction is the workspace role ceiling for each action, the same
// capabilities as policy.ts: projects:read, jobs:write, reviews:approve, projects:write.
func workspaceRoleAllowsGrantAction(role string, action ProjectGrantAction) bool {
	switch action {
	case ProjectGrantRead:
		switch role {
		case "admin", "localization_manager", "developer", "reviewer", "translator", "member":
			return true
		}
	case ProjectGrantEdit:
		switch role {
		case "admin", "localization_manager", "developer", "reviewer", "translator":
			return true
		}
	case ProjectGrantApprove:
		switch role {
		case "admin", "localization_manager", "reviewer":
			return true
		}
	case ProjectGrantManage:
		switch role {
		case "admin", "localization_manager", "developer":
			return true
		}
	}
	return false
}

func grantRoleAllows(grantRole string, action ProjectGrantAction) bool {
	for _, allowed := range GrantRoleActions[grantRole] {
		if allowed == action {
			return true
		}
	}
	return false
}

type ProjectGrantEntry struct {
	Role    string
	Locales []string
}

type ProjectGrantActionScope struct {
	AllLocales bool
	Locales    map[string]struct{}
}

// ProjectGrantScope is what a person reaching a project only through grants may do there.
type ProjectGrantScope struct {
	Actions map[ProjectGrantAction]ProjectGrantActionScope
}

func BuildProjectGrantScope(workspaceRole string, grants []ProjectGrantEntry) *ProjectGrantScope {
	scope := &ProjectGrantScope{Actions: map[ProjectGrantAction]ProjectGrantActionScope{}}
	for _, action := range []ProjectGrantAction{ProjectGrantRead, ProjectGrantEdit, ProjectGrantApprove, ProjectGrantManage} {
		entry := ProjectGrantActionScope{Locales: map[string]struct{}{}}
		if workspaceRoleAllowsGrantAction(workspaceRole, action) {
			for _, grant := range grants {
				if !grantRoleAllows(grant.Role, action) {
					continue
				}
				if len(grant.Locales) == 0 {
					entry.AllLocales = true
					continue
				}
				for _, locale := range grant.Locales {
					entry.Locales[locale] = struct{}{}
				}
			}
		}
		scope.Actions[action] = entry
	}
	return scope
}

func (s *ProjectGrantScope) AllowsLocale(action ProjectGrantAction, locale string) bool {
	entry := s.Actions[action]
	if entry.AllLocales {
		return true
	}
	_, ok := entry.Locales[locale]
	return ok
}

// AllowsAllLocales is for an action that names no language: it needs the action everywhere.
func (s *ProjectGrantScope) AllowsAllLocales(action ProjectGrantAction) bool {
	return s.Actions[action].AllLocales
}

func (s *ProjectGrantScope) AllowsAny(action ProjectGrantAction) bool {
	entry := s.Actions[action]
	return entry.AllLocales || len(entry.Locales) > 0
}

// LoadProjectGrantScope returns the scope of a person on a project when they reach only part of
// it, or nil when they reach it in full. Someone in the owning team (or the default team for a
// project with none) reaches it in full unless the project limits the owning team to some
// languages: then they read, translate and approve with their workspace role in those languages,
// plus what their grants add, and still manage the project as a whole. Anyone else reaches it only through grants. Org-wide callers should not call it.
func LoadProjectGrantScope(ctx context.Context, db DB, organizationID, userID, projectID, workspaceRole string) (*ProjectGrantScope, error) {
	var inOwningTeam bool
	var owningTeamLocales []string
	err := db.QueryRow(ctx, `
        select exists (
            select 1 from team_memberships m
            join teams t on t.id = m.team_id
            where m.user_id = $3 and t.organization_id = $2
              and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
        ), p.owning_team_locales
        from projects p
        where p.id = $1 and p.organization_id = $2`, projectID, organizationID, userID).Scan(&inOwningTeam, &owningTeamLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		inOwningTeam = false
	} else if err != nil {
		return nil, err
	}
	if inOwningTeam && len(owningTeamLocales) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select g.role::text, g.locales
        from project_access_grants g
        where g.project_id = $1 and g.organization_id = $2
          and (g.user_id = $3 or g.team_id in (
            select tm.team_id from team_memberships tm
            join teams t on t.id = tm.team_id
            where tm.user_id = $3 and t.organization_id = $2 and not t.is_vendor
          ))`, projectID, organizationID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var grants []ProjectGrantEntry
	for rows.Next() {
		var entry ProjectGrantEntry
		if err := rows.Scan(&entry.Role, &entry.Locales); err != nil {
			return nil, err
		}
		grants = append(grants, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if inOwningTeam {
		grants = append(grants, ProjectGrantEntry{Role: "manager", Locales: owningTeamLocales})
	}
	scope := BuildProjectGrantScope(workspaceRole, grants)
	if inOwningTeam {
		scope.keepOwningTeamManagement(workspaceRole)
	}
	return scope, nil
}

// keepOwningTeamManagement lets an owning team limited to some languages still change the
// project as a whole (source files, settings, jobs) when their workspace role allows it. The
// limit is on which languages they read, translate and approve.
func (s *ProjectGrantScope) keepOwningTeamManagement(workspaceRole string) {
	if workspaceRoleAllowsGrantAction(workspaceRole, ProjectGrantManage) {
		s.Actions[ProjectGrantManage] = ProjectGrantActionScope{AllLocales: true, Locales: map[string]struct{}{}}
	}
}
