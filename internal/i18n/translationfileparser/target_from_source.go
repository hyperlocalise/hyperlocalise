package translationfileparser

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
)

// ErrTargetFormatUnsupported reports a file type MarshalTargetFromSource cannot write.
var ErrTargetFormatUnsupported = errors.New("target format unsupported")

// ErrSkipUntranslatedUnsupported reports a file type that cannot leave untranslated keys
// out of a target written from its source. Only JSON, JSONC and YAML string files can.
var ErrSkipUntranslatedUnsupported = errors.New("skip untranslated unsupported")

// TargetFromSourceOptions changes how MarshalTargetFromSourceWithOptions writes a target.
type TargetFromSourceOptions struct {
	// SkipUntranslated leaves out every key values does not hold, instead of keeping the
	// source text. JSON, JSONC and YAML only; other file types return
	// ErrSkipUntranslatedUnsupported.
	SkipUntranslated bool
	// ApprovedKeys names the approved values, for file types that record a status for each
	// translation (see MarshalBilingualDocument). Other file types ignore it.
	ApprovedKeys []string
}

// MarshalTargetFromSource writes translated values into a copy of the source file and
// returns it in the source file's own format. A key that values does not hold keeps what
// the source has. It serves callers with no target file to merge into, such as a server
// export. File types it does not cover return ErrTargetFormatUnsupported.
func MarshalTargetFromSource(sourcePath string, source []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	content, _, err := MarshalTargetFromSourceCountingUnmatched(sourcePath, source, values, sourceLocale, targetLocale)
	return content, err
}

// MarshalTargetFromSourceCountingUnmatched is MarshalTargetFromSource that also reports
// how many values matched no key of the source file. Those values are left out; a
// caller whose keys should all match (they were read from this file) can treat any as
// a sign the keys were read differently.
func MarshalTargetFromSourceCountingUnmatched(sourcePath string, source []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, int, error) {
	values, unmatched := valuesForSourceKeys(sourcePath, source, values, targetLocale)
	content, err := marshalTargetFromSource(sourcePath, source, values, sourceLocale, targetLocale)
	return content, unmatched, err
}

// MarshalTargetFromSourceWithOptions is MarshalTargetFromSourceCountingUnmatched with
// options. With zero options it writes the same file.
func MarshalTargetFromSourceWithOptions(sourcePath string, source []byte, values map[string]string, sourceLocale, targetLocale string, options TargetFromSourceOptions) ([]byte, int, error) {
	if IsBilingualDocumentPath(sourcePath) {
		if options.SkipUntranslated {
			return nil, 0, fmt.Errorf("%w: %q", ErrSkipUntranslatedUnsupported, filepath.Ext(sourcePath))
		}
		return marshalBilingualTargetFromSource(sourcePath, source, values, options.ApprovedKeys, targetLocale)
	}
	if !options.SkipUntranslated {
		return MarshalTargetFromSourceCountingUnmatched(sourcePath, source, values, sourceLocale, targetLocale)
	}
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(sourcePath)))
	if ext != ".json" && ext != ".jsonc" && ext != ".yaml" && ext != ".yml" {
		return nil, 0, fmt.Errorf("%w: %q", ErrSkipUntranslatedUnsupported, ext)
	}
	values, unmatched := valuesForSourceKeys(sourcePath, source, values, targetLocale)
	// The kept values are spelled as the file's own keys, which is how the writers name
	// the fields they prune.
	pruneKeys := make(map[string]struct{}, len(values))
	for key := range values {
		pruneKeys[key] = struct{}{}
	}
	if ext == ".yaml" || ext == ".yml" {
		content, err := marshalYAML(source, values, pruneKeys, sourceLocale, targetLocale)
		return content, unmatched, err
	}
	var payload map[string]any
	if err := unmarshalJSONForPath(sourcePath, source, &payload); err == nil && IsLottiePayload(payload) {
		// A Lottie animation is written whole; its text layers cannot be left out.
		return nil, 0, fmt.Errorf("%w: lottie %q", ErrSkipUntranslatedUnsupported, ext)
	}
	content, err := MarshalJSONTarget(sourcePath, source, values, pruneKeys)
	return content, unmatched, err
}

