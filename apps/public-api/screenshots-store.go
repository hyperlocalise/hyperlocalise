package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"log/slog"
	"path"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/image/webp"
)

const (
	screenshotUploadTTL      = 15 * time.Minute
	screenshotDownloadTTL    = time.Hour
	screenshotMaxBytes       = 10 * 1024 * 1024
	screenshotMaxFilenameLen = 255
	screenshotMaxNameRunes   = 256
	screenshotMaxImagePixels = 25_000_000
	screenshotMaxImageSide   = 10_000
	screenshotMaxMarkers     = 1000
	screenshotStaleUploadAge = screenshotUploadTTL + 45*time.Minute
	screenshotStaleUploadN   = 20
	// A background stale-upload sweep may run this long, and this many may run at once.
	screenshotSweepTimeout     = 30 * time.Second
	screenshotSweepConcurrency = 2
	screenshotMarkerEpsilon    = 1e-9
)

var (
	errScreenshotNotFound           = fmt.Errorf("%w: screenshot", errResourceNotFound)
	errScreenshotMarkerNotFound     = fmt.Errorf("%w: screenshot marker", errResourceNotFound)
	errScreenshotStorageUnavailable = errors.New("screenshot object storage is not configured")
	errScreenshotUploadMissing      = errors.New("screenshot upload has not completed")
	errScreenshotNotPending         = errors.New("screenshot is no longer waiting for upload")
	errScreenshotUploadTooLarge     = errors.New("screenshot exceeds the 10 MB limit")
	errScreenshotInvalidImage       = errors.New("uploaded file is not a valid PNG, JPEG, or WebP image")
	errScreenshotInvalidFilename    = errors.New("invalid screenshot filename")
	errScreenshotInvalidContentType = errors.New("screenshot content type does not match the filename")
	errScreenshotInvalidMarker      = errors.New("invalid screenshot marker")
	errScreenshotInvalidDimensions  = errors.New("invalid screenshot dimensions")
	errScreenshotAmbiguousKey       = errors.New("screenshot key matches more than one string")
	errTooManyScreenshotMarkers     = errors.New("a screenshot holds at most 1,000 markers")
	errScreenshotMarkerNeedsString  = errors.New("each marker must pick one string")
	errVisualContextInvalidImage    = errors.New("visual context upload is not a supported image")
	errScreenshotBranchNotFound     = errors.New("screenshot branch not found")
	errScreenshotBranchMismatch     = errors.New("a branch screenshot can only mark strings from its own branch")
	errScreenshotNotReady           = errors.New("screenshot is not ready")
	errScreenshotReplacementApplied = errors.New("screenshot replacement is already the screenshot's image")
	errScreenshotChanged            = errors.New("screenshot changed while the replacement was uploading")
	errScreenshotNameRequired       = errors.New("screenshot name is required")
)

