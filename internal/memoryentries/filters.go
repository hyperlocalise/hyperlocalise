// Package memoryentries selects translation memory entries. The entry list, the bulk actions and the
// export worker share its filters, so "all matching" is the same set of entries everywhere.
package memoryentries

import (
	"errors"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// ErrInvalidFilter is returned for a filter value that is not accepted.
var ErrInvalidFilter = errors.New("invalid memory entry filter")

// Filters are the entry list's filters, as its query parameters name them.
type Filters struct {
	Search          string
	SourceLocale    string
	TargetLocale    string
	ReviewStatus    string
	SameAsSource    string
	Origin          string
	Provider        string
	CreatedByUserID string
	ModifiedFrom    string
	ModifiedTo      string
	ImportBatchID   string
	// NeverSuggested is "true" for entries with no suggestion in the last six months.
	NeverSuggested string
	// Orphan is one of OrphanReasons, for entries whose text no project has any more.
	Orphan  string
	Sort    string
	SortDir string
	// HideProvenance keeps Search away from what the reader may not see: who and which project an
	// entry comes from. It is the server's to set. ParseFilters never does.
	HideProvenance bool
}

// ProvenanceMetadataKeys are the metadata values that name a person, a project or a file.
var ProvenanceMetadataKeys = []string{
	"projectId", "sourcePath", "translationId", "storedFileId", "imageVariantId",
	"externalProject", "externalCreatedBy", "externalUpdatedBy",
}

// visibleSearchSQL checks a search against an entry without ProvenanceMetadataKeys. The stored
// search document has them, so it only narrows down the entries to check. The rest is as in
// memory_entries.management_search_vector (translation-memory.ts).
const visibleSearchSQL = `e.management_search_vector @@ to_tsquery('simple', ?)
	and (to_tsvector('simple', coalesce(e.source_text, '')) || to_tsvector('simple', coalesce(e.target_text, ''))
		|| to_tsvector('simple', coalesce(e.external_key, ''))
		|| jsonb_to_tsvector('simple', coalesce(e.metadata, '{}'::jsonb) - $KEYS::text[], '["string"]')) @@ to_tsquery('simple', ?)`

// ReviewStatusArchived is the status of an entry put away by a clean up. It is never suggested, and
// lists, exports and bulk actions leave it out unless they ask for it.
const ReviewStatusArchived = "archived"

// NotArchivedSQL leaves archived entries (alias e) out.
const NotArchivedSQL = `e.review_status <> '` + ReviewStatusArchived + `'`

var reviewStatuses = []string{"approved", "pending", "rejected", ReviewStatusArchived}

// sorts are the values of an entry that a list can be ordered by.
var sorts = []string{"created_at", "updated_at", "source_text", "target_text", "review_status", "suggested_count"}

// ParseFilters reads and checks the filters. A value it does not accept is ErrInvalidFilter.
func ParseFilters(query url.Values) (Filters, error) {
	filters := Filters{
		Search:          strings.TrimSpace(query.Get("search")),
		SourceLocale:    strings.ReplaceAll(strings.TrimSpace(query.Get("sourceLocale")), "_", "-"),
		TargetLocale:    strings.ReplaceAll(strings.TrimSpace(query.Get("targetLocale")), "_", "-"),
		ReviewStatus:    strings.TrimSpace(query.Get("reviewStatus")),
		SameAsSource:    strings.TrimSpace(query.Get("sameAsSource")),
		Origin:          strings.TrimSpace(query.Get("origin")),
		Provider:        strings.TrimSpace(query.Get("provider")),
		CreatedByUserID: strings.ToLower(strings.TrimSpace(query.Get("createdByUserId"))),
		ModifiedFrom:    strings.TrimSpace(query.Get("modifiedFrom")),
		ModifiedTo:      strings.TrimSpace(query.Get("modifiedTo")),
		ImportBatchID:   strings.ToLower(strings.TrimSpace(query.Get("importBatchId"))),
		NeverSuggested:  strings.TrimSpace(query.Get("neverSuggested")),
		Orphan:          strings.TrimSpace(query.Get("orphan")),
		Sort:            strings.TrimSpace(query.Get("sort")),
		SortDir:         strings.ToLower(strings.TrimSpace(query.Get("sortDir"))),
	}
	if len(filters.Search) > 200 {
		return filters, ErrInvalidFilter
	}
	if filters.ReviewStatus != "" && !slices.Contains(reviewStatuses, filters.ReviewStatus) {
		return filters, ErrInvalidFilter
	}
	if filters.SameAsSource != "" && filters.SameAsSource != "true" {
		return filters, ErrInvalidFilter
	}
	if filters.NeverSuggested != "" && filters.NeverSuggested != "true" {
		return filters, ErrInvalidFilter
	}
	if filters.Orphan != "" && !slices.Contains(OrphanReasons, filters.Orphan) {
		return filters, ErrInvalidFilter
	}
	if filters.CreatedByUserID != "" && !validID(filters.CreatedByUserID) {
		return filters, ErrInvalidFilter
	}
	if filters.ImportBatchID != "" && !validID(filters.ImportBatchID) {
		return filters, ErrInvalidFilter
	}
	if filters.Sort == "" {
		filters.Sort = "created_at"
	}
	if !slices.Contains(sorts, filters.Sort) {
		return filters, ErrInvalidFilter
	}
	if filters.SortDir == "" {
		filters.SortDir = "desc"
	}
	if filters.SortDir != "asc" && filters.SortDir != "desc" {
		return filters, ErrInvalidFilter
	}
	modifiedFrom, ok := ParseTime(filters.ModifiedFrom)
	if !ok {
		return filters, ErrInvalidFilter
	}
	modifiedTo, ok := ParseTime(filters.ModifiedTo)
	if !ok {
		return filters, ErrInvalidFilter
	}
	if !modifiedFrom.IsZero() && !modifiedTo.IsZero() && modifiedFrom.After(modifiedTo) {
		return filters, ErrInvalidFilter
	}
	return filters, nil
}

// ParseTime reads a filter time. An empty value yields the zero time. RFC3339Nano parsing also accepts
// timestamps without fractional seconds.
func ParseTime(value string) (time.Time, bool) {
	if value == "" {
		return time.Time{}, true
	}
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return time.Time{}, false
	}
	return parsed, true
}

