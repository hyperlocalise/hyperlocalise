package main

import (
	"context"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"golang.org/x/text/unicode/norm"
)

const (
	editorCatTmSearchLimit           = 25
	editorCatGlossarySearchLimit     = 10
	editorCatStringSearchLimit       = 10
	editorCatConcordanceSearchMaxLen = 500
)

type editorCatTmSearchEntry struct {
	ID             string  `json:"id"`
	MemoryID       string  `json:"memoryId"`
	MemoryName     string  `json:"memoryName"`
	SourceText     string  `json:"sourceText"`
	TargetText     string  `json:"targetText"`
	SourceLocale   string  `json:"sourceLocale"`
	TargetLocale   string  `json:"targetLocale"`
	Provenance     string  `json:"provenance"`
	UpdatedAt      string  `json:"updatedAt"`
	ModifiedByName *string `json:"modifiedByName"`
	// NeedsReview marks an entry that is pending review, not yet approved.
	NeedsReview bool `json:"needsReview,omitempty"`
}

type editorCatGlossarySearchTerm struct {
	ConceptID    string `json:"conceptId"`
	GlossaryID   string `json:"glossaryId"`
	GlossaryName string `json:"glossaryName"`
	// GlossaryIcon is left out when the glossary keeps its automatic icon.
	GlossaryIcon *projectIcon `json:"glossaryIcon,omitempty"`
	SourceTerm   string       `json:"sourceTerm"`
	TargetTerm   string       `json:"targetTerm"`
	Forbidden    bool         `json:"forbidden"`
}

type editorCatTranslatedStringMatch struct {
	TranslationKeyID string `json:"translationKeyId"`
	Key              string `json:"key"`
	SourceText       string `json:"sourceText"`
	TargetText       string `json:"targetText"`
	Status           string `json:"status"`
	UpdatedAt        string `json:"updatedAt"`
}

type editorCatConcordanceSearchInput struct {
	sourceLocale, targetLocale, scope string
	// pattern is the ILIKE pattern for the phrase; nfcPattern is the same for NFC-normalised text.
	pattern, nfcPattern string
	query               string
}

// Substring checks for each side a translator can search, per kind of result. The memory and
// glossary queries bind the pattern as $5, the translated strings query as $4.
var (
	editorCatTmSearchScopeSQL = map[string]string{
		"source": `e.source_text ilike $5 escape '\'`,
		"target": `e.target_text ilike $5 escape '\'`,
		"both":   `(e.source_text ilike $5 escape '\' or e.target_text ilike $5 escape '\')`,
	}
	editorCatGlossarySearchScopeSQL = map[string]string{
		"source": `st.term ilike $5 escape '\'`,
		"target": `tt.term ilike $5 escape '\'`,
		"both":   `(st.term ilike $5 escape '\' or tt.term ilike $5 escape '\')`,
	}
	// The key filter must match idx_project_translation_keys_search_trgm exactly, so the index
	// narrows the keys before the check on the source text alone; the translation filter matches
	// idx_project_translations_text_trgm.
	editorCatStringSearchSourceSQL = editorCatKeySearchTextSQLFor("k") + ` ilike $4 escape '\' and normalize(k.source_text, NFC) ilike $4 escape '\'`
	editorCatStringSearchTargetSQL = `normalize(t.text, NFC) ilike $4 escape '\'`
	editorCatStringSearchScopeSQL  = map[string]string{
		"source": editorCatStringSearchSourceSQL,
		"target": editorCatStringSearchTargetSQL,
		"both":   `((` + editorCatStringSearchSourceSQL + `) or ` + editorCatStringSearchTargetSQL + `)`,
	}
)

func editorCatKeySearchTextSQLFor(alias string) string {
	return `normalize(` + alias + `.key || chr(31) || ` + alias + `.source_text || chr(31) || coalesce(` + alias + `.context, ''), NFC)`
}

// editorCatTmSearchUsesFullText reports whether the full-text index can narrow the rows for
// query without dropping any that contain it. That holds when the phrase is plain words: the
// `simple` parser would split punctuation differently from the substring check, and scripts
// written without spaces keep a whole phrase inside one token, so a prefix query would miss it.
func editorCatTmSearchUsesFullText(query string) bool {
	hasWord := false
	for _, r := range query {
		switch {
		case unicode.IsSpace(r):
		case unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul,
			unicode.Thai, unicode.Lao, unicode.Khmer, unicode.Myanmar):
			return false
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			hasWord = true
		default:
			return false
		}
	}
	return hasWord
}

