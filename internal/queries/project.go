package queries

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/jackc/pgx/v5"
)

// CanRead reports whether the person's workspace role may read queries.
func (a Actor) CanRead() bool { return a.CanMutate() || a.Role == "member" }

// ReadableProject is the project when the person can open it: org-wide, in its team, or through a
// project access grant. Then they read all of its queries; what they may change is up to
// GrantScope. A vendor must be refused before this.
func ReadableProject(ctx context.Context, db contenteditor.DB, actor Actor, rawProjectID string) (Project, error) {
	missing := contenteditor.Failure(404, "project_not_found", "Project not found")
	projectID := contenteditor.NormalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return Project{}, missing
	}
	var project Project
	var viaTeam bool
	err := db.QueryRow(ctx, `
        select p.id, p.identifier, `+contenteditor.FormatQaProjectTeamAccessSQL(3, 4, 2)+`
        from projects p
        where p.id = $1 and p.organization_id = $2
        and `+contenteditor.FormatProjectReadAccessSQL(3, 4, 2),
		projectID, actor.OrganizationID, actor.Role == "admin" || actor.Role == "localization_manager", actor.UserID,
	).Scan(&project.ID, &project.Identifier, &viaTeam)
	if errors.Is(err, pgx.ErrNoRows) {
		return Project{}, missing
	}
	if err != nil {
		return Project{}, err
	}
	if !viaTeam {
		project.GrantScope, err = contenteditor.LoadProjectGrantScope(ctx, db, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
		if err != nil {
			return Project{}, err
		}
	}
	return project, nil
}
