package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/mp4probe"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
)

// A video capture is a recorded walkthrough of a product. Strings appear in it two ways,
// which stay separate:
//   - A `video_range` occurrence says a string is on screen, burned into the recording,
//     between two times. A person adds it by hand or accepts a suggestion
//     (editor-cat-visual-context-video-suggestions.go).
//   - A caption file is an SRT or WebVTT source file whose cues play over the recording.
//     Its strings are the file's strings, so a cue's text is editable.

const (
	visualContextPosterObjectName = "poster.jpg"
	visualContextPosterMaxBytes   = 1024 * 1024
	// Far more than a day of cues. A larger file is unavailable rather than cut short.
	visualContextCaptionsMaxBytes = 10 << 20
	// The client's browser and the file's header can round the duration differently.
	visualContextVideoDurationToleranceMs = 1000

	visualContextCaptionsReady       = "ready"
	visualContextCaptionsUnavailable = "unavailable"

	// Problem codes for a video that cannot be used.
	visualContextVideoNotMP4      = "video_not_mp4"
	visualContextVideoDamaged     = "video_damaged"
	visualContextVideoNoTrack     = "video_no_track"
	visualContextVideoNoDuration  = "video_no_duration"
	visualContextVideoCodec       = "video_codec_unsupported"
	visualContextVideoWrongLength = "video_duration_mismatch"
)

// editorCatVisualContextFinalizeVideoBody is optional. Poster is a JPEG frame of the video;
// go-svc cannot decode video, so the client that has it open makes the frame.
type editorCatVisualContextFinalizeVideoBody struct {
	Poster []byte `json:"poster"`
}

type visualContextVideoRevision struct {
	id, location, key, sha string
	byteSize               int64
	durationMs             int
}

// finalizeVisualContextVideo checks the uploaded bytes against the registered size and
// SHA-256, checks they are an MP4 browsers play, stores the poster and marks the revision
// ready. A refused video is deleted and the reason is kept on the pending revision.
func (api *editorCatAPI) finalizeVisualContextVideo(r *http.Request, store objectstore.Store, revision visualContextVideoRevision) (any, int, error) {
	poster, err := readVisualContextPoster(r)
	if err != nil {
		return nil, 0, err
	}
	probe, err := readVisualContextVideo(r.Context(), store, revision.key, revision.byteSize)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, editorCatFailure(409, "visual_context_upload_missing", "The asset upload has not completed")
	}
	if err != nil {
		return nil, 0, err
	}
	if probe.size != revision.byteSize || probe.digest != revision.sha {
		api.deleteVisualContextObject(r, revision.location, revision.key)
		return nil, 0, editorCatFailure(422, "visual_context_asset_content_mismatch", "The uploaded asset does not match its registered size and SHA-256")
	}
	if problem := checkVisualContextVideo(probe, revision.durationMs); problem != nil {
		return api.refuseVisualContextVideo(r, revision, *problem)
	}

	var posterKey *string
	if poster != nil {
		key := visualcapture.SiblingKey(revision.key, visualContextPosterObjectName)
		if _, err := store.Put(r.Context(), objectstore.PutInput{
			Key: key, Body: bytes.NewReader(poster), Size: int64(len(poster)), ContentType: "image/jpeg",
		}); err != nil {
			return nil, 0, err
		}
		posterKey = &key
	}

	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	tag, err := tx.Exec(r.Context(), `
        update project_visual_context_asset_revisions
        set status = 'ready', thumbnail_object_key = $2, validation_problems = null, updated_at = now()
        where id = $1 and status = 'upload_pending'`, revision.id, posterKey)
	if err != nil {
		return nil, 0, err
	}
	// When no row changed, another finalize of the same revision won the race.
	if tag.RowsAffected() > 0 {
		if err := carryOverVisualContextRanges(r.Context(), tx, revision); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	return map[string]any{"revision": map[string]any{"id": revision.id, "status": "ready"}}, http.StatusOK, nil
}

