package main

import (
	"cmp"
	"context"
	"maps"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
)

const (
	// glossaryImportBatchSize bounds the concepts or terms one group of statements looks up and writes.
	glossaryImportBatchSize = 1000
	// glossaryImportMinBatchSize is the smallest batch tried after rows that depend on each other.
	glossaryImportMinBatchSize = 16
)

// glossaryImportWriter saves a file's concepts, many per statement. Concepts or terms that could
// change what another one matches never share a batch, so the result is the same as saving them one
// at a time in file order.
type glossaryImportWriter struct {
	tx          pgx.Tx
	glossary    glossaryRecord
	userID      string
	mode        string
	deduplicate bool
	proposal    *glossaryProposalOrigin
	batchSize   int
	// newID returns the ID of a new concept or term.
	newID func() string

	counts     map[string]int
	appliedIDs []string
	// lowered holds PostgreSQL's lower() of the file's texts. Go's differs for some letters.
	lowered     map[string]string
	diagnostics []positionedGlossaryDiagnostic
}

// positionedGlossaryDiagnostic remembers its concept's place in the file: a batch saves its
// concepts before their terms, but the report keeps the file's order.
type positionedGlossaryDiagnostic struct {
	position   int
	diagnostic glossaryImportDiagnostic
}

type glossaryImportClaim struct{ kind, value string }

// glossaryImportClaims are the things a batch's rows change.
type glossaryImportClaims map[glossaryImportClaim]struct{}

// take claims what one row changes. It reports false, and claims nothing, when an earlier row
// changes something this one reads or changes.
func (c glossaryImportClaims) take(reads, writes []glossaryImportClaim) bool {
	for _, claim := range slices.Concat(reads, writes) {
		if _, taken := c[claim]; taken {
			return false
		}
	}
	for _, claim := range writes {
		c[claim] = struct{}{}
	}
	return true
}

// inGlossaryImportBatches calls save with the rows still to save, at most size of them, until none
// are left. save returns how many it saved: the rows before the first one that depends on them.
func inGlossaryImportBatches[T any](rows []T, limit int, save func([]T) (int, error)) error {
	size := limit
	for len(rows) > 0 {
		window := rows[:min(size, len(rows))]
		saved, err := save(window)
		if err != nil {
			return err
		}
		if saved < len(window) {
			// Many dependent rows in a row would be looked up again and again, so look less far
			// ahead until they are past.
			size = min(max(saved*2, glossaryImportMinBatchSize), limit)
		} else {
			size = min(size*2, limit)
		}
		rows = rows[saved:]
	}
	return nil
}

// glossaryImportItem is one of the file's concepts and the stored concept it matches.
type glossaryImportItem struct {
	position int
	concept  glossaryImportConcept
	// id is the file's concept ID when it is a valid one.
	id, primary, sourceTerm string
	existing                *storedImportConcept
	idTaken                 bool
}

type storedImportConcept struct {
	id string
	// primary and sourceTerms are in lower case.
	primary     string
	sourceTerms []string
}

func (w *glossaryImportWriter) apply(ctx context.Context, concepts []glossaryImportConcept) error {
	items := make([]glossaryImportItem, len(concepts))
	texts := []string{}
	for i, concept := range concepts {
		item := glossaryImportItem{position: i, concept: concept, primary: concept.PrimaryTerm}
		if validGlossaryID(concept.ID) {
			item.id = strings.ToLower(concept.ID)
		}
		if item.primary == "" && len(concept.Terms) > 0 {
			item.primary = concept.Terms[0].Term
		}
		if w.deduplicate {
			item.sourceTerm = importConceptSourceTerm(concept, w.glossary.SourceLocale)
		}
		texts = append(texts, item.primary, concept.PrimaryTerm)
		for _, term := range concept.Terms {
			texts = append(texts, trimGlossaryInput(term.Term))
		}
		items[i] = item
	}
	if err := w.lower(ctx, texts); err != nil {
		return err
	}
	err := inGlossaryImportBatches(items, w.batchSize, func(window []glossaryImportItem) (int, error) {
		if err := w.matchConcepts(ctx, window); err != nil {
			return 0, err
		}
		independent := w.independentConcepts(window)
		return independent, w.saveConcepts(ctx, window[:independent])
	})
	slices.SortStableFunc(w.diagnostics, func(a, b positionedGlossaryDiagnostic) int { return cmp.Compare(a.position, b.position) })
	return err
}

