package main

import (
	"bytes"
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

// frameDetector reads a frame's bytes as its text, one line of the picture per character
// sequence between newlines.
type frameDetector struct{ err error }

func (d frameDetector) DetectLines(_ context.Context, image []byte) ([]ocrLine, error) {
	if string(image) == "broken" {
		return nil, errUnsupportedImage
	}
	if d.err != nil {
		return nil, d.err
	}
	var lines []ocrLine
	for i, text := range bytes.Split(image, []byte("\n")) {
		// Far apart, so the lines are not one wrapped string.
		lines = append(lines, ocrLine{Text: string(text), Confidence: 99, Box: ocrBox{Left: 0.1, Top: 0.2 * float64(i), Width: 0.5, Height: 0.03}})
	}
	return lines, nil
}

// evenFrames shows each text for one second.
func evenFrames(texts ...string) ([]videoFrame, [][]byte) {
	var frames []videoFrame
	var images [][]byte
	for i, text := range texts {
		frames = append(frames, videoFrame{StartMs: i * 1000, EndMs: (i + 1) * 1000, ByteSize: len(text)})
		images = append(images, []byte(text))
	}
	return frames, images
}

func suggestFor(t *testing.T, candidates []matchCandidate, frames []videoFrame, images [][]byte) []videoSuggestion {
	t.Helper()
	groups := groupCandidates(candidates)
	found, err := (&videoScanWorker{detector: frameDetector{}}).matchFrames(t.Context(), images, groups)
	require.NoError(t, err)
	return suggestVideoRanges(frames, found, groups)
}

func TestSuggestVideoRangesJoinsFrames(t *testing.T) {
	frames, images := evenFrames("Your profile", "Your profile\nSave", "Save", "Other", "Settings", "Settings", "Your profile")
	got := suggestFor(t, []matchCandidate{
		{KeyID: "profile", SourceText: "Your profile"},
		{KeyID: "save-a", SourceText: "Save"},
		{KeyID: "save-b", SourceText: "Save"},
		{KeyID: "unseen", SourceText: "Delete account"},
	}, frames, images)
	require.Equal(t, []videoSuggestion{
		{startMs: 0, endMs: 2000, strings: []suggestedString{{"profile", 1}}},
		{startMs: 1000, endMs: 3000, strings: []suggestedString{{"save-a", 1}, {"save-b", 1}}},
		{startMs: 6000, endMs: 7000, strings: []suggestedString{{"profile", 1}}},
	}, got)
}

func TestSuggestVideoRangesBridgesOnlyShortMisses(t *testing.T) {
	candidates := []matchCandidate{{KeyID: "a", SourceText: "Your profile"}}
	frames, images := evenFrames("Your profile", "covered", "Your profile", "x", "x", "Your profile")
	got := suggestFor(t, candidates, frames, images)
	require.Len(t, got, 2)
	require.Equal(t, 3000, got[0].endMs)
	require.Equal(t, 5000, got[1].startMs)

	// The client left out what was between two frames: both show the string, so it stayed.
	got = suggestFor(t, candidates, []videoFrame{{StartMs: 0, EndMs: 1000}, {StartMs: 8000, EndMs: 9000}},
		[][]byte{[]byte("Your profile"), []byte("Your profile")})
	require.Len(t, got, 1)
	require.Equal(t, 9000, got[0].endMs)
}

func TestSuggestVideoRangesListsCloseRivals(t *testing.T) {
	candidates := []matchCandidate{
		{KeyID: "one", SourceText: "Delete this project now"},
		{KeyID: "two", SourceText: "Delete this product now"},
		{KeyID: "far", SourceText: "Create this project now"},
	}
	// A misread letter makes both strings likely.
	frames, images := evenFrames("Delete this projuct now")
	got := suggestFor(t, candidates, frames, images)
	require.Len(t, got, 1)
	require.Len(t, got[0].strings, 2)
	require.Less(t, got[0].strings[0].confidence, 1.0)

	frames, images = evenFrames("Delete this project now")
	got = suggestFor(t, candidates, frames, images)
	require.Equal(t, []suggestedString{{"one", 1}}, got[0].strings, "an exact match has no rivals")
}

func TestSuggestVideoRangesLimitsCandidates(t *testing.T) {
	var candidates []matchCandidate
	for range maxSuggestionStrings + 5 {
		candidates = append(candidates, matchCandidate{KeyID: uuid.NewString(), SourceText: "Save"})
	}
	frames, images := evenFrames("Save")
	require.Len(t, suggestFor(t, candidates, frames, images)[0].strings, maxSuggestionStrings)
}

type fakeVideoRepo struct {
	scan        claimedVideoScan
	missing     bool
	candidates  []matchCandidate
	completeErr error
	suggestions []videoSuggestion
	completed   bool
	failCode    string
}

func (r *fakeVideoRepo) ClaimScan(context.Context, string) (claimedVideoScan, bool, error) {
	return r.scan, !r.missing, nil
}

func (r *fakeVideoRepo) LoadCandidates(context.Context, claimedVideoScan, int) ([]matchCandidate, error) {
	return r.candidates, nil
}

func (r *fakeVideoRepo) CompleteScan(_ context.Context, _ claimedVideoScan, _ int, suggestions []videoSuggestion) (int, error) {
	r.completed, r.suggestions = r.completeErr == nil, suggestions
	return len(suggestions), r.completeErr
}

func (r *fakeVideoRepo) FailScan(_ context.Context, _, code string) error {
	r.failCode = code
	return nil
}

func TestVideoScanWorkerProcess(t *testing.T) {
	store := memory.New()
	objects, err := objectstore.NewRegistry("local", map[string]objectstore.Store{"local": store})
	require.NoError(t, err)
	put := func(key, content string) {
		_, err := store.Put(t.Context(), objectstore.PutInput{Key: key, Body: bytes.NewReader([]byte(content)), Size: int64(len(content)), ContentType: "application/octet-stream"})
		require.NoError(t, err)
	}
	put("frames", "SettingsProfile")
	put("part-broken", "brokenProfile")
	put("all-broken", "brokenbroken")
	scan := func(key string, sizes ...int) claimedVideoScan {
		value := claimedVideoScan{ID: "scan", ObjectLocation: "local", ObjectKey: key, Attempts: 1}
		for i, size := range sizes {
			value.Frames = append(value.Frames, videoFrame{StartMs: i * 1000, EndMs: (i + 1) * 1000, ByteSize: size})
		}
		return value
	}
	off := scan("frames", 8, 7)
	off.AIDisabledBy = aipolicy.DisabledBy("organization")
	last := scan("frames", 8, 7)
	last.Attempts = maxMatchAttempts
	exhausted := scan("frames", 8, 7)
	exhausted.Attempts = maxMatchAttempts + 1
	for _, tc := range []struct {
		name        string
		scan        claimedVideoScan
		detectErr   error
		failCode    string
		retry       bool
		suggestions int
	}{
		{name: "matches each frame", scan: scan("frames", 8, 7), suggestions: 2},
		{name: "skips a frame it cannot read", scan: scan("part-broken", 6, 7), suggestions: 1},
		{name: "no frame can be read", scan: scan("all-broken", 6, 6), failCode: errorCodeFramesUnreadable},
		{name: "upload is gone", scan: scan("gone", 8, 7), failCode: errorCodeFramesUnreadable},
		{name: "sizes do not add up", scan: scan("frames", 8, 8), failCode: errorCodeFramesUnreadable},
		{name: "AI is off", scan: off, failCode: aipolicy.CodeDisabled},
		{name: "text detection is down", scan: scan("frames", 8, 7), detectErr: errors.New("throttled"), retry: true},
		{name: "still down on the last attempt", scan: last, detectErr: errors.New("throttled"), failCode: errorCodeProcessingFailed},
		{name: "too many attempts", scan: exhausted, failCode: errorCodeProcessingFailed},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &fakeVideoRepo{scan: tc.scan, candidates: []matchCandidate{{"a", "Settings"}, {"b", "Profile"}}}
			result := (&videoScanWorker{repo: repo, objects: objects, detector: frameDetector{err: tc.detectErr}}).Process(t.Context(), "scan")
			require.Equal(t, tc.retry, result.Retry)
			require.Equal(t, tc.failCode, repo.failCode)
			require.Len(t, repo.suggestions, tc.suggestions)
			require.Equal(t, tc.failCode == "" && !tc.retry, repo.completed)
		})
	}
}

