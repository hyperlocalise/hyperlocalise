// Package glossaryimport reads the shape of glossary import files: their layout, their columns,
// and what each column holds. go-svc uses it to suggest and check a column mapping, and the
// glossary interchange worker uses it to read the rows with that mapping.
package glossaryimport

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/language"
)

// MaxColumns bounds how many columns an import file may map.
const MaxColumns = 200

// maxHeaderBytes bounds a mapped column's name.
const maxHeaderBytes = 1000

// Target kinds.
const (
	KindLocale = "locale"
	KindField  = "field"
	KindIgnore = "ignore"
)

// Fields a column of a wide file may map to. PartOfSpeech and Status apply to every term of the row.
const (
	FieldConceptID    = "conceptId"
	FieldDefinition   = "definition"
	FieldFigure       = "figure"
	FieldNote         = "note"
	FieldPartOfSpeech = "partOfSpeech"
	FieldStatus       = "status"
	FieldSubject      = "subject"
	FieldTranslatable = "translatable"
	FieldURL          = "url"
)

// wideFieldAliases are the headers, as headerKey writes them, that name a concept field.
var wideFieldAliases = map[string]string{
	"conceptid": FieldConceptID, "entryid": FieldConceptID, "id": FieldConceptID,
	"definition": FieldDefinition, "conceptdefinition": FieldDefinition, "description": FieldDefinition,
	"figure": FieldFigure, "image": FieldFigure,
	"note": FieldNote, "notes": FieldNote, "comment": FieldNote, "comments": FieldNote, "conceptnote": FieldNote,
	"partofspeech": FieldPartOfSpeech, "pos": FieldPartOfSpeech,
	"status": FieldStatus, "termstatus": FieldStatus,
	"subject": FieldSubject, "subjectfield": FieldSubject, "domain": FieldSubject,
	"translatable": FieldTranslatable,
	"url":          FieldURL, "link": FieldURL, "concepturl": FieldURL,
}

// longFields are the columns of the long layout, one row per term, as exports write them.
var longFields = []string{
	"conceptId", "termId", "locale", "term", "primaryTerm", "subject", "definition", "translatable", "note",
	"conceptNote", "conceptUrl", "figure", "description", "termNote", "partOfSpeech", "gender", "termType", "url",
	"termUrl", "lemma", "status", "caseSensitive", "forbidden", "provenance", "reviewStatus",
}

// Target is what a column holds: the terms of a language, a concept field, or nothing to import.
type Target struct {
	Kind  string `json:"kind"`
	Value string `json:"value,omitempty"`
}

// MappingError is a column mapping the import cannot use.
type MappingError struct {
	Code    string
	Message string
}

func (e *MappingError) Error() string { return e.Message }

// CanonicalLocale returns a language tag with "-" separators in its usual case.
func CanonicalLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 35 || strings.Contains(trimmed, " ") {
		return "", false
	}
	tag, err := language.Parse(strings.ReplaceAll(trimmed, "_", "-"))
	if err != nil {
		return "", false
	}
	return tag.String(), true
}

// PreviewedMode is the import mode a preview run tries out, and the one it is committed in.
func PreviewedMode(previewForMode string) string {
	switch mode := strings.TrimSpace(previewForMode); mode {
	case "create", "update", "replace":
		return mode
	default:
		return "merge"
	}
}

func localeKey(value string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(value), "_", "-"))
}

func headerKey(value string) string {
	return strings.NewReplacer(" ", "", "_", "", "-", "").Replace(strings.ToLower(strings.TrimSpace(value)))
}

// ColumnNames gives each column of a header row the name a mapping refers to it by: its header,
// "Column 3" for a blank one, and "fr (2)" for the second column named fr.
func ColumnNames(row []string) []string {
	names := make([]string, len(row))
	used := make(map[string]bool, len(row))
	for i, cell := range row {
		base := strings.TrimSpace(strings.ToValidUTF8(cell, string(utf8.RuneError)))
		if base == "" {
			base = fmt.Sprintf("Column %d", i+1)
		}
		name := base
		for copyNumber := 2; used[name]; copyNumber++ {
			name = fmt.Sprintf("%s (%d)", base, copyNumber)
		}
		used[name] = true
		names[i] = name
	}
	return names
}

