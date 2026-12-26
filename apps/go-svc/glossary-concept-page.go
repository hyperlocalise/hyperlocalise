package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"github.com/jackc/pgx/v5"
)

// Concept page cursors are opaque JSON bound to the current sort and filters.
// Clients must treat nextCursor as opaque and not forge values.

type glossaryConceptPageRow struct {
	ID           string `json:"id"`
	GlossaryID   string `json:"glossaryId"`
	PrimaryTerm  string `json:"primaryTerm"`
	Subject      string `json:"subject"`
	Definition   string `json:"definition"`
	ReviewStatus string `json:"reviewStatus"`
	TermCount    int    `json:"termCount"`
	LocaleCount  int    `json:"localeCount"`
	// Terms are the concept's live terms that have a locale and text, oldest first.
	Terms      []glossaryConceptPageTerm `json:"terms"`
	ArchivedAt *string                   `json:"archivedAt"`
	CreatedAt  string                    `json:"createdAt"`
	UpdatedAt  string                    `json:"updatedAt"`
}

type glossaryConceptPageTerm struct {
	ID           string `json:"id"`
	Locale       string `json:"locale"`
	Term         string `json:"term"`
	Status       string `json:"status"`
	Forbidden    bool   `json:"forbidden"`
	ReviewStatus string `json:"reviewStatus"`
}

