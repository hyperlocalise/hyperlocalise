package main

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/glossaryimport"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// maxPreviewRows bounds the changed and the skipped rows a preview stores.
	maxPreviewRows = 200
	// maxPreviewChanges bounds the changes stored for one concept.
	maxPreviewChanges = 50
	// maxPreviewRunes bounds one value in a preview.
	maxPreviewRunes = 300
)

type conceptChangeKind string

const (
	conceptNew       conceptChangeKind = "new"
	conceptUpdated   conceptChangeKind = "updated"
	conceptUnchanged conceptChangeKind = "unchanged"
	conceptRemoved   conceptChangeKind = "removed"
)

// importPreview is what a preview run stores for the Review import page.
type importPreview struct {
	Rows    []previewRow     `json:"rows"`
	Skipped []previewSkipped `json:"skipped"`
	// Pictures are the pictures the import leaves out. Their concepts are imported without them.
	Pictures []previewSkipped `json:"pictures"`
	// Truncated reports that the file has more changes, skipped rows or pictures than are listed.
	Truncated bool `json:"truncated"`
	// ReplaceBlocked reports that Replace all would refuse this file because of its errors.
	ReplaceBlocked bool `json:"replaceBlocked"`
}

type previewRow struct {
	// ConceptID is nil for a new concept: it has no ID until the import runs.
	ConceptID   *string           `json:"conceptId"`
	PrimaryTerm string            `json:"primaryTerm"`
	Kind        conceptChangeKind `json:"kind"`
	Changes     []previewChange   `json:"changes"`
}

// previewChange is one field that changes. Locale is nil for a field of the concept itself.
type previewChange struct {
	Locale *string `json:"locale"`
	Field  string  `json:"field"`
	Before *string `json:"before"`
	After  *string `json:"after"`
}

type previewSkipped struct {
	SourceRow *int   `json:"sourceRow"`
	Term      string `json:"term"`
	Code      string `json:"code"`
	Message   string `json:"message"`
}

// conceptChangeCounts counts concepts, except Skipped, which counts the file's rows left out.
type conceptChangeCounts struct {
	New, Updated, Unchanged, Removed, Skipped int
}

type conceptChanges struct {
	counts    conceptChangeCounts
	rows      []previewRow
	skipped   []previewSkipped
	truncated bool
}

type appliedImport struct {
	mutations importMutationCounts
	changes   conceptChanges
}

// applyConcepts saves the file's concepts in tx and works out what that changed.
func applyConcepts(ctx context.Context, tx pgx.Tx, glossaryID, mode string, concepts []interchangeConcept, diagnostics []interchangeImportDiagnostic, options saveConceptOptions) (appliedImport, error) {
	var applied appliedImport
	before, err := loadConcepts(ctx, tx, glossaryID)
	if err != nil {
		return applied, err
	}
	if mode == "replace" {
		if _, err := tx.Exec(ctx, `delete from glossary_concepts where glossary_id=$1`, glossaryID); err != nil {
			return applied, err
		}
	}
	savedIDs := make([]string, 0, len(concepts))
	skipped := skippedByDiagnostics(diagnostics)
	results, err := saveConcepts(ctx, tx, glossaryID, concepts, mode, options)
	if err != nil {
		return applied, err
	}
	for i, concept := range concepts {
		saved := results[i]
		applied.mutations.add(saved.importMutationCounts)
		if saved.SkipCode != "" {
			skipped = append(skipped, skippedByMode(concept, saved.SkipCode))
			continue
		}
		savedIDs = append(savedIDs, saved.ConceptID)
	}
	after, err := loadConcepts(ctx, tx, glossaryID)
	if err != nil {
		return applied, err
	}
	applied.changes = diffConcepts(before, after, savedIDs, mode == "replace", options.sourceLocale)
	applied.changes.counts.Skipped = len(skipped)
	if len(skipped) > maxPreviewRows {
		skipped, applied.changes.truncated = skipped[:maxPreviewRows], true
	}
	applied.changes.skipped = skipped
	return applied, nil
}

