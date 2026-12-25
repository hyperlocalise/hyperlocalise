package evals

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/jackc/pgx/v5"
)

// exampleCandidates is how many memory entries each string's examples are chosen from.
const exampleCandidates = 50

type example struct {
	promptctx.TranslationExample
	score int
}

// loadExamples finds the approved memory entries closest to each text, closest first, among the
// memories attached to the project. Entries for any string of the test set are left out: they hold
// the answers. An entry must reach the lowest band the editor shows as a match.
func loadExamples(ctx context.Context, db DB, projectID, testSetID, sourceLocale, targetLocale string, texts []string) ([][]promptctx.TranslationExample, error) {
	found := make([][]promptctx.TranslationExample, len(texts))
	memoryIDs, err := projecttm.AttachedMemoryIDs(ctx, db, projectID)
	if err != nil {
		return nil, fmt.Errorf("list memories: %w", err)
	}
	if len(memoryIDs) == 0 || len(texts) == 0 {
		return found, nil
	}
	penalties, err := projecttm.MemoryPenalties(ctx, db, projectID)
	if err != nil {
		return nil, fmt.Errorf("read memory penalties: %w", err)
	}
	queries, err := memorymatch.LoadWordQueries(ctx, db, texts)
	if err != nil {
		return nil, fmt.Errorf("prepare memory search: %w", err)
	}
	positions := make([]int32, len(texts))
	lengths := make([]int32, len(texts))
	for i, text := range texts {
		positions[i], lengths[i] = int32(i), int32(utf8.RuneCountInString(text))
	}
	rows, err := db.Query(ctx, `
with requested as (
  select r.position, r.search::tsquery, r.rank::tsquery, r.length
  from unnest($4::int[], $5::text[], $6::text[], $7::int[]) as r(position, search, rank, length)
)
select r.position, c.memory_id::text, c.source_text, c.target_text
from requested r
cross join lateral (
  select e.memory_id, e.source_text, e.target_text
  from memory_entries e
  where e.memory_id = any($1::uuid[]) and e.source_locale = $2 and e.target_locale = $3
    and e.review_status = 'approved'
    and `+memorymatch.WordCandidateSQL("r.search", "r.length")+`
    and lower(e.normalized_source_text) not in (
      select lower(t.normalized_source_text) from eval_test_strings t where t.test_set_id = $8::uuid
    )
  order by ts_rank(e.search_vector, r.rank) desc, e.updated_at desc, e.id
  limit $9
) c`, memoryIDs, sourceLocale, targetLocale, positions, queries.Search, queries.Rank, lengths, testSetID, exampleCandidates)
	if err != nil {
		return nil, fmt.Errorf("search memories: %w", err)
	}
	scored := make([][]example, len(texts))
	var position int32
	var memoryID, source, target string
	if _, err := pgx.ForEachRow(rows, []any{&position, &memoryID, &source, &target}, func() error {
		score := memoryinterchange.PenalizedMatchScore(memoryinterchange.MatchScore(texts[position], source), penalties[memoryID])
		if score >= memoryinterchange.LowestBandScore {
			scored[position] = append(scored[position], example{promptctx.TranslationExample{Source: source, Target: target}, score})
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("search memories: %w", err)
	}
	for i, examples := range scored {
		slices.SortStableFunc(examples, func(a, b example) int { return cmp.Compare(b.score, a.score) })
		for _, e := range examples {
			// Several memories may hold the same pair.
			if len(found[i]) < MaxExamples && !slices.Contains(found[i], e.TranslationExample) {
				found[i] = append(found[i], e.TranslationExample)
			}
		}
	}
	return found, nil
}
