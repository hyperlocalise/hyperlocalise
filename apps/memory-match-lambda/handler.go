package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
)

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

// errInvalidRequest marks a request that retrying will not fix.
var errInvalidRequest = errors.New("invalid memory match request")

// Handle matches the request's texts against its scope. Errors fail the invocation, and the web
// app then matches in its own process.
func (h *memoryMatchHandler) Handle(ctx context.Context, request memoryMatchRequest) (memoryMatchResponse, error) {
	if err := request.validate(); err != nil {
		return memoryMatchResponse{}, fmt.Errorf("%w: %w", errInvalidRequest, err)
	}
	started := time.Now()
	db, err := h.database.querier(ctx)
	if err != nil {
		return memoryMatchResponse{}, err
	}
	result, err := memorymatch.MatchScope(ctx, db, memorymatch.Scope{
		MemoryIDs:    request.MemoryIDs,
		SourceLocale: request.SourceLocale,
		TargetLocale: request.TargetLocale,
		AfterID:      request.AfterID,
		ThroughID:    request.ThroughID,
	}, request.SourceTexts, memorymatch.ScopeOptions{SliceEntries: h.sliceEntries})
	if err != nil {
		h.logger.ErrorContext(ctx, "memory_match_failed", "texts", len(request.SourceTexts), "memories", len(request.MemoryIDs), "error", err)
		return memoryMatchResponse{}, err
	}
	h.logger.InfoContext(ctx, "memory_match_completed", "texts", len(request.SourceTexts), "memories", len(request.MemoryIDs),
		"entries", result.Entries, "duration_ms", time.Since(started).Milliseconds())
	response := memoryMatchResponse{Matches: make([]memoryMatchResult, len(request.SourceTexts))}
	for i, text := range request.SourceTexts {
		match := result.Matches[text]
		item := memoryMatchResult{Score: match.Score}
		if match.HasText {
			normalized := match.NormalizedText
			item.NormalizedText = &normalized
		}
		response.Matches[i] = item
	}
	return response, nil
}
