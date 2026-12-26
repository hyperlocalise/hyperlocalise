package main

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

// maxLoggedMemories bounds the memory IDs on a log line.
const maxLoggedMemories = 10

// poolSource gives the current database pool, reconnecting when the stored URL rotates.
type poolSource interface {
	querier(ctx context.Context) (memorymatch.Querier, error)
}

type memoryMatchHandler struct {
	logger   *slog.Logger
	database poolSource
	// sliceEntries overrides memorymatch.SliceEntries in tests.
	sliceEntries int
}

// invalidRequestError marks a request that retrying will not fix. The Lambda runtime reports the
// name of the error's type to the caller, and the web app does not retry this one, so keep the name
// the same as INVALID_REQUEST_ERROR_TYPE in the web app's invoke-lambda.ts.
type invalidRequestError struct{ cause error }

func (e invalidRequestError) Error() string {
	return fmt.Sprintf("invalid memory match request: %v", e.cause)
}

func (e invalidRequestError) Unwrap() error { return e.cause }

// Handle matches the request's texts against its scope. Errors fail the invocation, and the web
// app then matches in its own process.
func (h *memoryMatchHandler) Handle(ctx context.Context, request memoryMatchRequest) (response memoryMatchResponse, err error) {
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		var result lambdalog.Result
		response, result, err = h.match(ctx, request)
		return result
	})
	return response, err
}

func (h *memoryMatchHandler) match(ctx context.Context, request memoryMatchRequest) (memoryMatchResponse, lambdalog.Result, error) {
	if err := request.validate(); err != nil {
		return memoryMatchResponse{}, lambdalog.Rejected("memory_match_rejected", "invalid_request", "error", err.Error()),
			invalidRequestError{cause: err}
	}
	servicelog.Identify(ctx,
		"organization_id", request.OrganizationID,
		"project_id", request.ProjectID,
		"job_id", request.JobID,
	)
	servicelog.NoteContext(ctx,
		"texts", len(request.SourceTexts),
		"memories", len(request.MemoryIDs),
		"memory_ids", request.MemoryIDs[:min(len(request.MemoryIDs), maxLoggedMemories)],
		"source_locale", request.SourceLocale,
		"target_locale", request.TargetLocale,
	)
	db, err := h.database.querier(ctx)
	if err != nil {
		return memoryMatchResponse{}, lambdalog.Failed("memory_match_failed", "connect_database", err), err
	}
	matched, err := memorymatch.MatchScope(ctx, db, memorymatch.Scope{
		MemoryIDs:    request.MemoryIDs,
		SourceLocale: request.SourceLocale,
		TargetLocale: request.TargetLocale,
		AfterID:      request.AfterID,
		ThroughID:    request.ThroughID,
	}, request.SourceTexts, memorymatch.ScopeOptions{SliceEntries: h.sliceEntries})
	if err != nil {
		return memoryMatchResponse{}, lambdalog.Failed("memory_match_failed", "match", err), err
	}
	response := memoryMatchResponse{Matches: make([]memoryMatchResult, len(request.SourceTexts))}
	for i, text := range request.SourceTexts {
		match := matched.Matches[text]
		item := memoryMatchResult{Score: match.Score}
		if match.HasText {
			normalized := match.NormalizedText
			item.NormalizedText = &normalized
		}
		response.Matches[i] = item
	}
	return response, lambdalog.Completed("memory_match_completed", "entries", matched.Entries), nil
}