type screenshotMarkerBox struct {
	Left   float64 `json:"left"`
	Top    float64 `json:"top"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type screenshotMarker struct {
	ID           string               `json:"id"`
	ScreenshotID string               `json:"screenshotId"`
	StringID     string               `json:"stringId"`
	Key          string               `json:"key"`
	FilePath     *string              `json:"filePath"`
	Marker       *screenshotMarkerBox `json:"marker"`
	// Source is manual, or auto for a marker automatic matching placed that nobody accepted.
	Source string `json:"source"`
	// MissingFromImage is set when a relocation run did not find the text on the new image.
	MissingFromImage bool `json:"missingFromImage"`
}

// screenshotMarkerColumns selects a marker from bindings b, keys k and source files f.
const screenshotMarkerColumns = `b.id, b.screenshot_id, k.id, k.key, f.source_path, b.source, b.missing_from_image,
	b.marker_left, b.marker_top, b.marker_width, b.marker_height`

func scanScreenshotMarker(row rowScanner) (screenshotMarker, error) {
	var marker screenshotMarker
	var left, top, width, height *float64
	if err := row.Scan(&marker.ID, &marker.ScreenshotID, &marker.StringID, &marker.Key, &marker.FilePath, &marker.Source,
		&marker.MissingFromImage, &left, &top, &width, &height); err != nil {
		return screenshotMarker{}, fmt.Errorf("scan screenshot marker: %w", err)
	}
	marker.Marker = screenshotMarkerFromColumns(left, top, width, height)
	return marker, nil
}

type screenshot struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Filename    string  `json:"filename"`
	ContentType string  `json:"contentType"`
	Status      string  `json:"status"`
	Width       *int    `json:"width"`
	Height      *int    `json:"height"`
	ImageURL    *string `json:"imageUrl"`
	// SHA256 is the image's checksum, so a client can skip an upload that changes nothing.
	SHA256   *string `json:"sha256"`
	FigmaURL *string `json:"figmaUrl"`
	// Branch is the version branch the screenshot belongs to; null on the default branch.
	Branch *string `json:"branch"`
	// Source is upload, figma, api or capture.
	Source    string             `json:"source"`
	Markers   []screenshotMarker `json:"markers"`
	CreatedAt time.Time          `json:"createdAt"`
	UpdatedAt time.Time          `json:"updatedAt"`
	location  string             `json:"-"`
	key       string             `json:"-"`
}

type screenshotUpload struct {
	URL       string              `json:"url"`
	Method    string              `json:"method"`
	Headers   map[string][]string `json:"headers"`
	ExpiresAt time.Time           `json:"expiresAt"`
}

type screenshotCreateResult struct {
	Screenshot screenshot       `json:"screenshot"`
	Upload     screenshotUpload `json:"upload"`
}

type screenshotFilters struct {
	// Branch lists that branch's screenshots, then the default branch's. Empty is main.
	Branch   string
	StringID string
	Key      string
	FilePath string
	// Name matches the screenshot's name exactly.
	Name   string
	Status string
	// NeedsReview keeps screenshots with an automatic marker nobody accepted, or a marker a
	// relocation run did not find on the new image.
	NeedsReview bool
	Limit       int
	Offset      int
}

type screenshotCreate struct {
	// Branch is the version branch the screenshot belongs to. Empty is main.
	Branch      string
	Filename    string
	ContentType string
	ByteSize    int64
	Name        *string
	Width       *int
	Height      *int
	Markers     []screenshotMarkerInput
}

type screenshotFinalize struct {
	Name   *string `json:"name"`
	Width  *int    `json:"width"`
	Height *int    `json:"height"`
}

// screenshotReplacementCreate asks for an upload of a new image for a ready screenshot.
type screenshotReplacementCreate struct {
	Filename    string
	ContentType string
	ByteSize    int64
}

type screenshotReplacement struct {
	ID       string `json:"id"`
	Filename string `json:"filename"`
}

type screenshotReplacementCreateResult struct {
	Replacement screenshotReplacement `json:"replacement"`
	Upload      screenshotUpload      `json:"upload"`
}

type screenshotReplacementFinalize struct {
	Filename string `json:"filename"`
	Width    *int   `json:"width"`
	Height   *int   `json:"height"`
	// Relocate queues a run that moves the kept markers to where their text now sits and flags
	// the ones it cannot find. Default true when matching is configured. Send false when you
	// post exact markers next, so the run does not move them.
	Relocate *bool `json:"relocate"`
}

// screenshotReplacementResult is the screenshot with its new image, and the relocation run when
// one was queued.
type screenshotReplacementResult struct {
	Screenshot screenshot       `json:"screenshot"`
	Match      *screenshotMatch `json:"match"`
}

type screenshotMarkerInput struct {
	StringID string
	Key      string
	FilePath string
	Marker   *screenshotMarkerBox
}

type screenshotExec interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

func (s *postgresStore) listScreenshots(ctx context.Context, actor principal, projectID string, filters screenshotFilters) ([]screenshot, int, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if err := scope.requireNative(); err != nil {
		return nil, 0, err
	}
	branchID, err := resolveScreenshotBranch(ctx, s.pool, scope, filters.Branch)
	if err != nil {
		return nil, 0, err
	}
	where := newSQLFilter("s.organization_id = $1 AND s.project_id = $2", actor.OrganizationID, scope.ID)
	branchOrder := ""
	if branchID == nil {
		where.conditions = append(where.conditions, "s.branch_id IS NULL")
	} else {
		where.args = append(where.args, *branchID)
		where.conditions = append(where.conditions, fmt.Sprintf("(s.branch_id IS NULL OR s.branch_id = $%d::uuid)", len(where.args)))
		branchOrder = "(s.branch_id IS NULL), "
	}
	if filters.StringID != "" || filters.Key != "" || filters.FilePath != "" {
		bound := []string{"b.screenshot_id = s.id", "k.id = b.translation_key_id"}
		fileJoin := ""
		if filters.StringID != "" {
			where.args = append(where.args, filters.StringID)
			bound = append(bound, fmt.Sprintf("k.id = $%d::uuid", len(where.args)))
		}
		if filters.Key != "" {
			where.args = append(where.args, filters.Key)
			bound = append(bound, fmt.Sprintf("k.key = $%d", len(where.args)))
		}
		if filters.FilePath != "" {
			fileJoin = " JOIN repository_source_files f ON f.id = k.repository_source_file_id"
			where.args = append(where.args, filters.FilePath)
			bound = append(bound, fmt.Sprintf("f.source_path = $%d", len(where.args)))
		}
		where.conditions = append(where.conditions, `EXISTS (
			SELECT 1 FROM project_visual_context_bindings b
			JOIN project_translation_keys k ON k.id = b.translation_key_id`+fileJoin+`
			WHERE `+strings.Join(bound, " AND ")+`)`)
	}
	if filters.Status != "" {
		where.add("s.status = ?", filters.Status)
	}
	if filters.Name != "" {
		where.add("s.name = ?", filters.Name)
	}
	if filters.NeedsReview {
		where.conditions = append(where.conditions, `EXISTS (
			SELECT 1 FROM project_visual_context_bindings rb
			WHERE rb.screenshot_id = s.id AND (rb.source = 'auto' OR rb.missing_from_image))`)
	}
	from := `FROM project_visual_context_screenshots s`
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) `+from+` WHERE `+where.sql(), where.args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count screenshots: %w", err)
	}
	pageSQL := where.page(filters.Limit, filters.Offset)
	rows, err := s.pool.Query(ctx, `SELECT s.id, s.name, s.filename, s.content_type, s.status, s.width, s.height,
			s.object_location, s.object_key, s.figma_url,
			CASE WHEN s.figma_file_key IS NOT NULL THEN 'figma' ELSE s.source END, s.created_at, s.updated_at,
			`+screenshotBranchNameSQL+`, `+screenshotSHA256SQL+`
		`+from+` WHERE `+where.sql()+`
		ORDER BY `+branchOrder+`s.created_at DESC, s.id ASC`+pageSQL, where.args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list screenshots: %w", err)
	}
	items, err := collectRows(rows, scanScreenshotRow)
	if err != nil {
		return nil, 0, err
	}
	if err := s.attachScreenshotMarkers(ctx, actor, scope, items); err != nil {
		return nil, 0, err
	}
	if err := s.signScreenshotDownloads(ctx, items); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (s *postgresStore) getScreenshot(ctx context.Context, actor principal, projectID, screenshotID string) (screenshot, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshot{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshot{}, err
	}
	item, err := s.loadScreenshot(ctx, s.pool, actor, scope, screenshotID)
	if err != nil {
		return screenshot{}, err
	}
	items := []screenshot{item}
	if err := s.attachScreenshotMarkers(ctx, actor, scope, items); err != nil {
		return screenshot{}, err
	}
	if err := s.signScreenshotDownloads(ctx, items); err != nil {
		return screenshot{}, err
	}
	return items[0], nil
}

// loadScreenshotWriteScope loads a project for a change to its screenshots. They belong to every
// language, so a person whose team works on some of them only reads them, as in the Content Editor.
func loadScreenshotWriteScope(ctx context.Context, db queryRower, actor principal, projectID string) (projectScope, error) {
	scope, err := loadProjectScope(ctx, db, actor, projectID)
	if err != nil {
		return projectScope{}, err
	}
	return scope, scope.requireAllLanguages(projectGrantEdit)
}

