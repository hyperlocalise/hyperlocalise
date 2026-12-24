package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

type qaValidateHandler struct {
	logger  *slog.Logger
	speller qavalidate.Speller
}

// errInvalidRequest marks a request that retrying will not fix.
var errInvalidRequest = errors.New("invalid QA validate request")

// Handle checks the request's segments. An error fails the invocation, and the web app then checks
// the page one segment at a time.
func (h *qaValidateHandler) Handle(ctx context.Context, payload json.RawMessage) (report qavalidate.Report, err error) {
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		var result lambdalog.Result
		report, result, err = h.check(ctx, payload)
		return result
	})
	return report, err
}

func (h *qaValidateHandler) check(ctx context.Context, payload []byte) (qavalidate.Report, lambdalog.Result, error) {
	reject := func(err error) (qavalidate.Report, lambdalog.Result, error) {
		return qavalidate.Report{}, lambdalog.Rejected("qa_validate_rejected", "invalid_request", "error", err.Error()),
			fmt.Errorf("%w: %w", errInvalidRequest, err)
	}
	request, unknownField, err := decodeRequest(payload)
	if err != nil {
		return reject(err)
	}
	servicelog.Identify(ctx,
		"organization_id", request.OrganizationID,
		"project_id", request.ProjectID,
		"run_id", request.RunID,
	)
	locales := map[string]struct{}{}
	for _, segment := range request.Segments {
		locales[segment.TargetLocale] = struct{}{}
	}
	servicelog.NoteContext(ctx,
		"segments", len(request.Segments),
		"locales", len(locales),
		"glossary_terms", len(request.Policy.GlossaryTerms),
		"request_bytes", len(payload),
	)
	if request.Page != nil {
		servicelog.NoteContext(ctx, "page", *request.Page)
	}
	// The web app and this Lambda deploy separately, so for a while one can be newer.
	unknownChecks, missingChecks := request.Policy.Reconcile()
	if unknownField != "" {
		servicelog.NoteContext(ctx, "unknown_field", unknownField)
	}
	if len(unknownChecks) > 0 {
		servicelog.NoteContext(ctx, "unknown_checks", unknownChecks)
	}
	if len(missingChecks) > 0 {
		servicelog.NoteContext(ctx, "missing_checks", missingChecks)
	}
	if err := request.validate(); err != nil {
		return reject(err)
	}

	report, err := qavalidate.ValidateBatchWithSpeller(ctx, request.Segments, request.Policy, h.speller)
	if err != nil {
		return qavalidate.Report{}, lambdalog.Failed("qa_validate_failed", "validate", err), err
	}
	findings := 0
	unspelled := map[string]struct{}{}
	for i, result := range report.Results {
		findings += len(result.Checks)
		// A supported locale here means that its dictionary could not be read.
		if len(result.SkippedChecks) > 0 {
			unspelled[request.Segments[i].TargetLocale] = struct{}{}
		}
	}
	return report, lambdalog.Completed("qa_validate_completed",
		"findings", findings,
		"locales_without_spelling", slices.Sorted(maps.Keys(unspelled)),
	), nil
}
