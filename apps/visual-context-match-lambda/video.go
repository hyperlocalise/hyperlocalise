package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"golang.org/x/sync/errgroup"
)

// A video scan suggests when each string is on screen in a recording. The browser uploads
// frames with the time each one is shown; this worker reads their text, matches it the same
// way as a screenshot's, and joins the frames a string is seen in into time ranges.

const (
	videoFrameConcurrency = 4
	// A string that reading misses in a short frame, such as one with a pop-up over it, is
	// still one range.
	videoMaxMissedMs = 1500
	// More strings than this for one text are cut. The reviewer can search for the rest.
	maxSuggestionStrings = 20
	maxVideoSuggestions  = 500

	errorCodeFramesUnreadable = "frames_unreadable"
)

// videoFrame mirrors the entries go-svc stores in project_visual_context_video_scans.frames.
type videoFrame struct {
	StartMs  int `json:"startMs"`
	EndMs    int `json:"endMs"`
	ByteSize int `json:"byteSize"`
}

type claimedVideoScan struct {
	ID, OrganizationID, ProjectID, RevisionID string
	Frames                                    []videoFrame
	ObjectLocation, ObjectKey                 string
	Attempts                                  int
	AIDisabledBy                              aipolicy.DisabledBy
}

type suggestedString struct {
	keyID      string
	confidence float64
}

type videoSuggestion struct {
	startMs, endMs int
	// strings are the strings the text can belong to, the best first.
	strings []suggestedString
}

type videoScanRepository interface {
	ClaimScan(ctx context.Context, scanID string) (claimedVideoScan, bool, error)
	LoadCandidates(ctx context.Context, scan claimedVideoScan, limit int) ([]matchCandidate, error)
	CompleteScan(ctx context.Context, scan claimedVideoScan, checked int, suggestions []videoSuggestion) (int, error)
	FailScan(ctx context.Context, scanID, code string) error
}

type videoScanWorker struct {
	repo     videoScanRepository
	objects  *objectstore.Registry
	detector textDetector
}

// Process runs one scan and returns how it ended, for its log line. Its Retry asks SQS to
// send the message again.
func (w *videoScanWorker) Process(ctx context.Context, scanID string) lambdalog.Result {
	scan, ok, err := w.repo.ClaimScan(ctx, scanID)
	if err != nil {
		return lambdalog.Failed("visual_context_video_scan_failed", "claim", err).Again()
	}
	if !ok {
		return lambdalog.Skipped("visual_context_video_scan_skipped", "not_claimed")
	}
	servicelog.Identify(ctx,
		"organization_id", scan.OrganizationID,
		"project_id", scan.ProjectID,
		"revision_id", scan.RevisionID,
	)
	servicelog.NoteContext(ctx, "attempts", scan.Attempts, "frames", len(scan.Frames))
	if scan.Attempts > maxMatchAttempts {
		return w.fail(ctx, scan, errorCodeProcessingFailed,
			lambdalog.FailedCode("visual_context_video_scan_exhausted", "claim", errorCodeProcessingFailed, nil))
	}
	checked, suggested, err := w.run(ctx, scan)
	if err == nil {
		return lambdalog.Completed("visual_context_video_scan_completed", "checked", checked, "suggested", suggested)
	}
	var permanent permanentError
	if errors.As(err, &permanent) {
		return w.fail(ctx, scan, permanent.code,
			lambdalog.Refused("visual_context_video_scan_rejected", "match", permanent.code, "error", err.Error()))
	}
	if scan.Attempts >= maxMatchAttempts {
		return w.fail(ctx, scan, errorCodeProcessingFailed, lambdalog.Failed("visual_context_video_scan_exhausted", "match", err))
	}
	return lambdalog.Failed("visual_context_video_scan_failed", "match", err).Again()
}

func (w *videoScanWorker) fail(ctx context.Context, scan claimedVideoScan, code string, result lambdalog.Result) lambdalog.Result {
	if err := w.repo.FailScan(ctx, scan.ID, code); err != nil {
		return lambdalog.Failed("visual_context_video_scan_failed", "save_failure", err).Again()
	}
	return result
}

func (w *videoScanWorker) run(ctx context.Context, scan claimedVideoScan) (checked, suggested int, err error) {
	if scan.AIDisabledBy != aipolicy.On {
		return 0, 0, permanentError{code: aipolicy.CodeDisabled, err: errors.New("AI is switched off")}
	}
	candidates, err := w.repo.LoadCandidates(ctx, scan, maxCandidateStrings+1)
	if err != nil {
		return 0, 0, err
	}
	if len(candidates) > maxCandidateStrings {
		return 0, 0, permanentError{code: errorCodeTooManyStrings, err: fmt.Errorf("more than %d strings in scope", maxCandidateStrings)}
	}
	var suggestions []videoSuggestion
	if groups := groupCandidates(candidates); len(groups) > 0 {
		images, err := w.downloadFrames(ctx, scan)
		if err != nil {
			return 0, 0, err
		}
		found, err := w.matchFrames(ctx, images, groups)
		if err != nil {
			return 0, 0, err
		}
		suggestions = suggestVideoRanges(scan.Frames, found, groups)
	}
	suggested, err = w.repo.CompleteScan(ctx, scan, len(candidates), suggestions)
	if err != nil {
		return 0, 0, err
	}
	return len(candidates), suggested, nil
}