func (s *postgresStore) createScreenshot(ctx context.Context, actor principal, projectID string, input screenshotCreate) (screenshotCreateResult, error) {
	if s.objects.ObjectStorage() == nil {
		return screenshotCreateResult{}, errScreenshotStorageUnavailable
	}
	filename, contentType, err := normalizeScreenshotUpload(input.Filename, input.ContentType)
	if err != nil {
		return screenshotCreateResult{}, err
	}
	if input.ByteSize <= 0 || input.ByteSize > screenshotMaxBytes {
		return screenshotCreateResult{}, errScreenshotUploadTooLarge
	}
	if err := validateScreenshotDimensions(input.Width, input.Height); err != nil {
		return screenshotCreateResult{}, err
	}
	if len(input.Markers) > screenshotMaxMarkers {
		return screenshotCreateResult{}, errTooManyScreenshotMarkers
	}
	for _, marker := range input.Markers {
		if err := validateScreenshotMarkerInput(marker); err != nil {
			return screenshotCreateResult{}, err
		}
	}
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshotCreateResult{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshotCreateResult{}, err
	}
	branchID, err := resolveScreenshotBranch(ctx, s.pool, scope, input.Branch)
	if err != nil {
		return screenshotCreateResult{}, err
	}
	var branchName *string
	if branchID != nil {
		name := nativejob.NormalizeBranchName(input.Branch)
		branchName = &name
	}
	s.sweepStaleScreenshotUploadsInBackground(ctx, actor, scope)
	// The screenshot matching Lambda reads this, so it stays in object storage.
	objects := s.objects.ObjectStorage()
	location := objects.DefaultLocationID()
	signer, err := objects.Presigner(location)
	if err != nil {
		return screenshotCreateResult{}, errScreenshotStorageUnavailable
	}
	screenshotID := uuid.NewString()
	objectKey := fmt.Sprintf("visual-context/%s/%s/%s/%s", actor.OrganizationID, scope.ID, screenshotID, filename)
	signed, err := signer.PresignUpload(ctx, objectstore.Upload{
		Key:           objectKey,
		ContentType:   contentType,
		ContentLength: input.ByteSize,
		IfAbsent:      true,
	}, screenshotUploadTTL)
	if err != nil {
		return screenshotCreateResult{}, fmt.Errorf("sign screenshot upload: %w", err)
	}
	name := optionalScreenshotName(input.Name)
	now := time.Now().UTC()
	item := screenshot{
		ID:          screenshotID,
		Name:        name,
		Filename:    filename,
		ContentType: contentType,
		Status:      "upload_pending",
		Source:      "api",
		Branch:      branchName,
		Width:       input.Width,
		Height:      input.Height,
		Markers:     []screenshotMarker{},
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	err = s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO project_visual_context_screenshots (
				id, organization_id, project_id, name, filename, content_type,
				object_location, object_key, status, source, width, height, created_by_user_id, branch_id
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'upload_pending','api',$9,$10,$11,$12)`,
			screenshotID, actor.OrganizationID, scope.ID, name, filename, contentType,
			location, objectKey, input.Width, input.Height, actor.UserID, branchID,
		); err != nil {
			return fmt.Errorf("insert screenshot: %w", err)
		}
		markers, err := s.upsertScreenshotMarkerRows(ctx, tx, actor, scope, screenshotID, input.Markers)
		if err != nil {
			return err
		}
		item.Markers = markers
		return nil
	})
	if err != nil {
		return screenshotCreateResult{}, err
	}
	return screenshotCreateResult{
		Screenshot: item,
		Upload: screenshotUpload{
			URL:       signed.URL,
			Method:    signed.Method,
			Headers:   signed.Headers,
			ExpiresAt: signed.ExpiresAt,
		},
	}, nil
}

func (s *postgresStore) finalizeScreenshot(ctx context.Context, actor principal, projectID, screenshotID string, input screenshotFinalize) (screenshot, error) {
	if s.objects == nil {
		return screenshot{}, errScreenshotStorageUnavailable
	}
	if err := validateScreenshotDimensions(input.Width, input.Height); err != nil {
		return screenshot{}, err
	}
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshot{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshot{}, err
	}
	if _, err := uuid.Parse(screenshotID); err != nil {
		return screenshot{}, errScreenshotNotFound
	}
	var location, key, filename, contentType, status string
	var storedName *string
	var width, height *int
	err = s.pool.QueryRow(ctx, `
		SELECT object_location, object_key, filename, content_type, name, width, height, status
		FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
		screenshotID, actor.OrganizationID, scope.ID,
	).Scan(&location, &key, &filename, &contentType, &storedName, &width, &height, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return screenshot{}, errScreenshotNotFound
	}
	if err != nil {
		return screenshot{}, fmt.Errorf("load pending screenshot: %w", err)
	}
	if status != "upload_pending" {
		return screenshot{}, errScreenshotNotPending
	}
	store, err := s.objects.Resolve(location)
	if err != nil {
		return screenshot{}, errScreenshotStorageUnavailable
	}
	info, err := store.Stat(ctx, key)
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return screenshot{}, errScreenshotUploadMissing
		}
		return screenshot{}, err
	}
	if info.Size <= 0 || info.Size > screenshotMaxBytes {
		s.discardRejectedScreenshotUpload(ctx, actor, scope, screenshotID, location, key)
		return screenshot{}, errScreenshotUploadTooLarge
	}
	digest, decoded, err := hashScreenshotUpload(ctx, store, key, contentType)
	if errors.Is(err, errVisualContextInvalidImage) {
		s.discardRejectedScreenshotUpload(ctx, actor, scope, screenshotID, location, key)
		return screenshot{}, errScreenshotInvalidImage
	}
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return screenshot{}, errScreenshotUploadMissing
		}
		return screenshot{}, err
	}
	if name := optionalScreenshotName(input.Name); name != nil {
		storedName = name
	}
	if input.Width != nil {
		width = input.Width
	} else if width == nil {
		width = &decoded.Width
	}
	if input.Height != nil {
		height = input.Height
	} else if height == nil {
		height = &decoded.Height
	}
	storedFileID := "file_" + uuid.NewString()
	storageURL := fmt.Sprintf("object://%s/%s", location, key)
	err = s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO stored_files (
				id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
			) VALUES ($1,$2,$3,$4,'reference','editor_upload',$5,$6,$7,$8,$9,$10,$11)`,
			storedFileID, actor.OrganizationID, scope.ID, actor.UserID,
			location, key, storageURL, filename, contentType, int(info.Size), digest,
		); err != nil {
			return fmt.Errorf("insert stored screenshot: %w", err)
		}
		tag, err := tx.Exec(ctx, `
			UPDATE project_visual_context_screenshots
			SET stored_file_id=$2, name=$3, width=$4, height=$5, status='ready', updated_at=now()
			WHERE id=$1 AND status='upload_pending'`,
			screenshotID, storedFileID, storedName, width, height,
		)
		if err != nil {
			return fmt.Errorf("finalize screenshot: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errScreenshotNotPending
		}
		return nil
	})
	if err != nil {
		return screenshot{}, err
	}
	return s.getScreenshot(ctx, actor, projectID, screenshotID)
}

func (s *postgresStore) deleteScreenshot(ctx context.Context, actor principal, projectID, screenshotID string) error {
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return err
	}
	if err := scope.requireNative(); err != nil {
		return err
	}
	if _, err := uuid.Parse(screenshotID); err != nil {
		return errScreenshotNotFound
	}
	var location, key string
	var storedFileID *string
	err = s.pool.QueryRow(ctx, `
		SELECT object_location, object_key, stored_file_id
		FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
		screenshotID, actor.OrganizationID, scope.ID,
	).Scan(&location, &key, &storedFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return errScreenshotNotFound
	}
	if err != nil {
		return fmt.Errorf("load screenshot: %w", err)
	}
	err = s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := tx.Exec(ctx, `
			DELETE FROM project_visual_context_screenshots
			WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
			screenshotID, actor.OrganizationID, scope.ID,
		); err != nil {
			return fmt.Errorf("delete screenshot: %w", err)
		}
		if storedFileID != nil && strings.TrimSpace(*storedFileID) != "" {
			if _, err := tx.Exec(ctx, `
				DELETE FROM stored_files
				WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
				*storedFileID, actor.OrganizationID, scope.ID,
			); err != nil {
				return fmt.Errorf("delete stored screenshot: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	s.deleteScreenshotObject(ctx, location, key)
	return nil
}

func (s *postgresStore) upsertScreenshotMarkers(ctx context.Context, actor principal, projectID, screenshotID string, inputs []screenshotMarkerInput) ([]screenshotMarker, error) {
	if len(inputs) == 0 || len(inputs) > screenshotMaxMarkers {
		return nil, errTooManyScreenshotMarkers
	}
	for _, marker := range inputs {
		if err := validateScreenshotMarkerInput(marker); err != nil {
			return nil, err
		}
	}
	var markers []screenshotMarker
	err := s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if err := requireScreenshotRow(ctx, tx, actor, scope, screenshotID); err != nil {
			return err
		}
		var err error
		markers, err = s.upsertScreenshotMarkerRows(ctx, tx, actor, scope, screenshotID, inputs)
		return err
	})
	return markers, err
}

