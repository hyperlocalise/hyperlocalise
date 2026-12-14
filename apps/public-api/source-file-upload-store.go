package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/jackc/pgx/v5"
)

// A source file upload to a native project, as the web app's uploadNativeSourceFile records one:
// the bytes in Vercel Blob or object storage, then a stored file, a version of the file's path
// on the branch, and a file_uploaded activity event, in one transaction. The import that turns the
// file into strings runs in the web app's workflow, which the handler queues afterwards.

// sourceFileBlobs writes source files to Vercel Blob, until uploadsToObjects is set everywhere.
type sourceFileBlobs interface {
	PutBlob(context.Context, objectstore.PutInput) (vercelblob.Blob, error)
	Delete(context.Context, string) error
}

var errSourceUploadsUnavailable = errors.New("source file uploads unavailable")

// storedSourceBytes is where an upload's bytes went, as its stored_files row records it.
type storedSourceBytes struct {
	Provider    string
	Key         string
	URL         string
	DownloadURL string
	ContentType string
	ETag        string
	// Delete removes the bytes when the upload could not be recorded.
	Delete func(context.Context) error
}

// canStoreSources reports whether the configured store takes uploads.
func (s *postgresStore) canStoreSources() bool {
	if s.uploadsToObjects {
		return s.objects != nil
	}
	return s.sourceBlobs != nil
}

// putSourceBytes writes an upload's bytes to object storage, or to Vercel Blob while
// uploadsToObjects is off.
func (s *postgresStore) putSourceBytes(ctx context.Context, input objectstore.PutInput) (storedSourceBytes, error) {
	if !s.uploadsToObjects {
		blob, err := s.sourceBlobs.PutBlob(ctx, input)
		if err != nil {
			return storedSourceBytes{}, err
		}
		return storedSourceBytes{
			Provider: storageProviderVercelBlob, Key: blob.Pathname, URL: blob.URL, DownloadURL: blob.DownloadURL,
			ContentType: blob.ContentType, ETag: blob.ETag,
			Delete: func(ctx context.Context) error { return s.sourceBlobs.Delete(ctx, blob.Pathname) },
		}, nil
	}
	ref, info, err := s.objects.Put(ctx, input)
	if err != nil {
		return storedSourceBytes{}, err
	}
	return storedSourceBytes{
		Provider: ref.LocationID, Key: ref.Key,
		// storage_url is NOT NULL. As in go-svc, object storage rows hold a reference, not a link.
		URL:         fmt.Sprintf("object://%s/%s", ref.LocationID, ref.Key),
		ContentType: info.ContentType, ETag: info.ETag,
		Delete: func(ctx context.Context) error {
			store, err := s.objects.Resolve(ref.LocationID)
			if err != nil {
				return err
			}
			return store.Delete(ctx, ref.Key)
		},
	}, nil
}

// sourceUpload is a checked upload request.
type sourceUpload struct {
	ProjectID     string
	SourcePath    string
	Branch        string
	SourceHash    string
	CommitSHA     string
	WorkflowRunID string
	KeepApproved  bool
	// DeleteMissingKeys deletes the file's keys this upload no longer has, with their
	// translations; otherwise the import hides them until a later upload has them again.
	DeleteMissingKeys bool
	Filename          string
	ContentType       string
	Content           []byte
	// Idempotency is the upload's Idempotency-Key and request hash; nil without the header.
	Idempotency *uploadIdempotency
}

// uploadIdempotency is an upload's Idempotency-Key and the hash of what it uploads.
type uploadIdempotency struct {
	Key         string
	RequestHash string
}

// errUploadIdempotencyRaced is a concurrent upload taking the same Idempotency-Key first.
var errUploadIdempotencyRaced = errors.New("idempotency key taken by a concurrent upload")

// uploadedSourceFile is the web app's NativeSourceFileUploadResult file.
type uploadedSourceFile struct {
	ID                  string `json:"id"`
	SourceFileVersionID string `json:"sourceFileVersionId"`
	Filename            string `json:"filename"`
	ContentType         string `json:"contentType"`
	ByteSize            int    `json:"byteSize"`
	SHA256              string `json:"sha256"`
	// Replayed is an upload an earlier request with the same Idempotency-Key recorded.
	Replayed bool `json:"-"`
}

