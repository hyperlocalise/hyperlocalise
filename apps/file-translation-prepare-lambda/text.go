package main

import (
	"cmp"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/entrysplit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// isJSSpace reports whether r is white space or a line terminator to JavaScript's trim.
func isJSSpace(r rune) bool {
	switch r {
	case '\t', '\n', '\v', '\f', '\r', ' ', 0x00A0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
		return true
	}
	return r >= 0x2000 && r <= 0x200A
}

// jsTrim trims like JavaScript's String.prototype.trim.
func jsTrim(s string) string {
	return strings.TrimFunc(s, isJSSpace)
}

func itoa(value int) string {
	return strconv.Itoa(value)
}

// entriesMetaKeyPrefix starts the keys `hl entries` adds beside the strings, such as its order.
const entriesMetaKeyPrefix = "__hl_"

// extractSourceEntries reads a key-value file's strings as the web app's sandbox did: `hl
// entries` (entrysplit.ExtractEntries) without SRX, its JSON output read back into a JavaScript
// object (hlEntriesPayloadToStringMap), and blank strings dropped (createPipelineRun). The order
// is that object's: `hl entries` writes keys sorted, and a JavaScript object puts array-index
// keys first. path is the sandbox's input filename, whose extension picks the parser.
func extractSourceEntries(path string, content []byte, importOptions translationfileparser.ImportOptions) ([]projecttm.SourceEntry, error) {
	extracted, err := entrysplit.ExtractEntries(path, content, entrysplit.ExtractOptions{ImportOptions: importOptions})
	if err != nil {
		return nil, err
	}
	keys := make([]string, 0, len(extracted))
	texts := make(map[string]string, len(extracted))
	for rawKey, value := range extracted {
		key := jsonRoundTrip(rawKey)
		if strings.HasPrefix(key, entriesMetaKeyPrefix) {
			continue
		}
		text, ok := entryText(value)
		if !ok {
			continue
		}
		keys = append(keys, key)
		texts[key] = jsonRoundTrip(text)
	}
	slices.Sort(keys)
	keys = slices.Compact(keys)
	entries := make([]projecttm.SourceEntry, 0, len(keys))
	storedKey := storedKeys(keys)
	for _, key := range javaScriptObjectOrder(keys) {
		text := texts[key]
		if jsTrim(text) == "" {
			continue
		}
		entries = append(entries, projecttm.SourceEntry{Key: storedKey(key), SourceText: text})
	}
	return entries, nil
}

// storedKeys returns what the project calls each of a file's keys. Ingest stores keys trimmed (a
// gettext msgid often ends in a line break), and the finished file is written from trimmed keys
// too. A key keeps its spelling when another key of the file trims to the same, so the two stay
// apart.
func storedKeys(keys []string) func(string) string {
	trimmedCount := make(map[string]int, len(keys))
	for _, key := range keys {
		trimmedCount[jsTrim(key)]++
	}
	return func(key string) string {
		if trimmed := jsTrim(key); trimmed != "" && trimmedCount[trimmed] == 1 {
			return trimmed
		}
		return key
	}
}

// entryText is an entry's text: a plain string, or an object's string "text".
func entryText(value translationfileparser.EntriesCommandOutputValue) (string, bool) {
	switch typed := value.(type) {
	case string:
		return typed, true
	case map[string]any:
		text, ok := typed["text"].(string)
		return text, ok
	}
	return "", false
}

// jsonRoundTrip is the string as encoding/json writes and reads it back: each invalid UTF-8 byte
// becomes U+FFFD.
func jsonRoundTrip(value string) string {
	if utf8.ValidString(value) {
		return value
	}
	var out strings.Builder
	for i := 0; i < len(value); {
		r, size := utf8.DecodeRuneInString(value[i:])
		if r == utf8.RuneError && size == 1 {
			out.WriteRune(utf8.RuneError)
		} else {
			out.WriteString(value[i : i+size])
		}
		i += size
	}
	return out.String()
}

// javaScriptObjectOrder puts keys in the order a JavaScript object keeps them: array indexes
// ("0", "17") first in numeric order, then the rest as given.
func javaScriptObjectOrder(keys []string) []string {
	var indexes, others []string
	for _, key := range keys {
		if isArrayIndex(key) {
			indexes = append(indexes, key)
		} else {
			others = append(others, key)
		}
	}
	slices.SortFunc(indexes, func(a, b string) int { return cmp.Compare(indexValue(a), indexValue(b)) })
	return append(indexes, others...)
}

// isArrayIndex is whether a JavaScript property key is an array index: a canonical decimal
// integer below 2^32 - 1.
func isArrayIndex(key string) bool {
	if key == "" || (len(key) > 1 && key[0] == '0') {
		return false
	}
	value, err := strconv.ParseUint(key, 10, 64)
	return err == nil && value < 1<<32-1
}

func indexValue(key string) uint64 {
	value, _ := strconv.ParseUint(key, 10, 64)
	return value
}

var sandboxFilenameUnsafe = regexp.MustCompile(`[^a-zA-Z0-9._-]`)

// sandboxInputFilename is the name the sandbox gave the source file (getSandboxInputFilename).
func sandboxInputFilename(filename string) string {
	return sandboxFilenameUnsafe.ReplaceAllString(filename, "_")
}

// fileExtension is a filename's extension, lower case, with its dot; "" when it has none
// (fileExtension).
func fileExtension(filename string) string {
	lastDot := strings.LastIndex(filename, ".")
	if lastDot == -1 || lastDot == len(filename)-1 {
		return ""
	}
	return strings.ToLower(filename[lastDot:])
}

// pipelineFileFormats are the key-value formats the pipeline translates string by string
// (PIPELINE_FILE_FORMATS).
var pipelineFileFormats = map[string]bool{
	"json": true, "jsonc": true, "yaml": true, "arb": true, "xliff": true, "po": true, "qt-ts": true,
	"strings": true, "stringsdict": true, "xcstrings": true, "csv": true, "tsv": true, "toml": true,
	"ini": true, "xml": true, "resx": true, "resw": true, "properties": true, "php": true, "ftl": true,
	"javascript": true,
}

// normalizePlaceholderPatterns keeps the distinct non-blank string patterns, at most 20
// (normalizePlaceholderPatterns).
func normalizePlaceholderPatterns(raw []any) []string {
	out := []string{}
	for _, value := range raw {
		pattern, ok := value.(string)
		if !ok || strings.TrimSpace(pattern) == "" || slices.Contains(out, pattern) {
			continue
		}
		out = append(out, pattern)
		if len(out) == maxPlaceholderPatterns {
			break
		}
	}
	return out
}

const maxPlaceholderPatterns = 20

// importSettingsActive reports whether a source's import settings change how its format is read
// (cliImportSettings): settings that are not active are not passed to the parser.
func importSettingsActive(sourcePath string, options translationfileparser.ImportOptions) bool {
	extension := strings.TrimPrefix(fileExtension(sourcePath), ".")
	switch extension {
	case "json", "jsonc":
		json := options.JSON
		return len(json.KeyPaths) > 0 || len(json.ExcludeKeyPaths) > 0 || len(json.ContextFields) > 0 ||
			len(json.CharacterLimitFields) > 0 || json.HTMLSubfilter || json.ICUSubfilter
	case "html", "htm":
		html := options.HTML
		return len(html.ExcludedElements) > 0 || len(html.ExcludedAttributes) > 0 || len(html.MetaNames) > 0 || html.ICUSubfilter
	case "xlsx", "xls":
		excel := options.Excel
		columns := excel.Columns
		return excel.FirstLineContainsHeader != nil || columns.Identifier != nil || columns.Source != nil ||
			columns.Context != nil || columns.MaxLength != nil || len(columns.Targets) > 0 || excel.HeadersFooters ||
			len(excel.SkippedSheets) > 0
	case "docx", "pptx":
		return options.Office.AltText
	}
	return false
}