// readVisualContextPoster reads the optional body. Clients that send nothing get a video
// without a poster.
func readVisualContextPoster(r *http.Request) ([]byte, error) {
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		if isRequestBodyTooLarge(err) {
			return nil, editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
		}
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, nil
	}
	var body editorCatVisualContextFinalizeVideoBody
	if err := json.Unmarshal(raw, &body); err != nil {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if len(body.Poster) == 0 {
		return nil, nil
	}
	if len(body.Poster) > visualContextPosterMaxBytes || validateVisualContextImage(body.Poster, "image/jpeg") != nil {
		return nil, editorCatFailure(400, "visual_context_poster_invalid", "The poster must be a JPEG of at most 1 MB")
	}
	return body.Poster, nil
}

type visualContextVideoProbe struct {
	digest string
	size   int64
	info   mp4probe.Info
	err    error
}

// readVisualContextVideo hashes and probes the object in one pass, so a large video is
// never held in memory. It reads at most limit+1 bytes: an oversized upload shows by its size.
func readVisualContextVideo(ctx context.Context, store objectstore.Store, key string, limit int64) (visualContextVideoProbe, error) {
	var result visualContextVideoProbe
	body, _, err := store.Get(ctx, key)
	if err != nil {
		return result, err
	}
	defer func() { _ = body.Close() }()
	hash := sha256.New()
	counter := &visualContextByteCounter{}
	reader := io.TeeReader(io.LimitReader(body, limit+1), io.MultiWriter(hash, counter))
	result.info, result.err = mp4probe.Probe(reader)
	if result.err != nil && visualContextVideoProblem(result.err) == nil {
		return result, result.err
	}
	if _, err := io.Copy(io.Discard, reader); err != nil {
		return result, err
	}
	result.digest, result.size = hex.EncodeToString(hash.Sum(nil)), counter.n
	return result, nil
}

type visualContextByteCounter struct{ n int64 }

func (c *visualContextByteCounter) Write(p []byte) (int, error) {
	c.n += int64(len(p))
	return len(p), nil
}

func checkVisualContextVideo(probe visualContextVideoProbe, durationMs int) *previewbundle.Problem {
	if probe.err != nil {
		return visualContextVideoProblem(probe.err)
	}
	if diff := probe.info.DurationMs - int64(durationMs); diff > visualContextVideoDurationToleranceMs || diff < -visualContextVideoDurationToleranceMs {
		return &previewbundle.Problem{
			Code:    visualContextVideoWrongLength,
			Message: fmt.Sprintf("the video is %d ms long but the revision was registered with %d ms", probe.info.DurationMs, durationMs),
		}
	}
	return nil
}

// visualContextVideoProblem describes a fault in the file. It returns nil for any other
// error, such as a failed read from storage.
func visualContextVideoProblem(err error) *previewbundle.Problem {
	var code string
	var codec *mp4probe.UnsupportedCodecError
	switch {
	case errors.Is(err, mp4probe.ErrNotMP4):
		code = visualContextVideoNotMP4
	case errors.Is(err, mp4probe.ErrMalformed):
		code = visualContextVideoDamaged
	case errors.Is(err, mp4probe.ErrNoVideo):
		code = visualContextVideoNoTrack
	case errors.Is(err, mp4probe.ErrNoDuration):
		code = visualContextVideoNoDuration
	case errors.As(err, &codec):
		code = visualContextVideoCodec
	default:
		return nil
	}
	return &previewbundle.Problem{Code: code, Message: err.Error()}
}

func (api *editorCatAPI) refuseVisualContextVideo(r *http.Request, revision visualContextVideoRevision, problem previewbundle.Problem) (any, int, error) {
	api.deleteVisualContextObject(r, revision.location, revision.key)
	problems := []previewbundle.Problem{problem}
	if err := api.visualCaptures().RecordProblems(r.Context(), revision.id, problems); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"error":   "visual_context_video_invalid",
		"message": "The video cannot be used. Fix the listed problem and upload it again.",
		"details": map[string]any{"problems": problems},
	}, http.StatusUnprocessableEntity, nil
}

