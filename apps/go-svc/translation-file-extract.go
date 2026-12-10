package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/entrysplit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

const (
	// Room for the request part (locales and a custom SRX file) beside the source file.
	maxTranslationFileExtractOverheadBytes = 2 << 20
	maxTranslationFileExtractBodyBytes     = maxTranslationFileRenderSourceBytes + maxTranslationFileExtractOverheadBytes
)

type translationFileExtractRequest struct {
	SourcePath   string `json:"sourcePath"`
	SourceLocale string `json:"sourceLocale"`
	Locale       string `json:"locale"`
	// SRX names a built-in segmentation template. SRXXML, when set, is a custom SRX 2.0 file
	// and wins over SRX. A path is never read.
	SRX    string `json:"srx"`
	SRXXML string `json:"srxXml"`
	// ImportSettings are the file's import filters, the shape `hl entries --import-settings` reads.
	ImportSettings json.RawMessage `json:"importSettings,omitempty"`
}

type translationFileExtractResponse struct {
	Entries any `json:"entries"`
}

// extractTranslationFile reads the caller's copy of a source file the way ingest's `hl entries`
// does, so the web server can tell which strings a file will have before it uploads it.
func (h *handler) extractTranslationFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, maxTranslationFileExtractBodyBytes)
	var req translationFileExtractRequest
	source, err := readTranslationFileForm(r, &req)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) || errors.Is(err, errTranslationFileRenderTooLarge) {
			writePayloadTooLarge(w, r)
			return
		}
		writeBadRequest(w, r, "invalid extract request")
		return
	}
	if strings.TrimSpace(req.SourcePath) == "" {
		writeBadRequest(w, r, "source path required")
		return
	}
	doc, ok := translationFileExtractSRX(req)
	if !ok {
		writeBadRequest(w, r, "invalid segmentation rules")
		return
	}

	importOptions, err := translationfileparser.ParseImportOptionsJSON(req.ImportSettings)
	if err != nil {
		writeBadRequest(w, r, "invalid import settings")
		return
	}

	entries, err := entrysplit.ExtractEntries(strings.TrimSpace(req.SourcePath), source, entrysplit.ExtractOptions{
		SourceLocale:  strings.TrimSpace(req.SourceLocale),
		Locale:        strings.TrimSpace(req.Locale),
		SRXDocument:   doc,
		ImportOptions: importOptions,
	})
	if err != nil {
		// The parser's message can quote the file, so it stays out of the response and the log.
		noteRequest(r, "code", "extract_failed", "extension", strings.ToLower(filepath.Ext(req.SourcePath)))
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":   "extract_failed",
			"message": "the source file could not be read",
		})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(translationFileExtractResponse{Entries: entries})
}

// translationFileExtractSRX compiles the request's segmentation rules: none, a built-in
// template, or inline SRX XML. ok is false for anything else, such as a file path.
func translationFileExtractSRX(req translationFileExtractRequest) (*srx.Document, bool) {
	if xml := strings.TrimSpace(req.SRXXML); xml != "" {
		doc, err := srx.Parse([]byte(xml))
		return doc, err == nil
	}
	spec := srx.NormalizeSpec(req.SRX)
	if spec == "" {
		return nil, true
	}
	if !srx.IsNamedTemplate(spec) {
		return nil, false
	}
	doc, err := srx.LoadTemplate(strings.ToLower(spec))
	return doc, err == nil
}
