package main

import (
	"context"
	"errors"
	"log/slog"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// importBatchConcepts and importBatchTerms bound what one group of statements saves.
	importBatchConcepts = 1000
	importBatchTerms    = 5000
	// importMinBatchConcepts is the smallest batch tried after concepts that depend on each other.
	importMinBatchConcepts = 16
)

// conceptPlan is one concept of the file with what the glossary holds for it.
type conceptPlan struct {
	concept interchangeConcept
	// conceptID is the concept it matched, or blank.
	conceptID       string
	oldPrimaryTerm  string
	matchedByDedupe bool
	// lowered is each term's text in lower case, as PostgreSQL lowers it.
	lowered []string
	// sourceTerm finds the concept by its source text when deduplicating.
	sourceTerm, loweredSourceTerm string
	// existing is the stored term each of the file's terms updates, or nil to add it.
	existing []*matchedTerm
	// alone marks a concept whose own terms depend on each other, or that must fail: saveConcept
	// saves it.
	alone bool
}

type matchedTerm struct {
	id, conceptID, locale, term, lowered string
}

// saveConcepts saves the file's concepts in order, many per statement, and returns what happened
// to each. Concepts that could match or change the same concept or term never share a batch, so
// the result is the same as calling saveConcept for each one.
func saveConcepts(ctx context.Context, tx pgx.Tx, glossaryID string, concepts []interchangeConcept, mode string, options saveConceptOptions) ([]savedConcept, error) {
	results := make([]savedConcept, 0, len(concepts))
	index, err := loadConceptIndex(ctx, tx, glossaryID, options.sourceLocale)
	if err != nil {
		return nil, err
	}
	size := importBatchConcepts
	for len(results) < len(concepts) {
		window := batchWindow(concepts[len(results):], size)
		saved, err := saveConceptBatch(ctx, tx, index, window, mode, options)
		if err != nil && isDataError(err) {
			// Saving one at a time gives the file's own error, or succeeds when only the batch failed.
			slog.WarnContext(ctx, "glossary_import_batch_failed", servicelog.ErrorAttrs(err)...)
			saved, err = saveConceptsOneByOne(ctx, tx, glossaryID, window, mode, options)
		}
		if err != nil {
			return nil, err
		}
		if len(saved) < len(window) {
			// Many dependent concepts in a row would be looked up again and again, so look less
			// far ahead until they are past.
			size = min(max(len(saved)*2, importMinBatchConcepts), importBatchConcepts)
		} else {
			size = min(size*2, importBatchConcepts)
		}
		var savedIDs []string
		for _, concept := range saved {
			if concept.ConceptID != "" {
				savedIDs = append(savedIDs, concept.ConceptID)
			}
		}
		if err := index.refresh(ctx, savedIDs); err != nil {
			return nil, err
		}
		results = append(results, saved...)
	}
	return results, nil
}

func saveConceptsOneByOne(ctx context.Context, tx pgx.Tx, glossaryID string, concepts []interchangeConcept, mode string, options saveConceptOptions) ([]savedConcept, error) {
	results := make([]savedConcept, 0, len(concepts))
	for _, concept := range concepts {
		saved, err := saveConcept(ctx, tx, glossaryID, concept, mode, options)
		if err != nil {
			return nil, err
		}
		results = append(results, saved)
	}
	return results, nil
}

func batchWindow(concepts []interchangeConcept, size int) []interchangeConcept {
	terms := 0
	for i, concept := range concepts {
		terms += len(concept.Terms)
		if i == size || (i > 0 && terms > importBatchTerms) {
			return concepts[:i]
		}
	}
	return concepts
}

// isDataError reports whether PostgreSQL refused a value or a constraint, as opposed to a lost
// connection or a timeout.
func isDataError(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && (strings.HasPrefix(pgErr.Code, "22") || strings.HasPrefix(pgErr.Code, "23") || strings.HasPrefix(pgErr.Code, "21"))
}

