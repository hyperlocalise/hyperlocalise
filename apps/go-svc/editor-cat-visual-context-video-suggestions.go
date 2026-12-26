package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
)

// A scan finds the project's strings in a recording. The client picks the frames, because
// go-svc cannot decode video, and uploads them as one object. The screenshot matching Lambda
// reads their text and writes suggestions: a string and the time it is on screen. A person
// accepts, corrects or dismisses each one. Only an accepted suggestion becomes a range.

const (
	visualContextScanMaxFrames     = 60
	visualContextScanMaxFrameBytes = 1024 * 1024
	// The Lambda works for at most two minutes. A scan that takes much longer was lost, and
	// a person can start another.
	visualContextScanStalledAfter = 5 * time.Minute
	visualContextAcceptMax        = 500

	visualContextScanFailed   = "failed"
	visualContextScanTimedOut = "timed_out"
)

// visualContextScanFrame says when one frame of the recording is on screen. The Lambda reads
// the stored list (videoFrame in apps/visual-context-match-lambda/video.go).
type visualContextScanFrame struct {
	StartMs  int `json:"startMs"`
	EndMs    int `json:"endMs"`
	ByteSize int `json:"byteSize"`
}

type editorCatVisualContextScanBody struct {
	Frames []visualContextScanFrame `json:"frames"`
}

type editorCatVisualContextVideoScan struct {
	ID string `json:"id"`
	// Status is upload_pending, queued, in_progress, completed or failed.
	Status string `json:"status"`
	// Error says why the scan failed.
	Error               *string    `json:"error"`
	CheckedStringsCount *int       `json:"checkedStringsCount"`
	CreatedAt           time.Time  `json:"createdAt"`
	CompletedAt         *time.Time `json:"completedAt"`
}

type editorCatVisualContextSuggestedString struct {
	TranslationKeyID string  `json:"translationKeyId"`
	Key              string  `json:"key"`
	SourcePath       *string `json:"sourcePath"`
	SourceText       string  `json:"sourceText"`
	// Confidence is how much of the string's text was read on screen, from 0 to 1.
	Confidence float64 `json:"confidence"`
}

type editorCatVisualContextVideoSuggestion struct {
	ID      string `json:"id"`
	StartMs int    `json:"startMs"`
	EndMs   int    `json:"endMs"`
	// Candidates are the strings the text on screen can belong to, the best first. More
	// than one needs a person to choose.
	Candidates []editorCatVisualContextSuggestedString `json:"candidates"`
}

func validateVisualContextScanFrames(frames []visualContextScanFrame, durationMs int) error {
	if len(frames) == 0 || len(frames) > visualContextScanMaxFrames {
		return editorCatFailure(400, "visual_context_frames_invalid", fmt.Sprintf("Send between 1 and %d frames", visualContextScanMaxFrames))
	}
	end := 0
	for _, frame := range frames {
		if frame.StartMs < end || frame.EndMs <= frame.StartMs || frame.EndMs > durationMs {
			return editorCatFailure(400, "visual_context_frames_invalid", "Frames must be in time order, must not overlap and must fit in the recording")
		}
		if frame.ByteSize <= 0 || frame.ByteSize > visualContextScanMaxFrameBytes {
			return editorCatFailure(400, "visual_context_frames_invalid", "Each frame must be a JPEG of at most 1 MB")
		}
		end = frame.EndMs
	}
	return nil
}

func visualContextScanSize(frames []visualContextScanFrame) int64 {
	var total int64
	for _, frame := range frames {
		total += int64(frame.ByteSize)
	}
	return total
}

func (api *editorCatAPI) requireVisualContextScans(r *http.Request, actor editorCatActor, project editorCatProject) error {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return err
	}
	if api.matchPublisher == nil {
		return visualContextMatchingUnavailable()
	}
	if api.objects == nil || api.objects.ObjectStorage() == nil {
		return editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	return api.ensureScreenshotTextDetection(r.Context(), actor, project)
}