type videoFixture struct {
	matchFixture
	video                 pgVideoScanRepository
	captureID, revisionID string
}

func newVideoFixture(t *testing.T) videoFixture {
	t.Helper()
	f := videoFixture{matchFixture: newMatchFixture(t), captureID: uuid.NewString(), revisionID: uuid.NewString()}
	f.video = pgVideoScanRepository{pool: f.pool}
	f.exec(t, `insert into project_visual_context_captures (id, organization_id, project_id, source, source_instance, screen_id, locale, viewport_width, viewport_height)
		values ($1, $2, $3, 'upload', 'manual', 'walkthrough', 'en', 1280, 720)`, f.captureID, f.organizationID, f.projectID)
	f.exec(t, `insert into project_visual_context_asset_revisions (id, organization_id, project_id, capture_id, revision, media_type, content_type, content_sha256, byte_size, object_location, object_key, status, duration_ms)
		values ($1, $2, $3, $4, 1, 'video', 'video/mp4', repeat('a', 64), 1, 'local', $5, 'ready', 60000)`,
		f.revisionID, f.organizationID, f.projectID, f.captureID, "videos/"+f.revisionID)
	return f
}

func (f videoFixture) scan(t *testing.T) claimedVideoScan {
	t.Helper()
	f.exec(t, `delete from project_visual_context_video_scans where revision_id = $1`, f.revisionID)
	id := uuid.NewString()
	f.exec(t, `insert into project_visual_context_video_scans (id, organization_id, project_id, revision_id, status, frames, object_location, object_key)
		values ($1, $2, $3, $4, 'queued', '[{"startMs":0,"endMs":1000,"byteSize":5}]', 'local', $5)`,
		id, f.organizationID, f.projectID, f.revisionID, "frames/"+id)
	scan, ok, err := f.video.ClaimScan(t.Context(), id)
	require.NoError(t, err)
	require.True(t, ok)
	return scan
}

