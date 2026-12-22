package promptctx

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

const (
	// FileTranslationGlossaryPairLimit caps the pairs a file job loads before it keeps those its
	// source holds (FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT).
	FileTranslationGlossaryPairLimit = 500
	// FileJobGlossaryTermLimit is how many matched terms a file job keeps.
	FileJobGlossaryTermLimit = 50
	// nativeGlossaryConceptBatchSize is how many concepts one capped query reads.
	nativeGlossaryConceptBatchSize = 50
)

// DB is what the glossary queries need: a pgx pool, connection or transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// GlossaryTermPair is one source-to-target glossary rule (GlossaryTermQueryRow). JSON names
// match the TypeScript.
type GlossaryTermPair struct {
	ID            string `json:"id"`
	ConceptID     string `json:"conceptId"`
	GlossaryID    string `json:"glossaryId"`
	GlossaryName  string `json:"glossaryName"`
	SourceTerm    string `json:"sourceTerm"`
	TargetTerm    string `json:"targetTerm"`
	TargetLocale  string `json:"targetLocale"`
	Description   string `json:"description"`
	PartOfSpeech  string `json:"partOfSpeech"`
	Status        string `json:"status"`
	Forbidden     bool   `json:"forbidden"`
	CaseSensitive bool   `json:"caseSensitive"`
	// ExactFormOnly turns off word forms: only the term as written matches the source text.
	ExactFormOnly bool    `json:"exactFormOnly,omitempty"`
	Provenance    string  `json:"provenance"`
	ExternalKey   *string `json:"externalKey"`
	ReviewStatus  string  `json:"reviewStatus"`
	// AcceptedTargetTerms, on a preferred pair, are the concept's other usable target terms in
	// the locale, such as admitted terms.
	AcceptedTargetTerms []string `json:"acceptedTargetTerms,omitempty"`
	// OverriddenBy are the same source term in glossaries with a higher priority, where it matches
	// less text than this one. The rule does not apply to text that holds one of them.
	OverriddenBy []glossarymatch.SourceTerm `json:"overriddenBy,omitempty"`
}

func (pair GlossaryTermPair) source() glossarymatch.SourceTerm {
	return glossarymatch.SourceTerm{SourceTerm: pair.SourceTerm, CaseSensitive: pair.CaseSensitive, ExactFormOnly: pair.ExactFormOnly}
}

// AppliesTo reports whether the rule applies to source text.
func (pair GlossaryTermPair) AppliesTo(sourceText string) bool {
	return pair.source().AppliesTo(sourceText, pair.OverriddenBy)
}

// ConceptTerm is one term of a native glossary concept (NativeConceptTermRow).
type ConceptTerm struct {
	ID            string `json:"id"`
	Locale        string `json:"locale"`
	Term          string `json:"term"`
	Status        string `json:"status"`
	Description   string `json:"description"`
	PartOfSpeech  string `json:"partOfSpeech"`
	CaseSensitive bool   `json:"caseSensitive"`
	// ExactFormOnly turns off word forms: only the term as written matches the source text.
	ExactFormOnly bool   `json:"exactFormOnly,omitempty"`
	Provenance    string `json:"provenance"`
	ReviewStatus  string `json:"reviewStatus"`
	Forbidden     bool   `json:"forbidden"`
}

// Concept is a native glossary concept with its terms (NativeConceptGroup).
type Concept struct {
	ConceptID    string        `json:"conceptId"`
	GlossaryID   string        `json:"glossaryId"`
	GlossaryName string        `json:"glossaryName"`
	Translatable bool          `json:"translatable"`
	Terms        []ConceptTerm `json:"terms"`
}

// ProjectGlossaryQuery selects a project's glossary pairs.
type ProjectGlossaryQuery struct {
	OrganizationID string
	ProjectID      string
	SourceLocale   string
	TargetLocales  []string
	// MaxPairs caps the pairs, in priority order; 0 loads them all.
	MaxPairs int
}

func normalizeGlossaryStatus(status string) string {
	return strings.ReplaceAll(strings.ToLower(jsTrim(status)), "_", " ")
}

// statusNotRecommended is glossaryTermFlagsFromStatus(status).notRecommended.
func statusNotRecommended(status string) bool {
	switch normalizeGlossaryStatus(status) {
	case "not recommended", "obsolete", "deprecated", "forbidden":
		return true
	}
	return false
}