// createVisualContextVideoScan registers the frames of a new scan and returns where to
// upload them: one object with the JPEGs one after the other. It replaces the revision's
// last scan. Open suggestions stay until the new scan has finished.
func (api *editorCatAPI) createVisualContextVideoScan(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := api.requireVisualContextScans(r, actor, project); err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextScanBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	objects := api.objects.ObjectStorage()
	location := objects.DefaultLocationID()
	signer, err := objects.Presigner(location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_signing_unavailable", "Visual context object storage signing is unavailable")
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	revisionID, captureID, _, durationMs, err := lockVisualContextVideoRevision(r, tx, actor, project)
	if err != nil {
		return nil, 0, err
	}
	if err := validateVisualContextScanFrames(body.Frames, durationMs); err != nil {
		return nil, 0, err
	}
	frames, err := json.Marshal(body.Frames)
	if err != nil {
		return nil, 0, err
	}
	var oldLocation, oldKey string
	var active bool
	err = tx.QueryRow(r.Context(), `
        select object_location, object_key,
               status in ('queued', 'in_progress') and updated_at > now() - make_interval(secs => $2)
        from project_visual_context_video_scans where revision_id = $1`,
		revisionID, visualContextScanStalledAfter.Seconds()).Scan(&oldLocation, &oldKey, &active)
	replaced := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, err
	}
	if active {
		return nil, 0, editorCatFailure(409, "visual_context_scan_in_progress", "This recording is already being searched for strings")
	}
	if replaced {
		if _, err := tx.Exec(r.Context(), `
            delete from project_visual_context_video_scans where revision_id = $1`, revisionID); err != nil {
			return nil, 0, err
		}
	}
	scan := editorCatVisualContextVideoScan{ID: uuid.NewString(), Status: "upload_pending"}
	key := fmt.Sprintf("visual-context/%s/%s/captures/%s/%s/frames-%s.bin", actor.OrganizationID, project.ID, captureID, revisionID, scan.ID)
	if err := tx.QueryRow(r.Context(), `
        insert into project_visual_context_video_scans (
            id, organization_id, project_id, revision_id, frames, object_location, object_key, created_by_user_id
        ) values ($1, $2, $3, $4, $5, $6, $7, $8)
        returning created_at`,
		scan.ID, actor.OrganizationID, project.ID, revisionID, frames, location, key, actor.UserID,
	).Scan(&scan.CreatedAt); err != nil {
		return nil, 0, err
	}
	signed, err := signer.PresignUpload(r.Context(), objectstore.Upload{
		Key: key, ContentType: "application/octet-stream", ContentLength: visualContextScanSize(body.Frames), IfAbsent: true,
	}, visualContextUploadTTL)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	if replaced {
		api.deleteVisualContextObject(r, oldLocation, oldKey)
	}
	return map[string]any{
		"scan": scan,
		"upload": map[string]any{
			"url": signed.URL, "method": signed.Method, "headers": signed.Headers, "expiresAt": signed.ExpiresAt,
		},
	}, http.StatusCreated, nil
}

