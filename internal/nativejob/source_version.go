package nativejob

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// NewSourceVersion is an upload of a project file to record. Empty text is stored as null.
type NewSourceVersion struct {
	OrganizationID   string
	ProjectID        string
	SourcePath       string
	Branch           string
	StoredFileID     string
	SourceHash       string
	CommitSHA        string
	WorkflowRunID    string
	UploadedByUserID string
	// UploadedByAPIKeyID is kept only when it is a key of the organization.
	UploadedByAPIKeyID string
	UploadSurface      string
	KeepApproved       bool
	// DeleteMissingKeys deletes the file's keys this version no longer has, instead of hiding them.
	DeleteMissingKeys bool
}

// InsertSourceFileVersion records an upload as the newest version of its path on the branch,
// creating the file when the branch has none there (createRepositorySourceFileVersion in the web
// app's file-storage/records.ts).
func InsertSourceFileVersion(ctx context.Context, tx pgx.Tx, input NewSourceVersion) (*SourceFileVersion, error) {
	sourcePath := NormalizeSourcePath(input.SourcePath)
	var version SourceFileVersion
	if err := tx.QueryRow(ctx, `INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (project_id, branch_name, source_path) DO UPDATE SET updated_at = now()
		RETURNING id::text`, input.OrganizationID, input.ProjectID, sourcePath, input.Branch).Scan(&version.RepositorySourceFileID); err != nil {
		return nil, fmt.Errorf("upsert repository source file: %w", err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO repository_source_file_versions (
			repository_source_file_id, organization_id, project_id, source_path, stored_file_id, source_hash,
			commit_sha, workflow_run_id, uploaded_by_user_id, uploaded_by_api_key_id, upload_surface,
			keep_approved_translations, delete_missing_keys
		) VALUES ($1, $2, $3, $4, $5, NULLIF($6::text, ''),
			NULLIF($7::text, ''), NULLIF($8::text, ''), NULLIF($9::text, '')::uuid,
			(SELECT k.id FROM organization_api_keys k WHERE k.id::text = $10::text AND k.organization_id = $2),
			NULLIF($11::text, ''), $12, $13)
		RETURNING id::text`,
		version.RepositorySourceFileID, input.OrganizationID, input.ProjectID, sourcePath, input.StoredFileID, input.SourceHash,
		input.CommitSHA, input.WorkflowRunID, input.UploadedByUserID, input.UploadedByAPIKeyID, input.UploadSurface,
		input.KeepApproved, input.DeleteMissingKeys).Scan(&version.ID); err != nil {
		return nil, fmt.Errorf("insert source file version: %w", err)
	}
	return &version, nil
}
