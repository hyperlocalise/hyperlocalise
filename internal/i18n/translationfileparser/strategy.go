package translationfileparser

import (
	"fmt"
	"path/filepath"
	"strings"
)

const (
	hexDigits      = "0123456789ABCDEF"
	hexDigitsLower = "0123456789abcdef"
)

// Parser parses translation file content into key/value pairs.
type Parser interface {
	Parse(content []byte) (map[string]string, error)
}

// ContextParser optionally returns per-entry context that can be used to enrich prompts.
// The returned map key must match message keys from Parse.
type ContextParser interface {
	ParseWithContext(content []byte) (map[string]string, map[string]string, error)
}

type pathAwareParser interface {
	parseWithPath(path string, content []byte) (map[string]string, map[string]string, error)
}

// Strategy selects a parser based on file extension.
type Strategy struct {
	parsersByExt map[string]Parser
}

// NewDefaultStrategy returns a strategy preconfigured for supported locale file formats.
func NewDefaultStrategy() *Strategy {
	// BOLT OPTIMIZATION: Use a pre-allocated map to avoid re-allocations
	// during initialization. We use assignments for static extensions and
	// a loop for JSTSLocaleModuleExts to maintain correctness and DRY.
	parsers := make(map[string]Parser, 40+len(JSTSLocaleModuleExts))
	parsers[".json"] = JSONParser{}
	parsers[".jsonc"] = JSONCParser{}
	parsers[".yaml"] = YAMLParser{}
	parsers[".yml"] = YAMLParser{}
	parsers[".arb"] = ARBParser{}
	parsers[".xlf"] = XLIFFParser{}
	parsers[".xlif"] = XLIFFParser{}
	parsers[".xliff"] = XLIFFParser{}
	parsers[".sdlxliff"] = BilingualDocumentParser{}
	parsers[".mqxliff"] = BilingualDocumentParser{}
	parsers[".mqxlz"] = BilingualDocumentParser{}
	parsers[".po"] = POFileParser{}
	parsers[".pot"] = POFileParser{}
	parsers[".html"] = HTMLParser{}
	parsers[".htm"] = HTMLParser{}
	parsers[".liquid"] = LiquidParser{}
	parsers[".md"] = MarkdownParser{MDX: false}
	parsers[".mdx"] = MarkdownParser{MDX: true}
	parsers[".markdown"] = MarkdownParser{MDX: false}
	parsers[".mdown"] = MarkdownParser{MDX: false}
	parsers[".mkdn"] = MarkdownParser{MDX: false}
	parsers[".mdwn"] = MarkdownParser{MDX: false}
	parsers[".mkd"] = MarkdownParser{MDX: false}
	parsers[".adoc"] = AsciiDocParser{}
	parsers[".asciidoc"] = AsciiDocParser{}
	parsers[".asc"] = AsciiDocParser{}
	parsers[".strings"] = AppleStringsParser{}
	parsers[".stringsdict"] = AppleStringsdictParser{}
	parsers[".xcstrings"] = XCStringsParser{}
	parsers[".csv"] = CSVParser{}
	parsers[".tsv"] = CSVParser{Delimiter: '\t'}
	parsers[".toml"] = TOMLParser{}
	parsers[".php"] = PHPArrayParser{}
	parsers[".ftl"] = FluentParser{}
	parsers[".xml"] = XMLParser{}
	parsers[".resx"] = GenericXMLParser{}
	parsers[".resw"] = GenericXMLParser{}
	parsers[".properties"] = JavaPropertiesParser{}
	parsers[".ini"] = INIParser{}
	parsers[".srt"] = SubtitleParser{Kind: SubtitleSRT}
	parsers[".vtt"] = SubtitleParser{Kind: SubtitleVTT}
	parsers[".sbv"] = SubtitleParser{Kind: SubtitleSBV}
	parsers[".svg"] = SVGParser{}
	parsers[".lottie"] = DotLottieParser{}
	parsers[".xlsx"] = XLSXParser{}
	parsers[".docx"] = DOCXParser{}
	parsers[".pptx"] = PPTXParser{}
	parsers[".pdf"] = PDFParser{}
	parsers[".txt"] = PlainTextParser{}

	for _, ext := range JSTSLocaleModuleExts {
		parsers[ext] = JSTSLocaleModuleParser{}
	}
	parsers[".ts"] = TSFileParser{}

	return &Strategy{parsersByExt: parsers}
}