// startVisualContextVideoScan queues a scan whose frames are uploaded. Starting it again
// changes nothing.
func (api *editorCatAPI) startVisualContextVideoScan(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := api.requireVisualContextScans(r, actor, project); err != nil {
		return nil, 0, err
	}
	notFound := editorCatFailure(404, "visual_context_scan_not_found", "This search was replaced by a newer one")
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, notFound
	}
	scanID, err := parseEditorCatUUID(r.PathValue("scanId"))
	if err != nil {
		return nil, 0, notFound
	}
	var location, key string
	var rawFrames []byte
	err = api.Pool.QueryRow(r.Context(), `
        select object_location, object_key, frames
        from project_visual_context_video_scans
        where id = $1 and revision_id = $2 and organization_id = $3 and project_id = $4`,
		scanID, revisionID, actor.OrganizationID, project.ID).Scan(&location, &key, &rawFrames)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	var frames []visualContextScanFrame
	if err := json.Unmarshal(rawFrames, &frames); err != nil {
		return nil, 0, err
	}
	store, err := api.objects.Resolve(location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	info, err := store.Stat(r.Context(), key)
	if err != nil && !errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, err
	}
	if err != nil || info.Size != visualContextScanSize(frames) {
		return nil, 0, editorCatFailure(409, "visual_context_upload_missing", "The frames upload has not completed")
	}
	tag, err := api.Pool.Exec(r.Context(), `
        update project_visual_context_video_scans set status = 'queued', updated_at = now()
        where id = $1 and status = 'upload_pending'`, scanID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() > 0 {
		api.enqueueVisualContextVideoScan(r.Context(), scanID)
	}
	scan, err := loadVisualContextVideoScan(r.Context(), api.Pool, revisionID)
	if err != nil {
		return nil, 0, err
	}
	if scan == nil || scan.ID != scanID {
		return nil, 0, notFound
	}
	return map[string]any{"scan": scan}, http.StatusAccepted, nil
}

// enqueueVisualContextVideoScan marks the scan failed when its message cannot be sent, so
// the person can try again at once.
func (api *editorCatAPI) enqueueVisualContextVideoScan(ctx context.Context, scanID string) {
	err := api.matchPublisher.Publish(ctx, visualContextMatchMessage{
		SchemaVersion: visualContextVideoScanMessageVersion, Kind: visualContextVideoScanMessageKind, ProcessID: scanID,
	})
	if err == nil {
		return
	}
	slog.ErrorContext(ctx, "visual_context_video_scan_enqueue_failed", "scan_id", scanID, "error", err)
	if _, err := api.Pool.Exec(ctx, `
        update project_visual_context_video_scans
        set status = 'failed', error_code = 'enqueue_failed', completed_at = now(), updated_at = now()
        where id = $1 and status = 'queued'`, scanID); err != nil {
		slog.ErrorContext(ctx, "visual_context_video_scan_enqueue_failure_record_failed", "scan_id", scanID, "error", err)
	}
}

// loadVisualContextVideoScan returns the revision's last scan, or nil. A scan that stopped
// moving reads as failed; if it does finish later, it reads as completed again.
func loadVisualContextVideoScan(ctx context.Context, db dictionaryDB, revisionID string) (*editorCatVisualContextVideoScan, error) {
	var scan editorCatVisualContextVideoScan
	var stalled bool
	err := db.QueryRow(ctx, `
        select id::text, status, error_code, checked_strings_count, created_at, completed_at,
               status in ('queued', 'in_progress') and updated_at <= now() - make_interval(secs => $2)
        from project_visual_context_video_scans where revision_id = $1`,
		revisionID, visualContextScanStalledAfter.Seconds(),
	).Scan(&scan.ID, &scan.Status, &scan.Error, &scan.CheckedStringsCount, &scan.CreatedAt, &scan.CompletedAt, &stalled)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if stalled {
		code := visualContextScanTimedOut
		scan.Status, scan.Error = visualContextScanFailed, &code
	}
	return &scan, nil
}

