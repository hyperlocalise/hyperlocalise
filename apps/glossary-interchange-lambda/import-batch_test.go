package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// randomConcepts returns concepts whose few texts repeat, so they match each other and what
// earlier files left in the glossary. ids are stored concept and term IDs by concept.
func randomConcepts(random *rand.Rand, count int, ids map[string][]string) []interchangeConcept {
	pick := func(values ...string) string { return values[random.IntN(len(values))] }
	conceptIDs := make([]string, 0, len(ids))
	for id := range ids {
		conceptIDs = append(conceptIDs, id)
	}
	slices.Sort(conceptIDs)
	concepts := make([]interchangeConcept, 0, count)
	for i := range count {
		text := fmt.Sprintf("%s %d", pick("Straße", "STRASSE", "Checkout", "checkout", "İptal", "iptal"), random.IntN(count/3))
		c := interchangeConcept{
			ID: fmt.Sprintf("row-%d", i), PrimaryTerm: text, Subject: pick("", "Payments"), Definition: pick("", "A definition"),
			Note: pick("", "A note"), URL: pick("", "https://example.com"), Translatable: random.IntN(2) == 0, TermsOnly: random.IntN(3) == 0,
			Present: conceptFieldPresence{
				PrimaryTerm: random.IntN(4) == 0, Subject: random.IntN(2) == 0, Definition: random.IntN(2) == 0,
				Translatable: random.IntN(2) == 0, Note: random.IntN(2) == 0, URL: random.IntN(2) == 0, Figure: random.IntN(2) == 0,
			},
		}
		var termIDs []string
		if len(conceptIDs) > 0 && random.IntN(4) == 0 {
			id := conceptIDs[random.IntN(len(conceptIDs))]
			c.ID, termIDs = "c-"+id, ids[id]
		}
		for _, locale := range []string{"en-US", "en-US", "fr-FR", "fr-FR", "de-DE"} {
			if random.IntN(3) == 0 {
				continue
			}
			t := interchangeTerm{
				Locale: locale, Term: pick(text, strings.ToLower(text), strings.ToUpper(text), text+" bis"), Description: pick("", "Described"), Note: pick("", "Noted"),
				PartOfSpeech: pick("", "noun", "verb"), Gender: pick("", "feminine"), TermType: pick("", "acronym"), URL: pick("", "https://example.com/term"),
				Lemma: pick("", "lemma"), Status: pick("", "preferred", "admitted"), Provenance: pick("", "manual"), ReviewStatus: pick("", "", "approved", "rejected"),
				CaseSensitive: random.IntN(2) == 0, CaseSensitiveSet: random.IntN(2) == 0, Forbidden: random.IntN(4) == 0, Unreviewed: random.IntN(4) == 0,
			}
			if len(termIDs) > 0 && random.IntN(4) == 0 {
				t.ID = "t-" + termIDs[random.IntN(len(termIDs))]
			}
			c.Terms = append(c.Terms, t)
		}
		if len(c.Terms) > 0 {
			concepts = append(concepts, c)
		}
	}
	return concepts
}

// glossaryContents lists everything stored about the glossary's concepts and terms, without IDs
// and times.
func glossaryContents(t *testing.T, tx pgx.Tx, glossaryID string) []string {
	t.Helper()
	rows, err := tx.Query(t.Context(), `select jsonb_build_object(
			'concept', to_jsonb(c) - array['id','created_at','updated_at'], 'changed', c.updated_at = now(),
			'terms', (select jsonb_agg(x order by x::text) from (
				select to_jsonb(t) - array['id','concept_id','created_at','updated_at','search_vector'] || jsonb_build_object('changed', t.updated_at = now(), 'new', t.created_at = now()) as x
				from glossary_terms t where t.concept_id = c.id) terms))::text
		from glossary_concepts c where c.glossary_id = $1 order by 1`, glossaryID)
	require.NoError(t, err)
	contents, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return contents
}

// storedIDs returns the IDs of the glossary's live terms by concept.
func storedIDs(t *testing.T, tx pgx.Tx, glossaryID string) map[string][]string {
	t.Helper()
	concepts, err := loadConcepts(t.Context(), tx, glossaryID)
	require.NoError(t, err)
	ids := map[string][]string{}
	for _, c := range concepts {
		ids[c.ID] = nil
		for _, term := range c.Terms {
			ids[c.ID] = append(ids[c.ID], term.ID)
		}
	}
	return ids
}