// XMLParser routes Android string resource XML files to the Android-specific
// parser and all other .xml files to the generic XML locale parser.
type XMLParser struct{}

func (p XMLParser) Parse(content []byte) (map[string]string, error) {
	return GenericXMLParser{}.Parse(content)
}

func (p XMLParser) parseWithPath(path string, content []byte) (map[string]string, map[string]string, error) {
	if IsAndroidStringResourcePath(path) {
		return AndroidXMLResourcesParser{}.parseWithPath(path, content)
	}
	return GenericXMLParser{}.ParseWithContext(content)
}

// Register binds a parser to a file extension.
func (s *Strategy) Register(ext string, parser Parser) {
	if s.parsersByExt == nil {
		s.parsersByExt = map[string]Parser{}
	}

	normalizedExt := strings.ToLower(strings.TrimSpace(ext))
	if normalizedExt == "" {
		return
	}
	if !strings.HasPrefix(normalizedExt, ".") {
		normalizedExt = "." + normalizedExt
	}

	s.parsersByExt[normalizedExt] = parser
}

// Parse resolves a parser from the file path extension and parses content.
func (s *Strategy) Parse(path string, content []byte) (map[string]string, error) {
	values, _, err := s.ParseWithContext(path, content)
	if err != nil {
		return nil, err
	}

	return values, nil
}