// saveConceptBatch saves the window's first concepts, up to one that depends on an earlier one.
// When it fails, nothing of it is saved.
func saveConceptBatch(ctx context.Context, tx pgx.Tx, index *conceptIndex, window []interchangeConcept, mode string, options saveConceptOptions) ([]savedConcept, error) {
	savepoint, err := tx.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = savepoint.Rollback(ctx) }()
	b := conceptBatch{tx: savepoint, index: index, glossaryID: index.glossaryID, mode: mode, options: options}
	plans, err := b.plan(ctx, window)
	if err != nil {
		return nil, err
	}
	plans = plans[:b.independent(plans)]
	results, err := b.save(ctx, plans)
	if err != nil {
		return nil, err
	}
	return results, savepoint.Commit(ctx)
}

type conceptBatch struct {
	tx               pgx.Tx
	index            *conceptIndex
	glossaryID, mode string
	options          saveConceptOptions
}

// plan finds the concept and the terms each concept of the file matches, by the rules of
// saveConcept.
func (b conceptBatch) plan(ctx context.Context, window []interchangeConcept) ([]*conceptPlan, error) {
	plans := make([]*conceptPlan, len(window))
	for i, concept := range window {
		plans[i] = &conceptPlan{concept: concept, existing: make([]*matchedTerm, len(concept.Terms))}
		if b.options.deduplicate {
			plans[i].sourceTerm = conceptSourceTerm(concept, b.options.sourceLocale)
		}
	}
	if err := b.lowerTexts(ctx, plans); err != nil {
		return nil, err
	}
	for _, p := range plans {
		b.matchConcept(p)
	}
	if err := b.matchTermsByID(ctx, plans); err != nil {
		return nil, err
	}
	return plans, b.matchTermsByText(ctx, plans)
}

// lowerTexts lowers the texts in the database, whose rules differ from Go's for some letters.
func (b conceptBatch) lowerTexts(ctx context.Context, plans []*conceptPlan) error {
	var texts []string
	for _, p := range plans {
		texts = append(texts, p.sourceTerm)
		for _, t := range p.concept.Terms {
			texts = append(texts, t.Term)
		}
	}
	rows, err := b.tx.Query(ctx, `select lower(v.text) from unnest($1::text[]) with ordinality as v(text, position) order by v.position`, texts)
	if err != nil {
		return err
	}
	lowered, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, p := range plans {
		p.loweredSourceTerm = lowered[0]
		p.lowered = lowered[1 : 1+len(p.concept.Terms)]
		lowered = lowered[1+len(p.concept.Terms):]
	}
	return nil
}

func (b conceptBatch) matchConcept(p *conceptPlan) {
	var match *indexedConcept
	if id, err := uuid.Parse(strings.TrimPrefix(p.concept.ID, "c-")); err == nil {
		match = b.index.concepts[id.String()]
	}
	if match == nil && shouldLookupConceptByPrimaryTerm(p.concept) {
		match = oldest(b.index.byPrimaryTerm[p.concept.PrimaryTerm])
	}
	if match == nil && p.sourceTerm != "" {
		match = oldest(b.index.bySourceTerm[p.loweredSourceTerm])
		p.matchedByDedupe = match != nil
	}
	if match != nil {
		p.conceptID, p.oldPrimaryTerm = match.id, match.primaryTerm
	}
}

type termRef struct {
	plan  *conceptPlan
	index int
}

// matchTerms runs a lookup of stored terms. Its rows start with a position in the values sought.
// The lookups compare glossary_id as text so that PostgreSQL finds each term by its own index: with
// old statistics it could read the whole glossary for each one instead.
func (b conceptBatch) matchTerms(ctx context.Context, sql string, sought []termRef, args ...any) error {
	if len(sought) == 0 {
		return nil
	}
	rows, err := b.tx.Query(ctx, sql, args...)
	if err != nil {
		return err
	}
	var position int
	var term matchedTerm
	_, err = pgx.ForEachRow(rows, []any{&position, &term.id, &term.conceptID, &term.locale, &term.term, &term.lowered}, func() error {
		found := term
		ref := sought[position-1]
		ref.plan.existing[ref.index] = &found
		return nil
	})
	return err
}