func (s *postgresStore) deleteScreenshotMarker(ctx context.Context, actor principal, projectID, screenshotID, markerID string) error {
	return s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := uuid.Parse(screenshotID); err != nil {
			return errScreenshotNotFound
		}
		if _, err := uuid.Parse(markerID); err != nil {
			return errScreenshotMarkerNotFound
		}
		tag, err := tx.Exec(ctx, `
			DELETE FROM project_visual_context_bindings
			WHERE id=$1 AND screenshot_id=$2 AND organization_id=$3 AND project_id=$4`,
			markerID, screenshotID, actor.OrganizationID, scope.ID,
		)
		if err != nil {
			return fmt.Errorf("delete screenshot marker: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errScreenshotMarkerNotFound
		}
		return nil
	})
}

func (s *postgresStore) upsertScreenshotMarkerRows(ctx context.Context, db screenshotExec, actor principal, scope projectScope, screenshotID string, inputs []screenshotMarkerInput) ([]screenshotMarker, error) {
	markers := make([]screenshotMarker, 0, len(inputs))
	if len(inputs) == 0 {
		return markers, nil
	}
	var branch *string
	if err := db.QueryRow(ctx, `SELECT `+screenshotBranchNameSQL+` FROM project_visual_context_screenshots s WHERE s.id = $1`,
		screenshotID).Scan(&branch); err != nil {
		return nil, fmt.Errorf("load screenshot branch: %w", err)
	}
	resolvedStrings, err := resolveScreenshotStrings(ctx, db, actor, scope, inputs, branch)
	if err != nil {
		return nil, err
	}
	for i, input := range inputs {
		keyID := resolvedStrings[i].id
		var left, top, width, height *float64
		if input.Marker != nil {
			left, top, width, height = &input.Marker.Left, &input.Marker.Top, &input.Marker.Width, &input.Marker.Height
		}
		var marker screenshotMarker
		err = db.QueryRow(ctx, `
			INSERT INTO project_visual_context_bindings (
				organization_id, project_id, screenshot_id, translation_key_id,
				marker_left, marker_top, marker_width, marker_height, source, created_by_user_id
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'manual',$9)
			ON CONFLICT (screenshot_id, translation_key_id) DO UPDATE SET
				marker_left=excluded.marker_left,
				marker_top=excluded.marker_top,
				marker_width=excluded.marker_width,
				marker_height=excluded.marker_height,
				source='manual',
				match_process_id=null,
				missing_from_image=false,
				updated_at=now()
			RETURNING id`,
			actor.OrganizationID, scope.ID, screenshotID, keyID, left, top, width, height, actor.UserID,
		).Scan(&marker.ID)
		if err != nil {
			return nil, fmt.Errorf("upsert screenshot marker: %w", err)
		}
		marker.ScreenshotID = screenshotID
		marker.StringID = keyID
		marker.Key = resolvedStrings[i].key
		marker.FilePath = resolvedStrings[i].filePath
		marker.Marker = input.Marker
		marker.Source = "manual"
		markers = append(markers, marker)
	}
	return markers, nil
}

func (s *postgresStore) loadScreenshot(ctx context.Context, db queryRower, actor principal, scope projectScope, screenshotID string) (screenshot, error) {
	if _, err := uuid.Parse(screenshotID); err != nil {
		return screenshot{}, errScreenshotNotFound
	}
	item, err := scanScreenshotRow(db.QueryRow(ctx, `
		SELECT s.id, s.name, s.filename, s.content_type, s.status, s.width, s.height,
			s.object_location, s.object_key, s.figma_url,
			CASE WHEN s.figma_file_key IS NOT NULL THEN 'figma' ELSE s.source END, s.created_at, s.updated_at,
			`+screenshotBranchNameSQL+`, `+screenshotSHA256SQL+`
		FROM project_visual_context_screenshots s
		WHERE s.id=$1 AND s.organization_id=$2 AND s.project_id=$3`,
		screenshotID, actor.OrganizationID, scope.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return screenshot{}, errScreenshotNotFound
	}
	return item, err
}

// screenshotBranchNameSQL reads the branch name of screenshot row s; null on the default branch.
const screenshotBranchNameSQL = `(SELECT br.name FROM project_branches br WHERE br.id = s.branch_id)`

// screenshotSHA256SQL reads the checksum of screenshot row s's image; null before it is uploaded.
const screenshotSHA256SQL = `(SELECT sf.sha256 FROM stored_files sf WHERE sf.id = s.stored_file_id)`

// resolveScreenshotBranch returns the branch_id screenshots on the named branch carry: nil
// for the default branch (an empty name is main).
func resolveScreenshotBranch(ctx context.Context, db queryRower, scope projectScope, name string) (*string, error) {
	name = nativejob.NormalizeBranchName(name)
	if name == "" {
		name = nativeproject.DefaultBranchName
	}
	if !validBranchName(name) {
		return nil, errScreenshotBranchNotFound
	}
	var id string
	var isDefault bool
	err := db.QueryRow(ctx, `
		SELECT id::text, is_default FROM project_branches
		WHERE project_id = $1 AND name = $2 AND status = 'active'`, scope.ID, name).Scan(&id, &isDefault)
	if errors.Is(err, pgx.ErrNoRows) {
		if name == nativeproject.DefaultBranchName {
			return nil, nil
		}
		return nil, errScreenshotBranchNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("resolve screenshot branch: %w", err)
	}
	if isDefault {
		return nil, nil
	}
	return &id, nil
}

func scanScreenshotRow(row rowScanner) (screenshot, error) {
	var item screenshot
	if err := row.Scan(
		&item.ID, &item.Name, &item.Filename, &item.ContentType, &item.Status, &item.Width, &item.Height,
		&item.location, &item.key, &item.FigmaURL, &item.Source, &item.CreatedAt, &item.UpdatedAt,
		&item.Branch, &item.SHA256,
	); err != nil {
		return screenshot{}, err
	}
	item.Markers = []screenshotMarker{}
	return item, nil
}

func (s *postgresStore) attachScreenshotMarkers(ctx context.Context, actor principal, scope projectScope, items []screenshot) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]string, len(items))
	index := make(map[string]int, len(items))
	for i, item := range items {
		ids[i] = item.ID
		index[item.ID] = i
		items[i].Markers = []screenshotMarker{}
	}
	rows, err := s.pool.Query(ctx, `
		SELECT `+screenshotMarkerColumns+`
		FROM project_visual_context_bindings b
		JOIN project_translation_keys k ON k.id = b.translation_key_id
		LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id
		WHERE b.organization_id=$1 AND b.project_id=$2 AND b.screenshot_id = ANY($3::uuid[])
		ORDER BY b.created_at ASC, b.id ASC`,
		actor.OrganizationID, scope.ID, ids,
	)
	if err != nil {
		return fmt.Errorf("list screenshot markers: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		marker, err := scanScreenshotMarker(rows)
		if err != nil {
			return err
		}
		i, ok := index[marker.ScreenshotID]
		if !ok {
			continue
		}
		items[i].Markers = append(items[i].Markers, marker)
	}
	return rows.Err()
}

