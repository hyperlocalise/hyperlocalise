package main

import (
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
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
	repo     matchRepository
	objects  *objectstore.Registry
	detector textDetector
}

// Process runs one match process and returns how it ended, for its log line. A returned error asks
// SQS to redeliver, as the result's Retry does.
func (w *matchWorker) Process(ctx context.Context, processID string) (lambdalog.Result, error) {
	process, ok, err := w.repo.ClaimProcess(ctx, processID)
	if err != nil {
		return lambdalog.Failed("visual_context_match_failed", "claim", err).Again(), err
	}
	if !ok {
		return lambdalog.Skipped("visual_context_match_skipped", "not_claimed"), nil
	}
	sourceFileID := ""
	if process.SourceFileID != nil {
		sourceFileID = *process.SourceFileID
	}
	servicelog.Identify(ctx,
		"organization_id", process.OrganizationID,
		"project_id", process.ProjectID,
		"source_file_id", sourceFileID,
		"screenshot_id", process.ScreenshotID,
	)
	servicelog.NoteContext(ctx, "attempts", process.Attempts, "relocate", process.RelocateBindings)
	if process.Attempts > maxMatchAttempts {
		return w.fail(ctx, process, errorCodeProcessingFailed,
			lambdalog.FailedCode("visual_context_match_exhausted", "claim", errorCodeProcessingFailed, nil))
	}
	checked, bound, err := w.run(ctx, process)
	if err == nil {
		return lambdalog.Completed("visual_context_match_completed", "checked", checked, "bound", bound), nil
	}
	var permanent permanentError
	if errors.As(err, &permanent) {
		return w.fail(ctx, process, permanent.code,
			lambdalog.Refused("visual_context_match_rejected", "match", permanent.code, "error", err.Error()))
	}
	if process.Attempts >= maxMatchAttempts {
		return w.fail(ctx, process, errorCodeProcessingFailed, lambdalog.Failed("visual_context_match_exhausted", "match", err))
	}
	return lambdalog.Failed("visual_context_match_failed", "match", err).AgainUnless(false), err
}

// fail ends the process with code. The process is tried again when that cannot be saved.
func (w *matchWorker) fail(ctx context.Context, process claimedProcess, code string, result lambdalog.Result) (lambdalog.Result, error) {
	if err := w.repo.FailProcess(ctx, process.ID, code); err != nil {
		return lambdalog.Failed("visual_context_match_failed", "save_failure", err).Again(), err
	}
	return result, nil
}

func (w *matchWorker) run(ctx context.Context, process claimedProcess) (int, int, error) {
	if process.AIDisabledBy != aipolicy.On {
		return 0, 0, permanentError{code: aipolicy.CodeDisabled, err: errors.New("AI is switched off")}
	}
	if process.ScreenshotStatus != "ready" {
		return 0, 0, permanentError{code: errorCodeScreenshotNotReady, err: errors.New("screenshot upload is not finalized")}
	}
	candidates, err := w.repo.LoadCandidates(ctx, process, maxCandidateStrings+1)
	if err != nil {
		return 0, 0, err
	}
	if len(candidates) > maxCandidateStrings {
		return 0, 0, permanentError{code: errorCodeTooManyStrings, err: fmt.Errorf("more than %d strings in scope", maxCandidateStrings)}
	}
	if len(candidates) == 0 {
		_, err := w.repo.CompleteProcess(ctx, process, 0, nil)
		return 0, 0, err
	}
	data, err := w.download(ctx, process)
	if err != nil {
		return 0, 0, err
	}
	image, err := prepareTextractImage(data, process.ContentType)
	if err != nil {
		return 0, 0, asUnsupportedImage(err)
	}
	lines, err := w.detector.DetectLines(ctx, image)
	if err != nil {
		return 0, 0, asUnsupportedImage(err)
	}
	matches := matchStrings(lines, candidates)
	bound, err := w.repo.CompleteProcess(ctx, process, len(candidates), matches)
	if err != nil {
		return 0, 0, err
	}
	return len(candidates), bound, nil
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
