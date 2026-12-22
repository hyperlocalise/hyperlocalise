package main

import (
	"errors"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/glossaryimport"
)

// Values the glossary accepts, as go-svc checks them.
var (
	glossaryTermStatuses  = []string{"preferred", "admitted", "draft", "not_recommended", "obsolete"}
	glossaryPartsOfSpeech = []string{
		"adjective", "adposition", "adverb", "auxiliary", "coordinating conjunction",
		"determiner", "interjection", "noun", "numeral", "particle", "pronoun",
		"proper noun", "subordinating conjunction", "verb", "other",
	}
)

// decodeWide reads a file with one row per concept and one column per language, using the
// mapping the importer chose. Rows it cannot use are reported and left out. A concept is named by
// its term in sourceLocale, wherever that column is.
func decodeWide(format string, data []byte, mapping map[string]glossaryimport.Target, sourceLocale string) ([]interchangeConcept, []interchangeImportDiagnostic, error) {
	if format != "csv" && format != "xlsx" {
		return nil, nil, errors.New("only CSV and XLSX files take a column mapping")
	}
	rows, err := glossaryimport.ReadTable(format, data)
	if err != nil {
		return nil, nil, err
	}
	type mappedColumn struct {
		index  int
		target glossaryimport.Target
	}
	names := glossaryimport.ColumnNames(rows[0].Cells)
	columns := make([]mappedColumn, 0, len(mapping))
	for i, name := range names {
		if target, ok := mapping[name]; ok && target.Kind != glossaryimport.KindIgnore {
			columns = append(columns, mappedColumn{index: i, target: target})
		}
	}
	for name, target := range mapping {
		if target.Kind != glossaryimport.KindIgnore && !slices.Contains(names, name) {
			return nil, nil, errors.New("a mapped column is not in the file")
		}
	}

	var diagnostics []interchangeImportDiagnostic
	concepts := make([]interchangeConcept, 0, len(rows)-1)
	byID := map[string]int{}
	for _, row := range rows[1:] {
		concept := interchangeConcept{TermsOnly: true, SourceRow: row.Number}
		partOfSpeech, status := "", ""
		warn := func(field, message string) {
			diagnostics = append(diagnostics, interchangeImportDiagnostic{
				Severity: "warning", Code: "invalid_" + field, Message: message, Concept: concept.ID, Field: field, SourceRow: row.Number,
			})
		}
		for _, column := range columns {
			value := ""
			if column.index < len(row.Cells) {
				value = strings.TrimSpace(unescapeCSVFormula(row.Cells[column.index]))
			}
			if value == "" {
				// A blank cell says nothing, so an existing concept keeps what it has.
				continue
			}
			if column.target.Kind == glossaryimport.KindLocale {
				concept.Terms = append(concept.Terms, interchangeTerm{Locale: column.target.Value, Term: value})
				continue
			}
			switch column.target.Value {
			case glossaryimport.FieldConceptID:
				concept.ID = value
			case glossaryimport.FieldSubject:
				concept.Subject, concept.Present.Subject = value, true
			case glossaryimport.FieldDefinition:
				concept.Definition, concept.Present.Definition = value, true
			case glossaryimport.FieldNote:
				concept.Note, concept.Present.Note = value, true
			case glossaryimport.FieldURL:
				concept.URL, concept.Present.URL = value, true
			case glossaryimport.FieldFigure:
				concept.Figure, concept.Present.Figure = value, true
			case glossaryimport.FieldTranslatable:
				concept.Translatable = !slices.Contains([]string{"false", "no", "0"}, strings.ToLower(value))
				concept.Present.Translatable = true
			case glossaryimport.FieldPartOfSpeech:
				if normalized := strings.ToLower(value); slices.Contains(glossaryPartsOfSpeech, normalized) {
					partOfSpeech = normalized
				} else {
					warn("partOfSpeech", "The part of speech is not one the glossary uses, so it was left out.")
				}
			case glossaryimport.FieldStatus:
				if normalized := strings.ReplaceAll(strings.ToLower(value), " ", "_"); slices.Contains(glossaryTermStatuses, normalized) {
					status = normalized
				} else {
					warn("status", "The status is not one the glossary uses, so it was left out.")
				}
			}
		}
		if len(concept.Terms) == 0 {
			diagnostics = append(diagnostics, interchangeImportDiagnostic{
				Severity: "error", Code: "row_has_no_terms", Message: "The row has no term in any mapped language.",
				Concept: concept.ID, SourceRow: row.Number,
			})
			continue
		}
		for i := range concept.Terms {
			concept.Terms[i].PartOfSpeech, concept.Terms[i].Status = partOfSpeech, status
		}
		if concept.ID != "" {
			if i, ok := byID[concept.ID]; ok {
				// A concept with synonyms may span rows. Its fields come from the first row.
				concepts[i].Terms = append(concepts[i].Terms, concept.Terms...)
				continue
			}
			byID[concept.ID] = len(concepts)
		}
		concepts = append(concepts, concept)
	}
	for i := range concepts {
		concepts[i].PrimaryTerm = conceptSourceTerm(concepts[i], sourceLocale)
		if concepts[i].PrimaryTerm == "" {
			concepts[i].PrimaryTerm = concepts[i].Terms[0].Term
		}
	}
	return concepts, diagnostics, nil
}

// configuredSpelling returns the glossary's own spelling of a locale it has.
func configuredSpelling(locale string, configuredLocales []string) string {
	for _, configured := range configuredLocales {
		if localeKey(configured) == localeKey(locale) {
			return normalizeGlossaryLocale(configured)
		}
	}
	return locale
}