// searchConcordanceText is concordance search on demand: a word or phrase looked up, for one
// locale pair, in the approved entries of the project's native translation memories, the terms
// of its glossaries, and the strings already translated in the project. It browses all three,
// so it stays closed to anyone who reaches the project only through a task (the route is
// registered with editorScopeClosed).
func (api *editorCatAPI) searchConcordanceText(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourceLocale string `json:"sourceLocale"`
		TargetLocale string `json:"targetLocale"`
		Query        string `json:"query"`
		Scope        string `json:"scope"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	input := editorCatConcordanceSearchInput{
		sourceLocale: trimEditorCat(body.SourceLocale),
		targetLocale: trimEditorCat(body.TargetLocale),
		query:        strings.TrimSpace(body.Query),
		scope:        trimEditorCat(body.Scope),
	}
	if input.scope == "" {
		input.scope = "both"
	}
	_, validScope := editorCatTmSearchScopeSQL[input.scope]
	if input.sourceLocale == "" || len(input.sourceLocale) > 32 || input.targetLocale == "" || len(input.targetLocale) > 32 ||
		input.query == "" || !utf8.ValidString(input.query) ||
		utf8.RuneCountInString(input.query) > editorCatConcordanceSearchMaxLen || !validScope {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	input.pattern = "%" + escapeEditorCatIlike(input.query) + "%"
	input.nfcPattern = "%" + escapeEditorCatIlike(strings.ReplaceAll(norm.NFC.String(input.query), "\x1f", "")) + "%"

	ctx := r.Context()
	memoryEntries, err := api.searchConcordanceMemoryText(ctx, actor, project, input)
	if err != nil {
		return nil, 0, err
	}
	glossaryTerms, err := api.searchConcordanceGlossaryText(ctx, actor, project, input)
	if err != nil {
		return nil, 0, err
	}
	translatedStrings, err := api.searchConcordanceStringText(ctx, actor, project, input)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"translationMemoryEntries": memoryEntries,
		"glossaryTerms":            glossaryTerms,
		"translatedStrings":        translatedStrings,
	}, 200, nil
}

func (api *editorCatAPI) searchConcordanceMemoryText(ctx context.Context, actor editorCatActor, project editorCatProject, input editorCatConcordanceSearchInput) ([]editorCatTmSearchEntry, error) {
	args := []any{actor.OrganizationID, project.ID, input.sourceLocale, input.targetLocale, input.pattern}
	fullText := ""
	if editorCatTmSearchUsesFullText(input.query) {
		if tsQuery := memoryentries.TsQuery(input.query); tsQuery != "" {
			args = append(args, tsQuery)
			fullText = `and e.search_vector @@ to_tsquery('simple', $6)`
		}
	}
	args = append(args, editorCatTmSearchLimit)
	rows, err := api.Pool.Query(ctx, `
        select e.id::text, e.memory_id::text, m.name, e.source_text, e.target_text,
               e.source_locale, e.target_locale, e.provenance, e.updated_at,
               nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), m.provenance_visibility,
               e.review_status <> 'approved'
        from project_memories pm
        join memories m on m.id = pm.memory_id
        join memory_entries e on e.memory_id = m.id
        left join users u on u.id = e.modified_by_user_id
        where pm.project_id=$2 and m.organization_id=$1 and m.source='native'
          and e.source_locale=$3 and e.target_locale=$4
          and `+editorCatMatchableReviewStatusSQL+`
          and `+editorCatTmSearchScopeSQL[input.scope]+`
          `+fullText+`
        order by e.updated_at desc, e.id desc
        limit $`+itoa(len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := make([]editorCatTmSearchEntry, 0)
	for rows.Next() {
		var entry editorCatTmSearchEntry
		var updatedAt time.Time
		var provenanceVisibility string
		if err := rows.Scan(&entry.ID, &entry.MemoryID, &entry.MemoryName, &entry.SourceText, &entry.TargetText,
			&entry.SourceLocale, &entry.TargetLocale, &entry.Provenance, &updatedAt, &entry.ModifiedByName, &provenanceVisibility, &entry.NeedsReview); err != nil {
			return nil, err
		}
		entry.UpdatedAt = formatEditorCatSearchTime(updatedAt)
		if !seesMemoryProvenance(provenanceVisibility, actor.CanWriteMemories(), actor.IsVendor()) {
			entry.ModifiedByName = nil
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

func (api *editorCatAPI) searchConcordanceGlossaryText(ctx context.Context, actor editorCatActor, project editorCatProject, input editorCatConcordanceSearchInput) ([]editorCatGlossarySearchTerm, error) {
	rows, err := api.Pool.Query(ctx, `
        select st.concept_id::text, g.id::text, g.name, g.icon, st.term, coalesce(tt.term, ''), coalesce(tt.forbidden, false)
        from project_glossaries pg
        join glossaries g on g.id = pg.glossary_id
        join glossary_terms st on st.glossary_id = g.id and st.locale=$3 and st.archived_at is null
            and st.review_status='approved' and ($7::boolean or `+glossaryTermReadPredicate("g", "st", 1, 8, 9)+`)
        left join glossary_terms tt on tt.glossary_id = g.id and tt.concept_id = st.concept_id
            and tt.locale=$4 and tt.archived_at is null and tt.review_status='approved'
        where pg.project_id=$2 and g.organization_id=$1 and g.status='active' and g.source='native'
          and st.term <> ''
          and `+editorCatGlossarySearchScopeSQL[input.scope]+`
        order by pg.priority, st.term
        limit $6`,
		actor.OrganizationID, project.ID, input.sourceLocale, input.targetLocale, input.pattern, editorCatGlossarySearchLimit,
		grantReadsSource(actor, project, input.sourceLocale), actor.UserID, false)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	terms := make([]editorCatGlossarySearchTerm, 0)
	for rows.Next() {
		var term editorCatGlossarySearchTerm
		var icon []byte
		if err := rows.Scan(&term.ConceptID, &term.GlossaryID, &term.GlossaryName, &icon, &term.SourceTerm, &term.TargetTerm, &term.Forbidden); err != nil {
			return nil, err
		}
		term.GlossaryIcon = storedProjectIcon(icon)
		terms = append(terms, term)
	}
	return terms, rows.Err()
}

func (api *editorCatAPI) searchConcordanceStringText(ctx context.Context, actor editorCatActor, project editorCatProject, input editorCatConcordanceSearchInput) ([]editorCatTranslatedStringMatch, error) {
	// A string on several branches, or under several keys, with the same translation is one
	// result: the most recently changed one.
	rows, err := api.Pool.Query(ctx, `
        select id, key, source_text, text, status, updated_at
        from (
            select distinct on (k.source_text, t.text)
                   k.id::text as id, k.key, k.source_text, t.text, t.status::text as status, t.updated_at
            from project_translation_keys k
            join project_translations t on t.translation_key_id = k.id
                and t.organization_id = k.organization_id and t.project_id = k.project_id
            where k.organization_id=$1 and k.project_id=$2 and t.target_locale=$3
              and k.is_hidden = false and trim(t.text) <> ''
              and `+editorCatStringSearchScopeSQL[input.scope]+`
            order by k.source_text, t.text, t.updated_at desc, k.id
        ) matches
        order by updated_at desc, id
        limit $5`,
		actor.OrganizationID, project.ID, input.targetLocale, input.nfcPattern, editorCatStringSearchLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	matches := make([]editorCatTranslatedStringMatch, 0)
	for rows.Next() {
		var match editorCatTranslatedStringMatch
		var updatedAt time.Time
		if err := rows.Scan(&match.TranslationKeyID, &match.Key, &match.SourceText, &match.TargetText, &match.Status, &updatedAt); err != nil {
			return nil, err
		}
		match.UpdatedAt = formatEditorCatSearchTime(updatedAt)
		matches = append(matches, match)
	}
	return matches, rows.Err()
}

func formatEditorCatSearchTime(value time.Time) string {
	return value.UTC().Format(time.RFC3339Nano)
}