// carryOverVisualContextRanges copies the previous recording's time ranges to a new one that
// was registered without any, as far as they fit in its length. A person set them by hand,
// and a new take of the same walkthrough needs small changes at most.
func carryOverVisualContextRanges(ctx context.Context, tx pgx.Tx, revision visualContextVideoRevision) error {
	_, err := tx.Exec(ctx, `
        insert into project_visual_context_occurrences (
            organization_id, project_id, revision_id, translation_key_id, position, kind, start_ms, end_ms
        )
        select o.organization_id, o.project_id, $1, o.translation_key_id, o.position, o.kind, o.start_ms, o.end_ms
        from project_visual_context_occurrences o
        where o.revision_id = (
                select p.id
                from project_visual_context_asset_revisions v
                join project_visual_context_asset_revisions p on p.capture_id = v.capture_id
                where v.id = $1 and p.id <> v.id and p.status = 'ready' and p.media_type = 'video'
                order by p.revision desc
                limit 1
            )
          and o.kind = 'video_range' and o.end_ms <= $2
          and not exists (select 1 from project_visual_context_occurrences n where n.revision_id = $1)`,
		revision.id, revision.durationMs)
	return err
}

type editorCatVisualContextVideoRange struct {
	ID               string  `json:"id"`
	TranslationKeyID string  `json:"translationKeyId"`
	Key              string  `json:"key"`
	SourcePath       *string `json:"sourcePath"`
	SourceText       string  `json:"sourceText"`
	StartMs          int     `json:"startMs"`
	EndMs            int     `json:"endMs"`
}

type editorCatVisualContextCue struct {
	Key string `json:"key"`
	// TranslationKeyID is null when the file has the cue but the project no longer (or not
	// yet) has its string.
	TranslationKeyID *string `json:"translationKeyId"`
	StartMs          int     `json:"startMs"`
	EndMs            int     `json:"endMs"`
	SourceText       string  `json:"sourceText"`
	// TargetText is the saved translation in the requested locale, null when there is none.
	TargetText *string `json:"targetText"`
}

type editorCatVisualContextCaptions struct {
	SourcePath string `json:"sourcePath"`
	// Status is unavailable when the file's contents cannot be read or have no timing.
	Status string                      `json:"status"`
	Cues   []editorCatVisualContextCue `json:"cues"`
}

type editorCatVisualContextVideo struct {
	RevisionID  string  `json:"revisionId"`
	CaptureID   string  `json:"captureId"`
	Revision    int     `json:"revision"`
	Title       *string `json:"title"`
	ScreenID    string  `json:"screenId"`
	BranchName  string  `json:"branchName"`
	ContentType string  `json:"contentType"`
	DurationMs  int     `json:"durationMs"`
	// VideoURL and PosterURL are short-lived signed URLs.
	VideoURL  string                             `json:"videoUrl"`
	PosterURL *string                            `json:"posterUrl"`
	Ranges    []editorCatVisualContextVideoRange `json:"ranges"`
	Captions  *editorCatVisualContextCaptions    `json:"captions"`
	// CaptionFiles lists the SRT and WebVTT source files on the capture's branch.
	CaptionFiles []string `json:"captionFiles"`
}

