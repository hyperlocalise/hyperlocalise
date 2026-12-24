package main

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

type issueSheetProject struct {
	ID         string
	Identifier string
	// grantScope is what the person may do when they reach the project only through project access
	// grants. Nil is full access: an org-wide role, or the owning team.
	grantScope *projectGrantScope
}

func (p issueSheetProject) shared() queries.Project {
	return queries.Project{ID: p.ID, GrantScope: p.grantScope}
}

// allowsQueryEdit reports whether the person's access to the project lets them change a query in
// this language.
func (p issueSheetProject) allowsQueryEdit(targetLocale *string) bool {
	return p.shared().AllowsEdit(targetLocale)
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

// readableProject is the shared access rule, [queries.ReadableProject].
func (api *issueSheetAPI) readableProject(ctx context.Context, actor issueSheetActor, rawProjectID string) (issueSheetProject, error) {
	project, err := queries.ReadableProject(ctx, api.pool, actor.shared(), rawProjectID)
	if err != nil {
		return issueSheetProject{}, err
	}
	return issueSheetProject{ID: project.ID, Identifier: project.Identifier, grantScope: project.GrantScope}, nil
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
