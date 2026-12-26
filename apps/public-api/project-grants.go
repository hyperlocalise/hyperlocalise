package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
)

// Project access grants share a project with a person, or with a team they are in, beyond the
// team that owns it, with a role and the languages it covers. A grant only narrows: what someone
// may do through it is what their workspace role allows and what the grant role allows, in the
// grant's languages only. A vendor never reaches a project through a grant.
//
// Through the public API a grant opens the project's details, its locales, its strings and its
// translations in the grant's languages, and saving, deleting and reviewing translations in those
// languages. Every other project route still needs full access: being an admin or localization
// manager, or being in the team that owns the project.
//
// A project can limit its owning team to some languages (projects.owning_team_locales). A member
// of that team then reads, translates and approves, with their workspace role, only in those
// languages plus what their grants add, as if the team held a manager grant for them. They still
// reach the project's other routes, which change the project as a whole.
//
// Keep in step with apps/go-svc/project-access.go and
// apps/hyperlocalise-web/src/lib/projects/access/project-grant-policy.ts.

var errLocaleForbidden = errors.New("the project is shared with this person for other languages")

// projectGrantPredicate expects a `p` projects alias, $1 organization and $2 user. It is true
// when a grant names the user, directly or through a non-vendor team they are in, and the user is
// in no vendor team of the workspace.
const projectGrantPredicate = `EXISTS (
	SELECT 1 FROM project_access_grants g
	WHERE g.project_id = p.id AND g.organization_id = $1
		AND (
			g.user_id = $2
			OR g.team_id IN (
				SELECT gtm.team_id FROM team_memberships gtm
				JOIN teams gt ON gt.id = gtm.team_id
				WHERE gtm.user_id = $2 AND gt.organization_id = $1 AND NOT gt.is_vendor
			)
		)
		AND NOT EXISTS (
			SELECT 1 FROM team_memberships gvm
			JOIN teams gvt ON gvt.id = gvm.team_id
			WHERE gvm.user_id = $2 AND gvt.organization_id = $1 AND gvt.is_vendor
		)
)`

// readableProjectPredicate is accessibleProjectPredicate, or a grant on the project. It expects a
// `p` projects alias, $1 organization and $2 user.
func readableProjectPredicate(actor principal) string {
	return `(
	(` + accessibleProjectPredicate(actor) + `)
	OR (p.organization_id = $1 AND ` + projectGrantPredicate + `)
)`
}

// projectGrantsJSON lists the grants that give the user a project (aliased p) as a JSON array of
// {role, locales}, for the same grants projectGrantPredicate counts.
const projectGrantsJSON = `(
	SELECT coalesce(json_agg(json_build_object('role', g.role::text, 'locales', g.locales)), '[]'::json)
	FROM project_access_grants g
	WHERE g.project_id = p.id AND g.organization_id = $1
		AND (
			g.user_id = $2
			OR g.team_id IN (
				SELECT gtm.team_id FROM team_memberships gtm
				JOIN teams gt ON gt.id = gtm.team_id
				WHERE gtm.user_id = $2 AND gt.organization_id = $1 AND NOT gt.is_vendor
			)
		)
)`

type projectGrantAction int

const (
	projectGrantRead projectGrantAction = iota
	projectGrantEdit
	projectGrantApprove
)

// grantRoleActions is what each grant role allows before the workspace role ceiling. A manager
// grant also manages the project, which the public API never allows through a grant.
var grantRoleActions = map[string][]projectGrantAction{
	"viewer":     {projectGrantRead},
	"translator": {projectGrantRead, projectGrantEdit},
	"reviewer":   {projectGrantRead, projectGrantEdit, projectGrantApprove},
	"manager":    {projectGrantRead, projectGrantEdit, projectGrantApprove},
}

// workspaceRoleAllowsGrantAction is the workspace role ceiling for each action: projects:read,
// jobs:write and reviews:approve.
func workspaceRoleAllowsGrantAction(role string, action projectGrantAction) bool {
	switch action {
	case projectGrantRead:
		return slices.Contains([]string{"admin", "localization_manager", "developer", "reviewer", "translator", "member"}, role)
	case projectGrantEdit:
		return slices.Contains([]string{"admin", "localization_manager", "developer", "reviewer", "translator"}, role)
	case projectGrantApprove:
		return slices.Contains([]string{"admin", "localization_manager", "reviewer"}, role)
	}
	return false
}