func visualContextVideoSuggestions(ctx context.Context, db visualContextQuerier, revisionID string) ([]editorCatVisualContextVideoSuggestion, error) {
	rows, err := db.Query(ctx, `
        select s.group_id::text, s.start_ms, s.end_ms, k.id::text, k.key, f.source_path, k.source_text, s.confidence
        from project_visual_context_video_suggestions s
        join project_translation_keys k on k.id = s.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where s.revision_id = $1 and s.status = 'pending'
        order by s.start_ms, s.end_ms, s.group_id, s.confidence desc, f.source_path, k.key, k.id`, revisionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	suggestions := []editorCatVisualContextVideoSuggestion{}
	for rows.Next() {
		var next editorCatVisualContextVideoSuggestion
		var candidate editorCatVisualContextSuggestedString
		if err := rows.Scan(&next.ID, &next.StartMs, &next.EndMs, &candidate.TranslationKeyID, &candidate.Key,
			&candidate.SourcePath, &candidate.SourceText, &candidate.Confidence); err != nil {
			return nil, err
		}
		if len(suggestions) == 0 || suggestions[len(suggestions)-1].ID != next.ID {
			suggestions = append(suggestions, next)
		}
		last := &suggestions[len(suggestions)-1]
		last.Candidates = append(last.Candidates, candidate)
	}
	return suggestions, rows.Err()
}

// listVisualContextVideoSuggestions returns the revision's last scan and the suggestions a
// person has not decided on. Clients poll it while the scan runs.
func (api *editorCatAPI) listVisualContextVideoSuggestions(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	notFound := editorCatFailure(404, "visual_context_video_not_found", "Visual context video not found")
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, notFound
	}
	var exists bool
	if err := api.Pool.QueryRow(r.Context(), `
        select exists (
            select 1 from project_visual_context_asset_revisions
            where id = $1 and organization_id = $2 and project_id = $3 and media_type = 'video' and status = 'ready'
        )`, revisionID, actor.OrganizationID, project.ID).Scan(&exists); err != nil {
		return nil, 0, err
	}
	if !exists {
		return nil, 0, notFound
	}
	// The scan is read first: suggestions are saved together with its completed status, so a
	// completed scan never comes with the old list.
	scan, err := loadVisualContextVideoScan(r.Context(), api.Pool, revisionID)
	if err != nil {
		return nil, 0, err
	}
	suggestions, err := visualContextVideoSuggestions(r.Context(), api.Pool, revisionID)
	if err != nil {
		return nil, 0, err
	}
	available := api.matchPublisher != nil
	if available {
		disabledBy, err := aipolicy.Read(r.Context(), api.Pool, actor.OrganizationID, project.ID)
		if err != nil {
			return nil, 0, err
		}
		available = disabledBy == aipolicy.On
	}
	return map[string]any{"scan": scan, "suggestions": suggestions, "available": available}, http.StatusOK, nil
}

type editorCatVisualContextAcceptedSuggestion struct {
	ID string `json:"id"`
	// TranslationKeyID is the string on screen: a candidate, or any other string of the
	// capture's branch when the reviewer corrects the suggestion.
	TranslationKeyID string `json:"translationKeyId"`
	StartMs          int    `json:"startMs"`
	EndMs            int    `json:"endMs"`
}

type editorCatVisualContextAcceptBody struct {
	Suggestions []editorCatVisualContextAcceptedSuggestion `json:"suggestions"`
}

