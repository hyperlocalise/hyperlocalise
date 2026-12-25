package memorymatch

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// A few strings' memory matches come from entries that share words with them, without reading the
// whole memory as MatchScope does. Those are then scored, never by a stored score.
//
// A large memory has words such as "the" in most of its entries, so finding and ranking every
// entry that shares any word takes seconds. The search leaves out up to a third of the string's
// words, the most common ones. An entry that shares more words than were left out is still found.
// One that shares only those is too far from the string to be a useful match.
const (
	// commonWordShare is the share of all memory entries a word must be in to be
	// left out. Rarer words cost little to search.
	commonWordShare = 0.01
	// leftOutWords is the part of a string's words that may be left out: one in
	// this many.
	leftOutWords = 3
)

// RowQuerier reads one row; *pgxpool.Pool satisfies it.
type RowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// WordQueries are the full-text queries for some strings, in their order.
type WordQueries struct {
	// Search matches an entry that has any of the string's words, without its most common ones.
	Search []string
	// Rank matches any of the string's words. ts_rank with it orders entries by how many they share.
	Rank []string
}

// LoadWordQueries reads how common words are from the statistics PostgreSQL keeps of
// memory_entries.search_vector. Before the first ANALYZE there are none, and no word is left out.
func LoadWordQueries(ctx context.Context, db RowQuerier, sourceTexts []string) (WordQueries, error) {
	var queries WordQueries
	err := db.QueryRow(ctx, `
        with common_words as materialized (
            select word, share
            from pg_stats s
            cross join lateral unnest(s.most_common_elems::text::text[], s.most_common_elem_freqs) as common(word, share)
            where s.schemaname = 'public' and s.tablename = 'memory_entries' and s.attname = 'search_vector'
              and word is not null and share >= $2
        ), words as (
            select text.position, word, common_words.word is not null as is_common,
                row_number() over (partition by text.position order by common_words.share desc nulls last, word) as place,
                count(*) over (partition by text.position) as total
            from unnest($1::text[]) with ordinality as text(source, position)
            cross join lateral unnest(tsvector_to_array(to_tsvector('simple', text.source))) as word
            left join common_words using (word)
        ), queries as (
            select position,
                to_tsquery('simple', string_agg(quote_literal(word), ' | ') filter (where not is_common or place > total / $3::int)) as search,
                to_tsquery('simple', string_agg(quote_literal(word), ' | ')) as rank
            from words
            group by position
        )
        select array_agg(coalesce(queries.search::text, '') order by text.position),
            array_agg(coalesce(queries.rank::text, '') order by text.position)
        from unnest($1::text[]) with ordinality as text(source, position)
        left join queries using (position)`,
		sourceTexts, commonWordShare, leftOutWords).Scan(&queries.Search, &queries.Rank)
	return queries, err
}

// WordCandidateSQL selects the memory entries (e) worth scoring against a string
// whose source is not theirs: those matching searchQuery, of a length that can reach the lowest
// band for a string of queryLength characters.
func WordCandidateSQL(searchQuery, queryLength string) string {
	return `(char_length(e.source_text) between ceil(` + queryLength + ` * 0.5) and floor(` + queryLength + ` / 0.5)
                and e.search_vector @@ ` + searchQuery + `)`
}
