package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

var (
	errSourcePathTaken          = errors.New("source path taken")
	errSourcePathFormatMismatch = errors.New("source path format mismatch")
)

// moveSourceFile gives a tracked source file a new path on its branch. The file keeps its id,
// versions, strings, translations, comments and variants; only the path they are found at
// changes. The web app's moveRepositorySourceFile does the same.
func (s *postgresStore) moveSourceFile(ctx context.Context, actor principal, projectID, fileID, sourcePath string) (projectSourceFile, error) {
	// Compare the uuid column directly so Postgres uses the primary key index.
	if _, err := uuid.Parse(fileID); err != nil {
		return projectSourceFile{}, errProjectSourceFileNotFound
	}
	sourcePath = normalizeJobSourcePath(sourcePath)
	var result projectSourceFile
	err := s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		var currentPath, branch string
		err := tx.QueryRow(ctx, `SELECT source_path, branch_name FROM repository_source_files
			WHERE organization_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`,
			actor.OrganizationID, scope.ID, fileID).Scan(&currentPath, &branch)
		if errors.Is(err, pgx.ErrNoRows) {
			return errProjectSourceFileNotFound
		}
		if err != nil {
			return fmt.Errorf("lock source file: %w", err)
		}
		if _, err := nativeproject.AssertWritable(ctx, tx, scope.ID, branch); err != nil {
			return err
		}
		if currentFormat, _ := fileJobFormatOf(currentPath); currentPath != sourcePath {
			if format, ok := fileJobFormatOf(sourcePath); !ok || format != currentFormat {
				return errSourcePathFormatMismatch
			}
			if err := moveSourceFileRows(ctx, tx, actor.OrganizationID, scope.ID, fileID, branch, currentPath, sourcePath); err != nil {
				return err
			}
		}
		result, err = scanSourceFile(tx.QueryRow(ctx, `SELECT `+sourceFileColumns+` FROM repository_source_files f
			WHERE f.id = $1`, fileID))
		if err != nil {
			return fmt.Errorf("read moved source file: %w", err)
		}
		return nil
	})
	return result, err
}

func moveSourceFileRows(ctx context.Context, tx pgx.Tx, organizationID, projectID, fileID, branch, from, to string) error {
	statements := []struct {
		name string
		sql  string
		args []any
	}{
		{"source file", `UPDATE repository_source_files SET source_path = $2, updated_at = now() WHERE id = $1`, []any{fileID, to}},
		{"source file versions", `UPDATE repository_source_file_versions SET source_path = $2 WHERE repository_source_file_id = $1`, []any{fileID, to}},
		{"image variants", `UPDATE project_image_variants SET source_path = $2, updated_at = now() WHERE repository_source_file_id = $1`, []any{fileID, to}},
		{"video variants", `UPDATE project_video_variants SET source_path = $2, updated_at = now() WHERE repository_source_file_id = $1`, []any{fileID, to}},
		// Context looked up for a file that was at the new path before belongs to no file now.
		{
			"stale string contexts", `DELETE FROM project_file_string_repository_contexts
			WHERE organization_id = $1 AND project_id = $2 AND branch_name = $3 AND source_path = $4`,
			[]any{organizationID, projectID, branch, to},
		},
		{
			"string contexts", `UPDATE project_file_string_repository_contexts SET source_path = $5, updated_at = now()
			WHERE organization_id = $1 AND project_id = $2 AND branch_name = $3 AND source_path = $4`,
			[]any{organizationID, projectID, branch, from, to},
		},
	}
	for _, statement := range statements {
		if _, err := tx.Exec(ctx, statement.sql, statement.args...); err != nil {
			if isUniqueViolation(err) {
				return errSourcePathTaken
			}
			return fmt.Errorf("move %s: %w", statement.name, err)
		}
	}
	return nil
}