// downloadFrames reads the uploaded object and cuts it into its frames.
func (w *videoScanWorker) downloadFrames(ctx context.Context, scan claimedVideoScan) ([][]byte, error) {
	total := 0
	for _, frame := range scan.Frames {
		if frame.ByteSize <= 0 || frame.ByteSize > maxScreenshotBytes {
			return nil, permanentError{code: errorCodeFramesUnreadable, err: errors.New("frame size out of bounds")}
		}
		total += frame.ByteSize
	}
	store, err := w.objects.Resolve(scan.ObjectLocation)
	if err != nil {
		return nil, permanentError{code: errorCodeFramesUnreadable, err: err}
	}
	body, _, err := store.Get(ctx, scan.ObjectKey)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, permanentError{code: errorCodeFramesUnreadable, err: err}
	}
	if err != nil {
		return nil, fmt.Errorf("download frames: %w", err)
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(io.LimitReader(body, int64(total)+1))
	if err != nil {
		return nil, fmt.Errorf("read frames: %w", err)
	}
	if len(data) != total {
		return nil, permanentError{code: errorCodeFramesUnreadable, err: errors.New("frames do not have their registered size")}
	}
	images := make([][]byte, 0, len(scan.Frames))
	for _, frame := range scan.Frames {
		images = append(images, data[:frame.ByteSize:frame.ByteSize])
		data = data[frame.ByteSize:]
	}
	return images, nil
}

// matchFrames reads and matches every frame. A frame that cannot be read counts as one
// without text, unless none can be read.
func (w *videoScanWorker) matchFrames(ctx context.Context, images [][]byte, groups []candidateGroup) ([][]groupMatch, error) {
	text := make([][]ocrLine, len(images))
	unreadable := make([]error, len(images))
	work, ctx := errgroup.WithContext(ctx)
	work.SetLimit(videoFrameConcurrency)
	for i, image := range images {
		work.Go(func() error {
			lines, err := w.detector.DetectLines(ctx, image)
			if errors.Is(err, errUnsupportedImage) {
				unreadable[i] = err
				return nil
			}
			text[i] = lines
			return err
		})
	}
	if err := work.Wait(); err != nil {
		return nil, err
	}
	if len(images) > 0 && !slices.Contains(unreadable, nil) {
		return nil, permanentError{code: errorCodeFramesUnreadable, err: unreadable[0]}
	}
	found := make([][]groupMatch, len(images))
	for i, lines := range text {
		found[i] = matchGroups(lines, groups)
	}
	return found, nil
}

// suggestVideoRanges joins the frames each group was found in into time ranges. Frames are
// in time order and found[i] belongs to frames[i].
func suggestVideoRanges(frames []videoFrame, found [][]groupMatch, groups []candidateGroup) []videoSuggestion {
	type track struct {
		firstFrame, lastFrame int
		score                 float64
		// rivals holds the best score of each rival group.
		rivals map[int]float64
	}
	var suggestions []videoSuggestion
	finish := func(group int, seen *track) {
		scores := seen.rivals
		scores[group] = math.Inf(1) // The found group comes first.
		order := make([]int, 0, len(scores))
		for other := range scores {
			order = append(order, other)
		}
		slices.SortFunc(order, func(a, b int) int {
			return cmp.Or(cmp.Compare(scores[b], scores[a]), cmp.Compare(a, b))
		})
		scores[group] = seen.score
		suggestion := videoSuggestion{startMs: frames[seen.firstFrame].StartMs, endMs: frames[seen.lastFrame].EndMs}
		for _, other := range order {
			for _, keyID := range groups[other].keyIDs {
				if len(suggestion.strings) < maxSuggestionStrings {
					suggestion.strings = append(suggestion.strings, suggestedString{keyID: keyID, confidence: scores[other]})
				}
			}
		}
		suggestions = append(suggestions, suggestion)
	}
	open := map[int]*track{}
	for i := range frames {
		for _, match := range found[i] {
			seen := open[match.group]
			if seen != nil && seen.lastFrame != i-1 && frames[i].StartMs-frames[seen.lastFrame].EndMs > videoMaxMissedMs {
				finish(match.group, seen)
				seen = nil
			}
			if seen == nil {
				seen = &track{firstFrame: i, rivals: map[int]float64{}}
				open[match.group] = seen
			}
			seen.lastFrame = i
			seen.score = max(seen.score, match.score)
			for _, rival := range match.rivals {
				seen.rivals[rival.group] = max(seen.rivals[rival.group], rival.score)
			}
		}
	}
	for group, seen := range open {
		finish(group, seen)
	}
	best := func(s videoSuggestion) float64 { return s.strings[0].confidence }
	if len(suggestions) > maxVideoSuggestions {
		slices.SortFunc(suggestions, func(a, b videoSuggestion) int {
			return cmp.Or(cmp.Compare(best(b), best(a)), cmp.Compare(a.startMs, b.startMs), cmp.Compare(a.strings[0].keyID, b.strings[0].keyID))
		})
		suggestions = suggestions[:maxVideoSuggestions]
	}
	slices.SortFunc(suggestions, func(a, b videoSuggestion) int {
		return cmp.Or(cmp.Compare(a.startMs, b.startMs), cmp.Compare(a.endMs, b.endMs), cmp.Compare(a.strings[0].keyID, b.strings[0].keyID))
	})
	return suggestions
}