func (s *postgresStore) signScreenshotDownloads(ctx context.Context, items []screenshot) error {
	for i, item := range items {
		if item.Status != "ready" {
			continue
		}
		url, err := s.signScreenshotDownload(ctx, item.location, item.key)
		if err != nil {
			return err
		}
		items[i].ImageURL = &url
	}
	return nil
}

func (s *postgresStore) signScreenshotDownload(ctx context.Context, location, key string) (string, error) {
	if s.objects == nil {
		return "", errScreenshotStorageUnavailable
	}
	signer, err := s.objects.Presigner(location)
	if err != nil {
		return "", errScreenshotStorageUnavailable
	}
	signed, err := signer.PresignDownload(ctx, key, screenshotDownloadTTL)
	if err != nil {
		return "", fmt.Errorf("sign screenshot download: %w", err)
	}
	return signed.URL, nil
}

func requireScreenshotRow(ctx context.Context, db queryRower, actor principal, scope projectScope, screenshotID string) error {
	if _, err := uuid.Parse(screenshotID); err != nil {
		return errScreenshotNotFound
	}
	var id string
	err := db.QueryRow(ctx, `
		SELECT id FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
		screenshotID, actor.OrganizationID, scope.ID,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errScreenshotNotFound
	}
	return err
}

// resolvedScreenshotString is the key a marker input names.
type resolvedScreenshotString struct {
	id       string
	key      string
	filePath *string
	branch   string
}

// resolveScreenshotStrings resolves every input with at most two queries, one for string ids
// and one for keys, instead of one per input. A key found in more than one file, after the
// input's filePath narrows it, is ambiguous. Key names resolve on the screenshot's branch, the
// default branch when branch is nil, because each version clone copies the same key and path. A
// branch screenshot only takes that branch's strings; a main screenshot takes any string id.
func resolveScreenshotStrings(ctx context.Context, db screenshotExec, actor principal, scope projectScope, inputs []screenshotMarkerInput, branch *string) ([]resolvedScreenshotString, error) {
	keyBranch := defaultBranchName
	if branch != nil {
		keyBranch = *branch
	}
	var ids, keys []string
	seenIDs, seenKeys := map[string]bool{}, map[string]bool{}
	for _, input := range inputs {
		switch {
		case input.StringID != "":
			if _, err := uuid.Parse(input.StringID); err != nil {
				return nil, errStringNotFound
			}
			if !seenIDs[input.StringID] {
				seenIDs[input.StringID] = true
				ids = append(ids, input.StringID)
			}
		case !seenKeys[input.Key]:
			seenKeys[input.Key] = true
			keys = append(keys, input.Key)
		}
	}
	byID := map[string]resolvedScreenshotString{}
	byKey := map[string][]resolvedScreenshotString{}
	load := func(condition string, values []string, extra []any, add func(resolvedScreenshotString)) error {
		if len(values) == 0 {
			return nil
		}
		args := append([]any{actor.OrganizationID, scope.ID, values}, extra...)
		rows, err := db.Query(ctx, `SELECT k.id, k.key, f.source_path, k.branch_name `+stringFrom+`
			WHERE k.organization_id = $1 AND k.project_id = $2 AND `+condition+`
			ORDER BY k.id`,
			args...)
		if err != nil {
			return fmt.Errorf("resolve screenshot strings: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var item resolvedScreenshotString
			if err := rows.Scan(&item.id, &item.key, &item.filePath, &item.branch); err != nil {
				return err
			}
			add(item)
		}
		return rows.Err()
	}
	if err := load("k.id = ANY($3::uuid[])", ids, nil, func(item resolvedScreenshotString) { byID[item.id] = item }); err != nil {
		return nil, err
	}
	if err := load("k.branch_name = $4 AND k.key = ANY($3::text[])", keys, []any{keyBranch}, func(item resolvedScreenshotString) {
		byKey[item.key] = append(byKey[item.key], item)
	}); err != nil {
		return nil, err
	}
	resolved := make([]resolvedScreenshotString, 0, len(inputs))
	for _, input := range inputs {
		if input.StringID != "" {
			item, ok := byID[input.StringID]
			if !ok {
				return nil, errStringNotFound
			}
			if branch != nil && item.branch != *branch {
				return nil, errScreenshotBranchMismatch
			}
			resolved = append(resolved, item)
			continue
		}
		var found []resolvedScreenshotString
		for _, item := range byKey[input.Key] {
			if input.FilePath == "" || (item.filePath != nil && *item.filePath == input.FilePath) {
				found = append(found, item)
			}
		}
		switch len(found) {
		case 0:
			return nil, errStringNotFound
		case 1:
			resolved = append(resolved, found[0])
		default:
			return nil, errScreenshotAmbiguousKey
		}
	}
	return resolved, nil
}

func (s *postgresStore) discardRejectedScreenshotUpload(ctx context.Context, actor principal, scope projectScope, screenshotID, location, key string) {
	_, _ = s.pool.Exec(ctx, `
		DELETE FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3 AND status='upload_pending'`,
		screenshotID, actor.OrganizationID, scope.ID,
	)
	s.deleteScreenshotObject(ctx, location, key)
}

// screenshotSweepSlots bounds the stale-upload sweeps running in the background across the
// process; a create that finds every slot busy skips its sweep, and a later create catches up.
var screenshotSweepSlots = make(chan struct{}, screenshotSweepConcurrency)

// sweepStaleScreenshotUploadsInBackground starts sweepStaleScreenshotUploads off the request
// path, detached from the request's cancellation but bounded by screenshotSweepTimeout.
func (s *postgresStore) sweepStaleScreenshotUploadsInBackground(ctx context.Context, actor principal, scope projectScope) {
	select {
	case screenshotSweepSlots <- struct{}{}:
	default:
		return
	}
	sweepCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), screenshotSweepTimeout)
	go func() {
		defer func() {
			cancel()
			<-screenshotSweepSlots
		}()
		defer background.Recover(sweepCtx, "sweep_stale_screenshots", "project_id", scope.ID)
		s.sweepStaleScreenshotUploads(sweepCtx, actor, scope)
	}()
}

// sweepStaleScreenshotUploads removes up to screenshotStaleUploadN uploads that were never
// finalized. It deletes each object first and then only the rows whose object is gone, so an
// object that fails to delete keeps its row and is retried by a later sweep instead of being
// orphaned.
func (s *postgresStore) sweepStaleScreenshotUploads(ctx context.Context, actor principal, scope projectScope) {
	if err := s.sweepStaleScreenshotUploadsTx(ctx, actor, scope); err != nil {
		slog.WarnContext(ctx, "screenshot_stale_upload_sweep_failed", "project_id", scope.ID, "error", err)
	}
}

// sweepStaleScreenshotUploadsTx holds row locks on the uploads it sweeps until their rows are
// deleted. A finalize that reaches a locked row waits and then finds it gone, so it can never
// mark ready an upload whose object the sweep deleted. A row that a finalize has already
// locked is skipped, and its object is left alone.
func (s *postgresStore) sweepStaleScreenshotUploadsTx(ctx context.Context, actor principal, scope projectScope) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `
		SELECT id, object_location, object_key FROM project_visual_context_screenshots
		WHERE organization_id=$1 AND project_id=$2 AND status='upload_pending'
		  AND created_at < now() - make_interval(secs => $3)
		ORDER BY created_at
		LIMIT $4
		FOR UPDATE SKIP LOCKED`,
		actor.OrganizationID, scope.ID, screenshotStaleUploadAge.Seconds(), screenshotStaleUploadN,
	)
	if err != nil {
		return fmt.Errorf("claim stale screenshot uploads: %w", err)
	}
	type staleUpload struct{ id, location, key string }
	stale, err := collectRows(rows, func(row rowScanner) (staleUpload, error) {
		var upload staleUpload
		err := row.Scan(&upload.id, &upload.location, &upload.key)
		return upload, err
	})
	if err != nil {
		return fmt.Errorf("scan stale screenshot uploads: %w", err)
	}
	removed := make([]string, 0, len(stale))
	for _, upload := range stale {
		if err := s.removeScreenshotObject(ctx, upload.location, upload.key); err != nil {
			slog.WarnContext(ctx, "screenshot_object_delete_failed", "object_location", upload.location, "error", err)
			continue
		}
		removed = append(removed, upload.id)
	}
	if len(removed) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM project_visual_context_screenshots
		WHERE id = ANY($1::uuid[]) AND organization_id=$2 AND project_id=$3 AND status='upload_pending'`,
		removed, actor.OrganizationID, scope.ID,
	); err != nil {
		return fmt.Errorf("delete stale screenshot uploads: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit stale screenshot sweep: %w", err)
	}
	return nil
}

