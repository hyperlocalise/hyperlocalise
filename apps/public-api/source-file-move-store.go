package main

import (
	"context"
	"errors"
	"fmt"
	"path"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

var (
	errSourcePathTaken           = errors.New("source path taken")
	errSourcePathFormatMismatch  = errors.New("source path format mismatch")
	errSourceFileConnectorSynced = errors.New("source file connector synced")
)

// sourceFileConnectorSyncedSQL says whether a content sync maps a project path. Content syncs
// map an item in the connected app to a path, rebuild that path on every import and read
// translations back from it on every push, so a file they map cannot move: the next import would
// start an empty file at the old path and pushes would read that one. The web app's
// moveRepositorySourceFile checks the same tables. $1 organization, $2 project, $3 path.
const sourceFileConnectorSyncedSQL = `SELECT EXISTS (
	SELECT 1 FROM google_drive_file_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM mailchimp_content_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM hubspot_content_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM braze_template_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM braze_campaign_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM intercom_article_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM iterable_template_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM loops_email_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM sanity_document_sync_states WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM project_content_sync_entries WHERE organization_id = $1 AND project_id = $2 AND source_path = $3
	UNION ALL SELECT 1 FROM storyblok_story_sync_states m JOIN workspace_automations a ON a.id = m.automation_id
		WHERE m.organization_id = $1 AND a.project_id = $2 AND m.source_path = $3
	UNION ALL SELECT 1 FROM zendesk_item_sync_states m JOIN workspace_automations a ON a.id = m.automation_id
		WHERE m.organization_id = $1 AND a.project_id = $2 AND m.source_path = $3
	UNION ALL SELECT 1 FROM notion_page_sync_states m JOIN workspace_automations a ON a.id = m.automation_id
		WHERE m.organization_id = $1 AND a.project_id = $2 AND m.source_path = $3
	UNION ALL SELECT 1 FROM webflow_item_sync_states m JOIN workspace_automations a ON a.id = m.automation_id
		WHERE m.organization_id = $1 AND a.project_id = $2
			AND 'webflow/' || m.site_id || '/' || m.collection_id || '/' || m.slug || '.json' = $3
)`

// moveSourceFile gives a tracked source file a new path on its branch. The file keeps its id,
// versions, strings, translations, comments and variants; only the path they are found at
// changes. A file a content sync keeps in step with a connected app is refused. The web app's
// moveRepositorySourceFile does the same.
func (s *postgresStore) moveSourceFile(ctx context.Context, actor principal, projectID, fileID, sourcePath string) (projectSourceFile, error) {
	// Compare the uuid column directly so Postgres uses the primary key index.
	if _, err := uuid.Parse(fileID); err != nil {
		return projectSourceFile{}, errProjectSourceFileNotFound
	}
	sourcePath = nativejob.NormalizeSourcePath(sourcePath)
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
		if currentFormat, _ := nativejob.FileFormatOf(currentPath); currentPath != sourcePath {
			if format, ok := nativejob.FileFormatOf(sourcePath); !ok || format != currentFormat {
				return errSourcePathFormatMismatch
			}
			var synced bool
			if err := tx.QueryRow(ctx, sourceFileConnectorSyncedSQL, actor.OrganizationID, scope.ID, currentPath).Scan(&synced); err != nil {
				return fmt.Errorf("check content sync mapping: %w", err)
			}
			if synced {
				return errSourceFileConnectorSynced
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
		// New jobs read the path from the stored file. Branches share stored files, so one that
		// another branch still has at the old path keeps it.
		{
			"stored files", `UPDATE stored_files f SET metadata = f.metadata || jsonb_build_object('sourcePath', $4::text)
			WHERE f.organization_id = $1 AND f.metadata->>'sourcePath' = $3
				AND EXISTS (SELECT 1 FROM repository_source_file_versions v
					WHERE v.stored_file_id = f.id AND v.repository_source_file_id = $2::uuid)
				AND NOT EXISTS (SELECT 1 FROM repository_source_file_versions v
					WHERE v.stored_file_id = f.id AND v.source_path <> $4::text)`,
			[]any{organizationID, fileID, from, to},
		},
		// A job names its file by the path it was made with: job lists, job search and the job page
		// show that one, so it moves too.
		{
			"job file names", `UPDATE jobs j SET version = j.version + 1, input_payload = jsonb_set(j.input_payload, '{metadata}', j.input_payload->'metadata'
				|| jsonb_build_object('sourcePath', $5::text)
				|| CASE WHEN j.input_payload->'metadata'->>'sourceFilename' = $6::text
					THEN jsonb_build_object('sourceFilename', $7::text) ELSE '{}'::jsonb END)
			WHERE j.organization_id = $1 AND j.project_id = $2 AND j.input_payload->'metadata'->>'sourcePath' = $4::text
				AND EXISTS (SELECT 1 FROM translation_job_details d
					JOIN repository_source_file_versions v ON v.id = d.source_file_version_id
					WHERE d.job_id = j.id AND v.repository_source_file_id = $3::uuid)`,
			[]any{organizationID, projectID, fileID, from, to, path.Base(from), path.Base(to)},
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
