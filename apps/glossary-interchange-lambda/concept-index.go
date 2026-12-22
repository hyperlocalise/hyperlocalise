package main

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// conceptIndex finds a glossary's live concepts by ID, primary term and source text. It is kept
// in memory because the glossary grows during the import: PostgreSQL still plans its lookups for
// the size the glossary had before, and picks an index that reads all of it for every concept.
type conceptIndex struct {
	tx                       pgx.Tx
	glossaryID, sourceLocale string
	concepts                 map[string]*indexedConcept
	byPrimaryTerm            map[string]map[string]*indexedConcept
	bySourceTerm             map[string]map[string]*indexedConcept
}

type indexedConcept struct {
	id, primaryTerm string
	createdAt       time.Time
	// sourceTerms are its terms in the glossary's source language, in PostgreSQL's lower case.
	sourceTerms []string
}

func loadConceptIndex(ctx context.Context, tx pgx.Tx, glossaryID, sourceLocale string) (*conceptIndex, error) {
	x := &conceptIndex{
		tx: tx, glossaryID: glossaryID, sourceLocale: sourceLocale,
		concepts:      map[string]*indexedConcept{},
		byPrimaryTerm: map[string]map[string]*indexedConcept{},
		bySourceTerm:  map[string]map[string]*indexedConcept{},
	}
	return x, x.load(ctx,
		`select id::text, primary_term, created_at from glossary_concepts where glossary_id = $1 and archived_at is null`,
		`select concept_id::text, lower(source_term) from glossary_terms
			where glossary_id = $1 and concept_id is not null and archived_at is null and lower(locale) = lower($2)`,
		glossaryID)
}

// refresh reads again the concepts that were just saved. Saving a concept changes no other one.
func (x *conceptIndex) refresh(ctx context.Context, conceptIDs []string) error {
	for _, id := range conceptIDs {
		x.remove(id)
	}
	if len(conceptIDs) == 0 {
		return nil
	}
	return x.load(ctx,
		`select c.id::text, c.primary_term, c.created_at from glossary_concepts c where c.id = any($1::uuid[]) and c.archived_at is null`,
		`select t.concept_id::text, lower(t.source_term) from glossary_terms t
			where t.concept_id = any($1::uuid[]) and t.archived_at is null and lower(t.locale) = lower($2)`,
		conceptIDs)
}

func (x *conceptIndex) load(ctx context.Context, conceptsSQL, termsSQL string, scope any) error {
	rows, err := x.tx.Query(ctx, conceptsSQL, scope)
	if err != nil {
		return err
	}
	var loaded indexedConcept
	if _, err := pgx.ForEachRow(rows, []any{&loaded.id, &loaded.primaryTerm, &loaded.createdAt}, func() error {
		concept := loaded
		x.concepts[concept.id] = &concept
		addToIndex(x.byPrimaryTerm, concept.primaryTerm, &concept)
		return nil
	}); err != nil {
		return err
	}
	rows, err = x.tx.Query(ctx, termsSQL, scope, x.sourceLocale)
	if err != nil {
		return err
	}
	var conceptID, sourceTerm string
	_, err = pgx.ForEachRow(rows, []any{&conceptID, &sourceTerm}, func() error {
		if concept := x.concepts[conceptID]; concept != nil {
			concept.sourceTerms = append(concept.sourceTerms, sourceTerm)
			addToIndex(x.bySourceTerm, sourceTerm, concept)
		}
		return nil
	})
	return err
}

func (x *conceptIndex) remove(id string) {
	concept := x.concepts[id]
	if concept == nil {
		return
	}
	delete(x.concepts, id)
	delete(x.byPrimaryTerm[concept.primaryTerm], id)
	for _, term := range concept.sourceTerms {
		delete(x.bySourceTerm[term], id)
	}
}

func addToIndex(index map[string]map[string]*indexedConcept, key string, concept *indexedConcept) {
	if index[key] == nil {
		index[key] = map[string]*indexedConcept{}
	}
	index[key][concept.id] = concept
}

// oldest returns the concept that findConceptBySourceTermSQL would pick, or nil.
func oldest(concepts map[string]*indexedConcept) *indexedConcept {
	var first *indexedConcept
	for _, c := range concepts {
		if first == nil || c.createdAt.Before(first.createdAt) || (c.createdAt.Equal(first.createdAt) && c.id < first.id) {
			first = c
		}
	}
	return first
}
