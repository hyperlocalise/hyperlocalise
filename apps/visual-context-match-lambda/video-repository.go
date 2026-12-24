package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type pgVideoScanRepository struct {
	pool *pgxpool.Pool
}

// ClaimScan moves a queued scan to in_progress and counts the attempt. As for screenshots,
// an in_progress row is claimed again: SQS only sends a message twice after a failure.
func (r pgVideoScanRepository) ClaimScan(ctx context.Context, scanID string) (claimedVideoScan, bool, error) {
	var scan claimedVideoScan
	var frames []byte
	err := r.pool.QueryRow(ctx, `
        update project_visual_context_video_scans s
        set status='in_progress', attempts=s.attempts+1, updated_at=now()
        where s.id=$1 and s.status in ('queued', 'in_progress')
        returning s.id::text, s.organization_id::text, s.project_id, s.revision_id::text,
            s.frames, s.object_location, s.object_key, s.attempts,
            coalesce((
              select `+aipolicy.Level("o", "t", "pr")+`
              from organizations o
              left join projects pr on pr.id = s.project_id and pr.organization_id = o.id
              left join teams t on t.id = pr.team_id
              where o.id = s.organization_id
            ), '')`,
		scanID,
	).Scan(&scan.ID, &scan.OrganizationID, &scan.ProjectID, &scan.RevisionID,
		&frames, &scan.ObjectLocation, &scan.ObjectKey, &scan.Attempts, &scan.AIDisabledBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return scan, false, nil
	}
	if err != nil {
		return scan, false, fmt.Errorf("claim video scan: %w", err)
	}
	if err := json.Unmarshal(frames, &scan.Frames); err != nil {
		return scan, false, fmt.Errorf("read video scan frames: %w", err)
	}
	return scan, true, nil
}

// LoadCandidates returns the visible strings of the capture's branch. The strings of the
// subtitle file that captions the recording are left out: the player draws those, so they
// are not part of the picture.
func (r pgVideoScanRepository) LoadCandidates(ctx context.Context, scan claimedVideoScan, limit int) ([]matchCandidate, error) {
	rows, err := r.pool.Query(ctx, `
        select k.id::text, k.source_text
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id=v.capture_id
        left join project_branches b on b.id=c.branch_id
        join project_translation_keys k on k.organization_id=$1 and k.project_id=$2
          and k.branch_name=coalesce(b.name, (
            select d.name from project_branches d where d.project_id=$2 and d.is_default
          ), 'main')
        left join repository_source_files f on f.id=k.repository_source_file_id
        where v.id=$3 and k.is_hidden=false
          and trim(k.source_text) <> ':::' and trim(k.source_text) not like ':::callout%'
          and (c.caption_source_file_id is null
            or k.repository_source_file_id is distinct from c.caption_source_file_id)
        order by f.source_path, k.key, k.id
        limit $4`,
		scan.OrganizationID, scan.ProjectID, scan.RevisionID, limit)
	if err != nil {
		return nil, fmt.Errorf("load video scan candidates: %w", err)
	}
	candidates, err := pgx.CollectRows(rows, pgx.RowToStructByPos[matchCandidate])
	if err != nil {
		return nil, fmt.Errorf("read video scan candidates: %w", err)
	}
	return candidates, nil
}