// banned reports whether translations may not use the term: its status says so, or it is marked
// forbidden. An imported term can be both admitted and forbidden.
func (term ConceptTerm) banned() bool {
	return term.Forbidden || statusNotRecommended(term.Status)
}

// glossaryLocalesWithLanguages adds each locale's language (fr-FR adds fr), for loading fallback
// terms. Unlike locale matching it keeps the case.
func glossaryLocalesWithLanguages(locales []string) []string {
	seen := map[string]struct{}{}
	var out []string
	add := func(value string) {
		if _, ok := seen[value]; !ok {
			seen[value] = struct{}{}
			out = append(out, value)
		}
	}
	for _, locale := range locales {
		add(locale)
	}
	for _, locale := range locales {
		language, _, _ := strings.Cut(strings.ReplaceAll(jsTrim(locale), "_", "-"), "-")
		if language != "" {
			add(language)
		}
	}
	return out
}

// pickPreferredTerm is pickPreferredTermForLocale: the locale's preferred term, else admitted,
// else the first usable one, else the first.
func pickPreferredTerm(terms []ConceptTerm, locale string) (ConceptTerm, bool) {
	localeTerms := glossarymatch.ForLocale(terms, locale, func(term ConceptTerm) string { return term.Locale })
	if len(localeTerms) == 0 {
		return ConceptTerm{}, false
	}
	for _, status := range []string{"preferred", "admitted"} {
		for _, term := range localeTerms {
			if !term.banned() && normalizeGlossaryStatus(term.Status) == status {
				return term, true
			}
		}
	}
	for _, term := range localeTerms {
		if !term.banned() {
			return term, true
		}
	}
	return localeTerms[0], true
}

func buildPair(concept Concept, id string, source ConceptTerm, targetTerm, targetLocale, status string, forbidden bool, accepted []string) GlossaryTermPair {
	pair := GlossaryTermPair{
		ID:            id,
		ConceptID:     concept.ConceptID,
		GlossaryID:    concept.GlossaryID,
		GlossaryName:  concept.GlossaryName,
		SourceTerm:    source.Term,
		TargetTerm:    targetTerm,
		TargetLocale:  targetLocale,
		Description:   source.Description,
		PartOfSpeech:  source.PartOfSpeech,
		Status:        status,
		Forbidden:     forbidden,
		CaseSensitive: source.CaseSensitive,
		ExactFormOnly: source.ExactFormOnly,
		Provenance:    source.Provenance,
		ReviewStatus:  source.ReviewStatus,
	}
	if len(accepted) > 0 {
		pair.AcceptedTargetTerms = accepted
	}
	return pair
}

// pairComparer orders pairs by glossary priority, then glossary name, source term, target
// locale, forbidden last and target term (compareGlossaryTermQueryRows). Names compare like
// JavaScript's localeCompare. It is not safe for concurrent use.
type pairComparer struct {
	priority map[string]int
	collator *collate.Collator
}

func newPairComparer(priority map[string]int) *pairComparer {
	return &pairComparer{priority: priority, collator: collate.New(language.Und)}
}

func (c *pairComparer) localeCompare(a, b string) int {
	return c.collator.CompareString(a, b)
}

func (c *pairComparer) priorityCompare(left, right string) int {
	if len(c.priority) == 0 {
		return 0
	}
	return c.priority[left] - c.priority[right]
}

func (c *pairComparer) compare(left, right GlossaryTermPair) int {
	if diff := c.priorityCompare(left.GlossaryID, right.GlossaryID); diff != 0 {
		return diff
	}
	if left.GlossaryName != right.GlossaryName {
		return c.localeCompare(left.GlossaryName, right.GlossaryName)
	}
	if left.SourceTerm != right.SourceTerm {
		return c.localeCompare(left.SourceTerm, right.SourceTerm)
	}
	if left.TargetLocale != right.TargetLocale {
		return c.localeCompare(left.TargetLocale, right.TargetLocale)
	}
	if left.Forbidden != right.Forbidden {
		if left.Forbidden {
			return 1
		}
		return -1
	}
	return c.localeCompare(left.TargetTerm, right.TargetTerm)
}

