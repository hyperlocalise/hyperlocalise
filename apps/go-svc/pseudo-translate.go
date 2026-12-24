package main

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pseudo"
)

// The web server sends the strings of a file in groups far below this.
const maxPseudoTranslateBodyBytes = 32 << 20

type pseudoTranslateRequest struct {
	// Locale is a pseudo-locale, which says how the text changes.
	Locale              string   `json:"locale"`
	SourcePath          string   `json:"sourcePath"`
	PlaceholderPatterns []string `json:"placeholderPatterns"`
	Texts               []string `json:"texts"`
}

// pseudoTranslate returns the pseudo-translation of each text of a source file, in order.
func (h *handler) pseudoTranslate(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, maxPseudoTranslateBodyBytes)
	var req pseudoTranslateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writePayloadTooLarge(w, r)
			return
		}
		writeBadRequest(w, r, "invalid pseudo-translation request")
		return
	}
	style, err := pseudo.StyleOf(req.Locale)
	if err != nil {
		writeBadRequest(w, r, "invalid pseudo-locale")
		return
	}

	translator := pseudo.New(style, req.PlaceholderPatterns)
	texts := make([]string, len(req.Texts))
	for i, text := range req.Texts {
		if r.Context().Err() != nil {
			return
		}
		texts[i] = translator.Translate(req.SourcePath, text)
	}
	writeJSON(w, http.StatusOK, map[string][]string{"texts": texts})
}