func (w *glossaryImportWriter) lower(ctx context.Context, texts []string) error {
	slices.Sort(texts)
	rows, err := w.tx.Query(ctx, `select t, lower(t) from unnest($1::text[]) as t`, slices.Compact(texts))
	if err != nil {
		return err
	}
	w.lowered = make(map[string]string, len(texts))
	var text, lowered string
	_, err = pgx.ForEachRow(rows, []any{&text, &lowered}, func() error {
		w.lowered[text] = lowered
		return nil
	})
	return err
}

// matchConcepts finds the stored concept each item stands for: the one with its ID, or, for an item
// without a valid ID, the one with its primary term. Failing both, the oldest concept with its
// source-language term when the import merges duplicates.
func (w *glossaryImportWriter) matchConcepts(ctx context.Context, window []glossaryImportItem) error {
	var ids, primaries, sourceTerms []string
	for _, item := range window {
		if item.id != "" {
			ids = append(ids, item.id)
		} else {
			primaries = append(primaries, w.lowered[item.concept.PrimaryTerm])
		}
		if item.sourceTerm != "" {
			sourceTerms = append(sourceTerms, w.lowered[item.sourceTerm])
		}
	}
	concepts := map[string]*storedImportConcept{}
	taken := map[string]bool{}
	byPrimary, bySourceTerm := map[string]*storedImportConcept{}, map[string]*storedImportConcept{}
	load := func(keys []string, found func(key string, live bool, concept *storedImportConcept), query string, args ...any) error {
		if len(keys) == 0 {
			return nil
		}
		rows, err := w.tx.Query(ctx, query, append([]any{w.glossary.ID, keys}, args...)...)
		if err != nil {
			return err
		}
		var key, id, primary string
		var live bool
		_, err = pgx.ForEachRow(rows, []any{&key, &id, &primary, &live}, func() error {
			if concepts[id] == nil {
				concepts[id] = &storedImportConcept{id: id, primary: primary}
			}
			found(key, live, concepts[id])
			return nil
		})
		return err
	}
	// The oldest concept with a key comes first, and wins.
	keepFirst := func(index map[string]*storedImportConcept) func(string, bool, *storedImportConcept) {
		return func(key string, _ bool, concept *storedImportConcept) {
			if index[key] == nil {
				index[key] = concept
			}
		}
	}
	byID := map[string]*storedImportConcept{}
	if err := load(ids, func(id string, live bool, concept *storedImportConcept) {
		taken[id] = true
		if live {
			byID[id] = concept
		}
	}, `select id::text, id::text, lower(primary_term), glossary_id=$1 and archived_at is null from glossary_concepts where id=any($2::uuid[])`); err != nil {
		return err
	}
	if err := load(primaries, keepFirst(byPrimary), `select lower(primary_term), id::text, lower(primary_term), true from glossary_concepts
		where glossary_id=$1 and archived_at is null and lower(primary_term)=any($2::text[]) order by created_at, id`); err != nil {
		return err
	}
	// Two lookups instead of a join: during a large import the planner still has the statistics of
	// the smaller glossary, and joins by reading all of it for every match.
	termsByConcept := map[string][]string{}
	if len(sourceTerms) > 0 {
		rows, err := w.tx.Query(ctx, findImportSourceTermsSQL, w.glossary.ID, sourceTerms, w.glossary.SourceLocale)
		if err != nil {
			return err
		}
		var conceptID, text string
		if _, err := pgx.ForEachRow(rows, []any{&conceptID, &text}, func() error {
			termsByConcept[conceptID] = append(termsByConcept[conceptID], text)
			return nil
		}); err != nil {
			return err
		}
	}
	keepFirstSourceTerm := keepFirst(bySourceTerm)
	if err := load(slices.Collect(maps.Keys(termsByConcept)), func(id string, live bool, concept *storedImportConcept) {
		for _, text := range termsByConcept[id] {
			keepFirstSourceTerm(text, live, concept)
		}
	}, `select id::text, id::text, lower(primary_term), true from glossary_concepts
		where glossary_id=$1 and archived_at is null and id=any($2::uuid[]) order by created_at, id`); err != nil {
		return err
	}
	matched := map[string]*storedImportConcept{}
	for i := range window {
		item := &window[i]
		item.idTaken = taken[item.id]
		if item.id != "" {
			item.existing = byID[item.id]
		} else {
			item.existing = byPrimary[w.lowered[item.concept.PrimaryTerm]]
		}
		if item.existing == nil && item.sourceTerm != "" {
			item.existing = bySourceTerm[w.lowered[item.sourceTerm]]
		}
		if item.existing != nil {
			matched[item.existing.id] = item.existing
		}
	}
	return w.loadSourceTerms(ctx, matched)
}

