package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

// deleteSourceFile removes a tracked source file from its branch. Its versions, strings,
// translations, visual context and image or video variants go with it through their cascading
// foreign keys; stored file bytes stay. The web app's deleteRepositorySourceFile does the same.
func (s *postgresStore) deleteSourceFile(ctx context.Context, actor principal, projectID, fileID string) error {
	// Compare the uuid column directly so Postgres uses the primary key index.
	if _, err := uuid.Parse(fileID); err != nil {
		return errProjectSourceFileNotFound
	}
	return s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		var branch string
		err := tx.QueryRow(ctx, `SELECT branch_name FROM repository_source_files
			WHERE organization_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`,
			actor.OrganizationID, scope.ID, fileID).Scan(&branch)
		if errors.Is(err, pgx.ErrNoRows) {
			return errProjectSourceFileNotFound
		}
		if err != nil {
			return fmt.Errorf("lock source file: %w", err)
		}
		if _, err := nativeproject.AssertWritable(ctx, tx, scope.ID, branch); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM repository_source_files WHERE id = $1`, fileID); err != nil {
			return fmt.Errorf("delete source file: %w", err)
		}
		return nil
	})
}
