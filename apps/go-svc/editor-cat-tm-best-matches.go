package main

import (
	"context"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
)

// editorCatTmBestMatchMaxSegments matches the targets rectangle, so one page of the editor grid
// costs one request.
const editorCatTmBestMatchMaxSegments = 50

// editorCatTmBestMatchCandidateLimit is how many memory entries each string's best match is
// chosen from.
const editorCatTmBestMatchCandidateLimit = memorymatch.EnoughCandidates

// bestFuzzyMatchScore is the most memoryinterchange.MatchScore gives a source that is not
// identical to the string's.
const bestFuzzyMatchScore = memoryinterchange.ExactMatchScore - 1

// editorCatTmBestMatchEntriesSQL selects the approved entries (e) of some memories for one locale
// pair: $1 memory ids, $2 source and $3 target locale.
const editorCatTmBestMatchEntriesSQL = `from memory_entries e
            where e.memory_id = any($1::uuid[])
              and e.source_locale=$2 and e.target_locale=$3
              and e.review_status='approved'`

// editorCatTmBestMatchQuery is a segment being scored, with its best score so far.
type editorCatTmBestMatchQuery struct {
	id, source, normalized, contextKey string
	best                               int
}

type editorCatTmBestMatchSegment struct {
	ExternalStringID string `json:"externalStringId"`
	SourceText       string `json:"sourceText"`
}

type editorCatTmBestMatchesBody struct {
	SourceLocale string                        `json:"sourceLocale"`
	TargetLocale string                        `json:"targetLocale"`
	Segments     []editorCatTmBestMatchSegment `json:"segments"`
}

type editorCatTmBestMatch struct {
	ExternalStringID string `json:"externalStringId"`
	MatchPercent     int    `json:"matchPercent"`
}