// neverSuggestedSQL selects entries that nobody was offered for six months. Suggestions are counted
// since the first row of memory_entry_usage, so until that is six months ago nothing is known to be
// unused and nothing matches. A newer entry has not had its six months yet either.
const neverSuggestedSQL = ` and e.created_at < now() - interval '6 months'
	and (select min(first_suggested_at) from memory_entry_usage) < now() - interval '6 months'
	and not exists (select 1 from memory_entry_usage u where u.memory_entry_id=e.id and u.last_suggested_at >= now() - interval '6 months')`

// Where is the condition for the entries (alias e) of a memory that match the filters, and its
// arguments. readLocales are the only target languages the reader may see, or nil for all.
func Where(memoryID string, readLocales []string, filters Filters) (string, []any) {
	where := `e.memory_id=$1`
	args := []any{memoryID}
	add := func(clause string, value any) {
		args = append(args, value)
		where += ` and ` + strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(len(args)))
	}
	if readLocales != nil {
		add(`e.target_locale=any(?::text[])`, readLocales)
	}
	if filters.SourceLocale != "" {
		add(`e.source_locale=?`, filters.SourceLocale)
	}
	if filters.TargetLocale != "" {
		add(`e.target_locale=?`, filters.TargetLocale)
	}
	if filters.ReviewStatus != "" {
		add(`e.review_status=?`, filters.ReviewStatus)
	} else {
		where += ` and ` + NotArchivedSQL
	}
	if filters.SameAsSource == "true" {
		where += ` and e.source_text=e.target_text`
	}
	if filters.NeverSuggested == "true" {
		where += neverSuggestedSQL
	}
	if filters.Orphan != "" {
		add(`e.id in (select o.id from (`+OrphansSQL+`) o where o.reason=?)`, filters.Orphan)
	}
	if filters.Origin != "" {
		add(`e.provenance=?`, filters.Origin)
	}
	if filters.Provider != "" {
		args = append(args, filters.Provider)
		pos := strconv.Itoa(len(args))
		where += ` and (e.provenance=$` + pos + ` or e.metadata->>'provider'=$` + pos + `)`
	}
	if filters.CreatedByUserID != "" {
		add(`e.created_by_user_id=?::uuid`, filters.CreatedByUserID)
	}
	if filters.ImportBatchID != "" {
		add(`e.import_batch_id=?::uuid`, filters.ImportBatchID)
	}
	if filters.ModifiedFrom != "" {
		add(`e.updated_at>=?::timestamptz`, filters.ModifiedFrom)
	}
	if filters.ModifiedTo != "" {
		add(`e.updated_at<=?::timestamptz`, filters.ModifiedTo)
	}
	if filters.Search != "" {
		searchWhere, searchArgs := SearchWhere(filters.Search, filters.HideProvenance, len(args))
		if searchWhere != "" {
			where += ` and (` + searchWhere + `)`
			args = append(args, searchArgs...)
		}
	}
	return where, args
}

