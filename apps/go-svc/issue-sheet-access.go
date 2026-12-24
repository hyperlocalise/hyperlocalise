package main

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

func (api *issueSheetAPI) lookupAccessibleRelatedIssue(
	ctx context.Context,
	actor issueSheetActor,
	relatedRef string,
) (id, projectID, title, status string, err error) {
	accessSQL := formatProjectReadAccessSQL(3, 4, 1)
	// Identifiers such as PROJECT-42 are not UUIDs. Comparing them to i.id
	// makes Postgres reject the query before the identifier lookup can run.
	// Qualify the match: this query joins projects, which also has identifier.
	matchSQL, matchArg := issueIDMatchSQL(relatedRef, 2)
	if isLegacyIssueUUID(relatedRef) {
		err = api.pool.QueryRow(ctx, `
        select i.id, i.project_id, i.title, i.status
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        where i.organization_id = $1
          and i.id = $2
          and `+accessSQL+`
        limit 1`,
			actor.organizationID, relatedRef, actor.canWriteProjectTeam(), actor.userID,
		).Scan(&id, &projectID, &title, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			err = api.pool.QueryRow(ctx, `
            select i.id, i.project_id, i.title, i.status
            from issue_sheet_issues i
            join projects p on p.id = i.project_id
            where i.organization_id = $1
              and i.identifier = $2
              and `+accessSQL+`
            limit 1`,
				actor.organizationID, relatedRef, actor.canWriteProjectTeam(), actor.userID,
			).Scan(&id, &projectID, &title, &status)
		}
	} else {
		err = api.pool.QueryRow(ctx, `
        select i.id, i.project_id, i.title, i.status
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        where i.organization_id = $1
          and i.`+matchSQL+`
          and `+accessSQL+`
        limit 1`,
			actor.organizationID, matchArg, actor.canWriteProjectTeam(), actor.userID,
		).Scan(&id, &projectID, &title, &status)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", "", issueSheetFailure(404, "related_issue_not_found", "Issue not found")
	}
	return id, projectID, title, status, err
}
