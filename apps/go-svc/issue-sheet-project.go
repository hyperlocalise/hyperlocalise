package main

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
)

type issueSheetProject struct {
	ID         string
	Identifier string
	// grantScope is what the person may do when they reach the project only through project access
	// grants. Nil is full access: an org-wide role, or the owning team.
	grantScope *projectGrantScope
}

// allowsQueryEdit reports whether the person's access to the project lets them change a query in
// this language. A query with no language needs edit access to any language. The workspace role is
// checked by canMutateIssues.
func (p issueSheetProject) allowsQueryEdit(targetLocale *string) bool {
	if p.grantScope == nil {
		return true
	}
	if targetLocale == nil || strings.TrimSpace(*targetLocale) == "" {
		return p.grantScope.AllowsAny(projectGrantEdit)
	}
	return p.grantScope.AllowsLocale(projectGrantEdit, strings.TrimSpace(*targetLocale))
}

// allowsColumnChanges reports whether the person's access to the project lets them change its
// query columns and templates.
func (p issueSheetProject) allowsColumnChanges() bool {
	return p.grantScope == nil || p.grantScope.AllowsAllLocales(projectGrantManage)
}

func issueSheetForbidden() error {
	return issueSheetFailure(403, "forbidden", "Forbidden")
}

// requireIssueEdit refuses a change to a query that the person may only read. A query that is not
// there is left to the caller, which answers it in its own way.
func (api *issueSheetAPI) requireIssueEdit(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string) error {
	if !actor.canMutateIssues() {
		return issueSheetForbidden()
	}
	if project.grantScope == nil {
		return nil
	}
	matchSQL, matchArg := issueIDMatchSQL(issueRef, 3)
	var targetLocale *string
	err := api.pool.QueryRow(ctx, `
        select target_locale from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and `+matchSQL+`
        limit 1`, actor.organizationID, project.ID, matchArg).Scan(&targetLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if !project.allowsQueryEdit(targetLocale) {
		return issueSheetForbidden()
	}
	return nil
}

// lockEditableIssue holds a query for the rest of the transaction and checks its language again, so
// that a change of language since requireIssueEdit cannot let a write through. Only a grant depends
// on the language, so it does nothing for anyone else.
func lockEditableIssue(ctx context.Context, tx pgx.Tx, project issueSheetProject, issueID string) error {
	if project.grantScope == nil {
		return nil
	}
	var targetLocale *string
	err := tx.QueryRow(ctx, `
        select target_locale from issue_sheet_issues
        where project_id = $1 and id = $2
        for update`, project.ID, issueID).Scan(&targetLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return missingIssueSheetIssue()
	}
	if err != nil {
		return err
	}
	if !project.allowsQueryEdit(targetLocale) {
		return issueSheetForbidden()
	}
	return nil
}

// readableProject is the project when the person can open it: org-wide, in its team, or through a
// project access grant. What they may change there is up to grantScope.
func (api *issueSheetAPI) readableProject(ctx context.Context, actor issueSheetActor, rawProjectID string) (issueSheetProject, error) {
	projectID := normalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return issueSheetProject{}, missingIssueSheetProject()
	}
	var project issueSheetProject
	var viaTeam bool
	err := api.pool.QueryRow(ctx, `
        select p.id, p.identifier, `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
        from projects p
        where p.id = $1 and p.organization_id = $2
        and `+formatProjectReadAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canWriteProjectTeam(), actor.userID,
	).Scan(&project.ID, &project.Identifier, &viaTeam)
	if errors.Is(err, pgx.ErrNoRows) {
		return issueSheetProject{}, missingIssueSheetProject()
	}
	if err != nil {
		return issueSheetProject{}, err
	}
	if !viaTeam {
		project.grantScope, err = loadProjectGrantScope(ctx, api.pool, actor.organizationID, actor.userID, project.ID, actor.role)
		if err != nil {
			return issueSheetProject{}, err
		}
	}
	return project, nil
}

func (api *issueSheetAPI) resolveIssueID(ctx context.Context, organizationID, projectID, issueRef string) (string, error) {
	matchSQL, matchArg := issueIDMatchSQL(issueRef, 3)
	var id string
	err := api.pool.QueryRow(ctx, `
        select id from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and `+matchSQL+`
        limit 1`, organizationID, projectID, matchArg).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", missingIssueSheetIssue()
	}
	return id, err
}
