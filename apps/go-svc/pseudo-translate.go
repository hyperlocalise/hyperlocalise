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
	SourcePath          string   `json:"sourcePath"`
	PlaceholderPatterns []string `json:"placeholderPatterns"`
	ExpansionPercent    int      `json:"expansionPercent"`
	Accents             bool     `json:"accents"`
	Brackets            bool     `json:"brackets"`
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
	options := pseudo.Options{
		ExpansionPercent:    req.ExpansionPercent,
		Accents:             req.Accents,
		Brackets:            req.Brackets,
		PlaceholderPatterns: req.PlaceholderPatterns,
	}
	if err := options.Validate(); err != nil {
		writeBadRequest(w, r, err.Error())
		return
	}

	translator := pseudo.New(options)
	texts := make([]string, len(req.Texts))
	for i, text := range req.Texts {
		if r.Context().Err() != nil {
			return
		}
		texts[i] = translator.Translate(req.SourcePath, text)
	}
	writeJSON(w, http.StatusOK, map[string][]string{"texts": texts})
}