func (body *editorCatTmBestMatchesBody) validate() error {
	invalid := func() error { return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload") }
	body.SourceLocale = trimEditorCat(body.SourceLocale)
	body.TargetLocale = trimEditorCat(body.TargetLocale)
	if body.SourceLocale == "" || len(body.SourceLocale) > 32 || body.TargetLocale == "" || len(body.TargetLocale) > 32 ||
		len(body.Segments) == 0 || len(body.Segments) > editorCatTmBestMatchMaxSegments {
		return invalid()
	}
	seen := make(map[string]bool, len(body.Segments))
	for i := range body.Segments {
		segment := &body.Segments[i]
		segment.ExternalStringID = strings.TrimSpace(segment.ExternalStringID)
		if segment.ExternalStringID == "" || len(segment.ExternalStringID) > 128 || seen[segment.ExternalStringID] ||
			len(segment.SourceText) > 100_000 {
			return invalid()
		}
		seen[segment.ExternalStringID] = true
	}
	return nil
}

// loadTmBestMatches returns the best translation memory match score for each string on a page of
// the editor grid, scored the way the concordance scores the top match for one string
// (memoryinterchange.MatchScore against each candidate entry, 101 when the entry was translated
// under the string's own key and context note, less the memory's match penalty). Strings with no
// match at their memory's minimum score or above, or with blank source text, are left out.
func (api *editorCatAPI) loadTmBestMatches(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatTmBestMatchesBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	segments := make([]*editorCatTmBestMatchQuery, 0, len(body.Segments))
	for _, segment := range body.Segments {
		if trimEditorCat(segment.SourceText) == "" {
			continue
		}
		segments = append(segments, &editorCatTmBestMatchQuery{
			id:         segment.ExternalStringID,
			source:     segment.SourceText,
			normalized: normalizeMemorySourceText(segment.SourceText),
		})
	}
	matches := make([]editorCatTmBestMatch, 0, len(segments))
	if len(segments) == 0 {
		return map[string]any{"matches": matches}, http.StatusOK, nil
	}
	memories, err := loadEditorCatMemories(r.Context(), api.Pool, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	if len(memories.ids) == 0 {
		return map[string]any{"matches": matches}, http.StatusOK, nil
	}
	if err := api.loadTmBestMatchContextKeys(r.Context(), actor, project, segments); err != nil {
		return nil, 0, err
	}
	if err := api.scoreTmExactMatches(r.Context(), memories, body.SourceLocale, body.TargetLocale, segments); err != nil {
		return nil, 0, err
	}
	// No fuzzy match scores above bestFuzzyMatchScore, so the word search, which reads thousands
	// of entries for a common word, runs only for the strings still below it.
	fuzzy := make([]*editorCatTmBestMatchQuery, 0, len(segments))
	for _, segment := range segments {
		if segment.best < bestFuzzyMatchScore {
			fuzzy = append(fuzzy, segment)
		}
	}
	if err := api.scoreTmFuzzyMatches(r.Context(), memories, body.SourceLocale, body.TargetLocale, fuzzy); err != nil {
		return nil, 0, err
	}
	for _, segment := range segments {
		if segment.best > 0 {
			matches = append(matches, editorCatTmBestMatch{ExternalStringID: segment.id, MatchPercent: segment.best})
		}
	}
	noteRequest(r, "segments", len(body.Segments), "fuzzy", len(fuzzy), "matched", len(matches))
	return map[string]any{"matches": matches}, http.StatusOK, nil
}

// loadTmBestMatchContextKeys sets the context key of each segment that is one of the project's
// strings, so the unit translated from that same string is found in context.
func (api *editorCatAPI) loadTmBestMatchContextKeys(ctx context.Context, actor editorCatActor, project editorCatProject, segments []*editorCatTmBestMatchQuery) error {
	// The ids are matched as uuids, so the lookup uses the primary key. Other ids name no string.
	byID := make(map[string]*editorCatTmBestMatchQuery, len(segments))
	ids := make([]string, 0, len(segments))
	for _, segment := range segments {
		if parsed, err := uuid.Parse(segment.id); err == nil && parsed.String() == segment.id {
			byID[segment.id] = segment
			ids = append(ids, segment.id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := api.Pool.Query(ctx, `
        select k.id::text, k.key, coalesce(k.context, '')
        from project_translation_keys k
        where k.id = any($3::uuid[]) and k.organization_id=$1 and k.project_id=$2`,
		actor.OrganizationID, project.ID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, key, note string
		if err := rows.Scan(&id, &key, &note); err != nil {
			return err
		}
		byID[id].contextKey = memoryinterchange.ContextKey(key, note)
	}
	return rows.Err()
}

// scoreTmExactMatches scores each segment against the entry with its normalized source that
// scores highest: the identical source in the segment's context, then the identical source, then
// one that differs only in spacing or character form. The entry is picked after its memory's
// match penalty, from the memories that suggest a match with that score if there are any.
func (api *editorCatAPI) scoreTmExactMatches(ctx context.Context, memories editorCatMemories, sourceLocale, targetLocale string, segments []*editorCatTmBestMatchQuery) error {
	positions := make([]int32, len(segments))
	sources := make([]string, len(segments))
	normalized := make([]string, len(segments))
	contextKeys := make([]string, len(segments))
	for i, segment := range segments {
		positions[i] = int32(i)
		sources[i] = segment.source
		normalized[i] = segment.normalized
		contextKeys[i] = segment.contextKey
	}
	// The points an entry loses from 100: its memory's penalty, and one when only its form differs.
	const points = `($8::int[])[array_position($1::uuid[], e.memory_id)] + (e.source_text <> r.source)::int`
	return api.scoreTmCandidates(ctx, memories, segments, `
        with requested as (
            select * from unnest($4::int[], $5::text[], $6::text[], $7::text[]) as r(position, source, normalized, context_key)
        )
        select r.position, candidate.memory_id::text, candidate.source_text, candidate.context_key
        from requested r
        cross join lateral (
            select e.memory_id, e.source_text, e.context_key
            `+editorCatTmBestMatchEntriesSQL+`
              and e.normalized_source_text = r.normalized
            order by `+points+` + ($9::int[])[array_position($1::uuid[], e.memory_id)] > 100, `+points+`,
                (e.source_text = r.source) desc, (e.context_key = r.context_key) desc
            limit 1
        ) candidate`, memories.ids, sourceLocale, targetLocale,
		positions, sources, normalized, contextKeys, memories.penalties, memories.minScores)
}

// scoreTmFuzzyMatches scores each segment against the entries sharing the most words with it.
func (api *editorCatAPI) scoreTmFuzzyMatches(ctx context.Context, memories editorCatMemories, sourceLocale, targetLocale string, segments []*editorCatTmBestMatchQuery) error {
	if len(segments) == 0 {
		return nil
	}
	positions := make([]int32, len(segments))
	sources := make([]string, len(segments))
	lengths := make([]int32, len(segments))
	for i, segment := range segments {
		positions[i] = int32(i)
		sources[i] = segment.source
		lengths[i] = int32(utf8.RuneCountInString(segment.source))
	}
	queries, err := memorymatch.LoadWordQueries(ctx, api.Pool, memories.ids, sources)
	if err != nil {
		return err
	}
	return api.scoreTmCandidates(ctx, memories, segments, `
        with requested as (
            select r.position, r.close::tsquery, r.search::tsquery, r.rank::tsquery, r.length
            from unnest($4::int[], $5::text[], $6::text[], $7::text[], $8::int[]) as r(position, close, search, rank, length)
        )
        select r.position, candidate.memory_id::text, candidate.source_text, candidate.context_key
        from requested r
        cross join lateral (`+memorymatch.CloseFirstSQL("r.close", "r.search", func(query string) string {
		return `
            select e.memory_id, e.source_text, e.context_key
            ` + editorCatTmBestMatchEntriesSQL + `
              and ` + memorymatch.WordCandidateSQL(query, "r.length") + `
            order by ts_rank(e.search_vector, r.rank) desc, e.updated_at desc, e.id
            limit $9`
	})+`) candidate`, memories.ids, sourceLocale, targetLocale,
		positions, queries.Close, queries.Search, queries.Rank, lengths, editorCatTmBestMatchCandidateLimit)
}

// scoreTmCandidates runs a query returning candidate entries as (index into segments, memory
// id, source text, context key), and raises each segment's best score to its highest-scoring candidate.
func (api *editorCatAPI) scoreTmCandidates(ctx context.Context, memories editorCatMemories, segments []*editorCatTmBestMatchQuery, query string, args ...any) error {
	rows, err := api.Pool.Query(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var position int32
		var memoryID, entrySource, entryContextKey string
		if err := rows.Scan(&position, &memoryID, &entrySource, &entryContextKey); err != nil {
			return err
		}
		segment := segments[position]
		score := memoryinterchange.MatchScoreInContext(segment.source, entrySource, segment.contextKey, entryContextKey)
		settings := memories.settings(memoryID)
		if score = memoryinterchange.PenalizedMatchScore(score, settings.penalty); score >= settings.minScore {
			segment.best = max(segment.best, score)
		}
	}
	return rows.Err()
}