// findIdempotentUpload returns the upload an earlier request with this key recorded. A key that
// came with a different upload is errIdempotencyKeyReused.
func findIdempotentUpload(ctx context.Context, db queryRower, organizationID string, idempotency uploadIdempotency) (uploadedSourceFile, bool, error) {
	var hash string
	var result uploadedSourceFile
	err := db.QueryRow(ctx, `SELECT k.request_hash, f.id, v.id::text, f.filename, COALESCE(f.content_type, ''),
			COALESCE(f.byte_size, 0), COALESCE(f.sha256, '')
		FROM public_file_upload_idempotency_keys k
		JOIN repository_source_file_versions v ON v.id = k.repository_source_file_version_id
		JOIN stored_files f ON f.id = v.stored_file_id
		WHERE k.organization_id = $1 AND k.key = $2`, organizationID, idempotency.Key).Scan(
		&hash, &result.ID, &result.SourceFileVersionID, &result.Filename, &result.ContentType, &result.ByteSize, &result.SHA256)
	if errors.Is(err, pgx.ErrNoRows) {
		return uploadedSourceFile{}, false, nil
	}
	if err != nil {
		return uploadedSourceFile{}, false, fmt.Errorf("find idempotent upload: %w", err)
	}
	if hash != idempotency.RequestHash {
		return uploadedSourceFile{}, false, errIdempotencyKeyReused
	}
	result.Replayed = true
	return result, true, nil
}

// uploadRequestHash hashes what an upload records, so a retry with the same Idempotency-Key and
// the same upload replays and one with a different upload is refused.
func uploadRequestHash(upload sourceUpload) string {
	digest := sha256.Sum256(upload.Content)
	fields, _ := json.Marshal([]any{
		upload.ProjectID, normalizeJobSourcePath(upload.SourcePath), upload.Branch, upload.SourceHash,
		upload.CommitSHA, upload.WorkflowRunID, upload.KeepApproved, upload.DeleteMissingKeys,
		upload.Filename, hex.EncodeToString(digest[:]),
	})
	sum := sha256.Sum256(fields)
	return hex.EncodeToString(sum[:])
}

// safeStoragePathPart is the web app's safePathPart. JavaScript replaces each UTF-16 code unit,
// so a character outside the BMP becomes two underscores.
func safeStoragePathPart(value string) string {
	var out strings.Builder
	for _, r := range value {
		switch {
		case r >= 'A' && r <= 'Z', r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '.', r == '_', r == '-':
			out.WriteRune(r)
		case r > 0xffff:
			out.WriteString("__")
		default:
			out.WriteByte('_')
		}
	}
	return out.String()
}

// sourceFileStorageKey is the web app's storageKey for a project file.
func sourceFileStorageKey(organizationID, projectID, fileID, filename string) string {
	return strings.Join([]string{
		"organizations", safeStoragePathPart(organizationID),
		"projects", safeStoragePathPart(projectID),
		"files", fileID, safeStoragePathPart(filename),
	}, "/")
}

func nullableText(value string) any {
	if value == "" {
		return nil
	}
	return value
}

func (s *postgresStore) uploadSourceFile(ctx context.Context, actor principal, input sourceUpload) (uploadedSourceFile, error) {
	if !s.canStoreSources() {
		return uploadedSourceFile{}, errSourceUploadsUnavailable
	}
	if input.Idempotency != nil {
		// A retry returns the version the first request recorded: no new bytes, version,
		// activity or import.
		if earlier, found, err := findIdempotentUpload(ctx, s.pool, actor.OrganizationID, *input.Idempotency); err != nil || found {
			return earlier, err
		}
	}
	result, err := s.recordSourceUpload(ctx, actor, input)
	if errors.Is(err, errUploadIdempotencyRaced) {
		earlier, found, findErr := findIdempotentUpload(ctx, s.pool, actor.OrganizationID, *input.Idempotency)
		if findErr != nil {
			return uploadedSourceFile{}, findErr
		}
		if found {
			return earlier, nil
		}
	}
	return result, err
}