// SearchWhere is the condition for the entries that match a search, for arguments after argOffset.
// With hideProvenance, a word that only names a person or a project finds nothing.
func SearchWhere(search string, hideProvenance bool, argOffset int) (string, []any) {
	clauses := []string{}
	args := []any{}
	add := func(clause string, value any) {
		args = append(args, value)
		clauses = append(clauses, strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(argOffset+len(args))))
	}
	if validID(strings.ToLower(search)) {
		add(`e.id=?::uuid`, strings.ToLower(search))
	}
	add(`e.external_key=?`, search)
	if tsQuery := TsQuery(search); tsQuery != "" {
		if hideProvenance {
			args = append(args, ProvenanceMetadataKeys)
			keys := "$" + strconv.Itoa(argOffset+len(args))
			add(`(`+strings.Replace(visibleSearchSQL, "$KEYS", keys, 1)+`)`, tsQuery)
		} else {
			add(`e.management_search_vector @@ to_tsquery('simple', ?)`, tsQuery)
		}
	}
	return strings.Join(clauses, " or "), args
}

const (
	tsQueryMaxTokens = 50
	tsQueryPrefix    = ":*"
	tsQuerySeparator = " & "
)

func isTsDelimiter(r rune) bool {
	switch r {
	case '&', '|', '!', '(', ')', ':', '*', '<', '>', '\'', '"', '-':
		return true
	}
	if r < utf8.RuneSelf {
		return r == ' ' || ('\t' <= r && r <= '\r')
	}
	return unicode.IsSpace(r)
}

// TsQuery turns search text into a prefix tsquery of its first words, or "" when it has none.
func TsQuery(input string) string {
	if !utf8.ValidString(input) {
		// An identity strings.Map rewrites each invalid byte as U+FFFD, so Postgres
		// never receives an invalid UTF-8 tsquery.
		input = strings.Map(func(r rune) rune { return r }, input)
	}

	var spans [tsQueryMaxTokens][2]int
	count, tokenBytes, start := 0, 0, -1
	for i := 0; i < len(input) && count < len(spans); {
		r, width := rune(input[i]), 1
		if r >= utf8.RuneSelf {
			r, width = utf8.DecodeRuneInString(input[i:])
		}
		if isTsDelimiter(r) {
			if start >= 0 {
				spans[count] = [2]int{start, i}
				tokenBytes += i - start
				count++
				start = -1
			}
		} else if start < 0 {
			start = i
		}
		i += width
	}
	if start >= 0 && count < len(spans) {
		spans[count] = [2]int{start, len(input)}
		tokenBytes += len(input) - start
		count++
	}
	if count == 0 {
		return ""
	}

	var b strings.Builder
	b.Grow(tokenBytes + count*len(tsQueryPrefix) + (count-1)*len(tsQuerySeparator))
	for i, span := range spans[:count] {
		if i > 0 {
			b.WriteString(tsQuerySeparator)
		}
		b.WriteString(input[span[0]:span[1]])
		b.WriteString(tsQueryPrefix)
	}
	return b.String()
}

func validID(id string) bool {
	return len(id) == 36 && uuid.Validate(id) == nil
}
