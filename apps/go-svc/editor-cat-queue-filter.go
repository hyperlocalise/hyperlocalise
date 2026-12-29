package main

import (
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/text/unicode/norm"
)

type editorCatAdvancedFilter struct {
	// Match is editorCatMatchAny to keep the keys that match at least one of the filters, the
	// queue's own quick filter included. Otherwise a key has to match all of them. The search and
	// JobID narrow the queue either way.
	Match string `json:"match"`
	// Statuses are quick filters about a string's status, when more than one is chosen: a key has
	// to match one of them.
	Statuses []string `json:"statuses"`
	// WholeWord makes the queue's search match whole words only. parseEditorCatQueueQuery moves it
	// to the query, because it is no filter of its own.
	WholeWord bool `json:"wholeWord"`
	// Regex makes the queue's search a regular expression. It moves to the query as WholeWord does.
	Regex       bool   `json:"regex"`
	AddedFrom   string `json:"addedFrom"`
	AddedTo     string `json:"addedTo"`
	UpdatedFrom string `json:"updatedFrom"`
	UpdatedTo   string `json:"updatedTo"`
	StringType  string `json:"stringType"`
	// Repetitions is repeated for the strings whose source text is there more than once in the
	// queue's files, and not_repeated for the others.
	Repetitions string `json:"repetitions"`
	// Numbers is only for the strings that are nothing but numbers, and not_only for the others.
	Numbers string `json:"numbers"`
	// InlineTags is with for the strings that have a tag in their source text, such as <b> or hidden
	// formatting, and without for the others. The strings' own tags are the labels below.
	InlineTags string `json:"inlineTags"`
	// The lowest and highest score, in percent, of the translation memory match a job filled the
	// string with. Either can be left out.
	MemoryMatchFrom   int    `json:"memoryMatchFrom"`
	MemoryMatchTo     int    `json:"memoryMatchTo"`
	TranslationStatus string `json:"translationStatus"`
	ApprovalStatus    string `json:"approvalStatus"`
	QaIssues          string `json:"qaIssues"`
	QaIssueType       string `json:"qaIssueType"`
	Comments          string `json:"comments"`
	// Only the keys with a comment that contains this text, in the queue's language.
	CommentText string `json:"commentText"`
	// Visual context: with (a manual or accepted binding), without (no binding) or
	// auto_only (only automatic matches nobody has accepted yet).
	Screenshots string `json:"screenshots"`
	Visibility  string `json:"visibility"`
	// Native key tags, through the same label fields Crowdin labels use.
	IncludeLabelMode string   `json:"includeLabelMode"`
	IncludeLabelIDs  []string `json:"includeLabelIds"`
	ExcludeLabelMode string   `json:"excludeLabelMode"`
	ExcludeLabelIDs  []string `json:"excludeLabelIds"`
	// Only keys with no tags (labels) at all.
	WithoutLabels bool `json:"withoutLabels"`
	// The quick filters that would otherwise take the place of a status, so any of them can be
	// on together with it: open queries, the author, how the text came about and machine
	// translation. Each is editorCatAnyQualifier or one qualifier of its quick filter.
	Queries           string `json:"queries"`
	TranslatedBy      string `json:"translatedBy"`
	Origin            string `json:"origin"`
	MachineTranslated string `json:"machineTranslated"`
	// Only the keys of this key job.
	JobID string `json:"jobId"`
	// The IANA time zone whose days the date ranges count, from the queue's timeZone
	// parameter. Not part of the JSON filter: a shared link is read in the reader's zone.
	TimeZone string `json:"-"`
}

// editorCatMatchAny is the Match of a filter that asks for at least one of its fields.
const editorCatMatchAny = "any"

func (filter *editorCatAdvancedFilter) asksForMemoryMatch() bool {
	return filter != nil && (filter.MemoryMatchFrom != 0 || filter.MemoryMatchTo != 0)
}

// editorCatStatusFilters are the quick filters Statuses can hold, and whether each reads the
// queue's language.
var editorCatStatusFilters = map[string]bool{
	"untranslated":       true,
	"needs_review":       true,
	"reviewed":           true,
	"source_changed":     true,
	"source_review":      false,
	"changed_since_sync": false,
}

func (filter *editorCatAdvancedFilter) matchesAny() bool {
	return filter != nil && filter.Match == editorCatMatchAny
}

func compactEditorCatStatuses(statuses []string) []string {
	var out []string
	for _, status := range statuses {
		if _, ok := editorCatStatusFilters[status]; ok && !slices.Contains(out, status) {
			out = append(out, status)
		}
	}
	return out
}

// editorCatAnyQualifier asks for any value of a quick filter that an advanced field holds.
const editorCatAnyQualifier = "any"

type editorCatQuickFilter struct {
	name      string
	qualifier string
}

// quickFilters are the quick filters the advanced fields hold.
func (filter *editorCatAdvancedFilter) quickFilters() []editorCatQuickFilter {
	if filter == nil {
		return nil
	}
	var quick []editorCatQuickFilter
	for _, field := range []editorCatQuickFilter{
		{"has_issues", filter.Queries},
		{"translated_by", filter.TranslatedBy},
		{"origin", filter.Origin},
		{"machine_translated", filter.MachineTranslated},
	} {
		if field.qualifier == "" {
			continue
		}
		if field.qualifier == editorCatAnyQualifier {
			field.qualifier = ""
		}
		quick = append(quick, field)
	}
	return quick
}

// compactEditorCatQuickField keeps "any" and the qualifiers its quick filter knows.
func compactEditorCatQuickField(quickFilter, value string) string {
	if trimEditorCat(value) == editorCatAnyQualifier {
		return editorCatAnyQualifier
	}
	return parseEditorCatQuickFilterQualifier(quickFilter, value)
}

// parseEditorCatQuickFilterQualifier returns the qualifier a quick filter reads, or "" when it
// does not know the value. Origins and authors are qualifiers of one filter only, so the shared
// allowlist, which also holds QA issue types, does not have them.
func parseEditorCatQuickFilterQualifier(quickFilter, value string) string {
	switch quickFilter {
	case "origin":
		if origin := trimEditorCat(value); translationorigin.Valid(origin) {
			return origin
		}
		return ""
	case "translated_by":
		return parseEditorCatTranslatedByQualifier(value)
	default:
		return parseEditorCatQueueFilterQualifier(value)
	}
}

var editorCatTagPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

const editorCatMaxLabelFilter = 50

func compactEditorCatTags(tags []string) []string {
	out := make([]string, 0, len(tags))
	for _, tag := range tags {
		if editorCatTagPattern.MatchString(tag) && !slices.Contains(out, tag) && len(out) < editorCatMaxLabelFilter {
			out = append(out, tag)
		}
	}
	return out
}

var editorCatAllowedQualifiers = map[string]struct{}{
	"not_localized":           {},
	"whitespace_only":         {},
	"same_as_source":          {},
	"escaped_char_mismatch":   {},
	"length":                  {},
	"placeholder_mismatch":    {},
	"glossary_violation":      {},
	"format":                  {},
	"spelling":                {},
	"numbers_mismatch":        {},
	"punctuation_mismatch":    {},
	"character_case_mismatch": {},
	"whitespace_mismatch":     {},
	"custom_check":            {},
	"translation_job":         {},
	"agent":                   {},
	"import":                  {},
	"general_question":        {},
	"translation_mistake":     {},
	"context_request":         {},
	"source_mistake":          {},
	"qa_failure":              {},
}

func parseEditorCatQueueFilterQualifier(value string) string {
	trimmed := trimEditorCat(value)
	if trimmed == "" {
		return ""
	}
	if _, ok := editorCatAllowedQualifiers[trimmed]; !ok {
		return ""
	}
	return trimmed
}