// ParseSource parses a source catalog. Multi-column CSV/TSV files use
// sourceLocale to select the matching header instead of the first value column,
// and Excel workbooks use it to find multilingual sheets.
func (s *Strategy) ParseSource(path string, content []byte, sourceLocale string) (map[string]string, map[string]string, error) {
	sourceLocale = strings.TrimSpace(sourceLocale)
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	if ext == ".xlsx" {
		values, entryContext, err := ParseXLSXLocaleWithContext(content, sourceLocale, sourceLocale)
		if err != nil {
			return nil, nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, entryContext, nil
	}
	if sourceLocale != "" && (ext == ".csv" || ext == ".tsv") {
		values, err := s.ParseWithLocale(path, content, sourceLocale)
		if err != nil {
			return nil, nil, err
		}
		delimiter := rune(0)
		if ext == ".tsv" {
			delimiter = '\t'
		}
		entryContext, err := unityContext(content, delimiter, sourceLocale, true)
		if err != nil {
			return nil, nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, entryContext, nil
	}
	return s.parseWithContext(path, content)
}

// ParseSourceWithImportOptions is ParseSource for a file with import filters. A file whose
// own filters are active (JSON or JSONC with JSON filters, HTML with HTML filters, a
// workbook with an Excel column scheme, or a document with alternative text) is read as ingest reads it, so a run translates the
// strings ingest stored under the same keys, each with its context and character limit as
// translator context. Every other file is read by ParseSource.
func (s *Strategy) ParseSourceWithImportOptions(path string, content []byte, sourceLocale string, opts ImportOptions) (map[string]string, map[string]string, error) {
	fileOpts, ok := activeImportOptionsForPath(path, opts)
	if !ok {
		return s.ParseSource(path, content, sourceLocale)
	}
	entries, err := s.ParseIngestEntriesWithOptions(path, content, sourceLocale, sourceLocale, fileOpts)
	if err != nil {
		return nil, nil, err
	}
	values := make(map[string]string, len(entries))
	var entryContext map[string]string
	for key, entry := range entries {
		values[key] = entry.Text
		if context := importedEntryContext(entry); context != "" {
			if entryContext == nil {
				entryContext = map[string]string{}
			}
			entryContext[key] = context
		}
	}
	return values, entryContext, nil
}

// activeImportOptionsForPath returns only the part of opts that applies to path's format,
// and whether that part is active.
func activeImportOptionsForPath(path string, opts ImportOptions) (ImportOptions, bool) {
	switch strings.ToLower(filepath.Ext(strings.TrimSpace(path))) {
	case ".json", ".jsonc":
		return ImportOptions{JSON: opts.JSON}, opts.JSON.active()
	case ".html", ".htm":
		return ImportOptions{HTML: opts.HTML}, opts.HTML.active()
	case ".xlsx":
		return ImportOptions{Excel: opts.Excel}, opts.Excel.active() || opts.Excel.HeadersFooters
	case ".docx", ".pptx":
		return ImportOptions{Office: opts.Office}, opts.Office.AltText
	default:
		return ImportOptions{}, false
	}
}

// importedEntryContext is an entry's context with its character limit and the format an
// import subfilter marked it with, the translator note for a string read through import
// filters.
func importedEntryContext(entry IngestEntry) string {
	parts := []string{strings.TrimSpace(entry.Context)}
	if entry.MaxLength > 0 {
		parts = append(parts, fmt.Sprintf("Maximum length: %d characters.", entry.MaxLength))
	}
	switch entry.Format {
	case "icu":
		parts = append(parts, "This string is ICU MessageFormat: keep its arguments and its plural and select keywords unchanged, and translate only the message text.")
	case "html":
		parts = append(parts, "This string contains HTML: keep its tags and attributes unchanged, and translate only the text.")
	}
	return joinParserContext(parts...)
}

// ParseWithLocale parses content for a specific target locale when the format
// stores multiple locales in one file (for example Apple .xcstrings catalogs or
// multi-column CSV files). For other formats, locale is ignored and Parse is used.
func (s *Strategy) ParseWithLocale(path string, content []byte, locale string) (map[string]string, error) {
	locale = strings.TrimSpace(locale)
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	if locale == "" {
		return s.Parse(path, content)
	}
	if ext == ".xcstrings" {
		values, err := ParseXCStringsLocale(content, locale)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, nil
	}
	if ext == ".csv" {
		values, err := ParseCSVLocale(content, locale)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, nil
	}
	if ext == ".tsv" {
		values, err := ParseTSVLocale(content, locale)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, nil
	}
	if ext == ".xlsx" {
		values, err := ParseXLSXLocale(content, locale, locale)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, nil
	}

	return s.Parse(path, content)
}

// ParseWithContext resolves a parser from the file path extension and parses content.
// Some parser implementations may return additional per-entry context (for example,
// FormatJS/ARB descriptions).
func (s *Strategy) ParseWithContext(path string, content []byte) (map[string]string, map[string]string, error) {
	return s.parseWithContext(path, content)
}

// ParseIngestEntries resolves a parser from the file path extension and returns entries
// enriched with optional import metadata such as max-length limits and parser context.
func (s *Strategy) ParseIngestEntries(path string, content []byte, locale string) (map[string]IngestEntry, error) {
	return s.ParseIngestEntriesWithSourceLocale(path, content, "", locale)
}

// ParseIngestEntriesWithSourceLocale is ParseIngestEntries for formats that
// read a locale column relative to a source column, such as .xlsx. An empty
// sourceLocale treats locale as the source locale.
func (s *Strategy) ParseIngestEntriesWithSourceLocale(path string, content []byte, sourceLocale, locale string) (map[string]IngestEntry, error) {
	return s.ParseIngestEntriesWithOptions(path, content, sourceLocale, locale, ImportOptions{})
}

// ParseIngestEntriesWithOptions is ParseIngestEntriesWithSourceLocale plus
// per-file HTML, JSON, Excel, and Office import filters.
func (s *Strategy) ParseIngestEntriesWithOptions(
	path string,
	content []byte,
	sourceLocale, locale string,
	opts ImportOptions,
) (map[string]IngestEntry, error) {
	entries, err := s.parseIngestEntriesWithOptions(path, content, sourceLocale, locale, opts)
	if err != nil || len(entries) == 0 {
		return entries, err
	}
	plurals, err := PluralFormsForSource(path, content)
	if err != nil {
		// The entries parsed; plural forms are an annotation and the parser already
		// read this file, so a failure here leaves them plain strings.
		return entries, nil //nolint:nilerr // plural forms are extra detail
	}
	for key, form := range plurals {
		entry, ok := entries[key]
		if !ok {
			continue
		}
		entry.Plural = &form
		entries[key] = entry
	}
	return entries, nil
}

func (s *Strategy) parseIngestEntriesWithOptions(
	path string,
	content []byte,
	sourceLocale, locale string,
	opts ImportOptions,
) (map[string]IngestEntry, error) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	if ext == "" {
		return nil, fmt.Errorf("translation file parser: file %q has no extension", path)
	}

	if IsMarkdownDocumentExtension(path) {
		mdx := IsMarkdownDocumentMDX(path)
		entries := markdownIngestEntries(content, mdx)
		if entries == nil {
			entries = map[string]IngestEntry{}
		}
		return entries, nil
	}
	if IsAsciiDocDocumentExtension(path) {
		entries := asciiDocIngestEntries(content)
		if entries == nil {
			entries = map[string]IngestEntry{}
		}
		return entries, nil
	}
	if IsPlainTextDocumentExtension(path) {
		entries := plainTextIngestEntries(content)
		if entries == nil {
			entries = map[string]IngestEntry{}
		}
		return entries, nil
	}

	switch ext {
	case ".strings":
		parser, ok := s.parsersByExt[ext].(AppleStringsParser)
		if !ok {
			return nil, fmt.Errorf("translation file parser: unsupported file extension %q", ext)
		}
		entries, err := parser.ParseIngestEntries(content)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return entries, nil
	case ".xlsx":
		entries, err := ParseXLSXIngestEntriesWithOptions(content, sourceLocale, locale, opts.Excel)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return entries, nil
	case ".html", ".htm":
		if opts.HTML.active() {
			entries, err := parseHTMLIngestEntries(content, opts.HTML)
			if err != nil {
				return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
			}
			return entries, nil
		}
	case ".docx", ".pptx":
		read := ReadDOCXEntriesWithOptions
		if ext == ".pptx" {
			read = ReadPPTXEntriesWithOptions
		}
		entries, err := read(content, opts.Office)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return ooxmlIngestEntries(entries), nil
	case ".pdf":
		entries, err := ReadPDFEntries(content)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return pdfIngestEntries(entries), nil
	case ".xlf", ".xlif", ".xliff":
		entries, err := (XLIFFParser{}).ParseIngestEntries(content)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return entries, nil
	case ".sdlxliff", ".mqxliff", ".mqxlz":
		entries, err := (BilingualDocumentParser{}).ParseIngestEntries(content)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return entries, nil
	case ".xcstrings":
		parser, ok := s.parsersByExt[ext].(XCStringsParser)
		if !ok {
			return nil, fmt.Errorf("translation file parser: unsupported file extension %q", ext)
		}
		entries, err := parser.ParseIngestEntries(content, locale)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return entries, nil
	}

	if locale != "" && (ext == ".csv" || ext == ".tsv") {
		values, err := s.ParseWithLocale(path, content, locale)
		if err != nil {
			return nil, err
		}
		delimiter := rune(0)
		if ext == ".tsv" {
			delimiter = '\t'
		}
		readsSource := sourceLocale == "" || strings.EqualFold(sourceLocale, locale)
		contextByKey, err := unityContext(content, delimiter, locale, readsSource)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return applyContextByKey(IngestEntriesFromStringMap(values), contextByKey), nil
	}

	if ext == ".json" && opts.JSON.active() {
		entries, err := (JSONParser{}).ParseIngestEntries(content, opts.JSON)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return applySourcePositions(ext, content, entries), nil
	}
	if ext == ".jsonc" && opts.JSON.active() {
		entries, err := (JSONCParser{}).ParseIngestEntries(content, opts.JSON)
		if err != nil {
			return nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return applySourcePositions(ext, content, entries), nil
	}

	values, contextByKey, err := s.parseWithContext(path, content)
	if err != nil {
		return nil, err
	}
	return applySourcePositions(ext, content, applyContextByKey(IngestEntriesFromStringMap(values), contextByKey)), nil
}

func (s *Strategy) parseWithContext(path string, content []byte) (map[string]string, map[string]string, error) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	if ext == "" {
		return nil, nil, fmt.Errorf("translation file parser: file %q has no extension", path)
	}

	parser, ok := s.parsersByExt[ext]
	if !ok {
		return nil, nil, fmt.Errorf("translation file parser: unsupported file extension %q", ext)
	}

	if pathParser, ok := parser.(pathAwareParser); ok {
		values, entryContext, err := pathParser.parseWithPath(path, content)
		if err != nil {
			return nil, nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, entryContext, nil
	}

	if contextParser, ok := parser.(ContextParser); ok {
		values, entryContext, err := contextParser.ParseWithContext(content)
		if err != nil {
			return nil, nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
		}
		return values, entryContext, nil
	}

	values, err := parser.Parse(content)
	if err != nil {
		return nil, nil, fmt.Errorf("translation file parser: parse %q: %w", path, err)
	}

	return values, nil, nil
}