// FlattenConceptPairs turns native concepts into sorted source-to-target pairs
// (flattenNativeConceptTermsToPairs): the preferred target term with the concept's other usable
// terms as accepted alternatives, and each not-recommended term as a forbidden pair. A concept
// marked not translatable maps its source term to itself. priority is nil when unordered.
func FlattenConceptPairs(concepts []Concept, sourceLocale string, targetLocales []string, priority map[string]int) []GlossaryTermPair {
	pairs := []GlossaryTermPair{}
	for _, concept := range concepts {
		sourceTerms := glossarymatch.ForLocale(concept.Terms, sourceLocale, func(term ConceptTerm) string { return term.Locale })
		for _, source := range sourceTerms {
			for _, targetLocale := range targetLocales {
				if !concept.Translatable {
					pairs = append(pairs, buildPair(concept, source.ID, source, source.Term, targetLocale, source.Status, source.banned(), nil))
					continue
				}
				localeTerms := glossarymatch.ForLocale(concept.Terms, targetLocale, func(term ConceptTerm) string { return term.Locale })
				preferred, hasPreferred := pickPreferredTerm(concept.Terms, targetLocale)
				if hasPreferred {
					accepted := []string{}
					for _, term := range localeTerms {
						if term.ID != preferred.ID && !term.banned() {
							accepted = append(accepted, term.Term)
						}
					}
					forbidden := source.banned() || preferred.banned()
					pairs = append(pairs, buildPair(concept, preferred.ID, source, preferred.Term, targetLocale, preferred.Status, forbidden, accepted))
				}
				for _, term := range localeTerms {
					if hasPreferred && term.ID == preferred.ID {
						continue
					}
					if !term.banned() {
						continue
					}
					pairs = append(pairs, buildPair(concept, term.ID, source, term.Term, targetLocale, term.Status, true, nil))
				}
			}
		}
	}
	comparer := newPairComparer(priority)
	sort.SliceStable(pairs, func(i, j int) bool { return comparer.compare(pairs[i], pairs[j]) < 0 })
	return dropOverriddenPairs(pairs, priority)
}

// ListGlossaryTermsForProject loads the glossary pairs of the project's attached native
// glossaries for the source and target locales, in priority order (listGlossaryTermsForProject).
func ListGlossaryTermsForProject(ctx context.Context, db DB, query ProjectGlossaryQuery) ([]GlossaryTermPair, error) {
	rows, err := db.Query(ctx, `
select pg.glossary_id::text, pg.priority
from project_glossaries pg
join projects p on pg.project_id = p.id
where pg.project_id = $1 and pg.organization_id = $2 and p.organization_id = $2
order by pg.priority asc`, query.ProjectID, query.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("list project glossaries: %w", err)
	}
	var glossaryIDs []string
	priority := map[string]int{}
	for rows.Next() {
		var id string
		var rank int
		if err := rows.Scan(&id, &rank); err != nil {
			rows.Close()
			return nil, fmt.Errorf("scan project glossary: %w", err)
		}
		glossaryIDs = append(glossaryIDs, id)
		priority[id] = rank
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list project glossaries: %w", err)
	}
	if len(glossaryIDs) == 0 || len(query.TargetLocales) == 0 {
		return []GlossaryTermPair{}, nil
	}
	if query.MaxPairs <= 0 {
		concepts, err := fetchConceptTerms(ctx, db, query, glossaryIDs, nil)
		if err != nil {
			return nil, err
		}
		return FlattenConceptPairs(concepts, query.SourceLocale, query.TargetLocales, priority), nil
	}
	return listCappedPairs(ctx, db, query, glossaryIDs, priority)
}

type conceptSummary struct {
	conceptID, glossaryID, glossaryName, minSourceTerm string
}

func listCappedPairs(ctx context.Context, db DB, query ProjectGlossaryQuery, glossaryIDs []string, priority map[string]int) ([]GlossaryTermPair, error) {
	summaries, err := listConceptSummaries(ctx, db, query, glossaryIDs)
	if err != nil {
		return nil, err
	}
	comparer := newPairComparer(priority)
	sort.SliceStable(summaries, func(i, j int) bool {
		left, right := summaries[i], summaries[j]
		if diff := comparer.priorityCompare(left.glossaryID, right.glossaryID); diff != 0 {
			return diff < 0
		}
		if left.glossaryName != right.glossaryName {
			return comparer.localeCompare(left.glossaryName, right.glossaryName) < 0
		}
		return comparer.localeCompare(left.minSourceTerm, right.minSourceTerm) < 0
	})

	pairs := []GlossaryTermPair{}
	for index := 0; index < len(summaries); index += nativeGlossaryConceptBatchSize {
		batch := summaries[index:min(index+nativeGlossaryConceptBatchSize, len(summaries))]
		conceptIDs := make([]string, len(batch))
		for i, summary := range batch {
			conceptIDs[i] = summary.conceptID
		}
		concepts, err := fetchConceptTerms(ctx, db, query, glossaryIDs, conceptIDs)
		if err != nil {
			return nil, err
		}
		batchPairs := FlattenConceptPairs(concepts, query.SourceLocale, query.TargetLocales, priority)
		pairs = dropOverriddenPairs(mergeSortedPairs(comparer, pairs, batchPairs), priority)
		if len(pairs) > query.MaxPairs {
			pairs = pairs[:query.MaxPairs]
		}
		next := index + nativeGlossaryConceptBatchSize
		if len(pairs) >= query.MaxPairs && canStopAfterCutoff(summaries[min(next, len(summaries)):], pairs[query.MaxPairs-1], priority) {
			break
		}
	}
	return pairs, nil
}