// matchIsRandom reports whether a concept or one of its terms could match several that this import
// added. Those have the same creation time, so their random IDs decide which one it is, and two
// imports can differ.
func matchIsRandom(t *testing.T, tx pgx.Tx, glossaryID string, concept interchangeConcept, options saveConceptOptions) bool {
	t.Helper()
	primaryTerm := ""
	if shouldLookupConceptByPrimaryTerm(concept) {
		primaryTerm = concept.PrimaryTerm
	}
	terms := make([]string, 0, len(concept.Terms))
	for _, term := range concept.Terms {
		terms = append(terms, term.Term)
	}
	var matches int
	require.NoError(t, tx.QueryRow(t.Context(), `select greatest(
			(select count(*) from glossary_concepts where glossary_id = $1 and created_at = now() and primary_term = $2),
			(select count(distinct c.id) from glossary_terms t join glossary_concepts c on c.id = t.concept_id
				where c.glossary_id = $1 and c.created_at = now() and t.archived_at is null and t.locale = $3 and lower(t.term) = lower($4)),
			(select max(variants) from (select count(*) as variants from glossary_terms
				where glossary_id = $1 and created_at = now() and lower(term) in (select lower(v) from unnest($5::text[]) v)
				group by concept_id, locale, lower(term)) v))`,
		glossaryID, primaryTerm, options.sourceLocale, conceptSourceTerm(concept, options.sourceLocale), terms).Scan(&matches))
	return matches > 1
}

func TestSaveConceptsMatchesSavingOneAtATime(t *testing.T) {
	var saved importMutationCounts
	var failures int
	for seed := range uint64(6) {
		f := newGlossaryFixture(t)
		random := rand.New(rand.NewPCG(seed, 7))
		options := saveConceptOptions{
			sourceLocale: "en-US", deduplicate: seed%4 != 3, contributor: seed%3 == 1, createdByUserID: f.userID,
			defaultIncludeWordForms: seed%2 == 0, defaultCaseSensitive: seed%2 == 1,
		}
		for run := range 6 {
			mode := []string{"merge", "create", "update"}[random.IntN(3)]
			if run == 0 {
				mode = "merge"
			}
			tx, err := f.pool.Begin(t.Context())
			require.NoError(t, err)
			// Closing the fixture's pool waits for this transaction when an assertion fails.
			t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
			ids := storedIDs(t, tx, f.glossaryID)
			concepts := randomConcepts(random, 30, ids)

			// Both ways start from the same rows: the first is rolled back.
			type outcome struct {
				results  []savedConcept
				contents []string
				failure  string
			}
			try := func(save func(tx pgx.Tx) ([]savedConcept, error)) outcome {
				nested, err := tx.Begin(t.Context())
				require.NoError(t, err)
				defer func() { require.NoError(t, nested.Rollback(t.Context())) }()
				results, err := save(nested)
				if err != nil {
					return outcome{failure: err.Error()}
				}
				for i := range results {
					if _, stored := ids[results[i].ConceptID]; !stored && results[i].ConceptID != "" {
						results[i].ConceptID = "new"
					}
				}
				return outcome{results: results, contents: glossaryContents(t, nested, f.glossaryID)}
			}
			var compared []interchangeConcept
			want := try(func(tx pgx.Tx) ([]savedConcept, error) {
				var results []savedConcept
				for _, concept := range concepts {
					if matchIsRandom(t, tx, f.glossaryID, concept, options) {
						continue
					}
					compared = append(compared, concept)
					result, err := saveConcept(t.Context(), tx, f.glossaryID, concept, mode, options)
					if err != nil {
						return nil, err
					}
					results = append(results, result)
				}
				return results, nil
			})
			concepts = compared
			got := try(func(tx pgx.Tx) ([]savedConcept, error) {
				return saveConcepts(t.Context(), tx, f.glossaryID, concepts, mode, options)
			})
			file, err := json.Marshal(concepts)
			require.NoError(t, err)
			require.Equal(t, want, got, "seed %d run %d mode %s file %s", seed, run, mode, file)

			if want.failure != "" {
				failures++
				require.NoError(t, tx.Rollback(t.Context()))
				continue
			}
			for _, result := range got.results {
				saved.add(result.importMutationCounts)
			}
			_, err = saveConcepts(t.Context(), tx, f.glossaryID, concepts, mode, options)
			require.NoError(t, err)
			// Some terms are archived, as a rejected proposal is.
			_, err = tx.Exec(t.Context(), `update glossary_terms set archived_at = now() where glossary_id = $1 and id::text < '2'`, f.glossaryID)
			require.NoError(t, err)
			require.NoError(t, tx.Commit(t.Context()))
		}
	}
	require.Positive(t, failures, "some files must fail, to compare the errors")
	for _, count := range []int{saved.ConceptsCreated, saved.ConceptsMerged, saved.ConceptsUpdated, saved.TermsCreated, saved.TermsMerged, saved.TermsUpdated} {
		require.Positive(t, count)
	}
}