func (b conceptBatch) matchTermsByID(ctx context.Context, plans []*conceptPlan) error {
	if b.mode == "create" {
		return nil
	}
	var ids []string
	var sought []termRef
	for _, p := range plans {
		for i, t := range p.concept.Terms {
			stableID := strings.TrimPrefix(t.ID, "t-")
			if _, err := uuid.Parse(stableID); err == nil {
				ids, sought = append(ids, stableID), append(sought, termRef{p, i})
			}
		}
	}
	return b.matchTerms(ctx, `select v.position, t.id::text, coalesce(t.concept_id::text,''), coalesce(t.locale,''), coalesce(t.term,''), lower(coalesce(t.term,''))
		from unnest($2::uuid[]) with ordinality as v(id, position)
		join glossary_terms t on t.id = v.id
		where t.glossary_id::text = $1 and t.archived_at is null`, sought, b.glossaryID, ids)
}

// matchTermsByText is findConceptTermCaseInsensitiveSQL for many terms.
func (b conceptBatch) matchTermsByText(ctx context.Context, plans []*conceptPlan) error {
	var conceptIDs, locales, terms []string
	var sought []termRef
	for _, p := range plans {
		if !p.matchedByDedupe {
			continue
		}
		for i, t := range p.concept.Terms {
			if p.existing[i] == nil {
				conceptIDs, locales, terms = append(conceptIDs, p.conceptID), append(locales, t.Locale), append(terms, t.Term)
				sought = append(sought, termRef{p, i})
			}
		}
	}
	return b.matchTerms(ctx, `select distinct on (v.position) v.position, t.id::text, t.concept_id::text, t.locale, t.term, lower(t.term)
		from unnest($2::uuid[], $3::text[], $4::text[]) with ordinality as v(concept_id, locale, term, position)
		join glossary_terms t on t.concept_id = v.concept_id and t.locale = v.locale
			and lower(t.term) = lower(v.term) and t.archived_at is null
		where t.glossary_id::text = $1
		order by v.position, (t.term = v.term) desc, t.created_at, t.id`, sought, b.glossaryID, conceptIDs, locales, terms)
}

type batchClaim struct{ kind, value string }

// independent returns how many of the first concepts can be saved in any order, and marks the ones
// that saveConcept has to save. It stops at the first concept that looks for or changes a concept,
// a primary term, a source text or a term that an earlier one does.
func (b conceptBatch) independent(plans []*conceptPlan) int {
	claimed := map[batchClaim]struct{}{}
	for i, p := range plans {
		p.alone = b.termsDepend(p)
		claims := b.claims(p)
		for _, c := range claims {
			if _, ok := claimed[c]; ok {
				return i
			}
		}
		for _, c := range claims {
			claimed[c] = struct{}{}
		}
	}
	return len(plans)
}

func (b conceptBatch) claims(p *conceptPlan) []batchClaim {
	claims := make([]batchClaim, 0, 4+2*len(p.concept.Terms))
	claim := func(kind, value string) {
		if value != "" {
			claims = append(claims, batchClaim{kind, value})
		}
	}
	claim("concept", p.conceptID)
	claim("primary", newConceptPrimaryTerm(p.concept))
	claim("primary", p.oldPrimaryTerm)
	claim("source", p.loweredSourceTerm)
	for i, t := range p.concept.Terms {
		if b.mode != "create" {
			if id, err := uuid.Parse(strings.TrimPrefix(t.ID, "t-")); err == nil {
				claim("term", id.String())
			}
		}
		if b.options.deduplicate && localeKey(t.Locale) == b.sourceLocaleKey() {
			claim("source", p.lowered[i])
		}
		if old := p.existing[i]; old != nil {
			claim("term", old.id)
			if b.options.deduplicate {
				claim("source", old.lowered)
			}
		}
	}
	return claims
}

func (b conceptBatch) sourceLocaleKey() string {
	if canonical, ok := canonicalGlossaryImportLocale(b.options.sourceLocale); ok {
		return localeKey(canonical)
	}
	return localeKey(b.options.sourceLocale)
}