// dropOverriddenPairs lets the highest-priority glossary win for a source term several glossaries
// hold in a target locale. A pair goes when a higher one matches everything it does. When the
// higher one matches less, such as only "Apple" and not "apple", the pair stays and names it in
// OverriddenBy. Glossaries with the same priority all count. pairs are sorted by priority
// (dropOverriddenGlossaryPairs).
func dropOverriddenPairs(pairs []GlossaryTermPair, priority map[string]int) []GlossaryTermPair {
	if len(priority) < 2 {
		return pairs
	}
	type ranked struct {
		term glossarymatch.SourceTerm
		rank int
	}
	seen := map[string][]ranked{}
	kept := make([]GlossaryTermPair, 0, len(pairs))
	for _, pair := range pairs {
		key := strings.ToLower(pair.SourceTerm) + "\x00" + pair.TargetLocale
		current := ranked{term: pair.source(), rank: priority[pair.GlossaryID]}
		covered := false
		pair.OverriddenBy = nil
		for _, earlier := range seen[key] {
			if earlier.rank >= current.rank {
				continue
			}
			covered = covered || earlier.term.Covers(current.term)
			if !slices.Contains(pair.OverriddenBy, earlier.term) {
				pair.OverriddenBy = append(pair.OverriddenBy, earlier.term)
			}
		}
		if covered {
			continue
		}
		if !slices.Contains(seen[key], current) {
			seen[key] = append(seen[key], current)
		}
		kept = append(kept, pair)
	}
	return kept
}

func mergeSortedPairs(comparer *pairComparer, left, right []GlossaryTermPair) []GlossaryTermPair {
	merged := make([]GlossaryTermPair, 0, len(left)+len(right))
	i, j := 0, 0
	for i < len(left) && j < len(right) {
		if comparer.compare(left[i], right[j]) <= 0 {
			merged = append(merged, left[i])
			i++
		} else {
			merged = append(merged, right[j])
			j++
		}
	}
	merged = append(merged, left[i:]...)
	return append(merged, right[j:]...)
}

// canStopAfterCutoff reports whether no remaining concept can sort before the last kept pair.
// Like the TypeScript it compares names by code unit here, not by localeCompare.
func canStopAfterCutoff(remaining []conceptSummary, cutoff GlossaryTermPair, priority map[string]int) bool {
	cutoffPriority := priority[cutoff.GlossaryID]
	for _, concept := range remaining {
		conceptPriority := priority[concept.glossaryID]
		if conceptPriority < cutoffPriority {
			return false
		}
		if conceptPriority > cutoffPriority {
			continue
		}
		if c := compareUTF16(concept.glossaryName, cutoff.GlossaryName); c < 0 {
			return false
		} else if c > 0 {
			continue
		}
		if compareUTF16(concept.minSourceTerm, cutoff.SourceTerm) <= 0 {
			return false
		}
	}
	return true
}

func listConceptSummaries(ctx context.Context, db DB, query ProjectGlossaryQuery, glossaryIDs []string) ([]conceptSummary, error) {
	rows, err := db.Query(ctx, `
select c.id::text, c.glossary_id::text, g.name, min(t.term)
from glossary_concepts c
join glossaries g on c.glossary_id = g.id
join glossary_terms t on t.concept_id = c.id and t.locale = $3 and t.review_status = 'approved' and t.term is not null
where c.glossary_id = any($1::uuid[])
  and g.organization_id = $2 and g.source = 'native' and g.source_locale = $3 and g.status = 'active'
group by c.id, c.glossary_id, g.name`, glossaryIDs, query.OrganizationID, query.SourceLocale)
	if err != nil {
		return nil, fmt.Errorf("list glossary concepts: %w", err)
	}
	defer rows.Close()
	var out []conceptSummary
	for rows.Next() {
		var summary conceptSummary
		var minSourceTerm *string
		if err := rows.Scan(&summary.conceptID, &summary.glossaryID, &summary.glossaryName, &minSourceTerm); err != nil {
			return nil, fmt.Errorf("scan glossary concept: %w", err)
		}
		if minSourceTerm == nil || *minSourceTerm == "" {
			continue
		}
		summary.minSourceTerm = *minSourceTerm
		out = append(out, summary)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list glossary concepts: %w", err)
	}
	return out, nil
}