func marshalTargetFromSource(sourcePath string, source []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(sourcePath)))
	switch ext {
	case ".json", ".jsonc":
		// Keeps the source's nesting, key order and non-string values; a key the source
		// spells with dots stays flat, and a Lottie animation is written as Lottie.
		return MarshalJSONTarget(sourcePath, source, values, nil)
	case ".yaml", ".yml":
		// A Rails file's top-level locale key becomes the target locale.
		return MarshalYAMLForLocale(source, values, sourceLocale, targetLocale)
	case ".arb":
		return marshalARBTargetFromSource(sourcePath, source, values, targetLocale)
	case ".xlf", ".xlif", ".xliff":
		// Here and for xcstrings and Qt, the file's own source language stays: the project
		// may spell it differently.
		return MarshalXLIFF(source, values, "", targetLocale)
	case ".sdlxliff", ".mqxliff", ".mqxlz":
		return MarshalBilingualDocument(source, values, nil, targetLocale)
	case ".po", ".pot":
		return MarshalPOFileForLocale(source, values, targetLocale)
	case ".liquid":
		// MarshalLiquid returns the template unchanged when it cannot read it, which
		// would pass for a file with nothing translated.
		if _, err := (LiquidParser{}).Parse(source); err != nil {
			return nil, err
		}
		content, _ := MarshalLiquid(source, values)
		return content, nil
	case ".strings":
		return MarshalAppleStrings(source, values)
	case ".stringsdict":
		return MarshalAppleStringsdict(source, values)
	case ".xcstrings":
		// An empty source locale makes the writer use the file's sourceLanguage.
		return MarshalXCStrings(source, source, values, "", targetLocale)
	case ".csv":
		// The target locale's column of a multi-language file; otherwise the same column
		// ingest read the source text from, whatever the headers name.
		return MarshalCSVForLocale(source, values, targetLocale, 0)
	case ".tsv":
		return MarshalCSVForLocale(source, values, targetLocale, '\t')
	case ".toml":
		return MarshalTOML(source, values)
	case ".ini":
		return MarshalINI(source, values)
	case ".properties":
		return MarshalJavaProperties(source, values)
	case ".php":
		return MarshalPHPArrayLocale(source, values)
	case ".ftl":
		return MarshalFluent(source, values)
	case ".xml":
		if IsAndroidStringResourcePath(sourcePath) {
			return MarshalAndroidXMLResources(source, values)
		}
		return MarshalGenericXMLWithTargetLocale(source, values, sourceLocale, targetLocale)
	case ".resx", ".resw":
		return MarshalGenericXMLWithTargetLocale(source, values, sourceLocale, targetLocale)
	case ".svg":
		return MarshalSVG(source, values)
	case ".md", ".markdown", ".mdown", ".mkdn", ".mdwn", ".mkd", ".mdx":
		// Documents are written from their keyed strings, so a correction made after the
		// job reaches the download. A segment without a value keeps its source text.
		content := MarshalMarkdown(source, values, ext == ".mdx")
		if err := ValidateMarkdownMarshaledASTParity(source, content, sourcePath, sourcePath); err != nil {
			return nil, err
		}
		return content, nil
	case ".adoc", ".asciidoc", ".asc":
		return MarshalAsciiDoc(source, values), nil
	}
	if ext == ".ts" && LooksLikeQtLinguistTS(source) {
		return MarshalQtLinguist(source, values, "", targetLocale)
	}
	if slices.Contains(JSTSLocaleModuleExts, ext) {
		return MarshalJSTSLocaleModule(source, values)
	}
	return nil, fmt.Errorf("%w: %q", ErrTargetFormatUnsupported, ext)
}

func marshalBilingualTargetFromSource(sourcePath string, source []byte, values map[string]string, approvedKeys []string, targetLocale string) ([]byte, int, error) {
	values, unmatched := valuesForSourceKeys(sourcePath, source, values, targetLocale)
	approved := make(map[string]struct{}, len(approvedKeys))
	for _, key := range approvedKeys {
		approved[key] = struct{}{}
	}
	content, err := MarshalBilingualDocument(source, values, approved, targetLocale)
	return content, unmatched, err
}

// valuesForSourceKeys keeps only values for keys the source file has. Writers that
// append unknown keys would otherwise add stale entries. Ingest stores keys trimmed (a
// gettext msgid often ends in "\n"), so a value is also matched by its trimmed key, but
// only to the one file key that trims to it and is not itself spelled that way. A plural
// form the target locale uses and the source lacks is kept too, so the writer can add it.
func valuesForSourceKeys(sourcePath string, source []byte, values map[string]string, targetLocale string) (map[string]string, int) {
	if len(values) == 0 {
		return values, 0
	}
	entries, err := NewDefaultStrategy().Parse(sourcePath, source)
	if err != nil {
		// The writer reports the problem with the file itself.
		return values, 0
	}
	keysByTrimmed := make(map[string]int, len(entries))
	for key := range entries {
		keysByTrimmed[strings.TrimSpace(key)]++
	}
	valueKeysByTrimmed := make(map[string]string, len(values))
	for key := range values {
		valueKeysByTrimmed[strings.TrimSpace(key)] = key
	}
	kept := make(map[string]string, len(values))
	used := make(map[string]struct{}, len(values))
	for key := range entries {
		if value, ok := values[key]; ok {
			kept[key] = value
			used[key] = struct{}{}
			continue
		}
		trimmed := strings.TrimSpace(key)
		if _, spelledTrimmed := entries[trimmed]; spelledTrimmed || keysByTrimmed[trimmed] > 1 {
			continue
		}
		if valueKey, ok := valueKeysByTrimmed[trimmed]; ok {
			kept[key] = values[valueKey]
			used[valueKey] = struct{}{}
		}
	}
	for key, value := range targetPluralFormKeys(entries, values, targetLocale) {
		kept[key] = value
		used[key] = struct{}{}
	}
	return kept, len(values) - len(used)
}

// marshalARBTargetFromSource writes an ARB file from its source: message metadata stays as
// the source has it, @@locale becomes the target, and a message without a translation keeps
// its source text (MarshalARB writes only the messages it is given).
func marshalARBTargetFromSource(sourcePath string, source []byte, values map[string]string, targetLocale string) ([]byte, error) {
	entries, err := NewDefaultStrategy().Parse(sourcePath, source)
	if err != nil {
		return nil, err
	}
	all := make(map[string]string, len(entries))
	for key, text := range entries {
		all[key] = text
	}
	for key, text := range values {
		all[key] = text
	}
	return MarshalARB(source, source, all, targetLocale)
}