// loadVisualContextVideo returns a ready video revision to anyone who can read the project.
// Query: targetLocale, the language of the captions' target text.
func (api *editorCatAPI) loadVisualContextVideo(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	notFound := editorCatFailure(404, "visual_context_video_not_found", "Visual context video not found")
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, notFound
	}
	targetLocale := trimEditorCat(r.URL.Query().Get("targetLocale"))
	if len(targetLocale) > visualcapture.MaxLocaleLen {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	var video editorCatVisualContextVideo
	var location, key string
	var thumbnailKey, fallbackLocation, fallbackKey, captionFileID, captionPath *string
	err = api.Pool.QueryRow(r.Context(), `
        select v.id::text, v.capture_id::text, v.revision, c.title, c.screen_id,
               coalesce(b.name, `+visualContextDefaultBranchSQL+`), v.content_type, coalesce(v.duration_ms, 0),
               v.object_location, v.object_key, v.thumbnail_object_key, s.object_location, s.object_key,
               f.id::text, f.source_path
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id = v.capture_id
        left join project_branches b on b.id = c.branch_id
        left join project_visual_context_screenshots s on s.id = v.fallback_screenshot_id and s.status = 'ready'
        left join repository_source_files f on f.id = c.caption_source_file_id
        where v.id = $3 and v.organization_id = $1 and v.project_id = $2
          and v.media_type = 'video' and v.status = 'ready'`,
		actor.OrganizationID, project.ID, revisionID,
	).Scan(&video.RevisionID, &video.CaptureID, &video.Revision, &video.Title, &video.ScreenID,
		&video.BranchName, &video.ContentType, &video.DurationMs, &location, &key, &thumbnailKey,
		&fallbackLocation, &fallbackKey, &captionFileID, &captionPath)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	if video.VideoURL, err = api.signVisualContextDownload(r, location, key); err != nil {
		return nil, 0, err
	}
	posterLocation, posterKey := &location, thumbnailKey
	if fallbackLocation != nil && fallbackKey != nil {
		posterLocation, posterKey = fallbackLocation, fallbackKey
	}
	if posterKey != nil {
		url, signErr := api.signVisualContextDownload(r, *posterLocation, *posterKey)
		if signErr != nil {
			return nil, 0, signErr
		}
		video.PosterURL = &url
	}
	if video.Ranges, err = visualContextVideoRanges(r.Context(), api.Pool, video.RevisionID); err != nil {
		return nil, 0, err
	}
	if captionFileID != nil && captionPath != nil {
		captions, captionErr := api.visualContextCaptions(r.Context(), actor, project, *captionFileID, *captionPath, targetLocale)
		if captionErr != nil {
			return nil, 0, captionErr
		}
		video.Captions = &captions
	}
	rows, err := api.Pool.Query(r.Context(), `
        select source_path from repository_source_files
        where organization_id = $1 and project_id = $2 and branch_name = $3 and not is_hidden
          and source_path ~* '\.(srt|vtt)$'
        order by source_path limit 1000`, actor.OrganizationID, project.ID, video.BranchName)
	if err != nil {
		return nil, 0, err
	}
	video.CaptionFiles, err = pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, 0, err
	}
	if video.CaptionFiles == nil {
		video.CaptionFiles = []string{}
	}
	return map[string]any{"video": video, "canManage": actor.CanEdit()}, http.StatusOK, nil
}

