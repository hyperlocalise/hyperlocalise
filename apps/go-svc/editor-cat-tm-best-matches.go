package main

import (
	"net/http"
	"strings"
)

// editorCatTmBestMatchMaxSegments matches the targets rectangle, so one page of the editor grid
// costs one request.
const editorCatTmBestMatchMaxSegments = 50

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
// the editor grid, scored the way the concordance scores the top match for one string. Strings
// with no match, or with blank source text, are left out.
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
	patterns := make([]string, 0, len(body.Segments))
	for _, segment := range body.Segments {
		if trimEditorCat(segment.SourceText) == "" {
			continue
		}
		ids = append(ids, segment.ExternalStringID)
		patterns = append(patterns, "%"+escapeEditorCatIlike(segment.SourceText)+"%")
	}
	matches := make([]editorCatTmBestMatch, 0, len(ids))
	if len(ids) == 0 {
		return map[string]any{"matches": matches}, http.StatusOK, nil
	}
	rows, err := api.pool.Query(r.Context(), `
        with requested as (
            select * from unnest($5::text[], $6::text[]) as r(id, pattern)
        )
        select r.id, best.match_score
        from requested r
        cross join lateral (
            select e.match_score
            from project_memories pm
            join memories m on m.id = pm.memory_id
            join memory_entries e on e.memory_id = m.id
            where pm.project_id=$2 and m.organization_id=$1 and m.source='native'
              and e.source_locale=$3 and e.target_locale=$4
              and e.review_status='approved'
              and e.source_text ilike r.pattern escape '\'
            order by e.match_score desc
            limit 1
        ) best`, actor.organizationID, project.ID, body.SourceLocale, body.TargetLocale, ids, patterns)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var match editorCatTmBestMatch
		if err := rows.Scan(&match.ExternalStringID, &match.MatchPercent); err != nil {
			return nil, 0, err
		}
		matches = append(matches, match)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	noteRequest(r, "segments", len(body.Segments), "matched", len(matches))
	return map[string]any{"matches": matches}, http.StatusOK, nil
}
