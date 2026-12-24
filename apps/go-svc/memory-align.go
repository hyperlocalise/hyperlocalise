package main

import (
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/filealign"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

const (
	// Keep in step with MEMORY_ALIGN_MAX_BYTES in apps/hyperlocalise-web/src/lib/memory/align-files.ts.
	memoryAlignMaxFileBytes = 10 << 20
	memoryAlignBodyLimit    = 2*memoryAlignMaxFileBytes + 1<<20
	memoryAlignMaxFieldSize = 200
	// memoryAlignWorkers is how many alignments one task runs at a time. A long pair of documents
	// keeps a core busy for seconds.
	memoryAlignWorkers = 2
)

var memoryAlignSlots = make(chan struct{}, memoryAlignWorkers)

type memoryAlignRequest struct {
	source, target filealign.File
	segmentation   filealign.Segmentation
}

// alignMemoryFilesHandler pairs the texts of a source file and its translation. It saves nothing:
// the caller reviews the pairs, and imports them as a CSV file like any other.
func (api *memoryAPI) alignMemoryFilesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "import", true, true); denied {
		return nil, 0, err
	}
	request, err := readMemoryAlignRequest(r)
	if err != nil {
		return nil, 0, err
	}
	select {
	case memoryAlignSlots <- struct{}{}:
		defer func() { <-memoryAlignSlots }()
	case <-r.Context().Done():
		return nil, 0, memoryFailure(503, "memory_align_busy", "Other files are being aligned. Try again in a moment.")
	}
	rows, err := filealign.Align(request.source, request.target, request.segmentation)
	if err != nil {
		return nil, 0, memoryAlignFailure(err)
	}
	return map[string]any{
		"sourceLocale": request.source.Locale,
		"targetLocale": request.target.Locale,
		"rows":         rows,
	}, 200, nil
}

func readMemoryAlignRequest(r *http.Request) (memoryAlignRequest, error) {
	request := memoryAlignRequest{segmentation: filealign.SegmentationParagraph}
	if !isMultipartRequest(r) {
		return request, invalidMemory()
	}
	reader, err := r.MultipartReader()
	if err != nil {
		return request, invalidMemory()
	}
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return request, memoryAlignReadFailure(err)
		}
		err = readMemoryAlignPart(part, &request)
		_ = part.Close()
		if err != nil {
			return request, err
		}
	}
	if request.source.Content == nil || request.target.Content == nil {
		return request, invalidMemory()
	}
	for _, file := range []*filealign.File{&request.source, &request.target} {
		locale, ok := parseCanonicalLocale(file.Locale)
		if !ok {
			return request, memoryFailure(400, "invalid_locale", "Choose the language of each file")
		}
		file.Locale = locale
	}
	if strings.EqualFold(request.source.Locale, request.target.Locale) {
		return request, memoryFailure(400, "memory_align_same_locale", "The two files need different languages")
	}
	return request, nil
}

func readMemoryAlignPart(part *multipart.Part, request *memoryAlignRequest) error {
	name := part.FormName()
	switch name {
	case "source", "target":
		content, err := io.ReadAll(io.LimitReader(part, memoryAlignMaxFileBytes+1))
		if err != nil {
			return memoryAlignReadFailure(err)
		}
		if len(content) > memoryAlignMaxFileBytes {
			return memoryAlignTooLarge()
		}
		file := &request.source
		if name == "target" {
			file = &request.target
		}
		file.Name, file.Content = part.FileName(), content
	case "sourceLocale", "targetLocale", "segmentation":
		raw, err := io.ReadAll(io.LimitReader(part, memoryAlignMaxFieldSize+1))
		if err != nil {
			return memoryAlignReadFailure(err)
		}
		if len(raw) > memoryAlignMaxFieldSize {
			return invalidMemory()
		}
		value := strings.TrimSpace(string(raw))
		switch name {
		case "sourceLocale":
			request.source.Locale = value
		case "targetLocale":
			request.target.Locale = value
		default:
			request.segmentation = filealign.Segmentation(value)
			if request.segmentation != filealign.SegmentationParagraph && request.segmentation != filealign.SegmentationSentence {
				return invalidMemory()
			}
		}
	}
	return nil
}

func memoryAlignTooLarge() error {
	return memoryFailure(413, "memory_align_file_too_large", "Each file can be up to 10 MB")
}

func memoryAlignReadFailure(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return memoryAlignTooLarge()
	}
	return invalidMemory()
}

// memoryAlignFailure says what is wrong, and with which file.
func memoryAlignFailure(err error) error {
	if errors.Is(err, filealign.ErrDifferentKinds) {
		return memoryFailure(422, "memory_align_different_kinds", "One file is a document and the other has keys. Choose two documents, or two files with keys.")
	}
	var fileErr *filealign.FileError
	if !errors.As(err, &fileErr) {
		return err
	}
	name := "The " + fileErr.Side + " file"
	code, message := "memory_align_unreadable", name+" can't be read. Check that it is not damaged and that its extension is right."
	switch {
	case errors.Is(err, filealign.ErrUnsupported):
		code, message = "memory_align_unsupported", name+" has a type that can't be aligned."
	case errors.Is(err, filealign.ErrNoText), errors.Is(err, translationfileparser.ErrPDFNoTextLayer):
		code, message = "memory_align_no_text", name+" has no text to align."
	case errors.Is(err, filealign.ErrTooManySegments):
		code, message = "memory_align_too_many_texts", name+" has too many texts. Split it into smaller files."
	case errors.Is(err, translationfileparser.ErrPDFEncrypted):
		code, message = "memory_align_encrypted", name+" is protected with a password."
	}
	return memoryFailureDetails(422, code, message, map[string]any{"file": fileErr.Side})
}