// fetchConceptTerms reads the approved terms of the glossaries' native concepts in the source
// locale and the target locales with their languages, grouped by concept in row order
// (groupConceptTerms). conceptIDs nil reads every concept.
func fetchConceptTerms(ctx context.Context, db DB, query ProjectGlossaryQuery, glossaryIDs, conceptIDs []string) ([]Concept, error) {
	if conceptIDs != nil && len(conceptIDs) == 0 {
		return nil, nil
	}
	sql := `
select t.id::text, t.concept_id::text, t.glossary_id::text, g.name, c.translatable, t.locale, t.term,
       t.status, t.description, t.part_of_speech, t.case_sensitive, not t.include_word_forms, t.provenance::text, t.review_status, t.forbidden
from glossary_terms t
join glossary_concepts c on t.concept_id = c.id
join glossaries g on t.glossary_id = g.id
where t.glossary_id = any($1::uuid[])
  and g.organization_id = $2 and g.source = 'native' and g.source_locale = $3 and g.status = 'active'
  and t.concept_id is not null and t.term is not null and t.locale is not null
  and t.review_status = 'approved'
  and (t.locale = $3 or t.locale = any($4::text[]))`
	args := []any{glossaryIDs, query.OrganizationID, query.SourceLocale, glossaryLocalesWithLanguages(query.TargetLocales)}
	if conceptIDs != nil {
		sql += "\n  and t.concept_id = any($5::uuid[])"
		args = append(args, conceptIDs)
	}
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("list glossary terms: %w", err)
	}
	defer rows.Close()
	var concepts []Concept
	byID := map[string]int{}
	for rows.Next() {
		var conceptID, glossaryID, glossaryName string
		var translatable bool
		var term ConceptTerm
		if err := rows.Scan(&term.ID, &conceptID, &glossaryID, &glossaryName, &translatable, &term.Locale, &term.Term,
			&term.Status, &term.Description, &term.PartOfSpeech, &term.CaseSensitive, &term.ExactFormOnly, &term.Provenance, &term.ReviewStatus, &term.Forbidden); err != nil {
			return nil, fmt.Errorf("scan glossary term: %w", err)
		}
		if term.Locale == "" || term.Term == "" {
			continue
		}
		if index, ok := byID[conceptID]; ok {
			concepts[index].Terms = append(concepts[index].Terms, term)
			continue
		}
		byID[conceptID] = len(concepts)
		concepts = append(concepts, Concept{
			ConceptID: conceptID, GlossaryID: glossaryID, GlossaryName: glossaryName, Translatable: translatable,
			Terms: []ConceptTerm{term},
		})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list glossary terms: %w", err)
	}
	return concepts, nil
}

// FileJobGlossaryTerms keeps the pairs whose source term the file's text holds, at most
// FileJobGlossaryTermLimit, as prompt terms (assembleFileTranslationContextStep).
func FileJobGlossaryTerms(pairs []GlossaryTermPair, sourceText string) []GlossaryTerm {
	terms := []GlossaryTerm{}
	for _, pair := range pairs {
		if len(terms) == FileJobGlossaryTermLimit {
			break
		}
		if !pair.AppliesTo(sourceText) {
			continue
		}
		forbidden := pair.Forbidden
		terms = append(terms, GlossaryTerm{
			SourceTerm:          pair.SourceTerm,
			TargetTerm:          pair.TargetTerm,
			TargetLocale:        pair.TargetLocale,
			Description:         pair.Description,
			Forbidden:           &forbidden,
			CaseSensitive:       pair.CaseSensitive,
			ExactFormOnly:       pair.ExactFormOnly,
			AcceptedTargetTerms: pair.AcceptedTargetTerms,
			OverriddenBy:        pair.OverriddenBy,
		})
	}
	return terms
}