// termsDepend reports whether the order of the concept's terms matters, or one of them belongs to
// another concept, which fails the import.
func (b conceptBatch) termsDepend(p *conceptPlan) bool {
	claimed := map[batchClaim]struct{}{}
	for i, t := range p.concept.Terms {
		text := t.Term
		if p.matchedByDedupe {
			text = p.lowered[i]
		}
		claims := []batchClaim{{"text", t.Locale + "\x00" + text}}
		if old := p.existing[i]; old != nil {
			if glossaryTermBelongsToOtherConcept(old.conceptID, p.conceptID) {
				return true
			}
			oldText := old.term
			if p.matchedByDedupe {
				oldText = old.lowered
			}
			claims = append(claims, batchClaim{"id", old.id})
			if replaced := (batchClaim{"text", old.locale + "\x00" + oldText}); replaced != claims[0] {
				claims = append(claims, replaced)
			}
		}
		for _, c := range claims {
			if _, ok := claimed[c]; ok {
				return true
			}
			claimed[c] = struct{}{}
		}
	}
	return false
}

func (b conceptBatch) save(ctx context.Context, plans []*conceptPlan) ([]savedConcept, error) {
	results := make([]savedConcept, len(plans))
	var created, updated conceptColumns
	var termUpdates termColumns
	termUpserts := map[termUpsertFlags]*termColumns{}
	var alone []int
	for i, p := range plans {
		result := &results[i]
		exists := p.conceptID != ""
		if b.mode == "create" && exists {
			result.SkipCode = skipConceptExists
			continue
		}
		if b.mode == "update" && !exists {
			result.SkipCode = skipConceptNotFound
			continue
		}
		if p.alone {
			alone = append(alone, i)
			continue
		}
		if !exists {
			p.conceptID = uuid.NewString()
			created.add(p.conceptID, newConceptPrimaryTerm(p.concept), !p.concept.Present.Translatable || p.concept.Translatable, p.concept)
			result.ConceptsCreated = 1
		} else {
			if !p.concept.TermsOnly || p.concept.Present.any() {
				updated.add(p.conceptID, p.concept.PrimaryTerm, p.concept.Translatable, p.concept)
			}
			if b.mode == "merge" {
				result.ConceptsMerged = 1
			} else {
				result.ConceptsUpdated = 1
			}
		}
		result.ConceptID = p.conceptID
		for j, t := range p.concept.Terms {
			write := newTermWrite(b.glossaryID, p.conceptID, t, p.concept.TermsOnly, b.options)
			old := p.existing[j]
			if old != nil {
				termUpdates.add(old.id, write)
			} else {
				flags := termUpsertFlags{write.termsOnly, write.partOfSpeechSet, write.statusSet, t.CaseSensitiveSet, write.reviewStatusSet}
				if termUpserts[flags] == nil {
					termUpserts[flags] = &termColumns{}
				}
				termUpserts[flags].add("", write)
			}
			switch {
			case b.mode == "merge":
				result.TermsMerged++
			case old != nil:
				result.TermsUpdated++
			default:
				result.TermsCreated++
			}
		}
	}
	if err := b.createConcepts(ctx, created); err != nil {
		return nil, err
	}
	if err := b.updateConcepts(ctx, updated); err != nil {
		return nil, err
	}
	if err := b.updateTerms(ctx, termUpdates); err != nil {
		return nil, err
	}
	for flags, terms := range termUpserts {
		if err := b.upsertTerms(ctx, flags, *terms); err != nil {
			return nil, err
		}
	}
	for _, i := range alone {
		saved, err := saveConcept(ctx, b.tx, b.glossaryID, plans[i].concept, b.mode, b.options)
		if err != nil {
			return nil, err
		}
		results[i] = saved
	}
	return results, nil
}

// newConceptPrimaryTerm is the primary term a concept of the file gets when it is new.
func newConceptPrimaryTerm(c interchangeConcept) string {
	if strings.TrimSpace(c.PrimaryTerm) == "" && len(c.Terms) > 0 {
		return c.Terms[0].Term
	}
	return c.PrimaryTerm
}