// findImportSourceTermsSQL finds a glossary's live terms in the source language whose text is one
// of $2, ignoring case. It filters on glossary_id and lower(source_term) so Postgres can use
// idx_glossary_terms_glossary_source_term_ci; every term write keeps source_term equal to term.
const findImportSourceTermsSQL = `select concept_id::text, lower(source_term) from glossary_terms
	where glossary_id=$1 and concept_id is not null and archived_at is null and lower(source_term)=any($2::text[]) and lower(locale)=lower($3)`

// loadSourceTerms adds the stored source-language terms that saving the concepts may replace.
func (w *glossaryImportWriter) loadSourceTerms(ctx context.Context, concepts map[string]*storedImportConcept) error {
	if len(concepts) == 0 || !w.deduplicate {
		return nil
	}
	rows, err := w.tx.Query(ctx, `select concept_id::text, lower(source_term) from glossary_terms
		where concept_id=any($1::uuid[]) and archived_at is null and lower(locale)=lower($2)`,
		slices.Collect(maps.Keys(concepts)), w.glossary.SourceLocale)
	if err != nil {
		return err
	}
	var id, sourceTerm string
	_, err = pgx.ForEachRow(rows, []any{&id, &sourceTerm}, func() error {
		concepts[id].sourceTerms = append(concepts[id].sourceTerms, sourceTerm)
		return nil
	})
	return err
}

// leftOut reports whether the import's mode changes nothing for the item.
func (w *glossaryImportWriter) leftOut(item glossaryImportItem) bool {
	return (w.mode == "create" && item.existing != nil) || (w.mode == "update" && item.existing == nil)
}

// independentConcepts returns how many of the window's first concepts can be saved together. It
// stops at the first one that an earlier concept in the window could change the match of.
func (w *glossaryImportWriter) independentConcepts(window []glossaryImportItem) int {
	claims := glossaryImportClaims{}
	for i, item := range window {
		var reads, writes []glossaryImportClaim
		if item.id != "" {
			reads = append(reads, glossaryImportClaim{"id", item.id})
		} else {
			reads = append(reads, glossaryImportClaim{"primary", w.lowered[item.concept.PrimaryTerm]})
		}
		if item.sourceTerm != "" {
			reads = append(reads, glossaryImportClaim{"source", w.lowered[item.sourceTerm]})
		}
		if !w.leftOut(item) {
			writes = append(writes, glossaryImportClaim{"primary", w.lowered[item.primary]})
			if item.existing != nil {
				writes = append(writes, glossaryImportClaim{"id", item.existing.id}, glossaryImportClaim{"primary", item.existing.primary})
				for _, text := range item.existing.sourceTerms {
					writes = append(writes, glossaryImportClaim{"source", text})
				}
			} else if item.id != "" && !item.idTaken {
				writes = append(writes, glossaryImportClaim{"id", item.id})
			}
			if w.deduplicate {
				for _, term := range item.concept.Terms {
					if strings.EqualFold(importTermLocale(term), w.glossary.SourceLocale) {
						writes = append(writes, glossaryImportClaim{"source", w.lowered[trimGlossaryInput(term.Term)]})
					}
				}
			}
		}
		if !claims.take(reads, writes) {
			return i
		}
	}
	return len(window)
}