// previewImport runs the import, rolls it back, and stores what it would have changed.
func previewImport(ctx context.Context, pool *pgxpool.Pool, runID, glossaryID, mode string, concepts []interchangeConcept, diagnostics []interchangeImportDiagnostic, options saveConceptOptions) error {
	mode = glossaryimport.PreviewedMode(mode)
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	applied, err := applyConcepts(ctx, tx, glossaryID, mode, concepts, diagnostics, options)
	if err != nil {
		return err
	}
	if err := tx.Rollback(ctx); err != nil {
		return err
	}
	changes := applied.changes
	counts := map[string]int{
		"concepts": len(concepts), "terms": countTerms(concepts),
		"new": changes.counts.New, "updated": changes.counts.Updated,
		"unchanged": changes.counts.Unchanged, "skipped": changes.counts.Skipped,
	}
	if mode == "replace" {
		counts["removed"] = changes.counts.Removed
	}
	servicelog.NoteContext(ctx, "preview_mode", mode, "concepts_new", counts["new"], "concepts_updated", counts["updated"], "concepts_unchanged", counts["unchanged"], "rows_skipped", counts["skipped"])
	countsJSON, err := json.Marshal(counts)
	if err != nil {
		return err
	}
	pictures := picturesLeftOut(diagnostics)
	if len(pictures) > maxPreviewRows {
		pictures, changes.truncated = pictures[:maxPreviewRows], true
	}
	preview, err := json.Marshal(importPreview{
		Rows: changes.rows, Skipped: changes.skipped, Pictures: pictures, Truncated: changes.truncated,
		ReplaceBlocked: mode == "replace" && interchangeImportHasErrors(diagnostics),
	})
	if err != nil {
		return err
	}
	_, err = pool.Exec(ctx, `update glossary_import_runs set status='completed', processing_started_at=null, counts=$2::jsonb, preview=$3::jsonb, completed_at=now() where id=$1`, runID, countsJSON, preview)
	return err
}

// skippedByDiagnostics lists the rows and terms the checks left out. A concept left out because
// none of its terms is valid is listed by its terms.
func skippedByDiagnostics(diagnostics []interchangeImportDiagnostic) []previewSkipped {
	skipped := []previewSkipped{}
	for _, diagnostic := range diagnostics {
		if diagnostic.Severity != "error" || diagnostic.Code == "concept_has_no_valid_terms" {
			continue
		}
		skipped = append(skipped, skippedByDiagnostic(diagnostic))
	}
	return skipped
}

// picturesLeftOut lists the pictures resolvePictures left out.
func picturesLeftOut(diagnostics []interchangeImportDiagnostic) []previewSkipped {
	pictures := []previewSkipped{}
	for _, diagnostic := range diagnostics {
		if diagnostic.Field == "figure" {
			pictures = append(pictures, skippedByDiagnostic(diagnostic))
		}
	}
	return pictures
}

func skippedByDiagnostic(diagnostic interchangeImportDiagnostic) previewSkipped {
	return previewSkipped{
		SourceRow: sourceRowPointer(diagnostic.SourceRow), Term: previewText(diagnostic.TermText), Code: diagnostic.Code, Message: diagnostic.Message,
	}
}

func skippedByMode(concept interchangeConcept, code string) previewSkipped {
	message := "The glossary already has this concept, and the import only adds new ones."
	if code == skipConceptNotFound {
		message = "The glossary does not have this concept, and the import only updates existing ones."
	}
	return previewSkipped{SourceRow: sourceRowPointer(concept.SourceRow), Term: previewText(concept.PrimaryTerm), Code: code, Message: message}
}

func sourceRowPointer(row int) *int {
	if row == 0 {
		return nil
	}
	return &row
}

