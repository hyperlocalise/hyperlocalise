package main

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

const (
	// The source file matches the largest project upload. Translations and sentence source
	// texts sit outside that budget, since a fully translated catalog roughly doubles it.
	maxTranslationFileRenderSourceBytes   = largeStringFileMaxBytes
	maxTranslationFileRenderRequestBytes  = 128 << 20
	maxTranslationFileRenderOverheadBytes = 1 << 20
	maxTranslationFileRenderBodyBytes     = maxTranslationFileRenderSourceBytes +
		maxTranslationFileRenderRequestBytes +
		maxTranslationFileRenderOverheadBytes
	translationFileRenderSourceFormName  = "source"
	translationFileRenderRequestFormName = "request"
)

// translationFileRenderRequest is the "request" part; the source file is its own part.
type translationFileRenderRequest struct {
	SourcePath   string `json:"sourcePath"`
	SourceLocale string `json:"sourceLocale"`
	TargetLocale string `json:"targetLocale"`
	// Values maps each translated key to its text. Untranslated keys are left out.
	Values map[string]string `json:"values"`
	// SourceSpans maps every SRX span key of the file to its source text.
	SourceSpans map[string]string `json:"sourceSpans"`
	// SkipUntranslated leaves keys with no (complete) translation out of the file instead
	// of keeping their source text. JSON, JSONC and YAML only.
	SkipUntranslated bool `json:"skipUntranslated"`
	// ApprovedKeys names the approved values. Trados and memoQ files record it on the segment.
	ApprovedKeys []string `json:"approvedKeys"`
}

var (
	errTranslationFileRenderTooLarge = errors.New("translation file render request too large")
	errTranslationFileRenderInvalid  = errors.New("invalid render request")
)

// renderTranslationFile writes translations into the caller's copy of a source file and
// returns the result in the source file's own format.
func (h *handler) renderTranslationFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, maxTranslationFileRenderBodyBytes)
	release, ok := admitTranslationFile(w, r)
	if !ok {
		return
	}
	defer release()
	source, req, err := readTranslationFileRenderRequest(r)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) || errors.Is(err, errTranslationFileRenderTooLarge) {
			writePayloadTooLarge(w, r)
			return
		}
		writeBadRequest(w, r, "invalid render request")
		return
	}
	if strings.TrimSpace(req.SourcePath) == "" {
		writeBadRequest(w, r, "source path required")
		return
	}
	if strings.TrimSpace(req.TargetLocale) == "" {
		writeBadRequest(w, r, "target locale required")
		return
	}

	values := segmentedit.ExpandValues(req.Values, req.SourceSpans)
	// Joined segments are cut back into their paragraphs and spans are joined first, so a key with any untranslated span counts as untranslated.
	content, unmatched, err := translationfileparser.MarshalTargetFromSourceWithOptions(
		req.SourcePath, source, values, req.SourceLocale, req.TargetLocale,
		translationfileparser.TargetFromSourceOptions{SkipUntranslated: req.SkipUntranslated, ApprovedKeys: req.ApprovedKeys},
	)
	if errors.Is(err, translationfileparser.ErrSkipUntranslatedUnsupported) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":   "skip_untranslated_unsupported",
			"message": "untranslated strings can only be left out of JSON, JSONC and YAML files",
		})
		return
	}
	if errors.Is(err, translationfileparser.ErrTargetFormatUnsupported) {
		writeBadRequest(w, r, "unsupported file type")
		return
	}
	if err != nil {
		// The parser's message can quote the file, so it stays out of the response and the log.
		noteRequest(r, "code", "render_failed", "extension", strings.ToLower(filepath.Ext(req.SourcePath)))
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":   "render_failed",
			"message": "the source file could not be written with these translations",
		})
		return
	}

	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// Translations whose key the file does not have; the web falls back on any.
	w.Header().Set("X-Hyperlocalise-Export-Warning-Count", strconv.Itoa(unmatched))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(content)
}

// readTranslationFileRenderRequest reads the "source" file part and the "request" JSON
// part. Unknown parts and fields are ignored, so a newer web server can add them.
func readTranslationFileRenderRequest(r *http.Request) ([]byte, translationFileRenderRequest, error) {
	var req translationFileRenderRequest
	source, err := readTranslationFileForm(r, &req)
	return source, req, err
}

// readTranslationFileForm reads the "source" file part and decodes the "request" JSON part
// into req. Unknown parts and fields are ignored.
func readTranslationFileForm(r *http.Request, req any) ([]byte, error) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" {
		return nil, errTranslationFileRenderInvalid
	}
	reader, err := r.MultipartReader()
	if err != nil {
		return nil, errTranslationFileRenderInvalid
	}

	var source []byte
	seenSource, seenRequest := false, false
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		switch part.FormName() {
		case translationFileRenderSourceFormName:
			if seenSource {
				err = errTranslationFileRenderInvalid
				break
			}
			seenSource = true
			source, err = readTranslationFileRenderPart(part, maxTranslationFileRenderSourceBytes)
		case translationFileRenderRequestFormName:
			if seenRequest {
				err = errTranslationFileRenderInvalid
				break
			}
			seenRequest = true
			var raw []byte
			raw, err = readTranslationFileRenderPart(part, maxTranslationFileRenderRequestBytes)
			if err == nil && json.Unmarshal(raw, req) != nil {
				err = errTranslationFileRenderInvalid
			}
		}
		_ = part.Close()
		if err != nil {
			return nil, err
		}
	}
	if !seenSource || !seenRequest {
		return nil, errTranslationFileRenderInvalid
	}
	return source, nil
}

func readTranslationFileRenderPart(part io.Reader, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(part, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errTranslationFileRenderTooLarge
	}
	return data, nil
}
