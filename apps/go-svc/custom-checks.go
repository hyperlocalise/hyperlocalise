package main

import (
	"encoding/json"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

const (
	maxCustomChecksBodyBytes = 16 << 20
	maxCustomChecksSegments  = 1000
)

type customChecksRequest struct {
	Checks   []segmentvalidate.CustomCheck `json:"checks"`
	Segments []struct {
		SourceText   string `json:"sourceText"`
		TargetText   string `json:"targetText"`
		TargetLocale string `json:"targetLocale"`
	} `json:"segments"`
}

// runCustomChecks runs a project's own QA rules on many strings. It answers with one list of
// failed checks per segment, in the order of the request.
func (h *handler) runCustomChecks(w http.ResponseWriter, r *http.Request) {
	var req customChecksRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxCustomChecksBodyBytes)).Decode(&req); err != nil {
		if isRequestBodyTooLarge(err) {
			writePayloadTooLarge(w, r)
			return
		}
		writeBadRequest(w, r, "invalid JSON body")
		return
	}
	if len(req.Checks) > segmentvalidate.MaxCustomChecks || len(req.Segments) > maxCustomChecksSegments {
		writeBadRequest(w, r, "too many checks or segments")
		return
	}
	compiled := segmentvalidate.CompileCustomChecks(req.Checks)
	results := make([][]segmentvalidate.Check, len(req.Segments))
	for i, segment := range req.Segments {
		if r.Context().Err() != nil {
			return
		}
		results[i] = segmentvalidate.RunCustomChecks(compiled, segment.SourceText, segment.TargetText, segment.TargetLocale)
		if results[i] == nil {
			results[i] = []segmentvalidate.Check{}
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
}