// conceptColumns holds the values of several concepts, one slice per column.
type conceptColumns struct {
	ids, primaryTerms, subjects, definitions, notes, urls, figures                         []string
	translatable                                                                           []bool
	primaryTermSet, subjectSet, definitionSet, translatableSet, noteSet, urlSet, figureSet []bool
}

func (c *conceptColumns) add(id, primaryTerm string, translatable bool, concept interchangeConcept) {
	c.ids = append(c.ids, id)
	c.primaryTerms = append(c.primaryTerms, primaryTerm)
	c.subjects = append(c.subjects, concept.Subject)
	c.definitions = append(c.definitions, concept.Definition)
	c.translatable = append(c.translatable, translatable)
	c.notes = append(c.notes, concept.Note)
	c.urls = append(c.urls, concept.URL)
	c.figures = append(c.figures, concept.Figure)
	c.primaryTermSet = append(c.primaryTermSet, concept.Present.PrimaryTerm)
	c.subjectSet = append(c.subjectSet, concept.Present.Subject)
	c.definitionSet = append(c.definitionSet, concept.Present.Definition)
	c.translatableSet = append(c.translatableSet, concept.Present.Translatable)
	c.noteSet = append(c.noteSet, concept.Present.Note)
	c.urlSet = append(c.urlSet, concept.Present.URL)
	c.figureSet = append(c.figureSet, concept.Present.Figure)
}

func (b conceptBatch) createConcepts(ctx context.Context, c conceptColumns) error {
	if len(c.ids) == 0 {
		return nil
	}
	reviewStatus := "approved"
	if b.options.contributor {
		reviewStatus = "proposed"
	}
	_, err := b.tx.Exec(ctx, `insert into glossary_concepts (id,glossary_id,primary_term,subject,definition,translatable,note,url,figure,review_status)
		select n.id,$1::uuid,n.primary_term,n.subject,n.definition,n.translatable,n.note,n.url,n.figure,$2::text
		from unnest($3::uuid[],$4::text[],$5::text[],$6::text[],$7::bool[],$8::text[],$9::text[],$10::text[])
		  as n(id,primary_term,subject,definition,translatable,note,url,figure)`,
		b.glossaryID, reviewStatus, c.ids, c.primaryTerms, c.subjects, c.definitions, c.translatable, c.notes, c.urls, c.figures)
	return err
}

// updateConcepts writes only the fields the file has, as conceptMergeUpdate does.
func (b conceptBatch) updateConcepts(ctx context.Context, c conceptColumns) error {
	if len(c.ids) == 0 {
		return nil
	}
	_, err := b.tx.Exec(ctx, `update glossary_concepts c set
			primary_term = case when u.primary_term_set then u.primary_term else c.primary_term end,
			subject = case when u.subject_set then u.subject else c.subject end,
			definition = case when u.definition_set then u.definition else c.definition end,
			translatable = case when u.translatable_set then u.translatable else c.translatable end,
			note = case when u.note_set then u.note else c.note end,
			url = case when u.url_set then u.url else c.url end,
			figure = case when u.figure_set then u.figure else c.figure end,
			updated_at = now()
		from unnest($1::uuid[],$2::text[],$3::text[],$4::text[],$5::bool[],$6::text[],$7::text[],$8::text[],
			$9::bool[],$10::bool[],$11::bool[],$12::bool[],$13::bool[],$14::bool[],$15::bool[])
		  as u(id,primary_term,subject,definition,translatable,note,url,figure,
			primary_term_set,subject_set,definition_set,translatable_set,note_set,url_set,figure_set)
		where c.id = u.id`,
		c.ids, c.primaryTerms, c.subjects, c.definitions, c.translatable, c.notes, c.urls, c.figures,
		c.primaryTermSet, c.subjectSet, c.definitionSet, c.translatableSet, c.noteSet, c.urlSet, c.figureSet)
	return err
}
