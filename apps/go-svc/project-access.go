package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"

	"github.com/jackc/pgx/v5"
)

// Project access grants share a project with a person, or with a team they are in, beyond the
// team that owns it, with a role and the languages it covers. A grant only narrows: what someone
// may do through it is what their workspace role allows and what the grant role allows, in the
// grant's languages only. A vendor never reaches a project through a grant.
//
// Keep in step with apps/hyperlocalise-web/src/lib/projects/access/project-grant-policy.ts and
// project-grant-scope.ts.

// projectGrantAccessSQLTemplate is true when a grant names the user, directly or through a
// non-vendor team they are in, on the project. %[1]s is the project id expression, %[2]s the
// user parameter, %[3]s the organization parameter.
const projectGrantAccessSQLTemplate = `exists (
            select 1 from project_access_grants g
            where g.project_id = %[1]s and g.organization_id = %[3]s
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

// projectGrantAccessSQL is the grant clause for a project id expression such as "p.id", with
// the user and organization given as SQL expressions such as "$4" and "$2".
func projectGrantAccessSQL(projectIDExpr, userExpr, orgExpr string) string {
	return fmt.Sprintf(projectGrantAccessSQLTemplate, projectIDExpr, userExpr, orgExpr)
}

// formatProjectReadAccessSQL is the read gate for a project aliased p: the team gate, or a
// project access grant. What a grant-only reader may change is checked where they change it.
func formatProjectReadAccessSQL(orgWideParam, userParam, orgParam int) string {
	return "(" + formatQaProjectTeamAccessSQL(orgWideParam, userParam, orgParam) + " or " +
		projectGrantAccessSQLParams("p.id", userParam, orgParam) + ")"
}

// projectGrantAccessSQLParams is projectGrantAccessSQL for numbered parameters.
func projectGrantAccessSQLParams(projectIDExpr string, userParam, orgParam int) string {
	return projectGrantAccessSQL(projectIDExpr, fmt.Sprintf("$%d", userParam), fmt.Sprintf("$%d", orgParam))
}

type projectGrantAction int

const (
	projectGrantRead projectGrantAction = iota
	projectGrantEdit
	projectGrantApprove
	projectGrantManage
)

// grantRoleActions is what each grant role allows before the workspace role ceiling.
var grantRoleActions = map[string][]projectGrantAction{
	"viewer":     {projectGrantRead},
	"translator": {projectGrantRead, projectGrantEdit},
	"reviewer":   {projectGrantRead, projectGrantEdit, projectGrantApprove},
	"manager":    {projectGrantRead, projectGrantEdit, projectGrantApprove, projectGrantManage},
}

// workspaceRoleAllowsGrantAction is the workspace role ceiling for each action, the same
// capabilities as policy.ts: projects:read, jobs:write, reviews:approve, projects:write.
func workspaceRoleAllowsGrantAction(role string, action projectGrantAction) bool {
	switch action {
	case projectGrantRead:
		switch role {
		case "admin", "localization_manager", "developer", "reviewer", "translator", "member":
			return true
		}
	case projectGrantEdit:
		switch role {
		case "admin", "localization_manager", "developer", "reviewer", "translator":
			return true
		}
	case projectGrantApprove:
		switch role {
		case "admin", "localization_manager", "reviewer":
			return true
		}
	case projectGrantManage:
		switch role {
		case "admin", "localization_manager", "developer":
			return true
		}
	}
	return false
}

func grantRoleAllows(grantRole string, action projectGrantAction) bool {
	for _, allowed := range grantRoleActions[grantRole] {
		if allowed == action {
			return true
		}
	}
	return false
}

type projectGrantEntry struct {
	role    string
	locales []string
}

type projectGrantActionScope struct {
	allLocales bool
	locales    map[string]struct{}
}

// projectGrantScope is what a person reaching a project only through grants may do there.
type projectGrantScope struct {
	actions map[projectGrantAction]projectGrantActionScope
}

func buildProjectGrantScope(workspaceRole string, grants []projectGrantEntry) *projectGrantScope {
	scope := &projectGrantScope{actions: map[projectGrantAction]projectGrantActionScope{}}
	for _, action := range []projectGrantAction{projectGrantRead, projectGrantEdit, projectGrantApprove, projectGrantManage} {
		entry := projectGrantActionScope{locales: map[string]struct{}{}}
		if workspaceRoleAllowsGrantAction(workspaceRole, action) {
			for _, grant := range grants {
				if !grantRoleAllows(grant.role, action) {
					continue
				}
				if len(grant.locales) == 0 {
					entry.allLocales = true
					continue
				}
				for _, locale := range grant.locales {
					entry.locales[locale] = struct{}{}
				}
			}
		}
		scope.actions[action] = entry
	}
	return scope
}

func (s *projectGrantScope) allowsLocale(action projectGrantAction, locale string) bool {
	entry := s.actions[action]
	if entry.allLocales {
		return true
	}
	_, ok := entry.locales[locale]
	return ok
}

// allowsAllLocales is for an action that names no language: it needs the action everywhere.
func (s *projectGrantScope) allowsAllLocales(action projectGrantAction) bool {
	return s.actions[action].allLocales
}

func (s *projectGrantScope) allowsAny(action projectGrantAction) bool {
	entry := s.actions[action]
	return entry.allLocales || len(entry.locales) > 0
}

// loadProjectGrantScope returns the scope of a person on a project when they reach only part of
// it, or nil when they reach it in full. Someone in the owning team (or the default team for a
// project with none) reaches it in full unless the project limits the owning team to some
// languages: then they read, translate and approve with their workspace role in those languages,
// plus what their grants add, and still manage the project as a whole. Anyone else reaches it only through grants. Org-wide callers should not call it.
func loadProjectGrantScope(ctx context.Context, db dictionaryDB, organizationID, userID, projectID, workspaceRole string) (*projectGrantScope, error) {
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
	var grants []projectGrantEntry
	for rows.Next() {
		var entry projectGrantEntry
		if err := rows.Scan(&entry.role, &entry.locales); err != nil {
			return nil, err
		}
		grants = append(grants, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if inOwningTeam {
		grants = append(grants, projectGrantEntry{role: "manager", locales: owningTeamLocales})
	}
	scope := buildProjectGrantScope(workspaceRole, grants)
	if inOwningTeam {
		scope.keepOwningTeamManagement(workspaceRole)
	}
	return scope, nil
}

// keepOwningTeamManagement lets an owning team limited to some languages still change the
// project as a whole (source files, settings, jobs) when their workspace role allows it. The
// limit is on which languages they read, translate and approve.
func (s *projectGrantScope) keepOwningTeamManagement(workspaceRole string) {
	if workspaceRoleAllowsGrantAction(workspaceRole, projectGrantManage) {
		s.actions[projectGrantManage] = projectGrantActionScope{allLocales: true, locales: map[string]struct{}{}}
	}
}

// editorRequestLocales lists the languages an editor request names: targetLocale in the query,
// and targetLocale or targetLocales in a JSON body.
func editorRequestLocales(r *http.Request, rawBody []byte) []string {
	var locales []string
	if locale := trimEditorCat(r.URL.Query().Get("targetLocale")); locale != "" {
		locales = append(locales, locale)
	}
	if len(rawBody) == 0 {
		return locales
	}
	var body struct {
		TargetLocale  *string  `json:"targetLocale"`
		TargetLocales []string `json:"targetLocales"`
	}
	if json.Unmarshal(rawBody, &body) != nil {
		return locales
	}
	if body.TargetLocale != nil {
		if locale := trimEditorCat(*body.TargetLocale); locale != "" {
			locales = append(locales, locale)
		}
	}
	for _, locale := range body.TargetLocales {
		if locale = trimEditorCat(locale); locale != "" {
			locales = append(locales, locale)
		}
	}
	return locales
}

// grantCoversEditorRequest reports whether grants alone allow an editor request: reading its
// languages for a GET, and editing and approving them for a change. A change that names no
// language needs those actions on every language, as canEdit and canReviewApprove do.
func grantCoversEditorRequest(r *http.Request, rawBody []byte, scope *projectGrantScope) bool {
	locales := editorRequestLocales(r, rawBody)
	actions := []projectGrantAction{projectGrantRead}
	if r.Method != http.MethodGet {
		actions = []projectGrantAction{projectGrantEdit, projectGrantApprove}
	}
	for _, action := range actions {
		if len(locales) == 0 {
			if r.Method != http.MethodGet && !scope.allowsAllLocales(action) {
				return false
			}
			continue
		}
		for _, locale := range locales {
			if !scope.allowsLocale(action, locale) {
				return false
			}
		}
	}
	return true
}

// holdEditorRequestToGrantLocales refuses an editor request for a language outside the grants
// of a person who may read only some languages: targetLocale in the query, and targetLocale or
// targetLocales in a JSON body. The body is put back for the handler.
func holdEditorRequestToGrantLocales(r *http.Request, scope *projectGrantScope) error {
	denied := editorCatFailure(403, "forbidden", "This language is not shared with you on this project")
	if locale := trimEditorCat(r.URL.Query().Get("targetLocale")); locale != "" && !scope.allowsLocale(projectGrantRead, locale) {
		return denied
	}
	if r.Method == http.MethodGet || r.Body == nil {
		return nil
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	var body struct {
		TargetLocale  *string  `json:"targetLocale"`
		TargetLocales []string `json:"targetLocales"`
	}
	// A body that is not a JSON object is left to the handler to refuse.
	if json.Unmarshal(raw, &body) != nil {
		return nil
	}
	if body.TargetLocale != nil && !scope.allowsLocale(projectGrantRead, trimEditorCat(*body.TargetLocale)) {
		return denied
	}
	for _, locale := range body.TargetLocales {
		if !scope.allowsLocale(projectGrantRead, trimEditorCat(locale)) {
			return denied
		}
	}
	return nil
}