// acceptVisualContextVideoSuggestions turns suggestions into ranges, with the string and
// times the reviewer sends. All of them are saved or none.
func (api *editorCatAPI) acceptVisualContextVideoSuggestions(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextAcceptBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if len(body.Suggestions) == 0 || len(body.Suggestions) > visualContextAcceptMax {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Accept between 1 and 500 suggestions at a time")
	}
	var groupIDs, keyIDs []string
	var starts, ends []int
	for _, accepted := range body.Suggestions {
		groupID, err := parseEditorCatUUID(accepted.ID)
		if err != nil || slices.Contains(groupIDs, groupID) {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Each suggestion needs its own ID")
		}
		keyID, err := parseEditorCatUUID(accepted.TranslationKeyID)
		if err != nil {
			return nil, 0, visualContextRangeKeyNotFound()
		}
		groupIDs, keyIDs = append(groupIDs, groupID), append(keyIDs, keyID)
		starts, ends = append(starts, accepted.StartMs), append(ends, accepted.EndMs)
	}
	return api.changeVisualContextSuggestions(r, actor, project, func(tx pgx.Tx, revisionID, branchName string, durationMs int) error {
		for i := range starts {
			if starts[i] < 0 || ends[i] <= starts[i] || ends[i] > durationMs {
				return visualContextRangeInvalid()
			}
		}
		rows, err := tx.Query(r.Context(), `
            delete from project_visual_context_video_suggestions
            where revision_id = $1 and status = 'pending' and group_id = any($2::uuid[])
            returning group_id::text`, revisionID, groupIDs)
		if err != nil {
			return err
		}
		removed, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		slices.Sort(removed)
		if len(slices.Compact(removed)) != len(groupIDs) {
			return visualContextSuggestionsChanged()
		}
		var missingKey bool
		var count int
		if err := tx.QueryRow(r.Context(), `
            select exists (
                       select 1 from unnest($1::uuid[]) as a(key_id)
                       where not exists (
                           select 1 from project_translation_keys k
                           where k.id = a.key_id and k.organization_id = $2 and k.project_id = $3 and k.branch_name = $4
                       )
                   ),
                   (select count(*) from project_visual_context_occurrences where revision_id = $5)`,
			keyIDs, actor.OrganizationID, project.ID, branchName, revisionID).Scan(&missingKey, &count); err != nil {
			return err
		}
		if missingKey {
			return visualContextRangeKeyNotFound()
		}
		if count+len(keyIDs) > visualcapture.MaxOccurrences {
			return visualContextRangeLimit()
		}
		// A range that is already there stays as it is.
		_, err = tx.Exec(r.Context(), `
            insert into project_visual_context_occurrences (
                organization_id, project_id, revision_id, translation_key_id, position, kind, start_ms, end_ms
            )
            select $1, $2, $3, a.key_id,
                   coalesce((select max(position) from project_visual_context_occurrences where revision_id = $3), -1)
                       + row_number() over (order by a.start_ms, a.end_ms, a.key_id),
                   'video_range', a.start_ms, a.end_ms
            from (
                select distinct key_id, start_ms, end_ms
                from unnest($4::uuid[], $5::int[], $6::int[]) as u(key_id, start_ms, end_ms)
            ) a
            where not exists (
                select 1 from project_visual_context_occurrences o
                where o.revision_id = $3 and o.translation_key_id = a.key_id
                  and o.start_ms = a.start_ms and o.end_ms = a.end_ms
            )`,
			actor.OrganizationID, project.ID, revisionID, keyIDs, starts, ends)
		return err
	})
}

// dismissVisualContextVideoSuggestion hides a suggestion for good: a later scan of this
// recording does not make it again.
func (api *editorCatAPI) dismissVisualContextVideoSuggestion(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return nil, 0, err
	}
	groupID, err := parseEditorCatUUID(r.PathValue("suggestionId"))
	if err != nil {
		return nil, 0, err
	}
	return api.changeVisualContextSuggestions(r, actor, project, func(tx pgx.Tx, revisionID, _ string, _ int) error {
		tag, err := tx.Exec(r.Context(), `
            update project_visual_context_video_suggestions
            set status = 'dismissed', updated_at = now()
            where revision_id = $1 and group_id = $2`, revisionID, groupID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return visualContextSuggestionsChanged()
		}
		return nil
	})
}

func visualContextSuggestionsChanged() error {
	return editorCatFailure(409, "visual_context_suggestions_changed", "Someone already decided on this suggestion, or a newer search replaced it. Open the video again.")
}

// changeVisualContextSuggestions runs a change on the locked revision and answers with its
// ranges and open suggestions.
func (api *editorCatAPI) changeVisualContextSuggestions(
	r *http.Request, actor editorCatActor, project editorCatProject,
	change func(tx pgx.Tx, revisionID, branchName string, durationMs int) error,
) (any, int, error) {
	var suggestions []editorCatVisualContextVideoSuggestion
	body, status, err := api.changeVisualContextVideoRanges(r, actor, project, func(tx pgx.Tx, revisionID, branchName string, durationMs int) error {
		if err := change(tx, revisionID, branchName, durationMs); err != nil {
			return err
		}
		var err error
		suggestions, err = visualContextVideoSuggestions(r.Context(), tx, revisionID)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	reply := body.(map[string]any)
	reply["suggestions"] = suggestions
	return reply, status, nil
}
