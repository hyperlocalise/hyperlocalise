package entrysplit

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// ExtractOptions are the inputs of `hl entries` besides the file itself.
type ExtractOptions struct {
	SourceLocale string
	Locale       string
	// SRX is a built-in template name or a path to an SRX 2.0 file; SRXDocument, when set,
	// is used instead.
	SRX           string
	SRXDocument   *srx.Document
	ImportOptions translationfileparser.ImportOptions
}

// ExtractEntries reads a source file the way `hl entries` does without `--source`: document
// formats through their document model, every other format through the parser strategy, then
// SRX splitting. Ingest keys a file from this output, so a caller that must predict what ingest
// reads (go-svc's extract route) calls this instead of keeping its own copy.
func ExtractEntries(
	path string,
	content []byte,
	opts ExtractOptions,
) (map[string]translationfileparser.EntriesCommandOutputValue, error) {
	entries, err := extractEntries(path, content, opts)
	if err != nil {
		return nil, err
	}
	if err := checkReadableText(path, content, entries); err != nil {
		return nil, err
	}
	return entries, nil
}

func extractEntries(
	path string,
	content []byte,
	opts ExtractOptions,
) (map[string]translationfileparser.EntriesCommandOutputValue, error) {
	doc := opts.SRXDocument
	if doc == nil {
		var err error
		doc, err = CompileSpec(opts.SRX)
		if err != nil {
			return nil, err
		}
	}

	if translationfileparser.IsMarkdownDocumentExtension(path) {
		parsed := translationfileparser.ParseMarkdownDocumentIR(content, translationfileparser.IsMarkdownDocumentMDX(path))
		return EncodeDocumentEntries(parsed, path, content, opts.Locale, doc)
	}
	if translationfileparser.IsAsciiDocDocumentExtension(path) {
		return EncodeDocumentEntries(translationfileparser.ParseAsciiDocDocumentIR(content), path, content, opts.Locale, doc)
	}
	if translationfileparser.IsPlainTextDocumentExtension(path) {
		return EncodeDocumentEntries(translationfileparser.ParsePlainTextDocumentIR(content), path, content, opts.Locale, doc)
	}

	strategy := translationfileparser.NewDefaultStrategy()
	entries, err := strategy.ParseIngestEntriesWithOptions(path, content, opts.SourceLocale, opts.Locale, opts.ImportOptions)
	if err != nil {
		return nil, err
	}
	entries, _, err = ApplyToIngestEntries(doc, path, ParserModeForSource(path, content), opts.Locale, entries)
	if err != nil {
		return nil, err
	}
	return translationfileparser.EncodeEntriesCommandOutput(entries), nil
}

// EncodeDocumentEntries is the `hl entries` output of a parsed document, split by doc when set.
func EncodeDocumentEntries(
	parsed translationfileparser.ParsedDocument,
	path string,
	content []byte,
	locale string,
	doc *srx.Document,
) (map[string]translationfileparser.EntriesCommandOutputValue, error) {
	entries := parsed.IngestEntries()
	if entries == nil {
		entries = map[string]translationfileparser.IngestEntry{}
	}
	entries, _, err := ApplyToIngestEntries(doc, path, ParserModeForSource(path, content), locale, entries)
	if err != nil {
		return nil, err
	}
	return translationfileparser.EncodeDocumentEntriesCommandOutputFromEntries(parsed, entries), nil
}

// ParserModeForSource classifies a source file the same way hl run does (including strict
// FormatJS JSON), for SRX splitting.
func ParserModeForSource(path string, content []byte) string {
	normalized := strings.ToLower(filepath.ToSlash(strings.TrimSpace(path)))
	switch {
	case strings.HasSuffix(normalized, ".arb"):
		return "arb"
	case strings.HasSuffix(normalized, ".php"):
		return "php_array"
	case translationfileparser.IsAndroidStringResourcePath(path):
		return "android_xml"
	case strings.HasSuffix(normalized, ".json"):
		if isStrictFormatJSON(content) {
			return "formatjs"
		}
		return "json"
	default:
		return "other"
	}
}

func isStrictFormatJSON(content []byte) bool {
	// FormatJS JSON keys require defaultMessage; skipping unmarshal for non-FormatJS JSON saves
	// hundreds of map/interface allocations per file parse.
	if !bytes.Contains(content, []byte("defaultMessage")) {
		return false
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		return false
	}
	if len(payload) == 0 {
		return false
	}
	for _, value := range payload {
		message, ok := value.(map[string]any)
		if !ok {
			return false
		}
		raw, ok := message["defaultMessage"]
		if !ok {
			return false
		}
		if _, ok := raw.(string); !ok {
			return false
		}
	}
	return true
}