// Another import or an editor can add a concept while a long import runs. The batches after that
// must find it, as saving one concept at a time does.
func TestSaveConceptsFindsConceptsAddedMeanwhile(t *testing.T) {
	f := newGlossaryFixture(t)
	ctx := t.Context()
	tx, err := f.pool.Begin(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	options := saveConceptOptions{sourceLocale: "en-US", deduplicate: true}
	file := func(term string) []interchangeConcept {
		return []interchangeConcept{{ID: "row", PrimaryTerm: term, Present: conceptFieldPresence{PrimaryTerm: true}, Terms: []interchangeTerm{{Locale: "en-US", Term: term}}}}
	}
	saved, err := saveConceptBatch(ctx, tx, f.glossaryID, file("Cart"), "merge", options)
	require.NoError(t, err)
	require.Equal(t, 1, saved[0].ConceptsCreated)

	var other string
	require.NoError(t, f.pool.QueryRow(ctx, `insert into glossary_concepts (glossary_id, primary_term) values ($1, 'Checkout') returning id::text`, f.glossaryID).Scan(&other))
	saved, err = saveConceptBatch(ctx, tx, f.glossaryID, file("Checkout"), "merge", options)
	require.NoError(t, err)
	require.Equal(t, 1, saved[0].ConceptsMerged)
	require.Equal(t, other, saved[0].ConceptID)
}

// glossaryImportMaxRoundTripsPerBatch is what each further importBatchConcepts concepts may cost.
const glossaryImportMaxRoundTripsPerBatch = 15

func TestGlossaryImportStatementsGrowWithBatchesNotConcepts(t *testing.T) {
	// The file's language is mapped, which adds a warning to the report for every term.
	file := func(concepts, version int) []byte {
		var b strings.Builder
		b.WriteString("conceptId,locale,term,primaryTerm,description\n")
		for i := range concepts {
			fmt.Fprintf(&b, "row-%d,en-US,Term %d,Term %d,Version %d\nrow-%d,fr,Terme %d,Term %d,Version %d\n", i, i, i, version, i, i, i, version)
		}
		return []byte(b.String())
	}
	roundTrips := func(concepts int) (first, repeated int) {
		f := newGlossaryFixture(t)
		pool, statements := testenv.PoolWithConnections(t, 2)
		f.pool = pool
		for run := range 2 {
			runID := f.importRun(t, "csv", "merge", file(concepts, run), `{}`)
			count := statements.During(func() { require.NoError(t, f.process(t, runID, "import")) }).RoundTrips
			counts := f.state(t, runID).Counts
			if run == 0 {
				first = count
				require.Equal(t, concepts, counts["conceptsCreated"])
			} else {
				repeated = count
				require.Equal(t, concepts, counts["conceptsMerged"])
			}
		}
		return first, repeated
	}
	first, repeated := roundTrips(importBatchConcepts)
	largeFirst, largeRepeated := roundTrips(4 * importBatchConcepts)
	require.LessOrEqual(t, largeFirst-first, 3*glossaryImportMaxRoundTripsPerBatch)
	require.LessOrEqual(t, largeRepeated-repeated, 3*glossaryImportMaxRoundTripsPerBatch)
	require.LessOrEqual(t, largeRepeated, 100)
}