// IsLongHeader reports whether a header row belongs to the long layout: one row per term, with
// its language in a column.
func IsLongHeader(row []string) bool {
	var locale, term bool
	for _, cell := range row {
		switch strings.ToLower(strings.TrimSpace(cell)) {
		case "locale":
			locale = true
		case "term":
			term = true
		}
	}
	return locale && term
}

// suggestWideTargets matches headers with the known languages and field names. A column whose
// header matches nothing, or repeats another column's target, gets no suggestion.
func suggestWideTargets(names, knownLocales []string) []*Target {
	known := make(map[string]string, len(knownLocales))
	languages := make(map[string]bool, len(knownLocales))
	for _, locale := range knownLocales {
		key := localeKey(locale)
		if key == "" {
			continue
		}
		if _, ok := known[key]; !ok {
			known[key] = strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
		}
		languages[strings.SplitN(key, "-", 2)[0]] = true
	}
	taken := map[Target]bool{}
	out := make([]*Target, len(names))
	for i, name := range names {
		var target Target
		if locale, ok := known[localeKey(name)]; ok {
			target = Target{Kind: KindLocale, Value: locale}
		} else if field, ok := wideFieldAliases[headerKey(name)]; ok && !languages[headerKey(name)] {
			target = Target{Kind: KindField, Value: field}
		} else {
			continue
		}
		if taken[target] {
			continue
		}
		taken[target] = true
		out[i] = &target
	}
	return out
}

func longTarget(name string) *Target {
	for _, field := range longFields {
		if strings.EqualFold(field, strings.TrimSpace(name)) {
			return &Target{Kind: KindField, Value: field}
		}
	}
	return nil
}

func isWideField(value string) bool {
	switch value {
	case FieldConceptID, FieldDefinition, FieldFigure, FieldNote, FieldPartOfSpeech, FieldStatus, FieldSubject, FieldTranslatable, FieldURL:
		return true
	default:
		return false
	}
}

// ValidateMapping checks a mapping for the wide layout, one column per language, and returns it
// with canonical locales. Exactly one column must hold the glossary's source language, and no two
// columns may map to the same language or field.
func ValidateMapping(mapping map[string]Target, sourceLocale string) (map[string]Target, error) {
	invalid := func(message string) error {
		return &MappingError{Code: "invalid_glossary_import_columns", Message: message}
	}
	if len(mapping) > MaxColumns {
		return nil, invalid(fmt.Sprintf("An import can map at most %d columns", MaxColumns))
	}
	source, ok := CanonicalLocale(sourceLocale)
	if !ok {
		source = sourceLocale
	}
	out := make(map[string]Target, len(mapping))
	taken := make(map[Target]bool, len(mapping))
	hasSource := false
	for header, target := range mapping {
		if strings.TrimSpace(header) == "" || len(header) > maxHeaderBytes {
			return nil, invalid("A mapped column has no valid name")
		}
		switch target.Kind {
		case KindIgnore:
			out[header] = Target{Kind: KindIgnore}
			continue
		case KindLocale:
			locale, ok := CanonicalLocale(target.Value)
			if !ok {
				return nil, invalid("A column is mapped to a language that is not a valid tag")
			}
			target = Target{Kind: KindLocale, Value: locale}
			hasSource = hasSource || localeKey(locale) == localeKey(source)
		case KindField:
			if !isWideField(target.Value) {
				return nil, invalid("A column is mapped to an unknown field")
			}
		default:
			return nil, invalid("A column is mapped to an unknown kind of value")
		}
		key := Target{Kind: target.Kind, Value: strings.ToLower(target.Value)}
		if taken[key] {
			return nil, &MappingError{Code: "glossary_import_duplicate_column", Message: "Two columns are mapped to the same language or field"}
		}
		taken[key] = true
		out[header] = target
	}
	if !hasSource {
		return nil, &MappingError{Code: "glossary_import_source_column_required", Message: "Map one column to the glossary's source language"}
	}
	return out, nil
}