func importTermLocale(term glossaryImportTerm) string {
	return strings.ReplaceAll(trimGlossaryInput(term.Locale), "_", "-")
}

// importConceptColumns holds the values of several concepts, one slice per column.
type importConceptColumns struct {
	ids, primaries, subjects, definitions, notes []string
}

func (c *importConceptColumns) add(id string, item glossaryImportItem) {
	c.ids = append(c.ids, id)
	c.primaries = append(c.primaries, item.primary)
	c.subjects = append(c.subjects, item.concept.Subject)
	c.definitions = append(c.definitions, item.concept.Definition)
	c.notes = append(c.notes, item.concept.Note)
}

const importConceptRows = `unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[]) as u(id, primary_term, subject, definition, note)`

func (w *glossaryImportWriter) saveConcepts(ctx context.Context, items []glossaryImportItem) error {
	var updates, creates importConceptColumns
	terms := []glossaryImportTermItem{}
	for _, item := range items {
		if w.leftOut(item) {
			if w.mode == "create" {
				w.counts["skipped"]++
				w.counts["conceptsSkipped"]++
				continue
			}
			w.counts["failed"]++
			w.counts["conceptsFailed"]++
			id := item.concept.ID
			w.report(item.position, glossaryImportDiagnostic{Severity: "error", Code: "concept_not_found", Message: "Concept not found for update", ConceptID: &id})
			continue
		}
		var conceptID string
		switch {
		case item.existing != nil:
			conceptID = item.existing.id
			updates.add(conceptID, item)
			if w.mode == "merge" || w.mode == "replace" {
				w.counts["merged"]++
				w.counts["conceptsMerged"]++
			} else {
				w.counts["updated"]++
				w.counts["conceptsUpdated"]++
			}
		default:
			// A file exported from another glossary, or naming an archived concept of this one,
			// carries IDs that are taken, so those concepts get new IDs.
			conceptID = item.id
			if conceptID == "" || item.idTaken {
				conceptID = w.newID()
			}
			creates.add(conceptID, item)
			w.counts["created"]++
			w.counts["conceptsCreated"]++
		}
		w.appliedIDs = append(w.appliedIDs, conceptID)
		for _, term := range item.concept.Terms {
			if w.proposal != nil {
				// Only a manager's review approves a contributor's terms, not their file.
				term.ReviewStatus = ""
			}
			termItem := glossaryImportTermItem{position: item.position, conceptID: conceptID, term: term, locale: importTermLocale(term), text: trimGlossaryInput(term.Term)}
			if termItem.locale == "" || termItem.text == "" {
				continue
			}
			if validGlossaryID(term.ID) {
				termItem.id = strings.ToLower(term.ID)
			}
			terms = append(terms, termItem)
		}
	}
	if len(updates.ids) > 0 {
		if _, err := w.tx.Exec(ctx, `update glossary_concepts c set primary_term=u.primary_term, subject=u.subject, definition=u.definition, note=u.note,
				modified_by_user_id=$7::uuid, version=c.version+1, updated_at=now()
			from `+importConceptRows+` where c.id=u.id and c.glossary_id=$1::uuid`,
			w.glossary.ID, updates.ids, updates.primaries, updates.subjects, updates.definitions, updates.notes, w.userID); err != nil {
			return err
		}
	}
	if len(creates.ids) > 0 {
		if _, err := w.tx.Exec(ctx, `insert into glossary_concepts (id, glossary_id, primary_term, subject, definition, note, created_by_user_id, modified_by_user_id, review_status)
			select u.id, $1::uuid, u.primary_term, u.subject, u.definition, u.note, $7::uuid, $7::uuid, $8::text from `+importConceptRows,
			w.glossary.ID, creates.ids, creates.primaries, creates.subjects, creates.definitions, creates.notes, w.userID, glossaryReviewStatusFor(w.proposal)); err != nil {
			return err
		}
	}
	return inGlossaryImportBatches(terms, w.batchSize, func(window []glossaryImportTermItem) (int, error) {
		if err := w.matchTerms(ctx, window); err != nil {
			return 0, err
		}
		independent := w.independentTerms(window)
		return independent, w.saveTerms(ctx, window[:independent])
	})
}

