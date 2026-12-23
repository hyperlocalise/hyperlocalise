package main

import (
	"context"
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// glossaryImportTestIDs are concept and term IDs that several of a random import's rows use.
type glossaryImportTestIDs struct{ concepts, terms []string }

func randomGlossaryUUID(random *rand.Rand) string {
	return fmt.Sprintf("%08x-0000-4000-8000-%012x", random.Uint32(), random.Uint64N(1<<48))
}

// randomImportConcepts returns concepts that often share an ID, a primary term or a source term.
func randomImportConcepts(random *rand.Rand, ids glossaryImportTestIDs, count int) []glossaryImportConcept {
	pick := func(values ...string) string { return values[random.IntN(len(values))] }
	text := func() string { return fmt.Sprintf("%s %d", pick("Term", "term", "ÉTAT"), random.IntN(count)) }
	concepts := make([]glossaryImportConcept, 0, count)
	for i := range count {
		concept := glossaryImportConcept{
			ID: pick(ids.concepts[random.IntN(len(ids.concepts))], fmt.Sprintf("c%d", i), ""), PrimaryTerm: pick("", text(), text()),
			Subject: pick("", "Shop"), Definition: fmt.Sprintf("Definition %d", i), Note: pick("", "Note"),
		}
		for range random.IntN(4) + 1 {
			concept.Terms = append(concept.Terms, glossaryImportTerm{
				ID: pick("", "", ids.terms[random.IntN(len(ids.terms))]), Locale: pick("en-US", "en_us", "fr-FR"), Term: pick(text(), text(), text(), " "),
				Description: pick("", "Description"), Status: pick("", "preferred"), ReviewStatus: pick("", "", "proposed", "approved"), Forbidden: random.IntN(4) == 0,
			})
		}
		concepts = append(concepts, concept)
	}
	return concepts
}

// seedImportGlossary stores concepts for an import to match. No two share a creation time, so each
// lookup has one right answer.
func seedImportGlossary(t *testing.T, tx pgx.Tx, random *rand.Rand, glossaryID string, ids glossaryImportTestIDs) {
	t.Helper()
	exec := func(query string, args ...any) {
		_, err := tx.Exec(t.Context(), query, args...)
		require.NoError(t, err)
	}
	for i, id := range ids.concepts[:len(ids.concepts)/2] {
		exec(`insert into glossary_concepts (id, glossary_id, primary_term, created_at, archived_at) values ($1,$2,$3, now() - $4 * interval '1 day', case when $5 then now() end)`,
			id, glossaryID, fmt.Sprintf("term %d", i), i+1, i%7 == 6)
		for j, locale := range []string{"en-US", "fr-FR"} {
			exec(`insert into glossary_terms (id, glossary_id, concept_id, locale, term, source_term, target_term, review_status, archived_at, created_at)
				values ($1,$2,$3,$4,$5,$5,$5, case when $6 then 'rejected' else 'approved' end, case when $6 then now() end, now() - $7 * interval '1 day')`,
				ids.terms[2*i+j], glossaryID, id, locale, fmt.Sprintf("Term %d", random.IntN(len(ids.concepts))), random.IntN(5) == 0, i+1)
		}
	}
}

type glossaryImportOutcome struct {
	Failure     string
	Counts      map[string]int
	Diagnostics []glossaryImportDiagnostic
	Applied     []string
	Concepts    []string
}

// glossaryImportDump shows a glossary without its random IDs. The IDs in ids are known, so they stay.
const glossaryImportDump = `select concat_ws('|', case when c.id=any($2::uuid[]) then c.id::text end, c.primary_term, c.subject, c.definition, c.note, c.review_status, c.version,
		c.created_by_user_id is not null, c.modified_by_user_id is not null, c.archived_at is not null,
		(select string_agg(concat_ws('/', case when t.id=any($3::uuid[]) then t.id::text end, t.locale, t.term, t.source_term, t.target_term, t.description, t.note, t.part_of_speech, t.status,
			t.forbidden, t.case_sensitive, t.include_word_forms, t.provenance, t.review_status, coalesce(t.proposal_source,'none'), t.version, t.created_by_user_id is not null,
			t.modified_by_user_id is not null, t.archived_at is not null), ';' order by t.locale, t.term) from glossary_terms t where t.concept_id=c.id))
	from glossary_concepts c where c.glossary_id=$1 order by 1`

func runGlossaryImport(t *testing.T, scope *testenv.Scope, seed uint64, batchSize int) glossaryImportOutcome {
	t.Helper()
	ctx := t.Context()
	random := rand.New(rand.NewPCG(seed, 1))
	var ids glossaryImportTestIDs
	for range 24 {
		ids.concepts = append(ids.concepts, randomGlossaryUUID(random))
		ids.terms = append(ids.terms, randomGlossaryUUID(random))
	}
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	tx, err := scope.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	seedImportGlossary(t, tx, random, glossaryID, ids)

	created := 0
	w := glossaryImportWriter{
		tx: tx, glossary: glossaryRecord{ID: glossaryID, SourceLocale: "en-US", DefaultIncludeWordForms: seed%2 == 0}, userID: scope.UserID,
		mode: []string{"merge", "create", "update"}[seed%3], deduplicate: seed%4 > 0, batchSize: batchSize, counts: map[string]int{},
	}
	// Concepts an import creates share a creation time, so their IDs decide which one is oldest.
	w.newID = func() string {
		created++
		return fmt.Sprintf("ffffffff-0000-4000-8000-%012x", created)
	}
	if seed%5 == 0 {
		w.proposal = &glossaryProposalOrigin{source: glossaryProposalSourceUser}
	}
	if err := w.apply(ctx, randomImportConcepts(random, ids, 40)); err != nil {
		var failure *pgconn.PgError
		require.ErrorAs(t, err, &failure)
		return glossaryImportOutcome{Failure: failure.ConstraintName}
	}
	outcome := glossaryImportOutcome{Counts: w.counts}
	known := strings.Join(ids.concepts, " ")
	for _, d := range w.diagnostics {
		if d.diagnostic.Code == "term_id_conflict" && !strings.Contains(known, *d.diagnostic.ConceptID) {
			d.diagnostic.ConceptID = nil
		}
		outcome.Diagnostics = append(outcome.Diagnostics, d.diagnostic)
	}
	rows, err := tx.Query(ctx, `select c.definition from unnest($1::uuid[]) with ordinality as i(id, position) join glossary_concepts c on c.id=i.id order by i.position`, w.appliedIDs)
	require.NoError(t, err)
	outcome.Applied, err = pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	rows, err = tx.Query(ctx, glossaryImportDump, glossaryID, ids.concepts, ids.terms)
	require.NoError(t, err)
	outcome.Concepts, err = pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return outcome
}

func TestGlossaryImportMatchesSavingOneAtATime(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	for seed := range uint64(30) {
		require.Equal(t, runGlossaryImport(t, scope, seed, 1), runGlossaryImport(t, scope, seed, glossaryImportBatchSize), "seed %d", seed)
	}
}

func TestGlossaryImportStatementsGrowWithBatchesNotConcepts(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	pool, statements := testenv.PoolWithConnections(t, 1)
	const batches = 3
	concepts := make([]glossaryImportConcept, batches*glossaryImportBatchSize)
	for i := range concepts {
		source := fmt.Sprintf("Term %d", i)
		concepts[i] = glossaryImportConcept{ID: fmt.Sprintf("c%d", i), PrimaryTerm: source, Terms: []glossaryImportTerm{{Locale: "en-US", Term: source}, {Locale: "fr-FR", Term: "Terme"}}}
	}
	tx, err := pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	glossary := glossaryRecord{ID: scope.MustGlossary(t, "", "Product terms", "en-US"), SourceLocale: "en-US"}
	for _, want := range []string{"conceptsCreated", "conceptsMerged"} {
		w := glossaryImportWriter{
			tx: tx, glossary: glossary, userID: scope.UserID, mode: "merge", deduplicate: true,
			batchSize: glossaryImportBatchSize, newID: uuid.NewString, counts: map[string]int{},
		}
		count := statements.During(func() { require.NoError(t, w.apply(t.Context(), concepts)) })
		require.Equal(t, len(concepts), w.counts[want])
		// Up to five statements match and save a batch of concepts, and four each of its two
		// batches of terms.
		require.LessOrEqual(t, count.Sent, 1+batches*(5+2*4))
	}
}
