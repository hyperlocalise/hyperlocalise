package memorymatch

import (
	"context"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// A few strings' memory matches come from entries that share words with them, without reading the
// whole memory as MatchScope does. Those are then scored, never by a stored score.
//
// A large memory has words such as "the" in most of its entries, so finding and ranking every
// entry that shares any word takes seconds. The search leaves out up to a third of the string's
// words, the most common ones. An entry that shares more words than were left out is still found.
// One that shares only those is too far from the string to be a useful match.
//
// Even so, a memory of millions of entries has tens of thousands that share one of the other words.
// So for a string that shares a word with that many, the search first asks for entries that share two
// of them, and for one only when that finds too few. For other strings it asks for one at once: the
// first search would seldom find enough, and reads the word index as much as the second does.
const (
	// commonWordShare is the share of all memory entries a word must be in to be
	// left out. Rarer words cost little to search.
	commonWordShare = 0.01
	// leftOutWords is the part of a string's words that may be left out: one in
	// this many.
	leftOutWords = 3
	// closeWords is the fewest different words a string has for the search to ask for two of them. In
	// a shorter one, the entry closest to it may share a single word.
	closeWords = 5
	// closeWordLimit is how many of a string's words, the rarest, are searched two by two. An entry
	// close to a string of more words shares two of them too.
	closeWordLimit = 32
	// manyMatches is how many entries of the searched memories must be expected to match a string's
	// Search query for the search to ask for two words first. Below it, ranking all of them takes less
	// time than another search.
	manyMatches = 5_000
	// EnoughCandidates is how many entries that share two words are enough to not look for those
	// that share one.
	EnoughCandidates = 50
)

// RowQuerier reads one row; *pgxpool.Pool satisfies it.
type RowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// WordQueries are the full-text queries for some strings, in their order.
type WordQueries struct {
	// Close matches an entry that has two of the string's words, without its most common ones. It is
	// empty, and matches nothing, for a string with few words, and for one that few entries are
	// expected to share a word with.
	Close []string
	// Search matches an entry that has any of those words. In all but short
	// strings, a common word that is less than half of the string is too little on its own: the entry
	// must have another word of the string too.
	Search []string
	// Rank matches any of the string's words. ts_rank with it orders entries by how many they share.
	Rank []string
}

// LoadWordQueries builds the queries to search the memories with. It reads how common words are, and
// how many entries the memories have, from the statistics PostgreSQL keeps of memory_entries. Before
// the first ANALYZE there are none and no word is left out.
//
// The statistics can miss a large memory: they list only the largest ones, and an import of millions
// of entries can wait long for the next ANALYZE. So when they say that the memories are small, their
// entries are counted, up to manyMatches. If there are that many, their number is unknown, and every
// string of enough words asks for two of them. The count is ordered as idx_memory_entries_memory_created_at_id
// is, so that PostgreSQL reads that index. It would otherwise expect any memory to be of average size,
// and look for a small one's entries through the whole table.
func LoadWordQueries(ctx context.Context, db RowQuerier, memoryIDs, sourceTexts []string) (WordQueries, error) {
	var positions []int
	var words []string
	var shares []float64
	var entries float64
	var entriesKnown bool
	err := db.QueryRow(ctx, `
        with common_words as materialized (
            select word, share
            from pg_stats s
            cross join lateral unnest(s.most_common_elems::text::text[], s.most_common_elem_freqs) as common(word, share)
            where s.schemaname = 'public' and s.tablename = 'memory_entries' and s.attname = 'search_vector'
              and word is not null and share is not null
        ), words as (
            select text.position, word, common_words.share
            from unnest($1::text[]) with ordinality as text(source, position)
            cross join lateral unnest(tsvector_to_array(to_tsvector('simple', text.source))) as word
            left join common_words using (word)
        ), listed as materialized (
            select coalesce(sum(memory.share), 0)
                * (select greatest(reltuples, 0) from pg_class where oid = 'public.memory_entries'::regclass) as entries
            from pg_stats s
            cross join lateral unnest(s.most_common_vals::text::text[], s.most_common_freqs) as memory(id, share)
            where s.schemaname = 'public' and s.tablename = 'memory_entries' and s.attname = 'memory_id'
              and memory.id = any($2::text[])
        )
        select coalesce(array_agg(position order by position, share desc nulls last, word), '{}'),
            coalesce(array_agg(word order by position, share desc nulls last, word), '{}'),
            coalesce(array_agg(coalesce(share, 0)::float8 order by position, share desc nulls last, word), '{}'),
            (select entries from listed)::float8,
            (select entries from listed) >= $3::bigint or (
                select count(*) from (
                    select from unnest($2::text[]) as searched(id)
                    cross join lateral (
                        select from memory_entries e where e.memory_id = searched.id::uuid
                        order by e.created_at, e.id limit $3::bigint
                    ) entry
                    limit $3::bigint
                ) counted
            ) < $3::bigint
        from words`,
		sourceTexts, memoryIDs, manyMatches).Scan(&positions, &words, &shares, &entries, &entriesKnown)
	if err != nil {
		return WordQueries{}, err
	}
	if !entriesKnown {
		entries = math.Inf(1)
	}
	queries := WordQueries{
		Close:  make([]string, len(sourceTexts)),
		Search: make([]string, len(sourceTexts)),
		Rank:   make([]string, len(sourceTexts)),
	}
	for start := 0; start < len(positions); {
		end := start
		for end < len(positions) && positions[end] == positions[start] {
			end++
		}
		i := positions[start] - 1
		queries.Close[i], queries.Search[i], queries.Rank[i] = wordQueries(sourceTexts[i], words[start:end], shares[start:end], entries)
		start = end
	}
	return queries, nil
}

// wordQueries builds one string's queries from its distinct words, the most common first. shares are
// the parts of all entries that have each word, and entries is how many the searched memories have,
// infinite when that is unknown.
func wordQueries(source string, words []string, shares []float64, entries float64) (closest, search, rank string) {
	quoted := make([]string, len(words))
	for i, word := range words {
		quoted[i] = quoteLexeme(word)
	}
	commonCount := 0
	for commonCount < len(words) && shares[commonCount] >= commonWordShare {
		commonCount++
	}
	leftOut := min(commonCount, len(words)/leftOutWords)
	rank = strings.Join(quoted, ` | `)
	if len(words) < closeWords {
		return "", strings.Join(quoted[leftOut:], ` | `), rank
	}

	var pairs, single []string
	// Only an estimate: an entry with several of the words counts for each, and a word too rare to be
	// in the statistics counts for none.
	matches := 0.0
	for _, share := range shares[leftOut:] {
		matches += share * entries
	}
	if matches >= manyMatches || math.IsInf(entries, 1) {
		// The words before each one already ask for it beside them.
		for i := max(leftOut, len(words)-closeWordLimit); i+1 < len(words); i++ {
			pairs = append(pairs, beside(quoted[i], quoted[i+1:]))
		}
	}
	for i := leftOut; i < len(words); i++ {
		if i >= commonCount || 2*utf8.RuneCountInString(words[i]) >= utf8.RuneCountInString(source) {
			single = append(single, quoted[i])
		} else if others := slices.Concat(quoted[:i], quoted[i+1:commonCount]); len(others) > 0 {
			// A rarer word is enough on its own, so only the other common ones are asked for here.
			single = append(single, beside(quoted[i], others))
		}
	}
	return strings.Join(pairs, ` | `), strings.Join(single, ` | `), rank
}

// beside matches an entry that has the word and any of the others.
func beside(word string, others []string) string {
	return word + ` & (` + strings.Join(others, ` | `) + `)`
}

var lexemeEscaper = strings.NewReplacer(`'`, `''`, `\`, `\\`)

// quoteLexeme writes a word as PostgreSQL reads it in a tsquery.
func quoteLexeme(word string) string {
	return `'` + lexemeEscaper.Replace(word) + `'`
}

// WordCandidateSQL selects the memory entries (e) worth scoring against a string
// whose source is not theirs: those matching searchQuery, of a length that can reach the lowest
// band for a string of queryLength characters.
func WordCandidateSQL(searchQuery, queryLength string) string {
	return `(char_length(e.source_text) between ceil(` + queryLength + ` * 0.5) and floor(` + queryLength + ` / 0.5)
                and e.search_vector @@ ` + searchQuery + `)`
}

// CloseFirstSQL runs the query that candidates builds for the entries matching closeQuery, or for
// those matching searchQuery when there are too few of the first. Its rows keep their order in place.
// Both are WordQueries, as tsquery. candidates must return at least EnoughCandidates rows if it can.
func CloseFirstSQL(closeQuery, searchQuery string, candidates func(query string) string) string {
	return `
            with close as materialized (
                select c.*, row_number() over () as place from (` + candidates(closeQuery) + `) c
            )
            select * from close where (select count(*) from close) >= ` + strconv.Itoa(EnoughCandidates) + `
            union all
            select c.*, row_number() over () from (` + candidates(searchQuery) + `) c
            where (select count(*) from close) < ` + strconv.Itoa(EnoughCandidates)
}