func (s *postgresStore) deleteScreenshotObject(ctx context.Context, location, key string) {
	if err := s.removeScreenshotObject(ctx, location, key); err != nil {
		slog.WarnContext(ctx, "screenshot_object_delete_failed", "object_location", location, "error", err)
	}
}

// removeScreenshotObject deletes a stored screenshot; an object that is already gone is not an
// error. With no object storage configured there is nothing to delete.
func (s *postgresStore) removeScreenshotObject(ctx context.Context, location, key string) error {
	if s.objects == nil {
		return nil
	}
	store, err := s.objects.Resolve(location)
	if err != nil {
		return err
	}
	return store.Delete(ctx, key)
}

func hashScreenshotUpload(ctx context.Context, store objectstore.Store, key, contentType string) (string, image.Config, error) {
	body, _, err := store.Get(ctx, key)
	if err != nil {
		return "", image.Config{}, err
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(io.LimitReader(body, screenshotMaxBytes+1))
	if err != nil {
		return "", image.Config{}, err
	}
	if len(data) > screenshotMaxBytes {
		return "", image.Config{}, errVisualContextInvalidImage
	}
	cfg, err := decodeScreenshotConfig(data, contentType)
	if err != nil {
		return "", image.Config{}, errVisualContextInvalidImage
	}
	if err := rejectScreenshotImageSize(cfg.Width, cfg.Height); err != nil {
		return "", image.Config{}, err
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:]), cfg, nil
}

func decodeScreenshotConfig(data []byte, contentType string) (image.Config, error) {
	reader := bytes.NewReader(data)
	switch contentType {
	case "image/png":
		return png.DecodeConfig(reader)
	case "image/jpeg":
		return jpeg.DecodeConfig(reader)
	case "image/webp":
		return webp.DecodeConfig(reader)
	default:
		return image.Config{}, errVisualContextInvalidImage
	}
}

func rejectScreenshotImageSize(width, height int) error {
	if width <= 0 || height <= 0 || width > screenshotMaxImageSide || height > screenshotMaxImageSide {
		return errVisualContextInvalidImage
	}
	if int64(width)*int64(height) > screenshotMaxImagePixels {
		return errVisualContextInvalidImage
	}
	return nil
}

func normalizeScreenshotUpload(filename, contentType string) (string, string, error) {
	sanitized, err := sanitizeScreenshotFilename(filename)
	if err != nil {
		return "", "", err
	}
	normalizedType, err := normalizeScreenshotContentType(contentType, sanitized)
	if err != nil {
		return "", "", err
	}
	return sanitized, normalizedType, nil
}

func sanitizeScreenshotFilename(name string) (string, error) {
	cleaned := path.Base(strings.ReplaceAll(strings.TrimSpace(name), "\\", "/"))
	if cleaned == "" || cleaned == "." || cleaned == "/" {
		return "", errScreenshotInvalidFilename
	}
	var builder strings.Builder
	for _, r := range cleaned {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-' {
			builder.WriteRune(r)
			continue
		}
		builder.WriteByte('_')
	}
	out := strings.Trim(builder.String(), ".")
	if out == "" || !strings.Contains(out, ".") || len(out) > screenshotMaxFilenameLen {
		return "", errScreenshotInvalidFilename
	}
	return out, nil
}

func normalizeScreenshotContentType(contentType, filename string) (string, error) {
	normalized := strings.ToLower(strings.TrimSpace(contentType))
	if normalized == "image/jpg" {
		normalized = "image/jpeg"
	}
	ext := strings.ToLower(path.Ext(filename))
	expected := ""
	switch ext {
	case ".png":
		expected = "image/png"
	case ".jpg", ".jpeg":
		expected = "image/jpeg"
	case ".webp":
		expected = "image/webp"
	default:
		return "", errScreenshotInvalidFilename
	}
	if normalized != "" && normalized != expected {
		return "", errScreenshotInvalidContentType
	}
	return expected, nil
}

