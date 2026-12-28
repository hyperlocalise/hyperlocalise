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
	// Bilingual holds the translations that a Trados or memoQ file came with. Other files have none.
	Bilingual *translationFileBilingual `json:"bilingual,omitempty"`
}

type translationFileBilingual struct {
	SourceLocale string                            `json:"sourceLocale"`
	TargetLocale string                            `json:"targetLocale"`
	Segments     []translationFileBilingualSegment `json:"segments"`
}

// translationFileBilingualSegment is a segment that is translated or locked.
type translationFileBilingualSegment struct {
	Key string `json:"key"`
	// Target is empty for a locked segment without a translation.
	Target    string `json:"target"`
	Confirmed bool   `json:"confirmed"`
	Locked    bool   `json:"locked"`
}

// extractTranslationFile reads the caller's copy of a source file the way ingest's `hl entries`
// does, so the web server can tell which strings a file will have before it uploads it.
func (h *handler) extractTranslationFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, maxTranslationFileExtractBodyBytes)
	release, ok := admitTranslationFile(w, r)
	if !ok {
		return
	}
	defer release()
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
	var bilingual *translationFileBilingual
	if err == nil {
		bilingual, err = readTranslationFileBilingual(req.SourcePath, source)
	}
	if err != nil {
		// The parser's message can quote the file, so it stays out of the response and the log.
		code, message := "extract_failed", "the source file could not be read"
		if errors.Is(err, translationfileparser.ErrBilingualDocumentNotSegmented) {
			code, message = "file_not_segmented", translationfileparser.ErrBilingualDocumentNotSegmented.Error()
		}
		noteRequest(r, "code", code, "extension", strings.ToLower(filepath.Ext(req.SourcePath)))
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "message": message})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(translationFileExtractResponse{Entries: entries, Bilingual: bilingual})
}

// readTranslationFileBilingual returns what a Trados or memoQ file says about its segments, or
// nil for any other file.
func readTranslationFileBilingual(sourcePath string, source []byte) (*translationFileBilingual, error) {
	if !translationfileparser.IsBilingualDocumentPath(sourcePath) {
		return nil, nil
	}
	document, err := translationfileparser.ReadBilingualDocument(source)
	if err != nil {
		return nil, err
	}
	out := &translationFileBilingual{
		SourceLocale: document.SourceLocale,
		TargetLocale: document.TargetLocale,
		Segments:     []translationFileBilingualSegment{},
	}
	for _, segment := range document.Segments {
		if segment.Target == "" && !segment.Locked {
			continue
		}
		out.Segments = append(out.Segments, translationFileBilingualSegment{
			Key:       segment.Key,
			Target:    segment.Target,
			Confirmed: segment.Status == translationfileparser.BilingualConfirmed,
			Locked:    segment.Locked,
		})
	}
	return out, nil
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