func (w *glossaryImportWriter) report(position int, diagnostic glossaryImportDiagnostic) {
	w.diagnostics = append(w.diagnostics, positionedGlossaryDiagnostic{position, diagnostic})
}

// glossaryImportTermItem is one of the file's terms and the stored term it matches.
type glossaryImportTermItem struct {
	position           int
	conceptID          string
	term               glossaryImportTerm
	id, locale, text   string
	existing           *storedImportTerm
	idInAnotherConcept bool
}

type storedImportTerm struct{ id, conceptID, locale, lowerText string }

func importTermKey(conceptID, locale, lowerText string) string {
	return conceptID + "\x00" + locale + "\x00" + lowerText
}

// matchTerms finds the stored term each item stands for: the one with its ID, else the one in its
// concept with its locale and text, ignoring case.
func (w *glossaryImportWriter) matchTerms(ctx context.Context, window []glossaryImportTermItem) error {
	conceptIDs, termIDs := []string{}, []string{}
	for _, item := range window {
		if n := len(conceptIDs); n == 0 || conceptIDs[n-1] != item.conceptID {
			conceptIDs = append(conceptIDs, item.conceptID)
		}
		if item.id != "" {
			termIDs = append(termIDs, item.id)
		}
	}
	byID, byText := map[string]*storedImportTerm{}, map[string]*storedImportTerm{}
	for _, lookup := range []struct {
		where string
		ids   []string
	}{{`concept_id=any($2::uuid[])`, conceptIDs}, {`id=any($2::uuid[])`, termIDs}} {
		if len(lookup.ids) == 0 {
			continue
		}
		rows, err := w.tx.Query(ctx, `select id::text, coalesce(concept_id::text,''), coalesce(locale,''), coalesce(lower(term),'') from glossary_terms
			where glossary_id=$1 and archived_at is null and `+lookup.where+` order by created_at, id`, w.glossary.ID, lookup.ids)
		if err != nil {
			return err
		}
		var stored storedImportTerm
		if _, err := pgx.ForEachRow(rows, []any{&stored.id, &stored.conceptID, &stored.locale, &stored.lowerText}, func() error {
			term := stored
			byID[term.id] = &term
			if key := importTermKey(term.conceptID, term.locale, term.lowerText); byText[key] == nil {
				byText[key] = &term
			}
			return nil
		}); err != nil {
			return err
		}
	}
	for i := range window {
		item := &window[i]
		item.existing, item.idInAnotherConcept = nil, false
		if stored := byID[item.id]; stored != nil {
			item.idInAnotherConcept = stored.conceptID != item.conceptID
			if !item.idInAnotherConcept {
				item.existing = stored
			}
			continue
		}
		item.existing = byText[importTermKey(item.conceptID, item.locale, w.lowered[item.text])]
	}
	return nil
}

// independentTerms is independentConcepts for terms.
func (w *glossaryImportWriter) independentTerms(window []glossaryImportTermItem) int {
	claims := glossaryImportClaims{}
	for i, item := range window {
		text := glossaryImportClaim{"text", importTermKey(item.conceptID, item.locale, w.lowered[item.text])}
		reads := []glossaryImportClaim{text}
		if item.id != "" {
			reads = append(reads, glossaryImportClaim{"id", item.id})
		}
		var writes []glossaryImportClaim
		switch {
		case item.idInAnotherConcept:
		case item.existing == nil:
			writes = append(writes, text)
		case w.mode != "create":
			writes = append(writes, text, glossaryImportClaim{"id", item.existing.id},
				glossaryImportClaim{"text", importTermKey(item.existing.conceptID, item.existing.locale, item.existing.lowerText)})
		}
		if !claims.take(reads, writes) {
			return i
		}
	}
	return len(window)
}