func validateScreenshotDimensions(width, height *int) error {
	if width != nil && (*width <= 0 || *width > screenshotMaxImageSide) {
		return errScreenshotInvalidDimensions
	}
	if height != nil && (*height <= 0 || *height > screenshotMaxImageSide) {
		return errScreenshotInvalidDimensions
	}
	if width != nil && height != nil && rejectScreenshotImageSize(*width, *height) != nil {
		return errScreenshotInvalidDimensions
	}
	return nil
}

func validateScreenshotMarkerInput(input screenshotMarkerInput) error {
	hasID := strings.TrimSpace(input.StringID) != ""
	hasKey := strings.TrimSpace(input.Key) != ""
	if hasID == hasKey {
		return errScreenshotMarkerNeedsString
	}
	if hasID {
		if _, err := uuid.Parse(input.StringID); err != nil {
			return errStringNotFound
		}
	}
	if hasKey && (input.Key == "" || len(input.Key) > 1000 || len(input.FilePath) > 2048) {
		return errScreenshotMarkerNeedsString
	}
	return validateScreenshotMarkerBox(input.Marker)
}

func validateScreenshotMarkerBox(marker *screenshotMarkerBox) error {
	if marker == nil {
		return nil
	}
	if marker.Left < 0 || marker.Left > 100 || marker.Top < 0 || marker.Top > 100 ||
		marker.Width <= 0 || marker.Width > 100 || marker.Height <= 0 || marker.Height > 100 ||
		marker.Left+marker.Width > 100+screenshotMarkerEpsilon ||
		marker.Top+marker.Height > 100+screenshotMarkerEpsilon {
		return errScreenshotInvalidMarker
	}
	return nil
}

func screenshotMarkerFromColumns(left, top, width, height *float64) *screenshotMarkerBox {
	if left == nil || top == nil || width == nil || height == nil {
		return nil
	}
	return &screenshotMarkerBox{Left: *left, Top: *top, Width: *width, Height: *height}
}

func optionalScreenshotName(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	if utf8.RuneCountInString(trimmed) > screenshotMaxNameRunes {
		runes := []rune(trimmed)
		trimmed = strings.TrimSpace(string(runes[:screenshotMaxNameRunes]))
	}
	return &trimmed
}

func parseScreenshotStatus(value string) (string, bool) {
	switch value {
	case "", "ready", "upload_pending":
		return value, true
	default:
		return "", false
	}
}

// listScreenshotMarkers returns the key markers on one screenshot, oldest first.
func (s *postgresStore) listScreenshotMarkers(ctx context.Context, actor principal, projectID, screenshotID string) ([]screenshotMarker, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, err
	}
	if err := scope.requireNative(); err != nil {
		return nil, err
	}
	item, err := s.loadScreenshot(ctx, s.pool, actor, scope, screenshotID)
	if err != nil {
		return nil, err
	}
	items := []screenshot{item}
	if err := s.attachScreenshotMarkers(ctx, actor, scope, items); err != nil {
		return nil, err
	}
	return items[0].Markers, nil
}

// screenshotReplacementKey names the object a replacement upload goes to. It sits beside the
// original, in the same shape go-svc uses, so finalize can rebuild it from the ids alone.
func screenshotReplacementKey(organizationID, projectID, screenshotID, replacementID, filename string) string {
	return fmt.Sprintf("visual-context/%s/%s/%s/%s-%s", organizationID, projectID, screenshotID, replacementID, filename)
}

