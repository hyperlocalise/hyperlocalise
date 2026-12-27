// Package textextract converts uploaded documents into searchable plain text.
package textextract

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	ErrInvalidInput      = errors.New("invalid extraction input")
	ErrTooLarge          = errors.New("document exceeds extraction size limit")
	ErrUnsupportedFormat = errors.New("unsupported document format")
	ErrNoText            = errors.New("document contains no extractable text")
	ErrEncrypted         = errors.New("document is encrypted")
	ErrMalformed         = errors.New("document is malformed")
	// ErrVisionOff means only the vision recognizer can read the document, and the caller kept
	// the document from it. The same document may be readable later.
	ErrVisionOff = errors.New("document needs vision, which is switched off")
)

// Format is the detected document type, independent of the declared MIME type.
type Format string

const (
	FormatMarkdown Format = "markdown"
	FormatText     Format = "text"
	FormatPDF      Format = "pdf"
	FormatDOCX     Format = "docx"
	FormatImage    Format = "image"
)

// Method records how text was produced so callers can surface OCR provenance.
type Method string

const (
	MethodNative Method = "native"
	MethodVision Method = "vision"
)

const (
	DefaultMaxBytes = 32 << 20
	DefaultMaxRunes = 50000
	DefaultMaxPages = 500
	// A page with fewer letters or digits than this lacks meaningful native text.
	minNativePDFLettersPerPage = 16
	sniffBytes                 = 512
)

// Input is one uploaded file. Filename and ContentType are hints only.
type Input struct {
	Filename    string
	ContentType string
	Body        io.Reader
	// NoVision keeps the document from the vision recognizer. An image, or a PDF whose native text
	// is blank, then returns ErrVisionOff. Sparse native PDF text is kept.
	NoVision bool
}

// Result is normalized UTF-8 text with LF line endings.
type Result struct {
	Text      string `json:"text"`
	Format    Format `json:"format"`
	MediaType string `json:"mediaType"`
	Method    Method `json:"method"`
	Pages     int    `json:"pages,omitempty"`
	Truncated bool   `json:"truncated"`
	// VisionUsage is what the recognizer's model call used. It is nil for native text, and when the
	// model did not report it.
	VisionUsage *VisionUsage `json:"-"`
}

// VisionUsage is the tokens of one recognizer call. CachedTokens are part of InputTokens, and
// ReasoningTokens are part of OutputTokens.
type VisionUsage struct {
	Model string
	// ResponseID is the provider's ID of the call.
	ResponseID      string
	InputTokens     int64
	OutputTokens    int64
	CachedTokens    int64
	ReasoningTokens int64
}

// Media is a binary document passed to a vision recognizer.
type Media struct {
	Filename  string
	MediaType string
	Data      []byte
}

// Recognizer transcribes images and scanned PDFs. Implementations must not
// retain Data after returning.
type Recognizer interface {
	Recognize(context.Context, Media) (Recognition, error)
}

// Recognition is a recognizer's answer.
type Recognition struct {
	Text string
	// Truncated means the model ran out of output tokens before the end of the document.
	Truncated bool
	Usage     *VisionUsage
}

// Options bounds untrusted input. Zero values select the package defaults.
type Options struct {
	MaxBytes int64
	MaxRunes int
	MaxPages int
	// PDFWorkers bounds concurrent PDF parses; further calls wait for a worker.
	PDFWorkers int
	// Vision is optional. Without it, images and PDFs whose native text is blank
	// return ErrNoText. Sparse native PDF text is kept.
	Vision Recognizer
}

// Extractor is safe for concurrent use. Call Close to release PDF workers.
type Extractor struct {
	maxBytes int64
	maxRunes int
	maxPages int
	vision   Recognizer
	pdf      *pdfEngine
}

// New applies defaults and returns an extractor. PDFium starts on the first PDF.
func New(opts Options) *Extractor {
	workers := opts.PDFWorkers
	if workers <= 0 {
		workers = DefaultPDFWorkers
	}
	e := &Extractor{maxBytes: opts.MaxBytes, maxRunes: opts.MaxRunes, maxPages: opts.MaxPages, vision: opts.Vision, pdf: &pdfEngine{workers: workers}}
	if e.maxBytes <= 0 {
		e.maxBytes = DefaultMaxBytes
	}
	if e.maxRunes <= 0 {
		e.maxRunes = DefaultMaxRunes
	}
	if e.maxPages <= 0 {
		e.maxPages = DefaultMaxPages
	}
	return e
}

// Close stops PDF workers. Extract fails for PDFs after Close.
func (e *Extractor) Close() error { return e.pdf.close() }