// diffConcepts compares the glossary before and after the concepts in savedIDs were saved, in the
// file's order. A replace gives every concept a new ID, so it pairs concepts by source term.
func diffConcepts(before, after []interchangeConcept, savedIDs []string, replace bool, sourceLocale string) conceptChanges {
	key := func(c interchangeConcept) string { return c.ID }
	if replace {
		key = func(c interchangeConcept) string {
			if term := conceptSourceTerm(c, sourceLocale); term != "" {
				return strings.ToLower(term)
			}
			return strings.ToLower(c.PrimaryTerm)
		}
	}
	previous := make(map[string][]interchangeConcept, len(before))
	for _, concept := range before {
		previous[key(concept)] = append(previous[key(concept)], concept)
	}
	current := make(map[string]interchangeConcept, len(after))
	for _, concept := range after {
		current[concept.ID] = concept
	}

	changes := conceptChanges{rows: []previewRow{}}
	add := func(row previewRow) {
		if len(row.Changes) > maxPreviewChanges {
			row.Changes, changes.truncated = row.Changes[:maxPreviewChanges], true
		}
		if len(changes.rows) == maxPreviewRows {
			changes.truncated = true
			return
		}
		changes.rows = append(changes.rows, row)
	}
	seen := make(map[string]bool, len(savedIDs))
	for _, id := range savedIDs {
		concept, ok := current[id]
		if !ok || seen[id] {
			continue
		}
		seen[id] = true
		matches := previous[key(concept)]
		if len(matches) == 0 {
			changes.counts.New++
			add(previewRow{PrimaryTerm: previewText(concept.PrimaryTerm), Kind: conceptNew, Changes: conceptDifferences(interchangeConcept{Translatable: true}, concept, replace)})
			continue
		}
		previous[key(concept)] = matches[1:]
		differences := conceptDifferences(matches[0], concept, replace)
		if len(differences) == 0 {
			changes.counts.Unchanged++
			continue
		}
		changes.counts.Updated++
		add(previewRow{ConceptID: &matches[0].ID, PrimaryTerm: previewText(concept.PrimaryTerm), Kind: conceptUpdated, Changes: differences})
	}
	if replace {
		left := map[string]bool{}
		for _, concepts := range previous {
			for _, concept := range concepts {
				left[concept.ID] = true
			}
		}
		for _, concept := range before {
			if left[concept.ID] {
				changes.counts.Removed++
				add(previewRow{ConceptID: &concept.ID, PrimaryTerm: previewText(concept.PrimaryTerm), Kind: conceptRemoved, Changes: conceptDifferences(concept, interchangeConcept{Translatable: true}, replace)})
			}
		}
	}
	return changes
}

// conceptDifferences lists the fields and terms that differ. Terms pair by ID, or by locale and
// text when byText is set. An added or removed term is one change, of its text.
func conceptDifferences(before, after interchangeConcept, byText bool) []previewChange {
	changes := []previewChange{}
	compare := func(locale *string, field, from, to string) {
		if from != to {
			changes = append(changes, previewChange{Locale: locale, Field: field, Before: previewValue(from), After: previewValue(to)})
		}
	}
	if before.ID != "" && after.ID != "" {
		// For a new or removed concept, the row's own title says this.
		compare(nil, "primaryTerm", before.PrimaryTerm, after.PrimaryTerm)
	}
	compare(nil, "subject", before.Subject, after.Subject)
	compare(nil, "definition", before.Definition, after.Definition)
	compare(nil, "note", before.Note, after.Note)
	compare(nil, "url", before.URL, after.URL)
	compare(nil, "figure", before.Figure, after.Figure)
	compare(nil, "translatable", strconv.FormatBool(before.Translatable), strconv.FormatBool(after.Translatable))

	key := func(t interchangeTerm) string { return t.ID }
	if byText {
		key = func(t interchangeTerm) string { return localeKey(t.Locale) + "\x00" + strings.ToLower(t.Term) }
	}
	previous := make(map[string]interchangeTerm, len(before.Terms))
	for _, term := range before.Terms {
		previous[key(term)] = term
	}
	for _, term := range after.Terms {
		locale := term.Locale
		old, ok := previous[key(term)]
		if !ok {
			compare(&locale, "term", "", term.Term)
			continue
		}
		delete(previous, key(term))
		compare(&locale, "term", old.Term, term.Term)
		compare(&locale, "description", old.Description, term.Description)
		compare(&locale, "note", old.Note, term.Note)
		compare(&locale, "partOfSpeech", old.PartOfSpeech, term.PartOfSpeech)
		compare(&locale, "gender", old.Gender, term.Gender)
		compare(&locale, "termType", old.TermType, term.TermType)
		compare(&locale, "url", old.URL, term.URL)
		compare(&locale, "lemma", old.Lemma, term.Lemma)
		compare(&locale, "status", old.Status, term.Status)
		compare(&locale, "caseSensitive", strconv.FormatBool(old.CaseSensitive), strconv.FormatBool(term.CaseSensitive))
		compare(&locale, "forbidden", strconv.FormatBool(old.Forbidden), strconv.FormatBool(term.Forbidden))
		compare(&locale, "reviewStatus", old.ReviewStatus, term.ReviewStatus)
	}
	for _, term := range before.Terms {
		if _, left := previous[key(term)]; left {
			locale := term.Locale
			delete(previous, key(term))
			compare(&locale, "term", term.Term, "")
		}
	}
	return changes
}

func previewValue(value string) *string {
	if value == "" {
		return nil
	}
	value = previewText(value)
	return &value
}

func previewText(value string) string {
	if len(value) <= maxPreviewRunes {
		return value
	}
	if runes := []rune(value); len(runes) > maxPreviewRunes {
		return string(runes[:maxPreviewRunes-1]) + "…"
	}
	return value
}