// importTermColumns holds the values of several terms, one slice per column.
type importTermColumns struct {
	ids, conceptIDs, locales, terms, descriptions, notes, partsOfSpeech, statuses, reviewStatuses []string
	forbidden                                                                                     []bool
}

func (c *importTermColumns) add(id string, item glossaryImportTermItem) {
	c.ids = append(c.ids, id)
	c.conceptIDs = append(c.conceptIDs, item.conceptID)
	c.locales = append(c.locales, item.locale)
	c.terms = append(c.terms, item.text)
	c.descriptions = append(c.descriptions, item.term.Description)
	c.notes = append(c.notes, item.term.Note)
	c.partsOfSpeech = append(c.partsOfSpeech, item.term.PartOfSpeech)
	c.statuses = append(c.statuses, firstNonEmpty(item.term.Status, "draft"))
	c.reviewStatuses = append(c.reviewStatuses, item.term.ReviewStatus)
	c.forbidden = append(c.forbidden, item.term.Forbidden)
}

func (c *importTermColumns) args(glossaryID, userID string, extra ...any) []any {
	return append([]any{
		glossaryID, userID, c.ids, c.conceptIDs, c.locales, c.terms, c.descriptions, c.notes, c.partsOfSpeech, c.statuses, c.reviewStatuses, c.forbidden,
	}, extra...)
}

const importTermRows = `unnest($3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::bool[])
	as u(id, concept_id, locale, term, description, note, part_of_speech, status, review_status, forbidden)`

func (w *glossaryImportWriter) saveTerms(ctx context.Context, items []glossaryImportTermItem) error {
	var updates, creates importTermColumns
	for _, item := range items {
		switch {
		case item.idInAnotherConcept:
			w.counts["failed"]++
			id, conceptID := item.term.ID, item.conceptID
			w.report(item.position, glossaryImportDiagnostic{
				Severity: "error", Code: "term_id_conflict", Message: "Term id belongs to another concept in this glossary",
				ConceptID: &conceptID, TermID: &id,
			})
		case item.existing != nil && w.mode == "create":
			w.counts["termsSkipped"]++
			w.counts["skipped"]++
		case item.existing != nil:
			w.counts["termsMerged"]++
			updates.add(item.existing.id, item)
		default:
			if utf16Length(item.text) > 1000 {
				return invalidGlossary()
			}
			w.counts["termsCreated"]++
			w.counts["created"]++
			creates.add(w.newID(), item)
		}
	}
	if len(updates.ids) > 0 {
		if _, err := w.tx.Exec(ctx, `update glossary_terms t set locale=u.locale, term=u.term, source_term=u.term, target_term=u.term, description=u.description,
				note=u.note, part_of_speech=u.part_of_speech, status=u.status, forbidden=u.forbidden,
				review_status=coalesce(nullif(u.review_status,''), t.review_status), modified_by_user_id=$2::uuid, version=t.version+1, updated_at=now()
			from `+importTermRows+` where t.id=u.id and t.concept_id=u.concept_id and t.glossary_id=$1::uuid`,
			updates.args(w.glossary.ID, w.userID)...); err != nil {
			return err
		}
	}
	if len(creates.ids) == 0 {
		return nil
	}
	// As in insertGlossaryTerm, a new term replaces a rejected proposal with the same text, which
	// still holds the unique key.
	if _, err := w.tx.Exec(ctx, `delete from glossary_terms t using unnest($1::uuid[], $2::text[], $3::text[]) as u(concept_id, locale, term)
		where t.concept_id=u.concept_id and t.locale=u.locale and t.term=u.term and not `+glossaryNotRejectedTermSQL,
		creates.conceptIDs, creates.locales, creates.terms); err != nil {
		return err
	}
	var proposalSource *string
	if w.proposal != nil {
		proposalSource = &w.proposal.source
	}
	_, err := w.tx.Exec(ctx, `insert into glossary_terms (id, glossary_id, concept_id, locale, term, source_term, target_term, description, note, part_of_speech, status,
			case_sensitive, forbidden, provenance, created_by_user_id, modified_by_user_id, include_word_forms, review_status, proposal_source)
		select u.id, $1::uuid, u.concept_id, u.locale, u.term, u.term, u.term, u.description, u.note, u.part_of_speech, u.status,
			$13::bool, u.forbidden, 'manual', $2::uuid, $2::uuid, $14::bool, coalesce(nullif(u.review_status,''), $15::text), $16::text
		from `+importTermRows,
		creates.args(w.glossary.ID, w.userID, w.glossary.DefaultCaseSensitive, w.glossary.DefaultIncludeWordForms, glossaryReviewStatusFor(w.proposal), proposalSource)...)
	return err
}