// CompleteScan replaces the revision's open suggestions with new ones. It never changes a
// range a person added, and leaves out a suggestion for a time when one of its strings
// already has a range or was dismissed.
func (r pgVideoScanRepository) CompleteScan(ctx context.Context, scan claimedVideoScan, checked int, suggestions []videoSuggestion) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin complete video scan: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Range changes in go-svc lock the revision first too.
	if _, err := tx.Exec(ctx, `
        select 1 from project_visual_context_asset_revisions where id=$1 for update`, scan.RevisionID); err != nil {
		return 0, fmt.Errorf("lock video revision: %w", err)
	}
	tag, err := tx.Exec(ctx, `
        update project_visual_context_video_scans
        set status='completed', checked_strings_count=$2, error_code=null, completed_at=now(), updated_at=now()
        where id=$1 and status='in_progress'`, scan.ID, checked)
	if err != nil {
		return 0, fmt.Errorf("complete video scan: %w", err)
	}
	if tag.RowsAffected() == 0 {
		// A newer scan replaced this one, or the capture was deleted.
		return 0, nil
	}
	if _, err := tx.Exec(ctx, `
        delete from project_visual_context_video_suggestions where revision_id=$1 and status='pending'`, scan.RevisionID); err != nil {
		return 0, fmt.Errorf("delete old suggestions: %w", err)
	}
	settled, err := loadSettledRanges(ctx, tx, scan.RevisionID)
	if err != nil {
		return 0, err
	}
	var groupIDs, keyIDs []string
	var starts, ends []int
	var confidences []float64
	suggested := 0
	for _, suggestion := range suggestions {
		if settled.covers(suggestion) {
			continue
		}
		suggested++
		groupID := uuid.NewString()
		for _, value := range suggestion.strings {
			groupIDs, keyIDs = append(groupIDs, groupID), append(keyIDs, value.keyID)
			starts, ends = append(starts, suggestion.startMs), append(ends, suggestion.endMs)
			confidences = append(confidences, value.confidence)
		}
	}
	if _, err := tx.Exec(ctx, `
        insert into project_visual_context_video_suggestions (
          organization_id, project_id, revision_id, group_id, translation_key_id, start_ms, end_ms, confidence
        )
        select $1, $2, $3, s.group_id, k.id, s.start_ms, s.end_ms, s.confidence
        from unnest($4::uuid[], $5::uuid[], $6::int[], $7::int[], $8::float8[])
          as s(group_id, key_id, start_ms, end_ms, confidence)
        join project_translation_keys k on k.id=s.key_id`,
		scan.OrganizationID, scan.ProjectID, scan.RevisionID, groupIDs, keyIDs, starts, ends, confidences); err != nil {
		return 0, fmt.Errorf("write suggestions: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit video scan: %w", err)
	}
	return suggested, nil
}

type timeRange struct{ startMs, endMs int }

// settledRanges holds, for each string, the times a person already decided on.
type settledRanges map[string][]timeRange

func (s settledRanges) covers(suggestion videoSuggestion) bool {
	for _, value := range suggestion.strings {
		for _, settled := range s[value.keyID] {
			if settled.startMs < suggestion.endMs && suggestion.startMs < settled.endMs {
				return true
			}
		}
	}
	return false
}

func loadSettledRanges(ctx context.Context, tx pgx.Tx, revisionID string) (settledRanges, error) {
	rows, err := tx.Query(ctx, `
        select translation_key_id::text, start_ms, end_ms
        from project_visual_context_occurrences where revision_id=$1 and kind='video_range'
        union all
        select translation_key_id::text, start_ms, end_ms
        from project_visual_context_video_suggestions where revision_id=$1 and status='dismissed'`, revisionID)
	if err != nil {
		return nil, fmt.Errorf("load settled ranges: %w", err)
	}
	settled := settledRanges{}
	var keyID string
	var value timeRange
	if _, err := pgx.ForEachRow(rows, []any{&keyID, &value.startMs, &value.endMs}, func() error {
		settled[keyID] = append(settled[keyID], value)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read settled ranges: %w", err)
	}
	return settled, nil
}

func (r pgVideoScanRepository) FailScan(ctx context.Context, scanID, code string) error {
	if _, err := r.pool.Exec(ctx, `
        update project_visual_context_video_scans
        set status='failed', error_code=$2, completed_at=now(), updated_at=now()
        where id=$1 and status in ('queued', 'in_progress')`, scanID, code); err != nil {
		return fmt.Errorf("fail video scan: %w", err)
	}
	return nil
}