func (api *glossaryAPI) pageGlossaryConcepts(r *http.Request, g glossaryRecord) (any, int, error) {
	// Every glossary row keeps its concepts in glossary_concepts, a synced external_tms
	// glossary included, so the index serves both. The web shows this page for synced ones too.
	if g.Source != "native" && g.Source != "external_tms" {
		return nil, 0, glossaryFailure(400, "external_glossary_page_unsupported", "Provider-backed glossaries do not expose the native management index")
	}
	limit, _, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	filters, err := parseGlossaryConceptPageFilters(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	filterWhere, args := glossaryConceptPageWhere(g, filters)
	countArgs := append([]any{}, args...)
	where := filterWhere
	if cursor := trimGlossaryInput(r.URL.Query().Get("cursor")); cursor != "" {
		payload, decodeErr := decodeGlossaryConceptPageCursor(cursor, filters)
		if decodeErr != nil {
			return nil, 0, decodeErr
		}
		args = append(args, payload.SortValue, payload.ID)
		pos := len(args)
		cmp := "<"
		if filters.SortDir == "asc" {
			cmp = ">"
		}
		column := glossaryConceptSortColumn(filters.Sort)
		cast := glossaryConceptCursorCast(filters.Sort)
		where += ` and (` + column + ` ` + cmp + ` $` + itoa(pos-1) + cast + ` or (` + column + ` = $` + itoa(pos-1) + cast + ` and c.id ` + cmp + ` $` + itoa(pos) + `::uuid))`
	}
	args = append(args, limit+1)
	limitPos := len(args)
	order := glossaryConceptSortColumn(filters.Sort) + ` ` + filters.SortDir + `, c.id ` + filters.SortDir
	rows, err := api.pool.Query(r.Context(), `select c.id, c.glossary_id, c.primary_term, c.subject, c.definition, coalesce(c.review_status,'proposed'), c.archived_at, c.created_at, c.updated_at, `+glossaryConceptSortSelect(filters.Sort)+` from glossary_concepts c where `+where+` order by `+order+` limit $`+itoa(limitPos), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	concepts := []glossaryConceptPageRow{}
	ids := []string{}
	sortValues := []string{}
	for rows.Next() {
		var row glossaryConceptPageRow
		var archived *time.Time
		var created, updated time.Time
		var sortValue string
		if err := rows.Scan(&row.ID, &row.GlossaryID, &row.PrimaryTerm, &row.Subject, &row.Definition, &row.ReviewStatus, &archived, &created, &updated, &sortValue); err != nil {
			return nil, 0, err
		}
		row.ArchivedAt = formatGlossaryTimePtr(archived)
		row.CreatedAt = formatGlossaryTime(created)
		row.UpdatedAt = formatGlossaryTime(updated)
		row.Terms = []glossaryConceptPageTerm{}
		concepts = append(concepts, row)
		ids = append(ids, row.ID)
		sortValues = append(sortValues, sortValue)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasMore := len(concepts) > limit
	if hasMore {
		concepts = concepts[:limit]
		ids = ids[:limit]
		sortValues = sortValues[:limit]
	}
	if len(ids) > 0 {
		countRows, countErr := api.pool.Query(r.Context(), `select concept_id, count(*), count(distinct locale) from glossary_terms where concept_id = any($1) and archived_at is null and ($2::text[] is null or locale=any($2)) group by concept_id`, ids, g.readLocales)
		if countErr != nil {
			return nil, 0, countErr
		}
		counts := map[string][2]int{}
		for countRows.Next() {
			var conceptID string
			var termCount, localeCount int
			if err := countRows.Scan(&conceptID, &termCount, &localeCount); err != nil {
				countRows.Close()
				return nil, 0, err
			}
			counts[conceptID] = [2]int{termCount, localeCount}
		}
		countRows.Close()
		for i := range concepts {
			if c, ok := counts[concepts[i].ID]; ok {
				concepts[i].TermCount = c[0]
				concepts[i].LocaleCount = c[1]
			}
		}
		termsByConcept, termsErr := api.glossaryConceptPageTerms(r.Context(), g, ids)
		if termsErr != nil {
			return nil, 0, termsErr
		}
		for i := range concepts {
			if terms, ok := termsByConcept[concepts[i].ID]; ok {
				concepts[i].Terms = terms
			}
		}
	}
	usageStatusCounts, err := api.countGlossaryConceptsByUsageStatus(r.Context(), g)
	if err != nil {
		return nil, 0, err
	}
	var total int
	if err := api.pool.QueryRow(r.Context(), `select count(*) from glossary_concepts c where `+filterWhere, countArgs...).Scan(&total); err != nil {
		return nil, 0, err
	}
	var nextCursor any
	if hasMore && len(concepts) > 0 {
		nextCursor = encodeGlossaryConceptPageCursor(filters, sortValues[len(sortValues)-1], concepts[len(concepts)-1].ID)
	}
	return map[string]any{
		"concepts":   concepts,
		"nextCursor": nextCursor,
		"total":      total,
		// Concepts with at least one live term in each usage status, ignoring the page's filters.
		"usageStatusCounts": usageStatusCounts,
		"pagination":        map[string]any{"limit": limit, "returned": len(concepts), "hasMore": hasMore},
	}, 200, nil
}

func (api *glossaryAPI) glossaryConceptPageTerms(ctx context.Context, g glossaryRecord, conceptIDs []string) (map[string][]glossaryConceptPageTerm, error) {
	rows, err := api.pool.Query(ctx, `select id, concept_id, locale, term, status, forbidden, coalesce(review_status,'') from glossary_terms where concept_id = any($1) and archived_at is null and locale is not null and term is not null and ($2::text[] is null or locale=any($2)) order by created_at, id`, conceptIDs, g.readLocales)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byConcept := map[string][]glossaryConceptPageTerm{}
	for rows.Next() {
		var term glossaryConceptPageTerm
		var conceptID string
		if err := rows.Scan(&term.ID, &conceptID, &term.Locale, &term.Term, &term.Status, &term.Forbidden, &term.ReviewStatus); err != nil {
			return nil, err
		}
		byConcept[conceptID] = append(byConcept[conceptID], term)
	}
	return byConcept, rows.Err()
}

func (api *glossaryAPI) countGlossaryConceptsByUsageStatus(ctx context.Context, g glossaryRecord) (map[string]int, error) {
	selects := make([]string, 0, len(glossaryTermUsageStatuses))
	args := []any{g.ID, g.readLocales}
	for _, status := range glossaryTermUsageStatuses {
		clause, value := glossaryTermUsageStatusClause(status)
		if value != nil {
			args = append(args, value)
			clause = strings.ReplaceAll(clause, "?", "$"+itoa(len(args)))
		}
		selects = append(selects, `count(distinct t.concept_id) filter (where `+clause+`)`)
	}
	values := make([]int, len(glossaryTermUsageStatuses))
	dest := make([]any, len(values))
	for i := range values {
		dest[i] = &values[i]
	}
	err := api.pool.QueryRow(ctx, `select `+strings.Join(selects, ", ")+` from glossary_terms t join glossary_concepts c on c.id=t.concept_id where c.glossary_id=$1 and c.archived_at is null and t.archived_at is null and ($2::text[] is null or t.locale=any($2))`, args...).Scan(dest...)
	if err != nil {
		return nil, err
	}
	counts := make(map[string]int, len(values))
	for i, status := range glossaryTermUsageStatuses {
		counts[status] = values[i]
	}
	return counts, nil
}

func encodeGlossaryPageCursor(updatedAt, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(updatedAt + "|" + id))
}

func decodeGlossaryPageCursor(cursor string) (string, string, error) {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		raw, err = base64.URLEncoding.DecodeString(cursor)
	}
	if err != nil {
		return "", "", err
	}
	parts := strings.SplitN(string(raw), "|", 2)
	if len(parts) != 2 || parts[0] == "" || !validGlossaryID(parts[1]) {
		return "", "", pgx.ErrNoRows
	}
	return parts[0], parts[1], nil
}

func (api *glossaryAPI) listGlossaryConceptAuthors(ctx context.Context, g glossaryRecord) (any, int, error) {
	if g.Source != "native" {
		return nil, 0, glossaryFailure(400, "external_glossary_page_unsupported", "Provider-backed glossaries do not expose the native management index")
	}
	rows, err := api.pool.Query(ctx, `select distinct u.id, coalesce(nullif(trim(concat(coalesce(u.first_name,''),' ',coalesce(u.last_name,''))),''), u.email, u.id::text) as display_name from users u where u.id in (select created_by_user_id from glossary_concepts where glossary_id=$1 and created_by_user_id is not null union select created_by_user_id from glossary_terms where glossary_id=$1 and created_by_user_id is not null) order by display_name`, g.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	authors := []map[string]string{}
	for rows.Next() {
		var userID, displayName string
		if err := rows.Scan(&userID, &displayName); err != nil {
			return nil, 0, err
		}
		authors = append(authors, map[string]string{"userId": userID, "displayName": displayName})
	}
	return map[string]any{"authors": authors}, 200, rows.Err()
}

func jsonArrayOrEmpty(raw []byte) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage(`[]`)
	}
	return json.RawMessage(raw)
}

