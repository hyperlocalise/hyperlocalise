package main

import (
	"context"
	"maps"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// conceptIndex holds the glossary's live concepts that a batch could match, by ID, primary term and
// source text. Each batch loads its own, so it sees what other imports and editors saved meanwhile.
//
// The lookups take one list of values each instead of joining them: the glossary grows during the
// import, but PostgreSQL still plans for the size it had before, and joins by reading all of it for
// every concept.
type conceptIndex struct {
	concepts      map[string]*indexedConcept
	byPrimaryTerm map[string]*indexedConcept
	bySourceTerm  map[string]*indexedConcept
}

type indexedConcept struct {
	id, primaryTerm string
	createdAt       time.Time
}

// loadConceptIndex loads what the plans look for. Their texts must be lowered already.
func (b conceptBatch) loadConceptIndex(ctx context.Context, plans []*conceptPlan) (*conceptIndex, error) {
	var ids, primaryTerms, sourceTerms []string
	for _, p := range plans {
		if id, err := uuid.Parse(conceptStableID(p.concept)); err == nil {
			ids = append(ids, id.String())
		}
		if shouldLookupConceptByPrimaryTerm(p.concept) {
			primaryTerms = append(primaryTerms, p.concept.PrimaryTerm)
		}
		if p.sourceTerm != "" {
			sourceTerms = append(sourceTerms, p.loweredSourceTerm)
		}
	}
	x := &conceptIndex{concepts: map[string]*indexedConcept{}, byPrimaryTerm: map[string]*indexedConcept{}, bySourceTerm: map[string]*indexedConcept{}}

	conceptsBySourceTerm := map[string][]string{}
	if len(sourceTerms) > 0 {
		rows, err := b.tx.Query(ctx, `select concept_id::text, lower(source_term) from glossary_terms
			where glossary_id = $1 and concept_id is not null and archived_at is null and lower(source_term) = any($2::text[]) and lower(locale) = lower($3)`,
			b.glossaryID, sourceTerms, b.options.sourceLocale)
		if err != nil {
			return nil, err
		}
		var conceptID, sourceTerm string
		if _, err := pgx.ForEachRow(rows, []any{&conceptID, &sourceTerm}, func() error {
			conceptsBySourceTerm[conceptID] = append(conceptsBySourceTerm[conceptID], sourceTerm)
			return nil
		}); err != nil {
			return nil, err
		}
	}
	if err := b.loadConcepts(ctx, `id = any($2::uuid[])`, slices.Concat(ids, slices.Collect(maps.Keys(conceptsBySourceTerm))), func(c *indexedConcept) {
		x.concepts[c.id] = c
		for _, sourceTerm := range conceptsBySourceTerm[c.id] {
			keepOldest(x.bySourceTerm, sourceTerm, c)
		}
	}); err != nil {
		return nil, err
	}
	return x, b.loadConcepts(ctx, `primary_term = any($2::text[])`, primaryTerms, func(c *indexedConcept) {
		keepOldest(x.byPrimaryTerm, c.primaryTerm, c)
	})
}

func (b conceptBatch) loadConcepts(ctx context.Context, where string, values []string, add func(*indexedConcept)) error {
	if len(values) == 0 {
		return nil
	}
	rows, err := b.tx.Query(ctx, `select id::text, primary_term, created_at from glossary_concepts where glossary_id = $1 and archived_at is null and `+where, b.glossaryID, values)
	if err != nil {
		return err
	}
	var loaded indexedConcept
	_, err = pgx.ForEachRow(rows, []any{&loaded.id, &loaded.primaryTerm, &loaded.createdAt}, func() error {
		concept := loaded
		add(&concept)
		return nil
	})
	return err
}

// keepOldest indexes the concept that findConceptBySourceTermSQL would pick.
func keepOldest(index map[string]*indexedConcept, key string, c *indexedConcept) {
	first := index[key]
	if first == nil || c.createdAt.Before(first.createdAt) || (c.createdAt.Equal(first.createdAt) && c.id < first.id) {
		index[key] = c
	}
}
