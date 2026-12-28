package main

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// pdfPageCountHeader says how many pages the whole file has.
const pdfPageCountHeader = "X-Hyperlocalise-Page-Count"

// extractPdfPages answers with a PDF of some pages of the uploaded one, so that a long scan is read
// a few pages at a time. Past the last page the answer has no content.
func (h *handler) extractPdfPages(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	first, firstErr := strconv.Atoi(r.URL.Query().Get("first"))
	count, countErr := strconv.Atoi(r.URL.Query().Get("count"))
	if firstErr != nil || countErr != nil || first < 0 || count < 1 {
		writeBadRequest(w, r, "first and count must be whole numbers")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxPdfApplyTemplateBytes+maxPdfApplyMultipartOverheadBytes)
	// Read with the same rules as a template to write into; the values are not used.
	req, err := readPdfApplyTemplate(r)
	if err != nil {
		if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
			writePayloadTooLarge(w, r)
			return
		}
		writePdfApplyError(w, r, err)
		return
	}
	pages, total, err := translationfileparser.ExtractPDFPages(r.Context(), req.template, first, count)
	if err != nil {
		writePdfApplyError(w, r, err)
		return
	}
	w.Header().Set(pdfPageCountHeader, strconv.Itoa(total))
	if len(pages) == 0 {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pages)
}
