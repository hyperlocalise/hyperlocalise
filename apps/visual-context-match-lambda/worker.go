package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	maxMatchAttempts    = 3
	maxCandidateStrings = 20000
	maxScreenshotBytes  = 10 * 1024 * 1024
)

const (
	errorCodeScreenshotNotReady = "screenshot_not_ready"
	errorCodeUnsupportedImage   = "unsupported_image"
	errorCodeTooManyStrings     = "too_many_strings"
	errorCodeProcessingFailed   = "processing_failed"
)

// permanentError fails the process immediately; retrying cannot succeed.
type permanentError struct {
	code string
	err  error
}

func (e permanentError) Error() string {
	return fmt.Sprintf("%s: %v", e.code, e.err)
}

type matchWorker struct {
	logger   *slog.Logger
	repo     matchRepository
	objects  *objectstore.Registry
	detector textDetector
	// decider settles ambiguous regions. Nil keeps the edit-distance rules.
	decider *regionDecider
}

type matchOutcome struct {
	checked  int
	bound    int
	decision decisionStats
}

// Process runs one match process. A returned error asks SQS to redeliver.
func (w *matchWorker) Process(ctx context.Context, processID string) error {
	process, ok, err := w.repo.ClaimProcess(ctx, processID)
	if err != nil {
		return err
	}
	if !ok {
		w.logger.InfoContext(ctx, "visual_context_match_skipped", "process_id", processID)
		return nil
	}
	if process.Attempts > maxMatchAttempts {
		return w.repo.FailProcess(ctx, process.ID, errorCodeProcessingFailed)
	}
	outcome, err := w.run(ctx, process)
	if err == nil {
		w.logger.InfoContext(ctx, "visual_context_match_completed",
			"process_id", process.ID,
			"checked", outcome.checked,
			"bound", outcome.bound,
			"ambiguous_regions", outcome.decision.Regions,
			"decision_regions_asked", outcome.decision.Asked,
			"decision_regions_decided", outcome.decision.Decided,
			"decision_calls", outcome.decision.Calls,
			"decision_failed_calls", outcome.decision.FailedCalls,
			"decision_input_tokens", outcome.decision.InputTokens,
			"decision_output_tokens", outcome.decision.OutputTokens,
			"decision_model", outcome.decision.Model,
		)
		return nil
	}
	var permanent permanentError
	if errors.As(err, &permanent) {
		w.logger.WarnContext(ctx, "visual_context_match_rejected", "process_id", process.ID, "error", err)
		return w.repo.FailProcess(ctx, process.ID, permanent.code)
	}
	if process.Attempts >= maxMatchAttempts {
		w.logger.ErrorContext(ctx, "visual_context_match_exhausted", "process_id", process.ID, "error", err)
		return w.repo.FailProcess(ctx, process.ID, errorCodeProcessingFailed)
	}
	return err
}

func (w *matchWorker) run(ctx context.Context, process claimedProcess) (matchOutcome, error) {
	if process.ScreenshotStatus != "ready" {
		return matchOutcome{}, permanentError{code: errorCodeScreenshotNotReady, err: errors.New("screenshot upload is not finalized")}
	}
	candidates, err := w.repo.LoadCandidates(ctx, process, maxCandidateStrings+1)
	if err != nil {
		return matchOutcome{}, err
	}
	if len(candidates) > maxCandidateStrings {
		return matchOutcome{}, permanentError{code: errorCodeTooManyStrings, err: fmt.Errorf("more than %d strings in scope", maxCandidateStrings)}
	}
	if len(candidates) == 0 {
		_, err := w.repo.CompleteProcess(ctx, process, 0, nil)
		return matchOutcome{}, err
	}
	data, err := w.download(ctx, process)
	if err != nil {
		return matchOutcome{}, err
	}
	image, err := prepareTextractImage(data, process.ContentType)
	if err != nil {
		return matchOutcome{}, asUnsupportedImage(err)
	}
	lines, err := w.detector.DetectLines(ctx, image)
	if err != nil {
		return matchOutcome{}, asUnsupportedImage(err)
	}
	matches, stats := w.match(ctx, process.ID, image, lines, candidates)
	bound, err := w.repo.CompleteProcess(ctx, process, len(candidates), matches)
	if err != nil {
		return matchOutcome{}, err
	}
	return matchOutcome{checked: len(candidates), bound: bound, decision: stats}, nil
}

// match binds confident matches, asks the decider about ambiguous regions,
// and falls back to the edit-distance rules where it gives no answer.
func (w *matchWorker) match(ctx context.Context, processID string, image []byte, lines []ocrLine, candidates []matchCandidate) ([]stringMatch, decisionStats) {
	plan := planMatches(lines, candidates)
	assigner := plan.assignConfident()
	regions := assigner.openRegions()
	stats := decisionStats{Regions: len(regions)}
	if w.decider == nil || len(regions) == 0 {
		return assigner.finish(nil), stats
	}
	decoded, err := decodeForDecision(image)
	if err != nil {
		w.logger.WarnContext(ctx, "visual_context_match_decision_skipped", "process_id", processID, "error", err)
		return assigner.finish(nil), stats
	}
	decisions, stats := w.decider.decide(ctx, processID, decoded, plan, regions)
	return assigner.finish(decisions), stats
}

func (w *matchWorker) download(ctx context.Context, process claimedProcess) ([]byte, error) {
	store, err := w.objects.Resolve(process.ObjectLocation)
	if err != nil {
		return nil, permanentError{code: errorCodeUnsupportedImage, err: err}
	}
	body, _, err := store.Get(ctx, process.ObjectKey)
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return nil, permanentError{code: errorCodeUnsupportedImage, err: err}
		}
		return nil, fmt.Errorf("download screenshot: %w", err)
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(io.LimitReader(body, maxScreenshotBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read screenshot: %w", err)
	}
	if len(data) > maxScreenshotBytes {
		return nil, permanentError{code: errorCodeUnsupportedImage, err: errors.New("screenshot exceeds size limit")}
	}
	return data, nil
}

func asUnsupportedImage(err error) error {
	if errors.Is(err, errUnsupportedImage) {
		return permanentError{code: errorCodeUnsupportedImage, err: err}
	}
	return err
}
