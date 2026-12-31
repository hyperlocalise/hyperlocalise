package projecttm

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/jackc/pgx/v5"
)

const (
	// JobExamples is how many similar translations a file job shows the model with a string, when
	// its project asks for them.
	JobExamples = 3
	// exampleCandidates is how many memory entries each string's examples are chosen from.
	exampleCandidates = 50
)

// ExampleSearch is what to find similar translations for.
type ExampleSearch struct {
	ProjectID    string
	SourceLocale string
	TargetLocale string
	Texts        []string
	// Limit is the most examples per text.
	Limit int
	// LeaveOut are normalized source texts whose entries are never examples.
	LeaveOut []string
}

// SimilarTranslations finds the approved memory entries closest to each text, closest first, among
// the memories a job of the project may search. An entry must reach the lowest band the editor
// shows as a match. The answer has one list per text, in the order asked.
func SimilarTranslations(ctx context.Context, db DB, search ExampleSearch) ([][]promptctx.TranslationExample, error) {
	found := make([][]promptctx.TranslationExample, len(search.Texts))
	if len(search.Texts) == 0 || search.Limit <= 0 {
		return found, nil
	}
	memoryIDs, err := SearchableMemoryIDs(ctx, db, search.ProjectID)
	if err != nil {
		return nil, fmt.Errorf("list memories: %w", err)
	}
	if len(memoryIDs) == 0 {
		return found, nil
	}
	penalties, err := MemoryPenalties(ctx, db, search.ProjectID)
	if err != nil {
		return nil, fmt.Errorf("read memory penalties: %w", err)
	}
	queries, err := memorymatch.LoadWordQueries(ctx, db, memoryIDs, search.Texts)
	if err != nil {
		return nil, fmt.Errorf("prepare memory search: %w", err)
	}
	positions := make([]int32, len(search.Texts))
	lengths := make([]int32, len(search.Texts))
	for i, text := range search.Texts {
		positions[i], lengths[i] = int32(i), int32(utf8.RuneCountInString(text))
	}
	leaveOut := make([]string, len(search.LeaveOut))
	for i, text := range search.LeaveOut {
		leaveOut[i] = strings.ToLower(text)
	}
	rows, err := db.Query(ctx, `
with requested as (
  select r.position, r.close::tsquery, r.search::tsquery, r.rank::tsquery, r.length
  from unnest($4::int[], $5::text[], $6::text[], $7::text[], $8::int[]) as r(position, close, search, rank, length)
)
select r.position, c.memory_id::text, c.source_text, c.target_text
from requested r
cross join lateral (`+memorymatch.CloseFirstSQL("r.close", "r.search", func(query string) string {
		return `
  select e.memory_id, e.source_text, e.target_text
  from memory_entries e
  where e.memory_id = any($1::uuid[]) and e.source_locale = $2 and e.target_locale = $3
    and e.review_status = 'approved'
    and ` + memorymatch.WordCandidateSQL(query, "r.length") + `
    and lower(e.normalized_source_text) <> all($9::text[])
  order by ts_rank(e.search_vector, r.rank) desc, e.updated_at desc, e.id
  limit $10`
	})+`) c`, memoryIDs, search.SourceLocale, search.TargetLocale, positions, queries.Close, queries.Search, queries.Rank, lengths, leaveOut, exampleCandidates)
	if err != nil {
		return nil, fmt.Errorf("search memories: %w", err)
	}
	scored := make([][]promptctx.TranslationExample, len(search.Texts))
	var position int32
	var memoryID, source, target string
	if _, err := pgx.ForEachRow(rows, []any{&position, &memoryID, &source, &target}, func() error {
		if strings.TrimSpace(target) == "" {
			return nil
		}
		score := memoryinterchange.PenalizedMatchScore(memoryinterchange.MatchScore(search.Texts[position], source), penalties[memoryID])
		if score >= memoryinterchange.LowestBandScore {
			scored[position] = append(scored[position], promptctx.TranslationExample{Source: source, Target: target, Score: score})
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("search memories: %w", err)
	}
	for i, examples := range scored {
		slices.SortStableFunc(examples, func(a, b promptctx.TranslationExample) int { return cmp.Compare(b.Score, a.Score) })
		for _, e := range examples {
			// Several memories may hold the same pair.
			if len(found[i]) < search.Limit && !slices.ContainsFunc(found[i], func(kept promptctx.TranslationExample) bool {
				return kept.Source == e.Source && kept.Target == e.Target
			}) {
				found[i] = append(found[i], e)
			}
		}
	}
	return found, nil
}