// Extract reads at most MaxBytes from Body and returns its text.
func (e *Extractor) Extract(ctx context.Context, in Input) (Result, error) {
	if in.Body == nil {
		return Result{}, ErrInvalidInput
	}
	data, err := io.ReadAll(io.LimitReader(in.Body, e.maxBytes+1))
	if err != nil {
		return Result{}, fmt.Errorf("read document: %w", err)
	}
	if int64(len(data)) > e.maxBytes {
		return Result{}, ErrTooLarge
	}
	if len(data) == 0 {
		return Result{}, ErrNoText
	}
	format, mediaType, err := Detect(in.Filename, in.ContentType, data)
	if err != nil {
		return Result{}, err
	}
	result := Result{Format: format, MediaType: mediaType, Method: MethodNative}
	var text string
	cut := false
	switch format {
	case FormatMarkdown, FormatText:
		text = string(data)
	case FormatDOCX:
		text, err = extractDOCX(data, e.maxBytes)
	case FormatPDF:
		var scanned bool
		text, result.Pages, scanned, err = e.pdf.extract(ctx, data, e.maxPages)
		// One sparse page is enough: a text-heavy neighbour must not hide it.
		// Replace the layer only when a recognizer can transcribe the scan.
		if err == nil && e.vision != nil && scanned {
			if !in.NoVision {
				text, cut, result.VisionUsage, err = e.recognize(ctx, in.Filename, mediaType, data)
				result.Method = MethodVision
			} else if strings.TrimSpace(normalize(text)) == "" {
				return Result{}, ErrVisionOff
			}
		}
	case FormatImage:
		if in.NoVision && e.vision != nil {
			return Result{}, ErrVisionOff
		}
		text, cut, result.VisionUsage, err = e.recognize(ctx, in.Filename, mediaType, data)
		result.Method = MethodVision
	}
	if err != nil {
		return Result{}, err
	}
	result.Text, result.Truncated = truncateRunes(normalize(text), e.maxRunes)
	result.Truncated = result.Truncated || cut
	if strings.TrimSpace(result.Text) == "" {
		return Result{}, ErrNoText
	}
	return result, nil
}

func (e *Extractor) recognize(ctx context.Context, filename, mediaType string, data []byte) (string, bool, *VisionUsage, error) {
	if e.vision == nil {
		return "", false, nil, ErrNoText
	}
	recognized, err := e.vision.Recognize(ctx, Media{Filename: path.Base(filename), MediaType: mediaType, Data: data})
	if err != nil {
		return "", false, nil, fmt.Errorf("recognize document: %w", err)
	}
	return recognized.Text, recognized.Truncated, recognized.Usage, nil
}

var imageMediaTypes = map[string]bool{"image/png": true, "image/jpeg": true, "image/gif": true, "image/webp": true}

// Detect trusts content signatures over hints, so a renamed binary cannot be
// indexed as text. Hints choose between markdown and plain text, and name a
// damaged or encrypted DOCX, so that extraction can say what is wrong with it.
func Detect(filename, contentType string, data []byte) (Format, string, error) {
	if bytes.HasPrefix(data, []byte("%PDF-")) {
		return FormatPDF, "application/pdf", nil
	}
	sniffed := http.DetectContentType(data[:min(len(data), sniffBytes)])
	if imageMediaTypes[sniffed] {
		return FormatImage, sniffed, nil
	}
	ext := strings.ToLower(path.Ext(filename))
	declared := strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0]))
	if (sniffed == "application/zip" && isDOCX(data)) || ((ext == ".docx" || declared == docxMediaType) && isUnreadableDOCX(data)) {
		return FormatDOCX, docxMediaType, nil
	}
	if !strings.HasPrefix(sniffed, "text/plain") || !utf8.Valid(data) {
		return "", "", ErrUnsupportedFormat
	}
	if ext == ".md" || ext == ".markdown" || declared == "text/markdown" || declared == "text/x-markdown" {
		return FormatMarkdown, "text/markdown", nil
	}
	if ext == ".adoc" || ext == ".asciidoc" || ext == ".asc" || declared == "text/asciidoc" || declared == "text/x-asciidoc" {
		return FormatMarkdown, "text/asciidoc", nil
	}
	return FormatText, "text/plain", nil
}

func pageLacksMeaningfulText(text string) bool {
	letters := 0
	for _, r := range text {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			letters++
		}
	}
	return letters < minNativePDFLettersPerPage
}

// normalize strips a BOM, NUL and non-printing controls and collapses runs of
// blank lines so chunking sees stable paragraph boundaries.
func normalize(text string) string {
	text = strings.TrimPrefix(text, "\uFEFF")
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	var b strings.Builder
	b.Grow(len(text))
	newlines := 0
	for _, r := range text {
		if r == utf8.RuneError || (unicode.IsControl(r) && r != '\n' && r != '\t') {
			continue
		}
		if r == '\n' {
			newlines++
			if newlines > 2 {
				continue
			}
		} else {
			newlines = 0
		}
		b.WriteRune(r)
	}
	lines := strings.Split(b.String(), "\n")
	for i, line := range lines {
		lines[i] = strings.TrimRight(line, " \t")
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}

func truncateRunes(text string, limit int) (string, bool) {
	n := 0
	for i := range text {
		if n == limit {
			return strings.TrimSpace(text[:i]), true
		}
		n++
	}
	return text, false
}
