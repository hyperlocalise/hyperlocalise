package main

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/jackc/pgx/v5"
)

// writeEditorCatImageApprovalTM writes the approved image's text pairs into the
// project's writable translation memories. It reads the source asset's text layers
// (only when they match the current source hash) and upserts each region whose
// source text and target-locale text are both non-empty. A missing source file,
// stale layers or no writable memory write nothing.
func (api *editorCatAPI) writeEditorCatImageApprovalTM(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourceFileID, sourcePath, targetLocale, variantID string,
) (int, error) {
	sourceFileID = strings.TrimSpace(sourceFileID)
	sourceLocale := strings.ReplaceAll(strings.TrimSpace(project.SourceLocale), "_", "-")
	if sourceFileID == "" || sourceLocale == "" || targetLocale == "" {
		return 0, nil
	}
	var storedFileID string
	var sourceHash string
	var metadata []byte
	err := api.Pool.QueryRow(ctx, `
        select f.id, coalesce(f.sha256, ''), coalesce(f.metadata, '{}'::jsonb)
        from repository_source_file_versions v
        join stored_files f on f.id=v.stored_file_id and f.organization_id=v.organization_id
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`,
		actor.OrganizationID, project.ID, sourceFileID,
	).Scan(&storedFileID, &sourceHash, &metadata)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	layers := readEditorCatImageTextLayers(metadata, sourceHash)
	if layers == nil {
		return 0, nil
	}
	pairs := editorCatImageApprovalPairs(layers, targetLocale)
	if len(pairs) == 0 {
		return 0, nil
	}
	segmentID := binaryEditorCatStringID(sourceFileID, sourcePath)
	approvedAt := time.Now().UTC()
	entries := make([]projectmemory.Entry, 0, len(pairs))
	for _, pair := range pairs {
		entries = append(entries, projectmemory.Entry{
			TargetLocale: targetLocale, SourceText: pair.sourceText, TargetText: pair.targetText,
			ExternalKey: segmentID + ":" + pair.regionID + ":" + targetLocale,
			SegmentKey:  sourcePath,
			Metadata: map[string]any{
				"projectId": project.ID, "sourcePath": sourcePath, "regionId": pair.regionID,
				"storedFileId": storedFileID, "imageVariantId": variantID,
			},
			ReviewedBy: &actor.UserID,
			ReviewedAt: &approvedAt,
		})
	}
	tx, err := api.Pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	written, err := projectmemory.WriteEntries(ctx, tx, actor.OrganizationID, project.ID, sourceLocale, entries)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return written, nil
}

type editorCatImageApprovalPair struct {
	regionID, sourceText, targetText string
}

// editorCatImageApprovalPairs returns each region's trimmed source/target pair for
// the locale, skipping empty sides and repeating pairs.
func editorCatImageApprovalPairs(layers *editorCatImageTextLayers, targetLocale string) []editorCatImageApprovalPair {
	seen := map[string]bool{}
	pairs := []editorCatImageApprovalPair{}
	for _, region := range layers.Regions {
		sourceText := strings.TrimSpace(region.Text)
		translation, ok := region.Translations[targetLocale]
		if !ok || sourceText == "" {
			continue
		}
		targetText := strings.TrimSpace(translation.Text)
		if targetText == "" {
			continue
		}
		key := sourceText + "\x00" + targetText
		if seen[key] {
			continue
		}
		seen[key] = true
		pairs = append(pairs, editorCatImageApprovalPair{regionID: region.ID, sourceText: sourceText, targetText: targetText})
	}
	return pairs
}

// editorCatImageApprovalTMWritten runs the approval TM write and never fails the
// approval: a write error is logged and reported as zero entries.
func (api *editorCatAPI) editorCatImageApprovalTMWritten(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourceFileID, sourcePath, targetLocale, variantID string,
) int {
	written, err := api.writeEditorCatImageApprovalTM(ctx, actor, project, sourceFileID, sourcePath, targetLocale, variantID)
	if err != nil {
		slog.ErrorContext(ctx, "editor_cat_image_approval_tm_failed", "project_id", project.ID, "target_locale", targetLocale, "error", err)
		return 0
	}
	return written
}
