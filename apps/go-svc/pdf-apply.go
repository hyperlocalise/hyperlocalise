package main

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

const (
	// Template size matches the project upload limit. Values and multipart
	// framing sit outside that budget so a 25 MiB PDF can still be exported.
	maxPdfApplyTemplateBytes          = 25 << 20
	maxPdfApplyValuesBytes            = 4 << 20
	maxPdfApplyMultipartOverheadBytes = 1 << 20
	maxPdfApplyBodyBytes              = maxPdfApplyTemplateBytes +
		2*maxPdfApplyValuesBytes +
		maxPdfApplyMultipartOverheadBytes
	pdfOverflowKeysHeader    = "X-Hyperlocalise-Overflow-Keys"
	pdfApplyTemplateFormName = "template"
	pdfApplyValuesFormName   = "values"
	pdfApplyScanTextFormName = "scanText"
)

type pdfApplyRequest struct {
	template []byte
	values   map[string]string
	// scanText has the text read from a scanned template. Blocks without a value keep it.
	scanText map[string]string
}

func (h *handler) applyPdf(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		writeBadRequest(w, r, "method not allowed")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxPdfApplyBodyBytes)
	req, err := readPdfApplyRequest(r)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writePayloadTooLarge(w, r)
			return
		}
		writePdfApplyError(w, r, err)
		return
	}

	content, overflow, err := translationfileparser.MarshalPDFWithScanText(req.template, req.values, req.scanText)
	if err != nil {
		writePdfApplyError(w, r, err)
		return
	}

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if len(overflow) > 0 {
		w.Header().Set(pdfOverflowKeysHeader, strings.Join(overflow, ","))
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(content)
}

func readPdfApplyRequest(r *http.Request) (pdfApplyRequest, error) {
	req, err := readPdfApplyTemplate(r)
	if err == nil && req.values == nil {
		return pdfApplyRequest{}, pdfApplyClientError{code: "missing_values", message: "Translation values are required"}
	}
	return req, err
}

func readPdfApplyTemplate(r *http.Request) (pdfApplyRequest, error) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" {
		return pdfApplyRequest{}, pdfApplyClientError{code: "invalid_multipart", message: "Expected multipart form data"}
	}

	reader, err := r.MultipartReader()
	if err != nil {
		return pdfApplyRequest{}, pdfApplyClientError{code: "invalid_multipart", message: "Expected multipart form data"}
	}

	var req pdfApplyRequest
	seenTemplate := false
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return pdfApplyRequest{}, err
		}
		if err := readPdfApplyPart(part, &req, &seenTemplate); err != nil {
			_ = part.Close()
			return pdfApplyRequest{}, err
		}
		_ = part.Close()
	}

	if !seenTemplate {
		return pdfApplyRequest{}, pdfApplyClientError{code: "missing_template", message: "A template PDF file is required"}
	}
	return req, nil
}

func readPdfApplyPart(part *multipart.Part, req *pdfApplyRequest, seenTemplate *bool) error {
	switch part.FormName() {
	case pdfApplyTemplateFormName:
		if *seenTemplate {
			return pdfApplyClientError{code: "invalid_multipart", message: "Only one template file is allowed"}
		}
		*seenTemplate = true
		data, err := io.ReadAll(io.LimitReader(part, maxPdfApplyTemplateBytes+1))
		if err != nil {
			return err
		}
		if len(data) == 0 {
			return pdfApplyClientError{code: "missing_template", message: "A template PDF file is required"}
		}
		if len(data) > maxPdfApplyTemplateBytes {
			return errPdfApplyTooLarge
		}
		req.template = data
	case pdfApplyValuesFormName:
		values, err := readPdfApplyValues(part)
		if err != nil {
			return err
		}
		req.values = values
	case pdfApplyScanTextFormName:
		scanText, err := readPdfApplyValues(part)
		if err != nil {
			return err
		}
		req.scanText = scanText
	default:
		// Ignore unknown fields for forward compatibility.
	}
	return nil
}

func readPdfApplyValues(part io.Reader) (map[string]string, error) {
	raw, err := io.ReadAll(io.LimitReader(part, maxPdfApplyValuesBytes+1))
	if err != nil {
		return nil, err
	}
	if len(raw) == 0 {
		return nil, pdfApplyClientError{code: "missing_values", message: "Translation values are required"}
	}
	if len(raw) > maxPdfApplyValuesBytes {
		return nil, pdfApplyClientError{code: "values_too_large", message: "Translation values are too large"}
	}
	var values map[string]string
	if err := json.Unmarshal(raw, &values); err != nil {
		return nil, pdfApplyClientError{code: "invalid_values", message: "Translation values must be a JSON object"}
	}
	return values, nil
}

type pdfApplyClientError struct {
	code    string
	message string
}

func (e pdfApplyClientError) Error() string {
	return e.message
}

var errPdfApplyTooLarge = errors.New("pdf apply request too large")

func writePdfApplyError(w http.ResponseWriter, r *http.Request, err error) {
	var client pdfApplyClientError
	if errors.As(err, &client) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": client.code, "message": client.message})
		return
	}
	if errors.Is(err, errPdfApplyTooLarge) {
		writePayloadTooLarge(w, r)
		return
	}
	switch {
	case errors.Is(err, translationfileparser.ErrPDFMalformed),
		errors.Is(err, translationfileparser.ErrPDFEncrypted),
		errors.Is(err, translationfileparser.ErrPDFNoTextLayer):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{
			"error":   "pdf_invalid",
			"message": "The PDF could not be read as a translation template.",
		})
	case errors.Is(err, translationfileparser.ErrPDFScriptUnsupported):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{
			"error":   "pdf_script_unsupported",
			"message": "The target text uses a script this PDF export does not support.",
		})
	default:
		noteRequest(r, "code", "internal_error", "reason", err.Error())
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error":   "pdf_export_failed",
			"message": "Could not write translations into the PDF.",
		})
	}
}