type projectGrantEntry struct {
	Role    string   `json:"role"`
	Locales []string `json:"locales"`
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
	for _, action := range []projectGrantAction{projectGrantRead, projectGrantEdit, projectGrantApprove} {
		entry := projectGrantActionScope{locales: map[string]struct{}{}}
		if workspaceRoleAllowsGrantAction(workspaceRole, action) {
			for _, grant := range grants {
				if !slices.Contains(grantRoleActions[grant.Role], action) {
					continue
				}
				if len(grant.Locales) == 0 {
					entry.allLocales = true
					continue
				}
				for _, locale := range grant.Locales {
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

func (s *projectGrantScope) allowsAllLocales(action projectGrantAction) bool {
	return s.actions[action].allLocales
}

func (s *projectGrantScope) allowsAny(action projectGrantAction) bool {
	entry := s.actions[action]
	return entry.allLocales || len(entry.locales) > 0
}

// allows reports whether the scope lets the person do action in locale. A nil scope is full access.
func (scope projectScope) allows(action projectGrantAction, locale string) bool {
	return scope.Grant == nil || scope.Grant.allowsLocale(action, locale)
}

// readableLocales is the project's target locales the person may read, in project order.
func (scope projectScope) readableLocales() []string {
	if scope.Grant == nil || scope.Grant.allowsAllLocales(projectGrantRead) {
		return scope.TargetLocales
	}
	locales := make([]string, 0, len(scope.TargetLocales))
	for _, locale := range scope.TargetLocales {
		if scope.Grant.allowsLocale(projectGrantRead, locale) {
			locales = append(locales, locale)
		}
	}
	return locales
}

// readsAllLocales reports whether the person may read every language of the project.
func (scope projectScope) readsAllLocales() bool {
	return scope.Grant == nil || scope.Grant.allowsAllLocales(projectGrantRead)
}

// limitedReadLocales is the project's target locales the person may read through an owning team
// limited to some languages, on a project loaded by loadProjectScope. limited is false when they
// read every language.
func (scope projectScope) limitedReadLocales() (locales []string, limited bool) {
	if scope.LanguageLimit == nil {
		return nil, false
	}
	narrowed := projectScope{TargetLocales: scope.TargetLocales, Grant: scope.LanguageLimit}
	return narrowed.readableLocales(), !narrowed.readsAllLocales()
}

// requireLocales fails unless the person may do action in every one of locales. An empty list
// means every language of the project, which needs the action everywhere.
func (scope projectScope) requireLocales(action projectGrantAction, locales []string) error {
	if scope.Grant == nil {
		return nil
	}
	if len(locales) == 0 {
		if !scope.Grant.allowsAllLocales(action) {
			return errLocaleForbidden
		}
		return nil
	}
	for _, locale := range locales {
		if !scope.Grant.allowsLocale(action, locale) {
			return errLocaleForbidden
		}
	}
	return nil
}

// owningTeamColumns selects, for a project aliased p, whether the person is an admin or
// localization manager of the workspace, whether they are in the team that owns the project, and
// the languages the project limits that team to. It expects $1 organization and $2 user.
func owningTeamColumns(actor principal) string {
	return `(` + workspaceOperatorPredicate(actor) + `), ` + projectTeamMemberPredicate + `, p.owning_team_locales`
}

// owningTeamAccess is what owningTeamColumns selects.
type owningTeamAccess struct {
	operator    bool
	inTeam      bool
	teamLocales []string
}

func (a *owningTeamAccess) scanTargets() []any {
	return []any{&a.operator, &a.inTeam, &a.teamLocales}
}

// languageLimited reports whether the person reaches the project through an owning team that the
// project limits to some languages, and through nothing wider.
func (a owningTeamAccess) languageLimited() bool {
	return !a.operator && a.inTeam && len(a.teamLocales) > 0
}

// full reports whether the person reaches every language of the project.
func (a owningTeamAccess) full() bool {
	return a.operator || (a.inTeam && len(a.teamLocales) == 0)
}

// teamEntry is the owning team's language limit as a grant: what the workspace role allows, in
// the team's languages.
func (a owningTeamAccess) teamEntry() projectGrantEntry {
	return projectGrantEntry{Role: "manager", Locales: a.teamLocales}
}

// loadSharedProjectScope loads a project the person reaches in full or through a grant. Through
// a grant only, or through an owning team limited to some languages, the scope's Grant says what
// they may do; it is nil for full access. A grant that lets them read nothing, as for a vendor,
// is no access at all.
func loadSharedProjectScope(ctx context.Context, db queryRower, actor principal, projectID string) (projectScope, error) {
	var scope projectScope
	var targetLocales, grants []byte
	var access owningTeamAccess
	targets := []any{
		&scope.ID, &scope.Source, &scope.SourceLocale, &targetLocales, &scope.SourceChangeNeedsReview,
		&scope.SourceTextEditable,
	}
	targets = append(targets, access.scanTargets()...)
	targets = append(targets, &grants)
	err := db.QueryRow(ctx, `SELECT p.id, p.source, p.source_locale, p.target_locales,
			p.approved_translations_on_source_change = 'needs_review', p.source_text_editable,
			`+owningTeamColumns(actor)+`, `+projectGrantsJSON+`
		FROM projects p
		WHERE `+readableProjectPredicate(actor)+` AND p.id = $3`,
		actor.OrganizationID, actor.UserID, projectID,
	).Scan(targets...)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectScope{}, errProjectNotFound
	}
	if err != nil {
		return projectScope{}, fmt.Errorf("load shared project scope: %w", err)
	}
	if err := json.Unmarshal(targetLocales, &scope.TargetLocales); err != nil {
		return projectScope{}, fmt.Errorf("decode project target locales: %w", err)
	}
	if scope.TargetLocales == nil {
		scope.TargetLocales = []string{}
	}
	if access.full() {
		return scope, nil
	}
	var entries []projectGrantEntry
	if err := json.Unmarshal(grants, &entries); err != nil {
		return projectScope{}, fmt.Errorf("decode project grants: %w", err)
	}
	if access.languageLimited() {
		entries = append(entries, access.teamEntry())
	}
	scope.Grant = buildProjectGrantScope(actor.Role, entries)
	if !scope.Grant.allowsAny(projectGrantRead) {
		return projectScope{}, errProjectNotFound
	}
	return scope, nil
}