func parseEditorCatAdvancedFilter(raw string) (*editorCatAdvancedFilter, error) {
	trimmed := trimEditorCat(raw)
	if trimmed == "" {
		return nil, nil
	}
	if len(trimmed) > 4096 {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	var filter editorCatAdvancedFilter
	if err := json.Unmarshal([]byte(trimmed), &filter); err != nil {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	compacted := compactEditorCatAdvancedFilter(filter)
	if compacted == nil {
		return nil, nil
	}
	return compacted, nil
}

func compactEditorCatAdvancedFilter(filter editorCatAdvancedFilter) *editorCatAdvancedFilter {
	out := editorCatAdvancedFilter{}
	has := false
	if statuses := compactEditorCatStatuses(filter.Statuses); len(statuses) > 0 {
		out.Statuses = statuses
		has = true
	}
	if filter.WholeWord {
		out.WholeWord = true
		has = true
	}
	if filter.Regex {
		out.Regex = true
		has = true
	}
	if validEditorCatISODate(filter.AddedFrom) {
		out.AddedFrom = filter.AddedFrom
		has = true
	}
	if validEditorCatISODate(filter.AddedTo) {
		out.AddedTo = filter.AddedTo
		has = true
	}
	if validEditorCatISODate(filter.UpdatedFrom) {
		out.UpdatedFrom = filter.UpdatedFrom
		has = true
	}
	if validEditorCatISODate(filter.UpdatedTo) {
		out.UpdatedTo = filter.UpdatedTo
		has = true
	}
	switch filter.StringType {
	case "plain", "plural", "icu", "asset":
		out.StringType = filter.StringType
		has = true
	}
	switch filter.Repetitions {
	case editorCatRepeated, "not_repeated":
		out.Repetitions = filter.Repetitions
		has = true
	}
	switch filter.Numbers {
	case "only", "not_only":
		out.Numbers = filter.Numbers
		has = true
	}
	switch filter.InlineTags {
	case "with", "without":
		out.InlineTags = filter.InlineTags
		has = true
	}
	if validEditorCatMatchScore(filter.MemoryMatchFrom) {
		out.MemoryMatchFrom = filter.MemoryMatchFrom
		has = true
	}
	if validEditorCatMatchScore(filter.MemoryMatchTo) {
		out.MemoryMatchTo = filter.MemoryMatchTo
		has = true
	}
	switch filter.TranslationStatus {
	case "translated", "untranslated", "partially_translated":
		out.TranslationStatus = filter.TranslationStatus
		has = true
	}
	switch filter.ApprovalStatus {
	case "approved", "not_approved", "partially_approved":
		out.ApprovalStatus = filter.ApprovalStatus
		has = true
	}
	switch filter.QaIssues {
	case "with", "without":
		out.QaIssues = filter.QaIssues
		has = true
	}
	if qualifier := parseEditorCatQueueFilterQualifier(filter.QaIssueType); qualifier != "" {
		out.QaIssueType = qualifier
		has = true
	}
	switch filter.Comments {
	case "with", "without":
		out.Comments = filter.Comments
		has = true
	}
	// A longer text is left out, as every other value the filter does not take.
	if text := norm.NFC.String(trimEditorCat(filter.CommentText)); text != "" && utf8.RuneCountInString(text) <= editorCatMaxSearchLen {
		out.CommentText = text
		has = true
	}
	switch filter.Screenshots {
	case "with", "without", "auto_only":
		out.Screenshots = filter.Screenshots
		has = true
	}
	switch filter.Visibility {
	case "visible", "hidden":
		out.Visibility = filter.Visibility
		has = true
	}
	if tags := compactEditorCatTags(filter.IncludeLabelIDs); len(tags) > 0 {
		out.IncludeLabelIDs, out.IncludeLabelMode = tags, "include_all"
		if filter.IncludeLabelMode == "include_any" {
			out.IncludeLabelMode = "include_any"
		}
		has = true
	}
	if tags := compactEditorCatTags(filter.ExcludeLabelIDs); len(tags) > 0 {
		out.ExcludeLabelIDs, out.ExcludeLabelMode = tags, "exclude_all"
		if filter.ExcludeLabelMode == "exclude_any" {
			out.ExcludeLabelMode = "exclude_any"
		}
		has = true
	}
	if filter.WithoutLabels {
		out.WithoutLabels = true
		has = true
	}
	for _, field := range []struct {
		quickFilter, value string
		out                *string
	}{
		{"has_issues", filter.Queries, &out.Queries},
		{"translated_by", filter.TranslatedBy, &out.TranslatedBy},
		{"origin", filter.Origin, &out.Origin},
		{"machine_translated", filter.MachineTranslated, &out.MachineTranslated},
	} {
		if *field.out = compactEditorCatQuickField(field.quickFilter, field.value); *field.out != "" {
			has = true
		}
	}
	if jobID := trimEditorCat(filter.JobID); jobID != "" && len(jobID) <= 128 {
		out.JobID = jobID
		has = true
	}
	if !has {
		return nil
	}
	if filter.Match == editorCatMatchAny {
		out.Match = editorCatMatchAny
	}
	return &out
}

// validEditorCatMatchScore reports whether a score is one a memory match can have: 101 is an exact
// match in context.
func validEditorCatMatchScore(score int) bool {
	return score >= 1 && score <= memoryinterchange.InContextMatchScore
}

// validEditorCatISODate reports whether value is an ASCII YYYY-MM-DD string naming a real
// proleptic Gregorian date. It must stay equivalent to time.Parse(time.DateOnly, value)
// restricted to that exact shape; it avoids allocations because it runs on every queue query.
func validEditorCatISODate(value string) bool {
	if len(value) != 10 || value[4] != '-' || value[7] != '-' {
		return false
	}
	y0, y1, y2, y3 := value[0]-'0', value[1]-'0', value[2]-'0', value[3]-'0'
	m0, m1 := value[5]-'0', value[6]-'0'
	d0, d1 := value[8]-'0', value[9]-'0'
	if y0 > 9 || y1 > 9 || y2 > 9 || y3 > 9 || m0 > 9 || m1 > 9 || d0 > 9 || d1 > 9 {
		return false
	}
	year := int(y0)*1000 + int(y1)*100 + int(y2)*10 + int(y3)
	month := int(m0)*10 + int(m1)
	day := int(d0)*10 + int(d1)
	if month < 1 || month > 12 || day < 1 {
		return false
	}
	switch month {
	case 1, 3, 5, 7, 8, 10, 12:
		return day <= 31
	case 4, 6, 9, 11:
		return day <= 30
	case 2:
		isLeap := (year%4 == 0 && year%100 != 0) || (year%400 == 0)
		if isLeap {
			return day <= 29
		}
		return day <= 28
	default:
		return false
	}
}

func editorCatQueueNeedsLocale(query editorCatQueueQuery) bool {
	switch query.queueFilter {
	case "untranslated", "reviewed", "needs_review", "has_issues", "qa_issues", "machine_translated", "origin", "translated_by", "with_comments", "source_changed":
		return true
	}
	if query.advancedFilter == nil {
		return false
	}
	advanced := query.advancedFilter
	// The partial statuses look at every target language of the project, not the open one.
	perLocaleTranslation := advanced.TranslationStatus != "" && advanced.TranslationStatus != "partially_translated"
	perLocaleApproval := advanced.ApprovalStatus != "" && advanced.ApprovalStatus != "partially_approved"
	return perLocaleTranslation || perLocaleApproval || advanced.QaIssues != "" || advanced.Comments != "" ||
		len(advanced.quickFilters()) > 0 ||
		slices.ContainsFunc(advanced.Statuses, func(status string) bool { return editorCatStatusFilters[status] })
}

const editorCatDefaultTimeZone = "UTC"

var editorCatTimeZonePattern = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$`)

// parseEditorCatTimeZone returns the IANA zone the date ranges count days in. An empty,
// malformed or unknown zone falls back to UTC, the days counted before the parameter existed.
func parseEditorCatTimeZone(value string) (string, *time.Location) {
	trimmed := trimEditorCat(value)
	if trimmed != "" && editorCatTimeZonePattern.MatchString(trimmed) {
		if location, err := time.LoadLocation(trimmed); err == nil {
			return trimmed, location
		}
	}
	return editorCatDefaultTimeZone, time.UTC
}

// editorCatPartialStatusSQL keeps the keys that are translated (or approved) in some of the
// project's target languages but not all. A plural form the source lacks only counts in the
// languages that use it.
func editorCatPartialStatusSQL(orgN, projectN int, approved bool) string {
	state := editorCatTranslatedSQL
	if approved {
		state = `t.status = 'approved'`
	}
	org, project := strconv.Itoa(orgN), strconv.Itoa(projectN)
	return `(
            select count(*) filter (where exists (
                select 1 from project_translations t
                where t.translation_key_id = k.id and t.organization_id=$` + org + `
                  and t.project_id=$` + project + ` and t.target_locale = l.locale and ` + state + `
            )) between 1 and count(*) - 1
            from projects p, jsonb_array_elements_text(p.target_locales) as l(locale)
            where p.id=$` + project + `
              and (not k.plural_target_only or plural_category_used(k.plural_category, l.locale))
        )`
}

// editorCatTranslatedSQL is whether the translation t counts as one for the Untranslated, Translated
// and Partially translated filters. A rejected text does not, as in file progress and jobs on
// untranslated strings, so a translator finds the strings a reviewer sent back.
const editorCatTranslatedSQL = `trim(t.text) != '' and t.status != 'rejected'`

func editorCatTranslationMatchSQL(orgN, projectN, localeN int) string {
	return `t.translation_key_id = k.id and t.organization_id=$` + strconv.Itoa(orgN) +
		` and t.project_id=$` + strconv.Itoa(projectN) + ` and t.target_locale=$` + strconv.Itoa(localeN)
}

// editorCatTranslationTest is SQL for whether a string has a translation t in the queue's language
// that meets a condition.
type editorCatTranslationTest func(condition string) string

// editorCatTranslationTestSQL looks a string's translation up for each condition, which PostgreSQL
// turns into one join. It can't when a string has to match any of several filters, and would look up
// the translation of every string once for each of them. Those conditions read the translation that
// editorCatMatchAnyJoinSQL adds.
func editorCatTranslationTestSQL(filter *editorCatAdvancedFilter, orgN, projectN, localeN int) editorCatTranslationTest {
	if filter.matchesAny() {
		return func(condition string) string { return `(t.id is not null and ` + condition + `)` }
	}
	return func(condition string) string {
		return `exists (select 1 from project_translations t where ` + editorCatTranslationMatchSQL(orgN, projectN, localeN) + ` and ` + condition + `)`
	}
}

// editorCatMatchAnyJoinSQL adds each string's translation t. It never adds or removes a string.
func editorCatMatchAnyJoinSQL(orgN, projectN, localeN int) string {
	return ` left join project_translations t on ` + editorCatTranslationMatchSQL(orgN, projectN, localeN)
}

func editorCatQaIssuesSQL(orgN, projectN, localeN int, checkTypeN int) string {
	checkTypeSQL := ""
	if checkTypeN > 0 {
		checkTypeSQL = ` and q.check_type=$` + strconv.Itoa(checkTypeN)
	}
	return `exists (
            select 1 from translation_qa_findings q
            where q.translation_key_id = k.id and q.organization_id=$` + strconv.Itoa(orgN) + `
              and q.project_id=$` + strconv.Itoa(projectN) + ` and q.target_locale=$` + strconv.Itoa(localeN) + `
              and q.status='open'` + checkTypeSQL + `
              and q.run_id = (
                  select r.id from translation_qa_runs r
                  where r.organization_id=$` + strconv.Itoa(orgN) + ` and r.project_id=$` + strconv.Itoa(projectN) + `
                    and r.status='succeeded' and not (r.summary ? 'scope')
                  order by r.completed_at desc nulls last, r.created_at desc
                  limit 1
              )
        )`
}

func editorCatCommentsSQL(orgN, projectN, localeN int, without bool) string {
	existsSQL := `exists (
            select 1 from project_translation_comments c
            where c.translation_key_id = k.id and c.organization_id=$` + strconv.Itoa(orgN) + `
              and c.project_id=$` + strconv.Itoa(projectN) + ` and c.target_locale=$` + strconv.Itoa(localeN) + `
        )`
	if without {
		return `not ` + existsSQL
	}
	return existsSQL
}

// editorCatShownCommentSQL keeps the comments c that the Comments panel shows. One that became a
// query is shown there instead.
const editorCatShownCommentSQL = `(c.type = 'comment' or not exists (
            select 1 from issue_sheet_issues i where i.linked_comment_id = c.id
        ))`

// editorCatCommentWordsSQL is a comment as people read it: without the addresses behind mentions and
// pictures, which hold words such as the workspace's name.
const editorCatCommentWordsSQL = `regexp_replace(c.text, '\]\((mention:|/api/orgs/)[^)]*\)', ']', 'g')`

// searchEditorCatComments returns the keys with a comment or reply, open or resolved, that contains
// the text in the queue's language. A project has far fewer comments than strings, so they are read
// through the project's index. Like searchEditorCatKeys, it runs before the queue's own statement.
func searchEditorCatComments(ctx context.Context, tx pgx.Tx, organizationID, projectID, targetLocale, text string) ([]pgtype.UUID, error) {
	rows, err := tx.Query(ctx, `
        select distinct c.translation_key_id from project_translation_comments c
        where c.organization_id=$1 and c.project_id=$2 and c.target_locale=$3
          and c.translation_key_id is not null
          and `+editorCatNFCTextSQL(editorCatCommentWordsSQL)+` ilike $4 escape '\'
          and `+editorCatShownCommentSQL,
		organizationID, projectID, targetLocale, "%"+escapeEditorCatIlike(text)+"%")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
}

// editorCatRepeated is the Repetitions of a filter for the strings that repeat.
const editorCatRepeated = "repeated"

// searchEditorCatRepetitions returns the keys whose source text is there more than once in the
// queue's files, whatever else narrows the queue: the strings a grouped queue shows as one row. All
// the copies are returned, the first one too. It reads the files once and runs before the queue's
// own statement, as searchEditorCatKeys does.
func searchEditorCatRepetitions(ctx context.Context, tx pgx.Tx, files editorCatQueueFiles, targetLocale string) ([]pgtype.UUID, error) {
	where, args := files.ownStringsSQL(targetLocale)
	rows, err := tx.Query(ctx, `
        select unnest(array_agg(k.id))
        from project_translation_keys k`+files.join+`
        where `+where+`
        group by `+editorCatGroupIdentitySQL("k")+`
        having count(*) > 1`, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
}

// searchEditorCatMemoryMatches returns the keys that a job filled from the translation memory with a
// match of a score the filter asks for. A score belongs to the last text that was not typed by a
// person, so it stays when somebody edits the match, and goes when a job or an import replaces it. A
// file job keeps its scores in file_translation_segments, a job on chosen strings in
// translation_job_key_inputs. It runs before the queue's own statement, as searchEditorCatKeys does.
func searchEditorCatMemoryMatches(ctx context.Context, tx pgx.Tx, files editorCatQueueFiles, query editorCatQueueQuery) ([]pgtype.UUID, error) {
	from, to := query.advancedFilter.MemoryMatchFrom, query.advancedFilter.MemoryMatchTo
	if to == 0 {
		to = memoryinterchange.InContextMatchScore
	}
	args := append(slices.Clone(files.args), query.targetLocale, from, to)
	n := len(files.args)
	locale, fromN, toN := `$`+strconv.Itoa(n+1), `$`+strconv.Itoa(n+2), `$`+strconv.Itoa(n+3)
	where := files.where
	if query.nearby != nil {
		args = append(args, query.nearby)
		where += ` and k.id = any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	rows, err := tx.Query(ctx, `
        select k.id
        from project_translation_keys k`+files.join+`
        join project_translations t on t.translation_key_id = k.id and t.target_locale=`+locale+`
            and t.organization_id=$1 and t.project_id=$2
        left join lateral (
            select r.origin, r.source_job_id from project_translation_revisions r
            where r.translation_id = t.id and r.origin <> 'human'
            order by r.created_at desc, r.id desc
            limit 1
        ) made on true
        left join file_translation_segments s on s.job_id = coalesce(made.source_job_id, t.source_job_id)
            and s.locale = t.target_locale and s.key = k.key
        left join translation_job_key_inputs i on i.job_id = coalesce(made.source_job_id, t.source_job_id)
            and i.translation_key_id = k.id and i.target_locale = t.target_locale
        where `+where+`
          and t.origin in ('memory', 'human') and trim(t.text) != ''
          and coalesce(made.origin, t.origin) = 'memory'
          and coalesce(s.tm_score, (i.input->>'memoryMatchScore')::int) between `+fromN+` and `+toN, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
}

// editorCatNumbersOnlySQL is met by a source text with a digit and no letter, such as "1,200.50",
// "25%" or "12:30". Tags around the number don't count, neither written out nor as the tokens that
// stand for them. A text with a brace is left out: "{0}" is a placeholder. The characters are listed,
// because what PostgreSQL takes for a letter depends on the database's locale. The native
// TypeScript filter (native-content-editor-queue-filter.ts) has the same pattern.
const editorCatNumbersOnlySQL = `k.source_text ~ '^(` + editorCatNumberPartPattern + `)*[` + editorCatDigits + `](` +
	editorCatNumberPartPattern + `|[` + editorCatDigits + `])*$'`

const (
	// Western, Arabic, Persian, Devanagari, Bengali, Thai and full-width digits.
	editorCatDigits = `0-9\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0e50-\u0e59\uff10-\uff19`
	// What a number can have around or inside it: spaces, punctuation, currency and maths signs,
	// fractions, superscript digits, arrows and other symbols, then a formatting token or a tag.
	editorCatNumberPartPattern = `[\s!-/:-@[-` + "`" + `|~\u00a0-\u00a9\u00ab-\u00b4\u00b6-\u00b9\u00bb-\u00bf\u00d7\u00f7` +
		`\u060c\u061c\u066a-\u066d\u2000-\u2070\u2074-\u207e\u2080-\u208e\u20a0-\u20cf\u2116\u2150-\u215f\u2190-\u27bf` +
		`\u3000-\u3003\u3008-\u3011\ufe0f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]` +
		`|\u001eHL(MD|HT|OX)PH_[A-Za-z0-9]+_[0-9]+\u001f|</?[A-Za-z][^<>]*>`
)

func editorCatNumbersSQL(numbers string) string {
	switch numbers {
	case "only":
		return ` and ` + editorCatNumbersOnlySQL
	case "not_only":
		return ` and not ` + editorCatNumbersOnlySQL
	default:
		return ""
	}
}

// editorCatInlineTagPattern matches one tag in a text: hidden formatting that the editor shows as a
// tag, or a tag that is written out, such as <b>, </b>, <br/>, <color=#f00> or the <0> of a React
// app. An opening tag and its closing tag are two. The mark between joined paragraphs (HLJNPH) is no
// tag, and neither is <me@example.com> or a placeholder. A quoted value can have < and > in it. Each
// character can be read in one way only, so that a long text stays fast. A single quote is written
// twice, because the pattern stands in an SQL string. The native TypeScript filter
// (native-content-editor-queue-filter.ts) and Iris have the same pattern.
const editorCatInlineTagPattern = `\u001eHL(?:AD|HT|LQ|MD|OX|UE)PH_[A-Za-z0-9_]+_[0-9]+\u001f` +
	`|</?[A-Za-z][A-Za-z0-9:._-]*(?:(?=[\s=])(?:[^<>=]|=(?!\s*["''])|=\s*"[^"]*"|=\s*''[^'']*'')*)?/?>|</?[0-9]+/?>`

func editorCatInlineTagsSQL(inlineTags string) string {
	switch inlineTags {
	case "with":
		return ` and k.source_text ~ '` + editorCatInlineTagPattern + `'`
	case "without":
		return ` and k.source_text !~ '` + editorCatInlineTagPattern + `'`
	default:
		return ""
	}
}

// editorCatScreenshotsSQL keeps the keys in one visual-context coverage state, as
// visualContextCoverageSQL counts them. A manual binding covers a key (accepting an automatic
// match makes it manual), and so does the latest ready revision of a capture that shows it. A
// key with only automatic bindings waits for review. The lookups use the key indexes of the
// bindings and the occurrences.
func editorCatScreenshotsSQL(state string, orgN, projectN int) string {
	scope := func(alias string) string {
		return alias + `.organization_id=$` + strconv.Itoa(orgN) + ` and ` + alias + `.project_id=$` +
			strconv.Itoa(projectN) + ` and ` + alias + `.translation_key_id=k.id`
	}
	binding := func(source string) string {
		sql := `exists (select 1 from project_visual_context_bindings vb where ` + scope("vb")
		if source != "" {
			sql += ` and vb.source='` + source + `'`
		}
		return sql + `)`
	}
	captured := `exists (select 1 from project_visual_context_occurrences vo
        join project_visual_context_asset_revisions vv on vv.id = vo.revision_id and vv.status = 'ready'
        where ` + scope("vo") + ` and not exists (
            select 1 from project_visual_context_asset_revisions newer
            where newer.capture_id = vv.capture_id and newer.status = 'ready' and newer.revision > vv.revision))`
	switch state {
	case "with":
		return ` and (` + binding("manual") + ` or ` + captured + `)`
	case "without":
		return ` and not ` + binding("") + ` and not ` + captured
	case "auto_only":
		return ` and ` + binding("auto") + ` and not ` + binding("manual") + ` and not ` + captured
	default:
		return ""
	}
}

func editorCatHasIssuesSQL(orgN, projectN, localeN, issueTypeN int) string {
	issueTypeSQL := ""
	commentIssueTypeSQL := ""
	if issueTypeN > 0 {
		n := strconv.Itoa(issueTypeN)
		issueTypeSQL = ` and i.issue_type=$` + n
		commentIssueTypeSQL = ` and c.issue_type=$` + n
	}
	return `(
            exists (
                select 1 from issue_sheet_issues i
                where i.translation_key_id = k.id and i.organization_id=$` + strconv.Itoa(orgN) + `
                  and i.project_id=$` + strconv.Itoa(projectN) + ` and ` + queries.InLanguageSQL("$"+strconv.Itoa(localeN)) + `
                  and i.status in ('open', 'in_progress')` + issueTypeSQL + `
            )
            or exists (
                select 1 from project_translation_comments c
                where c.translation_key_id = k.id and c.organization_id=$` + strconv.Itoa(orgN) + `
                  and c.project_id=$` + strconv.Itoa(projectN) + ` and c.target_locale=$` + strconv.Itoa(localeN) + `
                  and c.type='issue' and c.status='unresolved'` + commentIssueTypeSQL + `
                  and not exists (select 1 from issue_sheet_issues i where i.linked_comment_id = c.id)
            )
        )`
}

func editorCatMachineTranslatedSQL(has editorCatTranslationTest, provenanceN int) string {
	provenanceSQL := ` and t.provenance in ('translation_job','agent','import')`
	if provenanceN > 0 {
		provenanceSQL = ` and t.provenance=$` + strconv.Itoa(provenanceN)
	}
	return has(`trim(t.text) != ''` + provenanceSQL)
}

// editorCatOriginSQL matches strings with a translation in the locale, narrowed to one origin
// (machine, machine_post_edited, memory, human or unknown) when originN names its argument.
func editorCatOriginSQL(has editorCatTranslationTest, originN int) string {
	originSQL := ""
	if originN > 0 {
		originSQL = ` and t.origin::text=$` + strconv.Itoa(originN)
	}
	return has(`trim(t.text) != ''` + originSQL)
}

func editorCatPresetFilterSQL(query editorCatQueueQuery, orgN, projectN, localeN int, args *[]any) string {
	has := editorCatTranslationTestSQL(query.advancedFilter, orgN, projectN, localeN)
	switch query.queueFilter {
	case "untranslated":
		sql := ` and not ` + has(editorCatTranslatedSQL)
		if !editorCatQueueShowsHidden(query) {
			sql += ` and k.is_hidden = false`
		}
		return sql
	case "reviewed":
		return ` and ` + has(`t.status='approved'`)
	case "needs_review":
		return ` and ` + has(`trim(t.text) != '' and t.status != 'approved'`)
	case "source_changed":
		return ` and ` + has(`t.source_outdated`)
	case "source_review":
		return ` and ` + sourcereview.AwaitsSQL("k")
	case "changed_since_sync":
		*args = append(*args, nativeproject.ResolveBranchName(query.branch))
		sql := ` and k.source_changed_version_id in (select id from (` +
			sourceChangeVersionsSQL(orgN, projectN, len(*args)) + `) changed_versions)`
		if !editorCatQueueShowsHidden(query) {
			sql += ` and k.is_hidden = false`
		}
		return sql
	case "has_issues":
		issueTypeN := 0
		if query.queueFilterQualifier != "" {
			*args = append(*args, query.queueFilterQualifier)
			issueTypeN = len(*args)
		}
		return ` and ` + editorCatHasIssuesSQL(orgN, projectN, localeN, issueTypeN)
	case "qa_issues":
		checkTypeN := 0
		if query.queueFilterQualifier != "" {
			*args = append(*args, query.queueFilterQualifier)
			checkTypeN = len(*args)
		}
		return ` and ` + editorCatQaIssuesSQL(orgN, projectN, localeN, checkTypeN)
	case "hidden":
		return ` and k.is_hidden = true`
	case "not_hidden":
		return ` and k.is_hidden = false`
	case "machine_translated":
		provenanceN := 0
		if query.queueFilterQualifier != "" {
			*args = append(*args, query.queueFilterQualifier)
			provenanceN = len(*args)
		}
		return ` and ` + editorCatMachineTranslatedSQL(has, provenanceN)
	case "origin":
		originN := 0
		if translationorigin.Valid(query.queueFilterQualifier) {
			*args = append(*args, query.queueFilterQualifier)
			originN = len(*args)
		}
		return ` and ` + editorCatOriginSQL(has, originN)
	case "translated_by":
		return ` and ` + editorCatTranslatedBySQL(has, orgN, projectN, localeN, query.queueFilterQualifier, args)
	case "with_comments":
		return ` and ` + editorCatCommentsSQL(orgN, projectN, localeN, false)
	default:
		return ""
	}
}

// editorCatDateBoundSQL keeps the rows whose column falls on the days from..to, both
// included, as counted in timeZone. The bounds are worked out here as instants, with Go's zone
// data, so PostgreSQL never reads the zone's name: it does not know every name a browser sends,
// such as the old Asia/Saigon. Comparing the column with instants keeps an index on it usable.
func editorCatDateBoundSQL(column, from, to, timeZone string, args *[]any) string {
	if from == "" && to == "" {
		return ""
	}
	_, location := parseEditorCatTimeZone(timeZone)
	parts := make([]string, 0, 2)
	if start, ok := editorCatDayStart(from, location, 0); ok {
		*args = append(*args, start)
		parts = append(parts, column+` >= $`+strconv.Itoa(len(*args))+`::timestamptz`)
	}
	if end, ok := editorCatDayStart(to, location, 1); ok {
		*args = append(*args, end)
		parts = append(parts, column+` < $`+strconv.Itoa(len(*args))+`::timestamptz`)
	}
	if len(parts) == 0 {
		return ""
	}
	return ` and ` + strings.Join(parts, " and ")
}

// JSON and other key-value files keep a plural inside one ICU message, and their ingestion
// stores every entry as type "string". So a string is also a plural, or an ICU message, when
// its source text has such an argument: "{count, plural, ...}" or "{gender, select, ...}".
// A simple "{name}" placeholder does not make a string ICU. An argument name is what icuparser
// reads as one: anything up to a space, comma or brace, such as "item-count" or "$count". The
// text of the native TypeScript filter (native-content-editor-queue-filter.ts) is the same.
const (
	editorCatICUPluralSourceSQL  = `k.source_text ~* '\{\s*[^[:space:],{}]+\s*,\s*(plural|selectordinal)\s*,'`
	editorCatICUMessageSourceSQL = `k.source_text ~* '\{\s*[^[:space:],{}]+\s*,\s*(plural|selectordinal|select|number|date|time)\s*[,}]'`
)

// editorCatDayStart is the instant the day `days` after date starts in location, in UTC.
func editorCatDayStart(date string, location *time.Location, days int) (time.Time, bool) {
	if date == "" {
		return time.Time{}, false
	}
	day, err := time.ParseInLocation(time.DateOnly, date, location)
	if err != nil {
		return time.Time{}, false
	}
	return day.AddDate(0, 0, days).UTC(), true
}

func editorCatStringTypeSQL(stringType string) string {
	switch stringType {
	case "plain":
		// Native JSON/JSONC ingestion stores ordinary entries as type "string".
		return ` and (k.type is null or k.type = '' or k.type in ('text', 'plain', 'string')) and not ` + editorCatICUMessageSourceSQL
	case "plural":
		return ` and (k.type = 'plural' or ` + editorCatICUPluralSourceSQL + `)`
	case "icu":
		return ` and (k.type = 'icu' or ` + editorCatICUMessageSourceSQL + `)`
	case "asset":
		return ` and k.type in ('asset', 'image', 'video')`
	default:
		return ""
	}
}

// editorCatAdvancedFilterSQL returns one condition for each field the filter sets, each starting
// with " and ". JobID is not one of them: it says which strings the queue is about.
func editorCatAdvancedFilterSQL(filter *editorCatAdvancedFilter, orgN, projectN, localeN int, showsHidden bool, args *[]any) []string {
	if filter == nil {
		return nil
	}
	var parts []string
	add := func(sql string) {
		if sql != "" {
			parts = append(parts, sql)
		}
	}
	add(editorCatDateBoundSQL("k.created_at", filter.AddedFrom, filter.AddedTo, filter.TimeZone, args))
	add(editorCatDateBoundSQL("k.updated_at", filter.UpdatedFrom, filter.UpdatedTo, filter.TimeZone, args))
	add(editorCatStringTypeSQL(filter.StringType))
	add(editorCatNumbersSQL(filter.Numbers))
	add(editorCatInlineTagsSQL(filter.InlineTags))

	has := editorCatTranslationTestSQL(filter, orgN, projectN, localeN)
	switch filter.TranslationStatus {
	case "untranslated":
		untranslated := ` and not ` + has(editorCatTranslatedSQL)
		// Hidden strings are left out, as progress does, unless they are asked for.
		if !showsHidden {
			untranslated += ` and k.is_hidden = false`
		}
		add(untranslated)
	case "translated":
		add(` and ` + has(editorCatTranslatedSQL))
	case "partially_translated":
		add(` and ` + editorCatPartialStatusSQL(orgN, projectN, false))
	}
	switch filter.ApprovalStatus {
	case "approved":
		add(` and ` + has(`t.status='approved'`))
	case "not_approved":
		add(` and ` + has(`trim(t.text) != '' and t.status != 'approved'`))
	case "partially_approved":
		add(` and ` + editorCatPartialStatusSQL(orgN, projectN, true))
	}
	if filter.QaIssues == "with" {
		checkTypeN := 0
		if filter.QaIssueType != "" {
			*args = append(*args, filter.QaIssueType)
			checkTypeN = len(*args)
		}
		add(` and ` + editorCatQaIssuesSQL(orgN, projectN, localeN, checkTypeN))
	}
	if filter.QaIssues == "without" {
		add(` and not ` + editorCatQaIssuesSQL(orgN, projectN, localeN, 0))
	}
	if filter.Comments == "with" {
		add(` and ` + editorCatCommentsSQL(orgN, projectN, localeN, false))
	}
	if filter.Comments == "without" {
		add(` and ` + editorCatCommentsSQL(orgN, projectN, localeN, true))
	}
	add(editorCatScreenshotsSQL(filter.Screenshots, orgN, projectN))
	if filter.Visibility == "hidden" {
		add(` and k.is_hidden = true`)
	}
	if filter.Visibility == "visible" {
		add(` and k.is_hidden = false`)
	}
	if filter.WithoutLabels {
		add(` and cardinality(k.tags) = 0`)
	}
	if len(filter.IncludeLabelIDs) > 0 {
		*args = append(*args, filter.IncludeLabelIDs)
		operator := "@>"
		if filter.IncludeLabelMode == "include_any" {
			operator = "&&"
		}
		add(` and k.tags ` + operator + ` $` + strconv.Itoa(len(*args)) + `::text[]`)
	}
	if len(filter.ExcludeLabelIDs) > 0 {
		*args = append(*args, filter.ExcludeLabelIDs)
		operator := "@>"
		if filter.ExcludeLabelMode == "exclude_any" {
			operator = "&&"
		}
		add(` and not (k.tags ` + operator + ` $` + strconv.Itoa(len(*args)) + `::text[])`)
	}
	return parts
}

// appendEditorCatQueueFilterSQL adds the queue's filters to where: a key has to match all of them,
// or at least one when the filter's Match is any.
func appendEditorCatQueueFilterSQL(where string, args []any, query editorCatQueueQuery, orgN, projectN int) (string, []any) {
	localeN := 0
	if editorCatQueueNeedsLocale(query) {
		args = append(args, query.targetLocale)
		localeN = len(args)
	}
	advanced := query.advancedFilter
	showsHidden := editorCatQueueShowsHidden(query)
	quickSQL := func(name, qualifier string) string {
		quick := query
		quick.queueFilter, quick.queueFilterQualifier = name, qualifier
		return editorCatPresetFilterSQL(quick, orgN, projectN, localeN, &args)
	}

	// One condition for each filter that is on.
	var filters []string
	if sql := quickSQL(query.queueFilter, query.queueFilterQualifier); sql != "" {
		filters = append(filters, sql)
	}
	if advanced != nil {
		if len(advanced.Statuses) > 0 {
			statuses := make([]string, len(advanced.Statuses))
			for i, status := range advanced.Statuses {
				statuses[i] = quickSQL(status, "")
			}
			filters = append(filters, editorCatAnyOfSQL(statuses))
		}
		if advanced.CommentText != "" {
			args = append(args, query.commentMatches)
			filters = append(filters, ` and k.id = any($`+strconv.Itoa(len(args))+`::uuid[])`)
		}
		if advanced.Repetitions != "" {
			args = append(args, query.repetitionMatches)
			repeated := `k.id = any($` + strconv.Itoa(len(args)) + `::uuid[])`
			if advanced.Repetitions != editorCatRepeated {
				repeated = `not (` + repeated + `)`
			}
			filters = append(filters, ` and `+repeated)
		}
		if advanced.asksForMemoryMatch() {
			args = append(args, query.memoryMatches)
			filters = append(filters, ` and k.id = any($`+strconv.Itoa(len(args))+`::uuid[])`)
		}
	}
	for _, quick := range advanced.quickFilters() {
		filters = append(filters, quickSQL(quick.name, quick.qualifier))
	}
	filters = append(filters, editorCatAdvancedFilterSQL(advanced, orgN, projectN, localeN, showsHidden, &args)...)
	if advanced.matchesAny() && len(filters) > 1 {
		where += editorCatAnyOfSQL(filters)
	} else {
		where += strings.Join(filters, "")
	}

	if advanced != nil && advanced.JobID != "" {
		args = append(args, advanced.JobID)
		where += ` and exists (select 1 from translation_job_keys jk where jk.job_id = $` + strconv.Itoa(len(args)) + ` and jk.translation_key_id = k.id)`
		// Key jobs leave out hidden strings, as progress does, unless they are asked for.
		if !showsHidden {
			where += ` and k.is_hidden = false`
		}
	}
	return where, args
}

// editorCatAnyOfSQL is met when one of the conditions is, each of which starts with " and ".
func editorCatAnyOfSQL(conditions []string) string {
	groups := make([]string, len(conditions))
	for i, condition := range conditions {
		groups[i] = `(` + strings.TrimPrefix(condition, ` and `) + `)`
	}
	return ` and (` + strings.Join(groups, ` or `) + `)`
}

// editorCatQueueFilterSQL keeps the historical helper used by unit tests.
func editorCatQueueFilterSQL(filter string, orgN, projectN, localeN int) string {
	query := editorCatQueueQuery{queueFilter: filter}
	return editorCatPresetFilterSQL(query, orgN, projectN, localeN, &[]any{})
}

// editorCatQueueFilterBindsLocale reports whether the preset filter SQL references
// the target-locale placeholder.
func editorCatQueueFilterBindsLocale(filter string) bool {
	return editorCatQueueNeedsLocale(editorCatQueueQuery{queueFilter: filter})
}

type editorCatWholeFileSubject struct {
	contentKind string
	hasTarget   bool
	hasComments bool
	// hasCommentText is whether a comment contains the text the filter asks for.
	hasCommentText bool
	status         string
	createdAt      time.Time
	updatedAt      time.Time
}

func editorCatWholeFileMatchesAdvanced(subject editorCatWholeFileSubject, filter *editorCatAdvancedFilter) bool {
	if filter == nil {
		return true
	}
	// A task's strings are never whole files.
	if filter.JobID != "" {
		return false
	}
	_, location := parseEditorCatTimeZone(filter.TimeZone)
	on, matched := 0, 0
	for _, field := range []struct{ on, matches bool }{
		{filter.StringType != "", editorCatWholeFileStringTypeMatches(subject.contentKind, filter.StringType)},
		// A whole file is neither text that repeats nor a number, and has no tags.
		{filter.Repetitions != "", filter.Repetitions != editorCatRepeated},
		{filter.Numbers != "", filter.Numbers != "only"},
		{filter.InlineTags != "", filter.InlineTags == "without"},
		// Memory matches fill strings.
		{filter.asksForMemoryMatch(), false},
		{filter.TranslationStatus != "", editorCatWholeFileTranslationMatches(subject.hasTarget, filter.TranslationStatus)},
		{filter.ApprovalStatus != "", editorCatWholeFileApprovalMatches(subject.hasTarget, subject.status, filter.ApprovalStatus)},
		{filter.QaIssues != "" || filter.QaIssueType != "", filter.QaIssues == "without" && filter.QaIssueType == ""},
		// Queries, authors and origins are kept for strings.
		{len(filter.quickFilters()) > 0, false},
		{filter.Comments != "", subject.hasComments == (filter.Comments == "with")},
		{filter.CommentText != "", subject.hasCommentText},
		// A whole file has no strings to bind to a screenshot.
		{filter.Screenshots != "", filter.Screenshots == "without"},
		{filter.Visibility != "", filter.Visibility == "visible"},
		{filter.WithoutLabels, true},
		{len(filter.IncludeLabelIDs) > 0, false},
		{len(filter.ExcludeLabelIDs) > 0, false},
		{filter.AddedFrom != "" || filter.AddedTo != "", editorCatWholeFileDateMatches(subject.createdAt, filter.AddedFrom, filter.AddedTo, location)},
		{filter.UpdatedFrom != "" || filter.UpdatedTo != "", editorCatWholeFileDateMatches(subject.updatedAt, filter.UpdatedFrom, filter.UpdatedTo, location)},
	} {
		if !field.on {
			continue
		}
		on++
		if field.matches {
			matched++
		}
	}
	if filter.matchesAny() && on > 0 {
		return matched > 0
	}
	return matched == on
}

func editorCatWholeFileStringTypeMatches(contentKind, stringType string) bool {
	if stringType == "" {
		return true
	}
	if stringType == "asset" {
		return contentKind == string(editorCatKindImage) || contentKind == string(editorCatKindVideo)
	}
	return false
}

func editorCatWholeFileTranslationMatches(hasTarget bool, translationStatus string) bool {
	switch translationStatus {
	case "":
		return true
	case "untranslated":
		return !hasTarget
	case "partially_translated":
		// A whole file is one variant per language: it is never partly translated.
		return false
	default:
		return hasTarget
	}
}

func editorCatWholeFileApprovalMatches(hasTarget bool, status, approvalStatus string) bool {
	switch approvalStatus {
	case "":
		return true
	case "approved":
		return status == "approved"
	case "partially_approved":
		return false
	default:
		return hasTarget && status != "approved"
	}
}

// editorCatWholeFileDateMatches reports whether at falls on the days from..to, both included,
// as counted in location.
func editorCatWholeFileDateMatches(at time.Time, from, to string, location *time.Location) bool {
	if from == "" && to == "" {
		return true
	}
	if at.IsZero() {
		return false
	}
	if location == nil {
		location = time.UTC
	}
	day := at.In(location)
	if from != "" {
		start, err := time.ParseInLocation(time.DateOnly, from, location)
		if err != nil || day.Before(start) {
			return false
		}
	}
	if to != "" {
		end, err := time.ParseInLocation(time.DateOnly, to, location)
		if err != nil || !day.Before(end.AddDate(0, 0, 1)) {
			return false
		}
	}
	return true
}