func (s *postgresStore) recordSourceUpload(ctx context.Context, actor principal, input sourceUpload) (uploadedSourceFile, error) {
	digest := sha256.Sum256(input.Content)
	sha := hex.EncodeToString(digest[:])
	fileID := "file_" + uuid.NewString()

	// Store the bytes before the transaction opens, so a slow upload of up to 25 MiB holds
	// neither a pooled connection nor the rows the transaction locks. A cheap access check
	// first keeps refused callers from writing; the transaction checks again before recording.
	preScope, err := loadProjectScope(ctx, s.pool, actor, input.ProjectID)
	if err != nil {
		return uploadedSourceFile{}, err
	}
	if err := preScope.requireNative(); err != nil {
		return uploadedSourceFile{}, err
	}
	if _, err := nativeproject.AssertWritable(ctx, s.pool, preScope.ID, input.Branch); err != nil {
		// The transaction creates a missing default branch, so only that refusal waits for it.
		code, _ := nativeproject.AsError(err)
		branch := nativeproject.NormalizeBranchName(input.Branch)
		if code != "branch_not_found" || (branch != "" && branch != nativeproject.DefaultBranchName) {
			return uploadedSourceFile{}, err
		}
	}
	key := sourceFileStorageKey(actor.OrganizationID, preScope.ID, fileID, input.Filename)
	stored, err := s.putSourceBytes(ctx, objectstore.PutInput{
		Key: key, Body: bytes.NewReader(input.Content), Size: int64(len(input.Content)),
		ContentType: input.ContentType, IfAbsent: true,
	})
	if err != nil {
		return uploadedSourceFile{}, fmt.Errorf("store source file: %w", err)
	}

	var result uploadedSourceFile
	err = s.withNativeProject(ctx, actor, preScope.ID, func(tx pgx.Tx, scope projectScope) error {
		if err := nativeproject.EnsureDefaultBranch(ctx, tx, actor.OrganizationID, scope.ID, actor.UserID); err != nil {
			return fmt.Errorf("ensure default branch: %w", err)
		}
		branch, err := nativeproject.AssertWritable(ctx, tx, scope.ID, input.Branch)
		if err != nil {
			return err
		}
		metadata, err := json.Marshal(map[string]any{
			"sourcePath":    input.SourcePath,
			"sourceHash":    nullableText(input.SourceHash),
			"commitSha":     nullableText(input.CommitSHA),
			"workflowRunId": nullableText(input.WorkflowRunID),
			"uploadSurface": "public_api",
		})
		if err != nil {
			return err
		}
		contentType := stored.ContentType
		if contentType == "" {
			contentType = input.ContentType
		}
		if _, err := tx.Exec(ctx, `INSERT INTO stored_files (
				id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, download_url, filename, content_type,
				byte_size, sha256, etag, metadata
			) VALUES ($1, $2, $3, $4, 'source', 'repository_file', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
			fileID, actor.OrganizationID, scope.ID, actor.UserID,
			stored.Provider, stored.Key, stored.URL, nullableText(stored.DownloadURL), input.Filename, contentType,
			len(input.Content), sha, nullableText(stored.ETag), metadata,
		); err != nil {
			return fmt.Errorf("insert stored source file: %w", err)
		}
		sourcePath := normalizeJobSourcePath(input.SourcePath)
		var sourceFileID string
		if err := tx.QueryRow(ctx, `INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (project_id, branch_name, source_path) DO UPDATE SET updated_at = now()
			RETURNING id::text`, actor.OrganizationID, scope.ID, sourcePath, branch).Scan(&sourceFileID); err != nil {
			return fmt.Errorf("upsert repository source file: %w", err)
		}
		sourceHash := input.SourceHash
		if sourceHash == "" {
			sourceHash = sha
		}
		var versionID string
		if err := tx.QueryRow(ctx, `INSERT INTO repository_source_file_versions (
				repository_source_file_id, organization_id, project_id, source_path, stored_file_id, source_hash,
				commit_sha, workflow_run_id, uploaded_by_user_id, uploaded_by_api_key_id, upload_surface,
				keep_approved_translations, delete_missing_keys
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
				(SELECT k.id FROM organization_api_keys k WHERE k.id::text = $10 AND k.organization_id = $2),
				'public_api', $11, $12)
			RETURNING id::text`,
			sourceFileID, actor.OrganizationID, scope.ID, sourcePath, fileID, sourceHash,
			nullableText(input.CommitSHA), nullableText(input.WorkflowRunID), actor.UserID, actor.TokenID, input.KeepApproved,
			input.DeleteMissingKeys,
		).Scan(&versionID); err != nil {
			return fmt.Errorf("insert source file version: %w", err)
		}
		event, err := fileActivityEvent("file_uploaded", scope.ID, input.SourcePath, map[string]any{
			"storedFileId": fileID, "versionId": versionID,
		})
		if err != nil {
			return err
		}
		if err := insertActivity(ctx, tx, actor, event); err != nil {
			return err
		}
		if input.Idempotency != nil {
			tag, err := tx.Exec(ctx, `INSERT INTO public_file_upload_idempotency_keys (
					organization_id, key, request_hash, repository_source_file_version_id
				) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
				actor.OrganizationID, input.Idempotency.Key, input.Idempotency.RequestHash, versionID)
			if err != nil {
				return fmt.Errorf("record upload idempotency key: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return errUploadIdempotencyRaced
			}
		}
		result = uploadedSourceFile{
			ID: fileID, SourceFileVersionID: versionID, Filename: input.Filename,
			ContentType: contentType, ByteSize: len(input.Content), SHA256: sha,
		}
		return nil
	})
	if err != nil {
		// The transaction did not commit, so nothing refers to the stored bytes.
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		if deleteErr := stored.Delete(cleanup); deleteErr != nil {
			slog.Warn("delete unrecorded source file failed", "error", deleteErr)
		}
	}
	return result, err
}
