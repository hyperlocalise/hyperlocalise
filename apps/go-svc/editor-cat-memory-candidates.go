package main

import (
	"context"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

// The editor's memory matches come from entries that share words with the string. Those are then
// scored with memoryinterchange.MatchScore, never by a stored score.
//
// A large memory has words such as "the" in most of its entries, so finding and ranking every
// entry that shares any word takes seconds. The search leaves out up to a third of the string's
// words, the most common ones. An entry that shares more words than were left out is still found.
// One that shares only those is too far from the string to be a useful match.
const (
	// editorCatMemoryCommonWordShare is the share of all memory entries a word must be in to be
	// left out. Rarer words cost little to search.
	editorCatMemoryCommonWordShare = 0.01
	// editorCatMemoryLeftOutWords is the part of a string's words that may be left out: one in
	// this many.
	editorCatMemoryLeftOutWords = 3
)

// editorCatMemoryQueries are the full-text queries for some strings, in their order.
type editorCatMemoryQueries struct {
	// search matches an entry that has any of the string's words, without its most common ones.
	search []string
	// rank matches any of the string's words. ts_rank with it orders entries by how many they share.
	rank []string
}

// loadEditorCatMemoryQueries reads how common words are from the statistics PostgreSQL keeps of
// memory_entries.search_vector. Before the first ANALYZE there are none, and no word is left out.
func loadEditorCatMemoryQueries(ctx context.Context, db dictionaryPool, sourceTexts []string) (editorCatMemoryQueries, error) {
	var queries editorCatMemoryQueries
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
		sourceTexts, editorCatMemoryCommonWordShare, editorCatMemoryLeftOutWords).Scan(&queries.search, &queries.rank)
	return queries, err
}

// editorCatMemories are the native memories attached to a project in its priority order, with each
// one's settings at the same position.
type editorCatMemories struct {
	ids []string
	// penalties are what the project takes off the scores of each memory's matches.
	penalties []int32
	// draftPenalties are taken off a match from an entry that is not approved, on top.
	draftPenalties []int32
	// minScores are the lowest scores the editor suggests a match at, LowestBandScore or more.
	minScores []int32
}

// editorCatMemorySettings are one memory's settings in a project.
type editorCatMemorySettings struct {
	penalty, draftPenalty, minScore int
}

func (memories editorCatMemories) settings(memoryID string) editorCatMemorySettings {
	i := slices.Index(memories.ids, memoryID)
	if i < 0 {
		return editorCatMemorySettings{minScore: memoryinterchange.LowestBandScore}
	}
	return editorCatMemorySettings{
		penalty:      int(memories.penalties[i]),
		draftPenalty: int(memories.draftPenalties[i]),
		minScore:     int(memories.minScores[i]),
	}
}

// loadEditorCatMemories lists the native memories attached to a project, with their settings.
// Searches name them, so that PostgreSQL reads only their part of the word index and not that of
// every workspace.
func loadEditorCatMemories(ctx context.Context, db dictionaryPool, organizationID, projectID string) (editorCatMemories, error) {
	var memories editorCatMemories
	const order = ` order by pm.priority, pm.created_at, m.id), '{}')`
	err := db.QueryRow(ctx, `
        select coalesce(array_agg(m.id::text`+order+`,
            coalesce(array_agg(pm.match_penalty`+order+`,
            coalesce(array_agg(m.draft_penalty`+order+`,
            coalesce(array_agg(m.suggestion_min_score`+order+`
        from project_memories pm
        join memories m on m.id = pm.memory_id
        where pm.project_id = $2 and m.organization_id = $1 and m.source = 'native'`,
		organizationID, projectID).Scan(
		&memories.ids, &memories.penalties, &memories.draftPenalties, &memories.minScores)
	return memories, err
}

// editorCatMemoryFuzzyCandidateSQL selects the memory entries (e) worth scoring against a string
// whose source is not theirs: those matching searchQuery, of a length that can reach the lowest
// band for a string of queryLength characters.
func editorCatMemoryFuzzyCandidateSQL(searchQuery, queryLength string) string {
	return `(char_length(e.source_text) between ceil(` + queryLength + ` * 0.5) and floor(` + queryLength + ` / 0.5)
                and e.search_vector @@ ` + searchQuery + `)`
}