var glossaryTermSorts = []string{"created_at", "updated_at", "term", "locale"}

type glossaryTermPageFilters struct {
	Search           string
	Locale           string
	TermReviewStatus string
	LinguisticStatus string
	Provenance       string
	CaseSensitive    *bool
	Forbidden        *bool
	PartOfSpeech     string
	TermType         string
	CreatedByUserID  string
	ReviewedByUserID string
	ImportBatchID    string
	ModifiedFrom     string
	ModifiedTo       string
	IncludeArchived  bool
	Sort             string
	SortDir          string
}

type glossaryTermPageCursor struct {
	Sort       string `json:"s"`
	Dir        string `json:"d"`
	SortValue  string `json:"v"`
	ID         string `json:"i"`
	FilterHash string `json:"f"`
}

func parseGlossaryTermPageFilters(query url.Values) (glossaryTermPageFilters, error) {
	filters := glossaryTermPageFilters{
		Search:           trimGlossaryInput(query.Get("search")),
		Locale:           strings.ReplaceAll(trimGlossaryInput(query.Get("locale")), "_", "-"),
		TermReviewStatus: trimGlossaryInput(query.Get("termReviewStatus")),
		LinguisticStatus: trimGlossaryInput(query.Get("linguisticStatus")),
		Provenance:       trimGlossaryInput(query.Get("provenance")),
		PartOfSpeech:     trimGlossaryInput(query.Get("partOfSpeech")),
		TermType:         trimGlossaryInput(query.Get("termType")),
		CreatedByUserID:  trimGlossaryInput(query.Get("createdByUserId")),
		ReviewedByUserID: trimGlossaryInput(query.Get("reviewedByUserId")),
		ImportBatchID:    trimGlossaryInput(query.Get("importBatchId")),
		ModifiedFrom:     trimGlossaryInput(query.Get("modifiedFrom")),
		ModifiedTo:       trimGlossaryInput(query.Get("modifiedTo")),
		Sort:             trimGlossaryInput(query.Get("sort")),
		SortDir:          trimGlossaryInput(query.Get("sortDir")),
	}
	if utf16Length(filters.Search) > 200 || utf16Length(filters.Locale) > 50 {
		return filters, invalidGlossary()
	}
	for _, id := range []string{filters.CreatedByUserID, filters.ReviewedByUserID, filters.ImportBatchID} {
		if id != "" && !validGlossaryID(id) {
			return filters, invalidGlossary()
		}
	}
	var err error
	if filters.CaseSensitive, err = parseGlossaryQueryBoolPtr(query.Get("caseSensitive")); err != nil {
		return filters, err
	}
	if filters.Forbidden, err = parseGlossaryQueryBoolPtr(query.Get("forbidden")); err != nil {
		return filters, err
	}
	if filters.IncludeArchived, _, err = parseGlossaryQueryBool(query.Get("includeArchived")); err != nil {
		return filters, err
	}
	if err := glossaryQueryOneOf(filters.TermReviewStatus, glossaryConceptReviewStatuses); err != nil {
		return filters, err
	}
	if err := glossaryQueryOneOf(filters.LinguisticStatus, glossaryConceptLinguisticStatuses); err != nil {
		return filters, err
	}
	if err := glossaryQueryOneOf(filters.Provenance, glossaryConceptProvenances); err != nil {
		return filters, err
	}
	if err := glossaryQueryOneOf(filters.PartOfSpeech, glossaryConceptPartsOfSpeech); err != nil {
		return filters, err
	}
	if err := glossaryQueryOneOf(filters.TermType, glossaryConceptTermTypes); err != nil {
		return filters, err
	}
	if filters.Sort == "" {
		filters.Sort = "updated_at"
	}
	if err := glossaryQueryOneOf(filters.Sort, glossaryTermSorts); err != nil {
		return filters, err
	}
	if filters.SortDir == "" {
		filters.SortDir = "desc"
	}
	if filters.SortDir != "asc" && filters.SortDir != "desc" {
		return filters, invalidGlossary()
	}
	modifiedFrom, ok := memoryentries.ParseTime(filters.ModifiedFrom)
	if !ok {
		return filters, invalidGlossary()
	}
	modifiedTo, ok := memoryentries.ParseTime(filters.ModifiedTo)
	if !ok {
		return filters, invalidGlossary()
	}
	if !modifiedFrom.IsZero() && !modifiedTo.IsZero() && modifiedFrom.After(modifiedTo) {
		return filters, invalidGlossary()
	}
	return filters, nil
}

