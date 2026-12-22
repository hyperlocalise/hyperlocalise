package main

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

// editorCatTmBestMatchMaxSegments matches the targets rectangle, so one page of the editor grid
// costs one request.
const editorCatTmBestMatchMaxSegments = 50

// editorCatTmBestMatchCandidateLimit is how many memory entries each string's best match is
// chosen from.
const editorCatTmBestMatchCandidateLimit = 50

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
// under the string's own key and context note). Strings with no match in the lowest band or
// above, or with blank source text, are left out.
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
	ids := make([]string, 0, len(body.Segments))
	sources := make([]string, 0, len(body.Segments))
	normalized := make([]string, 0, len(body.Segments))
	lengths := make([]int32, 0, len(body.Segments))
	sourceByID := make(map[string]string, len(body.Segments))
	for _, segment := range body.Segments {
		if trimEditorCat(segment.SourceText) == "" {
			continue
		}
		ids = append(ids, segment.ExternalStringID)
		sources = append(sources, segment.SourceText)
		normalized = append(normalized, normalizeMemorySourceText(segment.SourceText))
		lengths = append(lengths, int32(utf8.RuneCountInString(segment.SourceText)))
		sourceByID[segment.ExternalStringID] = segment.SourceText
	}
	matches := make([]editorCatTmBestMatch, 0, len(ids))
	if len(ids) == 0 {
		return map[string]any{"matches": matches}, http.StatusOK, nil
	}
	// A segment that is one of the project's strings brings its key and context note, so the unit
	// translated from that same string is found in context.
	rows, err := api.Pool.Query(r.Context(), `
        with requested as (
            select * from unnest($5::text[], $6::text[], $7::text[], $8::int[]) as r(id, source, normalized, length)
        )
        select r.id, coalesce(k.key, ''), coalesce(k.context, ''), candidate.source_text, candidate.context_key
        from requested r
        left join project_translation_keys k
            on k.id::text = r.id and k.organization_id=$1 and k.project_id=$2
        cross join lateral (
            select e.source_text, e.context_key
            from project_memories pm
            join memories m on m.id = pm.memory_id
            join memory_entries e on e.memory_id = m.id
            where pm.project_id=$2 and m.organization_id=$1 and m.source='native'
              and e.source_locale=$3 and e.target_locale=$4
              and e.review_status='approved'
              and `+editorCatMemoryCandidateSQL("r.normalized", "r.source", "r.length")+`
            order by `+editorCatMemoryCandidateOrderSQL("r.normalized", "r.source")+`, e.updated_at desc, e.id
            limit $9
        ) candidate`, actor.OrganizationID, project.ID, body.SourceLocale, body.TargetLocale,
		ids, sources, normalized, lengths, editorCatTmBestMatchCandidateLimit)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	best := make(map[string]int, len(ids))
	for rows.Next() {
		var id, key, context, entrySource, entryContextKey string
		if err := rows.Scan(&id, &key, &context, &entrySource, &entryContextKey); err != nil {
			return nil, 0, err
		}
		score := memoryinterchange.MatchScoreInContext(sourceByID[id], entrySource,
			memoryinterchange.ContextKey(key, context), entryContextKey)
		if score > best[id] {
			best[id] = score
		}
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	for _, id := range ids {
		if score := best[id]; score >= memoryinterchange.LowestBandScore {
			matches = append(matches, editorCatTmBestMatch{ExternalStringID: id, MatchPercent: score})
		}
	}
	noteRequest(r, "segments", len(body.Segments), "matched", len(matches))
	return map[string]any{"matches": matches}, http.StatusOK, nil
}