// loadReadyScreenshotObject returns where a ready screenshot's image is stored.
func (s *postgresStore) loadReadyScreenshotObject(ctx context.Context, actor principal, scope projectScope, screenshotID string) (string, string, *string, error) {
	if _, err := uuid.Parse(screenshotID); err != nil {
		return "", "", nil, errScreenshotNotFound
	}
	var location, key, status string
	var storedFileID *string
	err := s.pool.QueryRow(ctx, `
		SELECT object_location, object_key, stored_file_id, status
		FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
		screenshotID, actor.OrganizationID, scope.ID,
	).Scan(&location, &key, &storedFileID, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil, errScreenshotNotFound
	}
	if err != nil {
		return "", "", nil, fmt.Errorf("load screenshot: %w", err)
	}
	if status != "ready" {
		return "", "", nil, errScreenshotNotReady
	}
	return location, key, storedFileID, nil
}

// lockScreenshotRow locks a screenshot's row until tx ends.
func lockScreenshotRow(ctx context.Context, tx pgx.Tx, actor principal, projectID, screenshotID string) error {
	var id string
	err := tx.QueryRow(ctx, `
		SELECT id FROM project_visual_context_screenshots
		WHERE id=$1 AND organization_id=$2 AND project_id=$3
		FOR UPDATE`,
		screenshotID, actor.OrganizationID, projectID,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errScreenshotNotFound
	}
	if err != nil {
		return fmt.Errorf("lock screenshot: %w", err)
	}
	return nil
}

// discardReplacementUpload handles a replacement finalize whose swap failed with cause. The
// upload is deleted only when the screenshot does not point at it: a retried finalize of the
// same replacement shares its key, and another call may already have committed it as the
// screenshot's image. In that case the replacement is reported as applied. The check and the
// delete hold the screenshot's row lock, which a finalize takes before it checks the upload, so
// a finalize still in flight either commits first or finds the upload gone. When the
// screenshot cannot be re-read, the upload is kept, because an orphaned object costs less than
// a screenshot without its image.
func (s *postgresStore) discardReplacementUpload(ctx context.Context, actor principal, projectID, screenshotID, location, newKey string, cause error) error {
	applied := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var currentKey string
		err := tx.QueryRow(ctx, `
			SELECT object_key FROM project_visual_context_screenshots
			WHERE id=$1 AND organization_id=$2 AND project_id=$3
			FOR UPDATE`,
			screenshotID, actor.OrganizationID, projectID,
		).Scan(&currentKey)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err == nil && currentKey == newKey {
			applied = true
			return nil
		}
		// The screenshot keeps another image, or is gone; nothing points at the upload.
		if err := s.removeScreenshotObject(ctx, location, newKey); err != nil {
			slog.WarnContext(ctx, "screenshot_object_delete_failed", "object_location", location, "error", err)
		}
		return nil
	})
	if err != nil {
		slog.WarnContext(ctx, "screenshot_replacement_reload_failed", "error", err)
	}
	if applied {
		return errScreenshotReplacementApplied
	}
	return cause
}

// createScreenshotReplacement signs an upload for a new version of a ready screenshot's image.
// Nothing changes until the replacement is finalized.
func (s *postgresStore) createScreenshotReplacement(ctx context.Context, actor principal, projectID, screenshotID string, input screenshotReplacementCreate) (screenshotReplacementCreateResult, error) {
	if s.objects == nil {
		return screenshotReplacementCreateResult{}, errScreenshotStorageUnavailable
	}
	filename, contentType, err := normalizeScreenshotUpload(input.Filename, input.ContentType)
	if err != nil {
		return screenshotReplacementCreateResult{}, err
	}
	if input.ByteSize <= 0 || input.ByteSize > screenshotMaxBytes {
		return screenshotReplacementCreateResult{}, errScreenshotUploadTooLarge
	}
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshotReplacementCreateResult{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshotReplacementCreateResult{}, err
	}
	location, _, _, err := s.loadReadyScreenshotObject(ctx, actor, scope, screenshotID)
	if err != nil {
		return screenshotReplacementCreateResult{}, err
	}
	signer, err := s.objects.Presigner(location)
	if err != nil {
		return screenshotReplacementCreateResult{}, errScreenshotStorageUnavailable
	}
	replacementID := uuid.NewString()
	signed, err := signer.PresignUpload(ctx, objectstore.Upload{
		Key:           screenshotReplacementKey(actor.OrganizationID, scope.ID, screenshotID, replacementID, filename),
		ContentType:   contentType,
		ContentLength: input.ByteSize,
		IfAbsent:      true,
	}, screenshotUploadTTL)
	if err != nil {
		return screenshotReplacementCreateResult{}, fmt.Errorf("sign screenshot replacement upload: %w", err)
	}
	return screenshotReplacementCreateResult{
		Replacement: screenshotReplacement{ID: replacementID, Filename: filename},
		Upload: screenshotUpload{
			URL:       signed.URL,
			Method:    signed.Method,
			Headers:   signed.Headers,
			ExpiresAt: signed.ExpiresAt,
		},
	}, nil
}

// finalizeScreenshotReplacement swaps in the uploaded image and keeps every marker. Boxes stay
// where they were; send new markers to move them.
func (s *postgresStore) finalizeScreenshotReplacement(ctx context.Context, actor principal, projectID, screenshotID, replacementID string, input screenshotReplacementFinalize) (screenshotReplacementResult, error) {
	if s.objects == nil {
		return screenshotReplacementResult{}, errScreenshotStorageUnavailable
	}
	if _, err := uuid.Parse(replacementID); err != nil {
		return screenshotReplacementResult{}, errScreenshotUploadMissing
	}
	filename, contentType, err := normalizeScreenshotUpload(input.Filename, "")
	if err != nil {
		return screenshotReplacementResult{}, err
	}
	if err := validateScreenshotDimensions(input.Width, input.Height); err != nil {
		return screenshotReplacementResult{}, err
	}
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshotReplacementResult{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshotReplacementResult{}, err
	}
	location, oldKey, oldStoredFileID, err := s.loadReadyScreenshotObject(ctx, actor, scope, screenshotID)
	if err != nil {
		return screenshotReplacementResult{}, err
	}
	newKey := screenshotReplacementKey(actor.OrganizationID, scope.ID, screenshotID, replacementID, filename)
	if newKey == oldKey {
		return screenshotReplacementResult{}, errScreenshotReplacementApplied
	}
	store, err := s.objects.Resolve(location)
	if err != nil {
		return screenshotReplacementResult{}, errScreenshotStorageUnavailable
	}
	info, err := store.Stat(ctx, newKey)
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return screenshotReplacementResult{}, errScreenshotUploadMissing
		}
		return screenshotReplacementResult{}, err
	}
	if info.Size <= 0 || info.Size > screenshotMaxBytes {
		s.deleteScreenshotObject(ctx, location, newKey)
		return screenshotReplacementResult{}, errScreenshotUploadTooLarge
	}
	digest, decoded, err := hashScreenshotUpload(ctx, store, newKey, contentType)
	if errors.Is(err, errVisualContextInvalidImage) {
		s.deleteScreenshotObject(ctx, location, newKey)
		return screenshotReplacementResult{}, errScreenshotInvalidImage
	}
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return screenshotReplacementResult{}, errScreenshotUploadMissing
		}
		return screenshotReplacementResult{}, err
	}
	width, height := input.Width, input.Height
	if width == nil {
		width = &decoded.Width
	}
	if height == nil {
		height = &decoded.Height
	}
	relocate := s.matches != nil && (input.Relocate == nil || *input.Relocate)
	var match *screenshotMatch
	storedFileID := "file_" + uuid.NewString()
	storageURL := fmt.Sprintf("object://%s/%s", location, newKey)
	err = s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		// Hold the screenshot row before checking the upload: a failed finalize of the same
		// replacement deletes it only while holding this lock (discardReplacementUpload), so the
		// upload is either gone now or kept until this transaction ends.
		if err := lockScreenshotRow(ctx, tx, actor, scope.ID, screenshotID); err != nil {
			return err
		}
		if _, err := store.Stat(ctx, newKey); err != nil {
			if errors.Is(err, objectstore.ErrNotFound) {
				return errScreenshotUploadMissing
			}
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO stored_files (
				id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
			) VALUES ($1,$2,$3,$4,'reference','editor_upload',$5,$6,$7,$8,$9,$10,$11)`,
			storedFileID, actor.OrganizationID, scope.ID, actor.UserID,
			location, newKey, storageURL, filename, contentType, int(info.Size), digest,
		); err != nil {
			return fmt.Errorf("insert stored screenshot: %w", err)
		}
		tag, err := tx.Exec(ctx, `
			UPDATE project_visual_context_screenshots
			SET stored_file_id=$5, object_key=$6, filename=$7, content_type=$8,
				width=$9, height=$10, updated_at=now()
			WHERE id=$1 AND organization_id=$2 AND project_id=$3 AND status='ready' AND object_key=$4`,
			screenshotID, actor.OrganizationID, scope.ID, oldKey,
			storedFileID, newKey, filename, contentType, width, height,
		)
		if err != nil {
			return fmt.Errorf("replace screenshot image: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errScreenshotChanged
		}
		if oldStoredFileID != nil && strings.TrimSpace(*oldStoredFileID) != "" {
			if _, err := tx.Exec(ctx, `
				DELETE FROM stored_files WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
				*oldStoredFileID, actor.OrganizationID, scope.ID,
			); err != nil {
				return fmt.Errorf("delete replaced stored screenshot: %w", err)
			}
		}
		if relocate {
			process, err := insertRelocationMatch(ctx, tx, actor, scope, screenshotID)
			if err != nil {
				return err
			}
			match = process
		}
		return nil
	})
	if err != nil {
		return screenshotReplacementResult{}, s.discardReplacementUpload(ctx, actor, scope.ID, screenshotID, location, newKey, err)
	}
	s.deleteScreenshotObject(ctx, location, oldKey)
	if match != nil {
		s.enqueueScreenshotMatch(ctx, actor, projectID, match)
	}
	item, err := s.getScreenshot(ctx, actor, projectID, screenshotID)
	if err != nil {
		return screenshotReplacementResult{}, err
	}
	return screenshotReplacementResult{Screenshot: item, Match: match}, nil
}