func glossaryTermSortColumn(sort string) string {
	switch sort {
	case "created_at":
		return "t.created_at"
	case "term":
		return "coalesce(t.term,'')"
	case "locale":
		return "coalesce(t.locale,'')"
	default:
		return "t.updated_at"
	}
}

func glossaryTermSortSelect(sort string) string {
	if sort == "term" || sort == "locale" {
		return glossaryTermSortColumn(sort)
	}
	return `to_char(` + glossaryTermSortColumn(sort) + ` at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
}

func glossaryTermCursorCast(sort string) string {
	if sort == "term" || sort == "locale" {
		return ""
	}
	return "::timestamptz"
}

func hashGlossaryTermPageFilters(filters glossaryTermPageFilters) string {
	payload, _ := json.Marshal(struct {
		Search           string `json:"s,omitempty"`
		Locale           string `json:"l,omitempty"`
		TermReviewStatus string `json:"tr,omitempty"`
		LinguisticStatus string `json:"ls,omitempty"`
		Provenance       string `json:"pr,omitempty"`
		CaseSensitive    string `json:"cs,omitempty"`
		Forbidden        string `json:"fb,omitempty"`
		PartOfSpeech     string `json:"pos,omitempty"`
		TermType         string `json:"tt,omitempty"`
		CreatedByUserID  string `json:"cb,omitempty"`
		ReviewedByUserID string `json:"rb,omitempty"`
		ImportBatchID    string `json:"ib,omitempty"`
		ModifiedFrom     string `json:"mf,omitempty"`
		ModifiedTo       string `json:"mt,omitempty"`
		IncludeArchived  bool   `json:"ia,omitempty"`
		Sort             string `json:"so"`
		SortDir          string `json:"sd"`
	}{
		Search:           filters.Search,
		Locale:           filters.Locale,
		TermReviewStatus: filters.TermReviewStatus,
		LinguisticStatus: filters.LinguisticStatus,
		Provenance:       filters.Provenance,
		CaseSensitive:    optionalBoolString(filters.CaseSensitive),
		Forbidden:        optionalBoolString(filters.Forbidden),
		PartOfSpeech:     filters.PartOfSpeech,
		TermType:         filters.TermType,
		CreatedByUserID:  filters.CreatedByUserID,
		ReviewedByUserID: filters.ReviewedByUserID,
		ImportBatchID:    filters.ImportBatchID,
		ModifiedFrom:     filters.ModifiedFrom,
		ModifiedTo:       filters.ModifiedTo,
		IncludeArchived:  filters.IncludeArchived,
		Sort:             filters.Sort,
		SortDir:          filters.SortDir,
	})
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:])[:16]
}

func encodeGlossaryTermPageCursor(filters glossaryTermPageFilters, sortValue, id string) string {
	raw, _ := json.Marshal(glossaryTermPageCursor{
		Sort:       filters.Sort,
		Dir:        filters.SortDir,
		SortValue:  sortValue,
		ID:         id,
		FilterHash: hashGlossaryTermPageFilters(filters),
	})
	return base64.RawURLEncoding.EncodeToString(raw)
}

func decodeGlossaryTermPageCursor(cursor string, filters glossaryTermPageFilters) (glossaryTermPageCursor, error) {
	if filters.Sort == "updated_at" && filters.SortDir == "desc" {
		if updatedAt, id, err := decodeGlossaryPageCursor(cursor); err == nil {
			if _, parseErr := time.Parse(time.RFC3339Nano, updatedAt); parseErr == nil {
				return glossaryTermPageCursor{
					Sort:       filters.Sort,
					Dir:        filters.SortDir,
					SortValue:  updatedAt,
					ID:         id,
					FilterHash: hashGlossaryTermPageFilters(filters),
				}, nil
			}
		}
	}
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		raw, err = base64.URLEncoding.DecodeString(cursor)
	}
	if err != nil {
		return glossaryTermPageCursor{}, glossaryFailure(400, "invalid_glossary_term_cursor", "Glossary term cursor is invalid")
	}
	var payload glossaryTermPageCursor
	if json.Unmarshal(raw, &payload) != nil || !validGlossaryID(payload.ID) {
		return glossaryTermPageCursor{}, glossaryFailure(400, "invalid_glossary_term_cursor", "Glossary term cursor is invalid")
	}
	if payload.Sort != filters.Sort || payload.Dir != filters.SortDir || payload.FilterHash != hashGlossaryTermPageFilters(filters) {
		return glossaryTermPageCursor{}, glossaryFailure(400, "invalid_glossary_term_cursor", "Glossary term cursor is invalid")
	}
	if filters.Sort == "updated_at" || filters.Sort == "created_at" {
		if _, parseErr := time.Parse(time.RFC3339Nano, payload.SortValue); parseErr != nil {
			if _, parseErr = time.Parse("2006-01-02T15:04:05.000000Z", payload.SortValue); parseErr != nil {
				return glossaryTermPageCursor{}, glossaryFailure(400, "invalid_glossary_term_cursor", "Glossary term cursor is invalid")
			}
		}
	}
	return payload, nil
}

func glossaryTermPageWhere(g glossaryRecord, conceptID string, filters glossaryTermPageFilters) (string, []any) {
	where := `t.glossary_id=$1 and t.concept_id=$2`
	args := []any{g.ID, conceptID}
	add := func(clause string, value any) {
		args = append(args, value)
		where += ` and ` + strings.ReplaceAll(clause, "?", "$"+itoa(len(args)))
	}
	if !filters.IncludeArchived {
		where += ` and t.archived_at is null`
	}
	if g.readLocales != nil {
		add(`t.locale=any(?::text[])`, g.readLocales)
	}
	if filters.Locale != "" {
		add(`t.locale=?`, filters.Locale)
	}
	if filters.TermReviewStatus != "" {
		add(`t.review_status=?`, filters.TermReviewStatus)
	}
	if filters.LinguisticStatus != "" {
		add(`t.status=?`, filters.LinguisticStatus)
	}
	if filters.Provenance != "" {
		add(`t.provenance=?`, filters.Provenance)
	}
	if filters.CaseSensitive != nil {
		add(`t.case_sensitive=?`, *filters.CaseSensitive)
	}
	if filters.Forbidden != nil {
		add(`t.forbidden=?`, *filters.Forbidden)
	}
	if filters.PartOfSpeech != "" {
		add(`t.part_of_speech=?`, filters.PartOfSpeech)
	}
	if filters.TermType != "" {
		add(`t.term_type=?`, filters.TermType)
	}
	if filters.CreatedByUserID != "" {
		add(`t.created_by_user_id=?::uuid`, filters.CreatedByUserID)
	}
	if filters.ReviewedByUserID != "" {
		add(`t.reviewed_by_user_id=?::uuid`, filters.ReviewedByUserID)
	}
	if filters.ImportBatchID != "" {
		add(`t.import_batch_id=?::uuid`, filters.ImportBatchID)
	}
	if filters.ModifiedFrom != "" {
		add(`t.updated_at>=?::timestamptz`, filters.ModifiedFrom)
	}
	if filters.ModifiedTo != "" {
		add(`t.updated_at<=?::timestamptz`, filters.ModifiedTo)
	}
	if filters.Search != "" {
		pattern := containsPattern(filters.Search)
		searchClauses := []string{
			`t.term ilike ?`,
			`t.description ilike ?`,
			`t.note ilike ?`,
			`t.metadata::text ilike ?`,
		}
		searchArgs := []any{pattern, pattern, pattern, pattern}
		if tsQuery := memoryentries.TsQuery(filters.Search); tsQuery != "" {
			searchClauses = append(searchClauses, `t.search_vector @@ to_tsquery('simple', ?)`)
			searchArgs = append(searchArgs, tsQuery)
		}
		rewritten := strings.Join(searchClauses, " or ")
		for _, value := range searchArgs {
			args = append(args, value)
			rewritten = strings.Replace(rewritten, "?", "$"+itoa(len(args)), 1)
		}
		where += ` and (` + rewritten + `)`
	}
	return where, args
}

func (api *glossaryAPI) pageConceptTerms(r *http.Request, g glossaryRecord, conceptID string) (any, int, error) {
	if g.Source != "native" && g.Source != "external_tms" {
		return nil, 0, glossaryFailure(400, "external_glossary_page_unsupported", "Provider-backed glossaries do not expose the native management index")
	}
	limit, _, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	filters, err := parseGlossaryTermPageFilters(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	var exists string
	err = api.pool.QueryRow(r.Context(), `select id from glossary_concepts where id=$1 and glossary_id=$2`, conceptID, g.ID).Scan(&exists)
	if isNoRows(err) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	filterWhere, args := glossaryTermPageWhere(g, conceptID, filters)
	countArgs := append([]any(nil), args...)
	where := filterWhere
	cursor := trimGlossaryInput(r.URL.Query().Get("cursor"))
	if cursor != "" {
		decoded, decodeErr := decodeGlossaryTermPageCursor(cursor, filters)
		if decodeErr != nil {
			return nil, 0, decodeErr
		}
		op := "<"
		if filters.SortDir == "asc" {
			op = ">"
		}
		column := glossaryTermSortColumn(filters.Sort)
		cast := glossaryTermCursorCast(filters.Sort)
		args = append(args, decoded.SortValue, decoded.ID)
		pos := len(args)
		where += ` and (` + column + `, t.id) ` + op + ` ($` + itoa(pos-1) + cast + `, $` + itoa(pos) + `::uuid)`
	}
	args = append(args, limit+1)
	order := glossaryTermSortColumn(filters.Sort) + ` ` + filters.SortDir + `, t.id ` + filters.SortDir
	rows, err := api.pool.Query(r.Context(), `select `+glossaryTermColumns+`, `+glossaryTermSortSelect(filters.Sort)+` from glossary_terms t where `+where+` order by `+order+` limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	terms := []glossaryConceptTermRecord{}
	sortValues := []string{}
	for rows.Next() {
		var t glossaryConceptTermRecord
		var created, updated time.Time
		var sortValue string
		if scanErr := rows.Scan(&t.ID, &t.GlossaryID, &t.ConceptID, &t.Locale, &t.Term, &t.Description, &t.Note, &t.PartOfSpeech, &t.Gender, &t.TermType, &t.URL, &t.Lemma, &t.Pronunciation, &t.Status, &t.CaseSensitive, &t.IncludeWordForms, &t.Forbidden, &t.Provenance, &t.ReviewStatus, &t.version, &created, &updated, &sortValue); scanErr != nil {
			return nil, 0, scanErr
		}
		t.IsPrimary = t.Locale == g.SourceLocale
		t.CreatedAt = formatGlossaryTime(created)
		t.UpdatedAt = formatGlossaryTime(updated)
		terms = append(terms, t)
		sortValues = append(sortValues, sortValue)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasMore := len(terms) > limit
	if hasMore {
		terms = terms[:limit]
		sortValues = sortValues[:limit]
	}
	var total int
	err = api.pool.QueryRow(r.Context(), `select count(*) from glossary_terms t where `+filterWhere, countArgs...).Scan(&total)
	if err != nil {
		return nil, 0, err
	}
	var nextCursor any
	if hasMore && len(terms) > 0 {
		last := terms[len(terms)-1]
		nextCursor = encodeGlossaryTermPageCursor(filters, sortValues[len(sortValues)-1], last.ID)
	}
	return map[string]any{
		"terms":      terms,
		"nextCursor": nextCursor,
		"total":      total,
		"pagination": map[string]any{"limit": limit, "returned": len(terms), "hasMore": hasMore},
	}, 200, nil
}