// recordGlossaryImportDiagnostics adds the diagnostics to an import run's report, in order: reports
// list them by created_at, so each one is a microsecond after the last.
func recordGlossaryImportDiagnostics(ctx context.Context, db dictionaryDB, runID string, diagnostics []glossaryImportDiagnostic) error {
	for start := 0; start < len(diagnostics); start += glossaryImportBatchSize {
		var severities, codes, messages []string
		var sourceRows []*int
		var conceptIDs, termIDs, fields []*string
		for _, d := range diagnostics[start:min(start+glossaryImportBatchSize, len(diagnostics))] {
			severities = append(severities, d.Severity)
			codes = append(codes, d.Code)
			messages = append(messages, d.Message)
			sourceRows = append(sourceRows, d.SourceRow)
			conceptIDs = append(conceptIDs, d.ConceptID)
			termIDs = append(termIDs, d.TermID)
			fields = append(fields, d.Field)
		}
		if _, err := db.Exec(ctx, `insert into glossary_import_report_entries (run_id, severity, code, message, source_row, concept_id, term_id, field, created_at)
			select $1::uuid, d.severity, d.code, d.message, d.source_row, d.concept_id, d.term_id, d.field, now() + ($2::bigint + d.position) * interval '1 microsecond'
			from unnest($3::text[], $4::text[], $5::text[], $6::int[], $7::text[], $8::text[], $9::text[]) with ordinality
			  as d(severity, code, message, source_row, concept_id, term_id, field, position)`,
			runID, start, severities, codes, messages, sourceRows, conceptIDs, termIDs, fields); err != nil {
			return err
		}
	}
	return nil
}

// importedConcepts reads the import's concepts with their terms, in the order of ids. A concept
// that is gone since the import is left out.
func (api *glossaryAPI) importedConcepts(ctx context.Context, g glossaryRecord, ids []string) ([]glossaryConceptRecord, error) {
	applied := make([]glossaryConceptRecord, 0, len(ids))
	for chunk := range slices.Chunk(ids, glossaryImportBatchSize) {
		rows, err := api.pool.Query(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=any($1::uuid[]) and c.glossary_id=$2 and c.archived_at is null`, chunk, g.ID)
		if err != nil {
			return applied, err
		}
		concepts := map[string]*glossaryConceptRecord{}
		found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (glossaryConceptRecord, error) { return scanGlossaryConcept(row) })
		if err != nil {
			return applied, err
		}
		for i := range found {
			concepts[found[i].ID] = &found[i]
		}
		rows, err = api.pool.Query(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.glossary_id=$1 and t.concept_id=any($2::uuid[]) and t.archived_at is null order by t.locale, t.term`, g.ID, chunk)
		if err != nil {
			return applied, err
		}
		terms, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (glossaryConceptTermRecord, error) {
			return scanGlossaryTerm(row, g.SourceLocale)
		})
		if err != nil {
			return applied, err
		}
		for _, term := range terms {
			if concept := concepts[term.ConceptID]; concept != nil {
				concept.Terms = append(concept.Terms, term)
			}
		}
		for _, id := range chunk {
			if concept := concepts[id]; concept != nil {
				applied = append(applied, *concept)
			}
		}
	}
	return applied, nil
}
