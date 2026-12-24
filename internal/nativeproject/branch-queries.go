package nativeproject

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// moveBranchQueries points the queries about a branch's strings at the same strings on the branch
// it merges into.
func moveBranchQueries(ctx context.Context, db DB, projectID string, pairs branchKeyPairs) error {
	rows, err := db.Query(ctx, `
		with pairs as (`+branchKeyPairsSQL+`)
		update issue_sheet_issues i
		set translation_key_id = p.to_key_id
		from pairs p
		where i.translation_key_id = p.from_key_id
		returning i.id::text, i.organization_id::text`, pairs.from, pairs.to)
	if err != nil {
		return err
	}
	project := querylog.Project{ID: projectID}
	var moved []string
	var id string
	if _, err := pgx.ForEachRow(rows, []any{&id, &project.OrganizationID}, func() error {
		moved = append(moved, id)
		return nil
	}); err != nil {
		return err
	}
	return project.Changed(ctx, db, querylog.Query, moved...)
}