// open lists the pending suggestions as "key start-end".
func (f videoFixture) open(t *testing.T) []string {
	t.Helper()
	var out []string
	require.NoError(t, f.pool.QueryRow(t.Context(), `
		select coalesce(array_agg(k.key || ' ' || s.start_ms || '-' || s.end_ms order by s.start_ms, k.key), '{}')
		from project_visual_context_video_suggestions s join project_translation_keys k on k.id = s.translation_key_id
		where s.revision_id = $1 and s.status = 'pending'`, f.revisionID).Scan(&out))
	return out
}

func TestPgVideoScanRepositoryClaimAndCandidates(t *testing.T) {
	f := newVideoFixture(t)
	onScreen := f.key(t, "b", "Save", false)
	f.key(t, "hidden", "Hidden", true)
	branch := f.key(t, "branch", "Branch", false)
	f.exec(t, `update project_translation_keys set branch_name = 'feature' where id = $1`, branch)
	caption := f.key(t, "caption", "Welcome to the tour", false)
	fileID := uuid.NewString()
	f.exec(t, `insert into repository_source_files (id, organization_id, project_id, source_path) values ($1, $2, $3, 'tour.srt')`,
		fileID, f.organizationID, f.projectID)
	f.exec(t, `update project_translation_keys set repository_source_file_id = $2 where id = $1`, caption, fileID)

	scan := f.scan(t)
	require.Equal(t, 1, scan.Attempts)
	require.Equal(t, []videoFrame{{StartMs: 0, EndMs: 1000, ByteSize: 5}}, scan.Frames)
	require.Equal(t, aipolicy.On, scan.AIDisabledBy)

	candidates, err := f.video.LoadCandidates(t.Context(), scan, 10)
	require.NoError(t, err)
	require.ElementsMatch(t, []string{onScreen, caption}, candidateIDs(candidates))
	f.exec(t, `update project_visual_context_captures set caption_source_file_id = $2 where id = $1`, f.captureID, fileID)
	candidates, err = f.video.LoadCandidates(t.Context(), scan, 10)
	require.NoError(t, err)
	require.Equal(t, []string{onScreen}, candidateIDs(candidates), "the captions are not part of the picture")

	require.NoError(t, f.video.FailScan(t.Context(), scan.ID, errorCodeFramesUnreadable))
	_, ok, err := f.video.ClaimScan(t.Context(), scan.ID)
	require.NoError(t, err)
	require.False(t, ok, "a finished scan is not claimed again")
}

func TestPgVideoScanRepositoryKeepsDecisionsOnRetry(t *testing.T) {
	f := newVideoFixture(t)
	manual, dismissed, fresh := f.key(t, "manual", "One", false), f.key(t, "dismissed", "Two", false), f.key(t, "fresh", "Three", false)
	twin := f.key(t, "twin", "One", false)
	f.exec(t, `insert into project_visual_context_occurrences (organization_id, project_id, revision_id, translation_key_id, position, kind, start_ms, end_ms)
		values ($1, $2, $3, $4, 0, 'video_range', 1500, 2500)`, f.organizationID, f.projectID, f.revisionID, manual)
	suggestion := func(startMs, endMs int, keyIDs ...string) videoSuggestion {
		value := videoSuggestion{startMs: startMs, endMs: endMs}
		for _, id := range keyIDs {
			value.strings = append(value.strings, suggestedString{keyID: id, confidence: 1})
		}
		return value
	}
	found := []videoSuggestion{
		suggestion(1000, 3000, twin, manual), // A person already said which one it is.
		suggestion(9000, 9500, twin, manual), // The same text at another time.
		suggestion(4000, 6000, dismissed),
		suggestion(4000, 6000, fresh),
	}
	suggested, err := f.video.CompleteScan(t.Context(), f.scan(t), 4, found)
	require.NoError(t, err)
	require.Equal(t, 3, suggested)
	require.Equal(t, []string{"dismissed 4000-6000", "fresh 4000-6000", "manual 9000-9500", "twin 9000-9500"}, f.open(t))

	f.exec(t, `update project_visual_context_video_suggestions set status = 'dismissed' where translation_key_id = $1`, dismissed)
	_, err = f.video.CompleteScan(t.Context(), f.scan(t), 4, found)
	require.NoError(t, err)
	require.Equal(t, []string{"fresh 4000-6000", "manual 9000-9500", "twin 9000-9500"}, f.open(t))

	// A scan that a newer one replaced writes nothing.
	old := f.scan(t)
	f.scan(t)
	suggested, err = f.video.CompleteScan(t.Context(), old, 4, nil)
	require.NoError(t, err)
	require.Zero(t, suggested)
	require.Len(t, f.open(t), 3)

	var ranges int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from project_visual_context_occurrences where revision_id = $1`, f.revisionID).Scan(&ranges))
	require.Equal(t, 1, ranges, "a scan never changes ranges")
}