type visualContextQuerier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func visualContextVideoRanges(ctx context.Context, db visualContextQuerier, revisionID string) ([]editorCatVisualContextVideoRange, error) {
	rows, err := db.Query(ctx, `
        select o.id::text, k.id::text, k.key, f.source_path, k.source_text, o.start_ms, o.end_ms
        from project_visual_context_occurrences o
        join project_translation_keys k on k.id = o.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where o.revision_id = $1 and o.kind = 'video_range'
        order by o.start_ms, o.end_ms, o.position`, revisionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ranges := []editorCatVisualContextVideoRange{}
	for rows.Next() {
		var value editorCatVisualContextVideoRange
		if err := rows.Scan(&value.ID, &value.TranslationKeyID, &value.Key, &value.SourcePath, &value.SourceText, &value.StartMs, &value.EndMs); err != nil {
			return nil, err
		}
		ranges = append(ranges, value)
	}
	return ranges, rows.Err()
}

// visualContextCaptions lines the caption file's cues up with its strings. The times come
// from the stored file. A string belongs to a cue by its key, never by its text, so two cues
// that say the same thing keep their own translations.
func (api *editorCatAPI) visualContextCaptions(ctx context.Context, actor editorCatActor, project editorCatProject, fileID, sourcePath, targetLocale string) (editorCatVisualContextCaptions, error) {
	captions := editorCatVisualContextCaptions{
		SourcePath: sourcePath, Status: visualContextCaptionsUnavailable, Cues: []editorCatVisualContextCue{},
	}
	kind, ok := translationfileparser.TimedSubtitleKind(sourcePath)
	if !ok {
		return captions, nil
	}
	record := storedFileRecord{OrganizationID: actor.OrganizationID}
	err := api.Pool.QueryRow(ctx, `
        select f.id, f.storage_provider, f.storage_key
        from repository_source_file_versions v
        join stored_files f on f.id = v.stored_file_id
        where v.organization_id = $1 and v.project_id = $2 and v.repository_source_file_id = $3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, fileID,
	).Scan(&record.ID, &record.StorageProvider, &record.StorageKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return captions, nil
	}
	if err != nil {
		return captions, err
	}
	content := api.readVisualContextCaptions(ctx, record)
	if content == nil {
		return captions, nil
	}
	cues, err := translationfileparser.ParseSubtitleCues(content, kind)
	if err != nil {
		return captions, nil
	}

	type cueString struct {
		id, sourceText string
		targetText     *string
	}
	byKey := map[string]cueString{}
	rows, err := api.Pool.Query(ctx, `
        select k.key, k.id::text, k.source_text, nullif(t.text, '')
        from project_translation_keys k
        left join project_translations t on t.translation_key_id = k.id and t.target_locale = $4
        where k.organization_id = $1 and k.project_id = $2 and k.repository_source_file_id = $3`,
		actor.OrganizationID, project.ID, fileID, targetLocale)
	if err != nil {
		return captions, err
	}
	defer rows.Close()
	for rows.Next() {
		var key string
		var value cueString
		if err := rows.Scan(&key, &value.id, &value.sourceText, &value.targetText); err != nil {
			return captions, err
		}
		byKey[key] = value
	}
	if err := rows.Err(); err != nil {
		return captions, err
	}
	for _, cue := range cues {
		entry := editorCatVisualContextCue{Key: cue.Key, StartMs: cue.StartMs, EndMs: cue.EndMs, SourceText: cue.Text}
		if value, ok := byKey[cue.Key]; ok {
			entry.TranslationKeyID, entry.SourceText, entry.TargetText = &value.id, value.sourceText, value.targetText
		}
		captions.Cues = append(captions.Cues, entry)
	}
	captions.Status = visualContextCaptionsReady
	return captions, nil
}

// readVisualContextCaptions reads a whole caption file. Nil when it cannot be read, is empty
// or is over the limit: a partial file would drop its later cues without saying so.
func (api *editorCatAPI) readVisualContextCaptions(ctx context.Context, record storedFileRecord) []byte {
	ctx, cancel := context.WithTimeout(ctx, editorCatStoredFileReadTimeout)
	defer cancel()
	body, _, err := api.storedFiles().Open(ctx, record)
	if err != nil {
		return nil
	}
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(io.LimitReader(body, visualContextCaptionsMaxBytes+1))
	if err != nil || len(content) == 0 || len(content) > visualContextCaptionsMaxBytes {
		return nil
	}
	return content
}

// lockVisualContextVideoRevision locks a ready video revision for a range change, and refuses
// the change on a protected branch.
func lockVisualContextVideoRevision(r *http.Request, tx pgx.Tx, actor editorCatActor, project editorCatProject) (id, captureID, branchName string, durationMs int, err error) {
	notFound := editorCatFailure(404, "visual_context_video_not_found", "Visual context video not found")
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return "", "", "", 0, notFound
	}
	err = tx.QueryRow(r.Context(), `
        select v.id::text, v.capture_id::text, coalesce(b.name, `+visualContextDefaultBranchSQL+`), coalesce(v.duration_ms, 0)
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id = v.capture_id
        left join project_branches b on b.id = c.branch_id
        where v.id = $3 and v.organization_id = $1 and v.project_id = $2
          and v.media_type = 'video' and v.status = 'ready'
        for update of v`, actor.OrganizationID, project.ID, revisionID,
	).Scan(&id, &captureID, &branchName, &durationMs)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", 0, notFound
	}
	if err != nil {
		return "", "", "", 0, err
	}
	return id, captureID, branchName, durationMs, rejectProtectedBranchName(r.Context(), tx, project.ID, branchName)
}

// changeVisualContextVideoRanges runs one range change on a locked revision and answers with
// the revision's ranges.
func (api *editorCatAPI) changeVisualContextVideoRanges(
	r *http.Request, actor editorCatActor, project editorCatProject,
	change func(tx pgx.Tx, revisionID, branchName string, durationMs int) error,
) (any, int, error) {
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	revisionID, captureID, branchName, durationMs, err := lockVisualContextVideoRevision(r, tx, actor, project)
	if err != nil {
		return nil, 0, err
	}
	if err := change(tx, revisionID, branchName, durationMs); err != nil {
		return nil, 0, err
	}
	if _, err := tx.Exec(r.Context(), `
        update project_visual_context_captures set updated_at = now() where id = $1`, captureID); err != nil {
		return nil, 0, err
	}
	ranges, err := visualContextVideoRanges(r.Context(), tx, revisionID)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	return map[string]any{"ranges": ranges}, http.StatusOK, nil
}

func requireVisualContextVideoEditor(actor editorCatActor, project editorCatProject) error {
	if err := requireNativeEditorCat(project); err != nil {
		return err
	}
	if !actor.CanEdit() {
		return editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	return nil
}

type editorCatVisualContextRangeBody struct {
	TranslationKeyID string `json:"translationKeyId"`
	StartMs          int    `json:"startMs"`
	EndMs            int    `json:"endMs"`
}

func visualContextRangeKeyNotFound() error {
	return editorCatFailure(404, "visual_context_key_not_found", "String not found on the capture's branch")
}

func visualContextRangeInvalid() error {
	return editorCatFailure(400, "visual_context_range_invalid", "A range needs 0 <= startMs < endMs <= durationMs")
}

func visualContextRangeLimit() error {
	return editorCatFailure(409, "visual_context_range_limit", "A video has at most 5000 ranges")
}

// addVisualContextVideoRange records that a string of the capture's branch is on screen
// between two times. Sending the same range again changes nothing.
func (api *editorCatAPI) addVisualContextVideoRange(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextRangeBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	keyID, err := parseEditorCatUUID(body.TranslationKeyID)
	if err != nil {
		return nil, 0, visualContextRangeKeyNotFound()
	}
	return api.changeVisualContextVideoRanges(r, actor, project, func(tx pgx.Tx, revisionID, branchName string, durationMs int) error {
		if body.StartMs < 0 || body.EndMs <= body.StartMs || body.EndMs > durationMs {
			return visualContextRangeInvalid()
		}
		var keyExists, rangeExists bool
		var count int
		if err := tx.QueryRow(r.Context(), `
            select exists (
                       select 1 from project_translation_keys
                       where id = $1 and organization_id = $2 and project_id = $3 and branch_name = $4
                   ),
                   exists (
                       select 1 from project_visual_context_occurrences
                       where revision_id = $5 and translation_key_id = $1 and start_ms = $6 and end_ms = $7
                   ),
                   (select count(*) from project_visual_context_occurrences where revision_id = $5)`,
			keyID, actor.OrganizationID, project.ID, branchName, revisionID, body.StartMs, body.EndMs,
		).Scan(&keyExists, &rangeExists, &count); err != nil {
			return err
		}
		switch {
		case !keyExists:
			return visualContextRangeKeyNotFound()
		case rangeExists:
			return nil
		case count >= visualcapture.MaxOccurrences:
			return visualContextRangeLimit()
		}
		_, err := tx.Exec(r.Context(), `
            insert into project_visual_context_occurrences (
                organization_id, project_id, revision_id, translation_key_id, position, kind, start_ms, end_ms
            )
            select $1, $2, $3, $4,
                   coalesce((select max(position) from project_visual_context_occurrences where revision_id = $3), -1) + 1,
                   'video_range', $5, $6`,
			actor.OrganizationID, project.ID, revisionID, keyID, body.StartMs, body.EndMs)
		return err
	})
}

// deleteVisualContextVideoRange removes one time range. A range that is already gone is not
// an error.
func (api *editorCatAPI) deleteVisualContextVideoRange(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return nil, 0, err
	}
	rangeID, err := parseEditorCatUUID(r.PathValue("rangeId"))
	if err != nil {
		return nil, 0, err
	}
	return api.changeVisualContextVideoRanges(r, actor, project, func(tx pgx.Tx, revisionID, _ string, _ int) error {
		_, err := tx.Exec(r.Context(), `
            delete from project_visual_context_occurrences where id = $1 and revision_id = $2`, rangeID, revisionID)
		return err
	})
}

type editorCatVisualContextCaptionsBody struct {
	// SourcePath is an SRT or WebVTT file on the capture's branch; null removes the captions.
	SourcePath *string `json:"sourcePath"`
}

// setVisualContextCaptions chooses the subtitle file that plays over a video capture. The
// choice belongs to the capture, so a new recording keeps it.
func (api *editorCatAPI) setVisualContextCaptions(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireVisualContextVideoEditor(actor, project); err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextCaptionsBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	notFound := editorCatFailure(404, "visual_context_capture_not_found", "Visual context capture not found")
	captureID, err := parseEditorCatUUID(r.PathValue("captureId"))
	if err != nil {
		return nil, 0, notFound
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchName string
	err = tx.QueryRow(r.Context(), `
        select coalesce(b.name, `+visualContextDefaultBranchSQL+`)
        from project_visual_context_captures c
        left join project_branches b on b.id = c.branch_id
        where c.id = $3 and c.organization_id = $1 and c.project_id = $2
          and exists (
              select 1 from project_visual_context_asset_revisions v
              where v.capture_id = c.id and v.media_type = 'video' and v.status = 'ready'
          )
        for update of c`, actor.OrganizationID, project.ID, captureID).Scan(&branchName)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	if err := rejectProtectedBranchName(r.Context(), tx, project.ID, branchName); err != nil {
		return nil, 0, err
	}
	var fileID, sourcePath *string
	if body.SourcePath != nil {
		if _, ok := translationfileparser.TimedSubtitleKind(*body.SourcePath); !ok {
			return nil, 0, editorCatFailure(400, "visual_context_captions_unsupported", "Captions must be an SRT or WebVTT file")
		}
		err := tx.QueryRow(r.Context(), `
            select id::text, source_path from repository_source_files
            where organization_id = $1 and project_id = $2 and branch_name = $3 and source_path = $4`,
			actor.OrganizationID, project.ID, branchName, *body.SourcePath).Scan(&fileID, &sourcePath)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, editorCatFailure(404, "visual_context_captions_not_found", "Subtitle file not found on the capture's branch")
		}
		if err != nil {
			return nil, 0, err
		}
	}
	if _, err := tx.Exec(r.Context(), `
        update project_visual_context_captures
        set caption_source_file_id = $2, updated_at = now() where id = $1`, captureID, fileID); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	return map[string]any{"captureId": captureID, "sourcePath": sourcePath}, http.StatusOK, nil
}
