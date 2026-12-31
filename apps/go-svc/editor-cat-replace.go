package main

import (
	"net/http"
	"net/url"
	"regexp"
	"regexp/syntax"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/straytext"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"golang.org/x/text/unicode/norm"
)

const (
	// editorCatReplaceMaxScan is how many strings in scope one find reads. A find over more
	// reports itself truncated; a narrower scope or a filter finds the rest.
	editorCatReplaceMaxScan = 20_000
	// editorCatReplaceMaxMatches is how many matching strings a preview lists and one replace
	// writes, the most one operation can undo.
	editorCatReplaceMaxMatches = editorCatMaxGroupSaveOccurrences
	editorCatReplaceMaxTextLen = 100_000
	// The find and replacement limits count characters, as the editor's fields do.
	editorCatReplaceMaxFindRunes    = editorCatMaxSearchLen
	editorCatReplaceMaxReplaceRunes = 1024
)

// editorCatReplaceGroupRef finds $$, $& and $1 style references in a regex replacement.
var editorCatReplaceGroupRef = regexp.MustCompile(`\$\$|\$&|\$(\d+)`)

// editorCatReplaceTemplate turns a replacement written the way most editors take it into Go's
// template syntax. Go reads $1x as the group named "1x", which would write nothing, so numbered
// references are braced: $1x becomes ${1}x. $& is the whole match. Named references ($name,
// ${name}) are left as Go reads them.
func editorCatReplaceTemplate(replace string) string {
	return editorCatReplaceGroupRef.ReplaceAllStringFunc(replace, func(ref string) string {
		switch ref {
		case "$$":
			return "$$"
		case "$&":
			return "${0}"
		}
		return "${" + ref[1:] + "}"
	})
}

// Why a matching string is left alone.
const (
	editorCatReplaceSkipLocked   = "locked"
	editorCatReplaceSkipHidden   = "hidden"
	editorCatReplaceSkipApproved = "approved"
	// editorCatReplaceSkipSourceReview: the project reviews source text first, and this string waits.
	editorCatReplaceSkipSourceReview = "sourceReview"
	// editorCatReplaceSkipQa: the replaced text fails a format check the current text passes,
	// such as a broken placeholder, tag or ICU token, or a check the project makes must fix.
	editorCatReplaceSkipQa = "qa"
)

// editorCatReplaceRequest is a find over one queue scope: a file, all files, or the queue as
// filtered, in one target locale. The branch comes from the query string, as for every CAT call.
type editorCatReplaceRequest struct {
	SourcePath           string `json:"sourcePath"`
	TargetLocale         string `json:"targetLocale"`
	SourcePaths          string `json:"sourcePaths,omitempty"`
	Search               string `json:"search,omitempty"`
	QueueFilter          string `json:"queueFilter,omitempty"`
	QueueFilterQualifier string `json:"queueFilterQualifier,omitempty"`
	QueueAdvanced        string `json:"queueAdvanced,omitempty"`
	// The IANA zone whose days queueAdvanced's date ranges count. UTC when left out.
	TimeZone string `json:"timeZone,omitempty"`
	Find     string `json:"find"`
	Replace  string `json:"replace"`
	// In is where to find: "target" (the default) or "source". Only target text is replaced.
	In        string `json:"in,omitempty"`
	MatchCase bool   `json:"matchCase,omitempty"`
	WholeWord bool   `json:"wholeWord,omitempty"`
	Regex     bool   `json:"regex,omitempty"`
	// ExternalStringIDs are the strings a replace writes, from a preview. Required to apply.
	ExternalStringIDs []string `json:"externalStringIds,omitempty"`
}

type editorCatReplaceSkipped struct {
	Locked   int `json:"locked"`
	Hidden   int `json:"hidden"`
	Approved int `json:"approved"`
	Qa       int `json:"qa"`
	// SourceReview counts strings whose source text waits for approval.
	SourceReview int `json:"sourceReview"`
}

func (s *editorCatReplaceSkipped) add(reason string) {
	switch reason {
	case editorCatReplaceSkipLocked:
		s.Locked++
	case editorCatReplaceSkipHidden:
		s.Hidden++
	case editorCatReplaceSkipApproved:
		s.Approved++
	case editorCatReplaceSkipQa:
		s.Qa++
	case editorCatReplaceSkipSourceReview:
		s.SourceReview++
	}
}

type editorCatReplaceMatch struct {
	ExternalStringID string `json:"externalStringId"`
	Key              string `json:"key"`
	SourcePath       string `json:"sourcePath"`
	SourceText       string `json:"sourceText"`
	TargetText       string `json:"targetText"`
	// ReplacedText is the target text after the replace. Set when finding in target text.
	ReplacedText *string `json:"replacedText,omitempty"`
	MatchCount   int     `json:"matchCount"`
	// Skip says why a replace would leave this string alone.
	Skip string `json:"skip,omitempty"`
}

// editorCatReplaceMatcher finds and replaces one pattern. Literal finds replace with the text as
// typed; regex finds expand $1 and ${name} in the replacement.
type editorCatReplaceMatcher struct {
	pattern   *regexp.Regexp
	replace   string
	regex     bool
	wholeWord bool
}

func newEditorCatReplaceMatcher(find, replace string, matchCase, wholeWord, regex bool) (*editorCatReplaceMatcher, error) {
	find = norm.NFC.String(find)
	if find == "" || utf8.RuneCountInString(find) > editorCatReplaceMaxFindRunes || utf8.RuneCountInString(replace) > editorCatReplaceMaxReplaceRunes {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	expr := find
	if !regex {
		expr = regexp.QuoteMeta(find)
	}
	pattern, err := compileEditorCatFindPattern(expr, matchCase)
	if err != nil {
		return nil, err
	}
	replace = norm.NFC.String(replace)
	if regex {
		replace = editorCatReplaceTemplate(replace)
	}
	return &editorCatReplaceMatcher{pattern: pattern, replace: replace, regex: regex, wholeWord: wholeWord}, nil
}

// compileEditorCatFindPattern compiles a regular expression that a person typed. It ignores case
// unless matchCase is set.
func compileEditorCatFindPattern(expr string, matchCase bool) (*regexp.Regexp, error) {
	if !matchCase {
		expr = "(?i)" + expr
	}
	pattern, err := regexp.Compile(expr)
	if err != nil {
		return nil, editorCatFailure(400, "invalid_find_pattern", "The regular expression is not valid.")
	}
	if size, err := editorCatPatternSize(expr); err != nil || size > editorCatMaxPatternSize {
		return nil, editorCatFailure(400, "invalid_find_pattern", "The regular expression is too complex. Use fewer or smaller repeats.")
	}
	return pattern, nil
}

// editorCatMaxPatternSize is the most instructions a regular expression may compile to. The time a
// match can take grows with them. `.{0,1000}`, the largest repeat there is, has about 2,000, while
// 256 characters of such repeats have over 60,000.
const editorCatMaxPatternSize = 5000

func editorCatPatternSize(expr string) (int, error) {
	parsed, err := syntax.Parse(expr, syntax.Perl)
	if err != nil {
		return 0, err
	}
	program, err := syntax.Compile(parsed.Simplify())
	if err != nil {
		return 0, err
	}
	return len(program.Inst), nil
}

// apply returns text with every match replaced and how many matches there were. Empty matches
// are not matches, so a pattern such as `x*` never inserts text between letters.
func (m *editorCatReplaceMatcher) apply(text string) (string, int) {
	indexes := m.pattern.FindAllStringSubmatchIndex(text, -1)
	if len(indexes) == 0 {
		return text, 0
	}
	out := make([]byte, 0, len(text))
	last, count := 0, 0
	for _, index := range indexes {
		start, end := index[0], index[1]
		if start == end || (m.wholeWord && !editorCatIsWholeWord(text, start, end)) {
			continue
		}
		out = append(out, text[last:start]...)
		if m.regex {
			out = m.pattern.ExpandString(out, m.replace, text, index)
		} else {
			out = append(out, m.replace...)
		}
		last = end
		count++
	}
	if count == 0 {
		return text, 0
	}
	out = append(out, text[last:]...)
	return string(out), count
}

// editorCatIsWholeWord reports whether text[start:end] has no letter, digit or underscore
// right before or after it, in any script.
func editorCatIsWholeWord(text string, start, end int) bool {
	if start > 0 {
		before, _ := utf8.DecodeLastRuneInString(text[:start])
		if editorCatIsWordRune(before) {
			return false
		}
	}
	if end < len(text) {
		after, _ := utf8.DecodeRuneInString(text[end:])
		if editorCatIsWordRune(after) {
			return false
		}
	}
	return true
}

func editorCatIsWordRune(r rune) bool {
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsMark(r)
}

type editorCatReplaceCandidate struct {
	keyID, key, sourceText, sourcePath, messageFormat string
	maxLength                                         *int
	placeholderPatterns                               []string
	hidden                                            bool
	// targetText and status are empty when the string has no translation in the locale.
	targetText, status string
}

func (c editorCatReplaceCandidate) validation(targetText, targetLocale string) editorCatValidationInput {
	return editorCatValidationInput{
		SourceText:          c.sourceText,
		SourcePath:          c.sourcePath,
		TargetText:          targetText,
		TargetLocale:        targetLocale,
		MaxLength:           c.maxLength,
		MessageFormat:       c.messageFormat,
		PlaceholderPatterns: c.placeholderPatterns,
	}
}

// editorCatReplaceBreaksFormat reports whether replaced text fails a format check that the
// current text passes. Checks the current text already fails are not the replace's doing.
func editorCatReplaceBreaksFormat(before, after editorCatValidationInput) bool {
	failing := func(input editorCatValidationInput) map[string]bool {
		limit := 0
		if input.MaxLength != nil && *input.MaxLength > 0 {
			limit = *input.MaxLength
		}
		failed := map[string]bool{}
		for _, check := range segmentvalidate.ValidateSegment(segmentvalidate.Request{
			SourceText:          input.SourceText,
			TargetText:          input.TargetText,
			SourcePath:          input.SourcePath,
			MaxLength:           limit,
			TargetLocale:        input.TargetLocale,
			MessageFormat:       segmentvalidate.ParseMessageFormat(input.MessageFormat),
			PlaceholderPatterns: input.PlaceholderPatterns,
		}) {
			if check.Status == segmentvalidate.StatusFail {
				failed[check.ID] = true
			}
		}
		return failed
	}
	already := failing(before)
	for id := range failing(after) {
		if !already[id] {
			return true
		}
	}
	return false
}

// parseEditorCatReplaceRequest reads the body and the queue scope it names.
func parseEditorCatReplaceRequest(r *http.Request) (editorCatReplaceRequest, editorCatQueueQuery, *editorCatReplaceMatcher, error) {
	var body editorCatReplaceRequest
	if err := readEditorCatJSON(r, &body); err != nil {
		return body, editorCatQueueQuery{}, nil, err
	}
	switch body.In {
	case "":
		body.In = "target"
	case "target", "source":
	default:
		return body, editorCatQueueQuery{}, nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	values := url.Values{}
	values.Set("sourcePath", body.SourcePath)
	values.Set("targetLocale", body.TargetLocale)
	values.Set("search", body.Search)
	values.Set("queueFilter", body.QueueFilter)
	values.Set("queueFilterQualifier", body.QueueFilterQualifier)
	values.Set("queueAdvanced", body.QueueAdvanced)
	values.Set("timeZone", body.TimeZone)
	values.Set("sourcePaths", body.SourcePaths)
	values.Set("branch", r.URL.Query().Get("branch"))
	query, err := parseEditorCatQueueQuery(values)
	if err != nil {
		return body, editorCatQueueQuery{}, nil, err
	}
	// A replace writes each string on its own, so the scope is never grouped.
	query.grouped = false
	matcher, err := newEditorCatReplaceMatcher(body.Find, body.Replace, body.MatchCase, body.WholeWord, body.Regex)
	if err != nil {
		return body, editorCatQueueQuery{}, nil, err
	}
	return body, query, matcher, nil
}

// loadEditorCatReplaceCandidates reads the strings in the queue scope that may match, in queue
// order, with their translation in the queue locale. onlyIDs narrows them to those strings.
func (api *editorCatAPI) loadEditorCatReplaceCandidates(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, body editorCatReplaceRequest, onlyIDs []string) ([]editorCatReplaceCandidate, bool, error) {
	allFiles := isEditorCatAllFiles(query.sourcePath)
	var sourceFileID *string
	if !allFiles {
		id, err := api.sourceFileID(r, actor, project, query.sourcePath)
		if err != nil {
			return nil, false, err
		}
		sourceFileID = &id
	}
	tx, err := api.beginQueueRead(r.Context())
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope, err := api.queueScope(r.Context(), tx, actor, project, query, sourceFileID, allFiles)
	if err != nil {
		return nil, false, err
	}
	join := scope.join
	if join == "" {
		join = ` left join repository_source_files f on f.id = k.repository_source_file_id`
	}
	args := append([]any(nil), scope.args...)
	args = append(args, query.targetLocale)
	localeN := strconv.Itoa(len(args))
	args = append(args, query.sourcePath)
	pathN := strconv.Itoa(len(args))
	where := scope.where
	translationJoin := ` left join project_translations rt on rt.translation_key_id = k.id
            and rt.organization_id = k.organization_id and rt.target_locale = $` + localeN
	if body.In == "target" {
		// Only translated strings have target text to find.
		translationJoin = ` inner join project_translations rt on rt.translation_key_id = k.id
            and rt.organization_id = k.organization_id and rt.target_locale = $` + localeN + ` and rt.text != ''`
	}
	if !body.Regex {
		// A literal find narrows the read in SQL; ilike matches at least every exact match.
		args = append(args, "%"+escapeEditorCatIlike(norm.NFC.String(body.Find))+"%")
		column := `rt.text`
		if body.In == "source" {
			column = `k.source_text`
		}
		where += ` and normalize(` + column + `, NFC) ilike $` + strconv.Itoa(len(args)) + ` escape '\'`
	}
	if onlyIDs != nil {
		args = append(args, onlyIDs)
		where += ` and k.id = any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	order := `k.position, k.key, k.id`
	if allFiles {
		order = `f.source_path, ` + order
	}
	args = append(args, editorCatReplaceMaxScan+1)
	rows, err := tx.Query(r.Context(), `
        select k.id, k.key, k.source_text, k.max_length, k.is_hidden,
            coalesce(f.source_path, $`+pathN+`), coalesce(f.message_format, 'auto'),
            `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`,
            coalesce(rt.text, ''), coalesce(rt.status::text, '')
        from project_translation_keys k`+join+scope.filterJoin+translationJoin+`
        where `+where+`
        order by `+order+`
        limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	candidates := make([]editorCatReplaceCandidate, 0)
	for rows.Next() {
		var c editorCatReplaceCandidate
		if err := rows.Scan(&c.keyID, &c.key, &c.sourceText, &c.maxLength, &c.hidden, &c.sourcePath, &c.messageFormat, &c.placeholderPatterns, &c.targetText, &c.status); err != nil {
			return nil, false, err
		}
		candidates = append(candidates, c)
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	truncated := len(candidates) > editorCatReplaceMaxScan
	if truncated {
		candidates = candidates[:editorCatReplaceMaxScan]
	}
	return candidates, truncated, nil
}

// previewReplace lists the strings a find matches in the queue scope and, when finding in
// target text, what a replace would write to each or why it would leave one alone.
func (api *editorCatAPI) previewReplace(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !roleCanFindReplace(actor.Role) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	body, query, matcher, err := parseEditorCatReplaceRequest(r)
	if err != nil {
		return nil, 0, err
	}
	if body.ExternalStringIDs != nil {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	candidates, truncated, err := api.loadEditorCatReplaceCandidates(r, actor, project, query, body, nil)
	if err != nil {
		return nil, 0, err
	}
	canEdit := actor.CanEditLocale(query.targetLocale)
	canApprove := actor.CanApproveLocale(query.targetLocale)
	var qaPolicy []byte
	if body.In == "target" && canEdit {
		if qaPolicy, err = loadEditorCatQaPolicy(r.Context(), api.Pool, actor.OrganizationID, project.ID); err != nil {
			return nil, 0, err
		}
	}
	var locked, waiting map[string]bool
	if body.In == "target" && canEdit {
		matching := editorCatReplaceMatchingIDs(candidates, matcher)
		if locked, err = api.editorCatReplaceLockedIDs(r, actor, project, query.targetLocale, matching); err != nil {
			return nil, 0, err
		}
		if waiting, err = sourcereview.Awaiting(r.Context(), api.Pool, project.ID, matching); err != nil {
			return nil, 0, err
		}
	}
	matches := make([]editorCatReplaceMatch, 0)
	stringCount, matchCount, replaceableCount := 0, 0, 0
	skipped := editorCatReplaceSkipped{}
	allowances := straytext.ForProject(api.Pool, actor.OrganizationID, project.ID)
	for _, c := range candidates {
		match := editorCatReplaceMatch{
			ExternalStringID: c.keyID,
			Key:              c.key,
			SourcePath:       c.sourcePath,
			SourceText:       c.sourceText,
			TargetText:       c.targetText,
		}
		if body.In == "source" {
			_, match.MatchCount = matcher.apply(c.sourceText)
		} else {
			var replaced string
			replaced, match.MatchCount = matcher.apply(c.targetText)
			if match.MatchCount > 0 {
				match.ReplacedText = &replaced
				if canEdit {
					id := canonicalEditorCatID(c.keyID)
					allowed, err := allowances.For(r.Context(), query.targetLocale, c.sourceText, replaced)
					if err != nil {
						return nil, 0, err
					}
					match.Skip = editorCatReplaceSkipReason(c, replaced, query.targetLocale, locked[id], waiting[id], canApprove, qaPolicy, allowed)
				}
			}
		}
		if match.MatchCount == 0 {
			continue
		}
		stringCount++
		matchCount += match.MatchCount
		if body.In == "target" && canEdit {
			if match.Skip == "" {
				replaceableCount++
			} else {
				skipped.add(match.Skip)
			}
		}
		if len(matches) < editorCatReplaceMaxMatches {
			matches = append(matches, match)
		}
	}
	noteRequest(r, "target_locale", query.targetLocale, "find_in", body.In, "regex", body.Regex,
		"strings", stringCount, "matches", matchCount, "truncated", truncated)
	return map[string]any{
		"matches":          matches,
		"stringCount":      stringCount,
		"matchCount":       matchCount,
		"replaceableCount": replaceableCount,
		"skipped":          skipped,
		"canReplace":       body.In == "target" && canEdit,
		// More strings in scope than one find reads, or more matches than one preview lists.
		"truncated": truncated || stringCount > len(matches),
	}, 200, nil
}

// editorCatReplaceSkipReason says why a replace would leave a string alone, or "".
func editorCatReplaceSkipReason(c editorCatReplaceCandidate, replaced, targetLocale string, locked, waiting, canApprove bool, qaPolicy []byte, allowed straytext.Allowed) string {
	switch {
	case locked:
		return editorCatReplaceSkipLocked
	case c.hidden:
		return editorCatReplaceSkipHidden
	case waiting:
		return editorCatReplaceSkipSourceReview
	case c.status == "approved" && !canApprove:
		return editorCatReplaceSkipApproved
	case len(replaced) > editorCatReplaceMaxTextLen:
		return editorCatReplaceSkipQa
	}
	after := c.validation(replaced, targetLocale)
	after.Allowed = allowed
	if editorCatReplaceBreaksFormat(c.validation(c.targetText, targetLocale), after) {
		return editorCatReplaceSkipQa
	}
	if editorCatRejectMustFix(qaPolicy, after) != nil {
		return editorCatReplaceSkipQa
	}
	// Text that stays approved must be text the save and status routes would approve.
	if editorCatReplaceNextStatus(c.status) == "approved" &&
		(strings.TrimSpace(replaced) == "" || editorCatRejectMissingPluralForms(after) != nil) {
		return editorCatReplaceSkipQa
	}
	return ""
}

// editorCatReplaceNextStatus is the status a replace writes. An approved string stays approved:
// editorCatReplaceSkipReason leaves approved strings alone for anyone who cannot approve, so only
// an approver reaches here with one. Any other changed translation waits for review again as a
// draft, as after an edit in the editor.
func editorCatReplaceNextStatus(current string) string {
	if current == "approved" {
		return "approved"
	}
	return "draft"
}

// editorCatReplaceMatchingIDs lists the strings whose target text has a match.
func editorCatReplaceMatchingIDs(candidates []editorCatReplaceCandidate, matcher *editorCatReplaceMatcher) []string {
	ids := make([]string, 0)
	for _, c := range candidates {
		if _, count := matcher.apply(c.targetText); count > 0 {
			ids = append(ids, canonicalEditorCatID(c.keyID))
		}
	}
	return ids
}

// editorCatReplaceLockedIDs reads which of these strings are locked in the locale.
func (api *editorCatAPI) editorCatReplaceLockedIDs(r *http.Request, actor editorCatActor, project editorCatProject, targetLocale string, ids []string) (map[string]bool, error) {
	if len(ids) == 0 {
		return map[string]bool{}, nil
	}
	rows, err := api.Pool.Query(r.Context(), `select external_string_id from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id=any($4::text[])`,
		actor.OrganizationID, project.ID, targetLocale, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	locked := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		locked[canonicalEditorCatID(id)] = true
	}
	return locked, rows.Err()
}

type editorCatReplacedTranslation struct {
	ExternalStringID string               `json:"externalStringId"`
	SourcePath       string               `json:"sourcePath"`
	Translation      editorCatTranslation `json:"translation"`
}

// applyReplace replaces the find in the target text of the strings a preview listed. Each
// string is found again in its current text, so one changed since the preview gets the replace
// its text now calls for. Every changed string gets a revision and an activity entry, all under
// one operation, so the replace can be undone at once or string by string.
func (api *editorCatAPI) applyReplace(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() || !roleCanFindReplace(actor.Role) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	body, query, matcher, err := parseEditorCatReplaceRequest(r)
	if err != nil {
		return nil, 0, err
	}
	if body.In != "target" || len(body.ExternalStringIDs) == 0 || len(body.ExternalStringIDs) > editorCatReplaceMaxMatches {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	targetLocale := query.targetLocale
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	ids := make([]string, 0, len(body.ExternalStringIDs))
	for _, id := range body.ExternalStringIDs {
		parsed, err := uuid.Parse(trimEditorCat(id))
		if err != nil {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
		}
		ids = append(ids, parsed.String())
	}
	ids = uniqueEditorCatIDs(ids, editorCatReplaceMaxMatches)
	// Read the strings through the queue scope, so a replace writes only strings in it.
	candidates, _, err := api.loadEditorCatReplaceCandidates(r, actor, project, query, body, ids)
	if err != nil {
		return nil, 0, err
	}
	if len(candidates) == 0 {
		return map[string]any{"replacedCount": 0, "unchangedCount": len(ids), "skipped": editorCatReplaceSkipped{}, "translations": []editorCatReplacedTranslation{}}, 200, nil
	}
	keyIDs := make([]string, 0, len(candidates))
	for _, c := range candidates {
		keyIDs = append(keyIDs, c.keyID)
	}
	if err := rejectProtectedEditorCatKeys(r.Context(), api.Pool, project.ID, keyIDs); err != nil {
		return nil, 0, err
	}
	// A translator replaces only in strings their open tasks give them.
	if err := requireTranslatorTaskKeys(r.Context(), api.Pool, actor, project.ID, targetLocale, keyIDs); err != nil {
		return nil, 0, err
	}
	qaPolicy, err := loadEditorCatQaPolicy(r.Context(), api.Pool, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err := lockEditorCatKeys(r.Context(), tx, actor, project, keyIDs); err != nil {
		return nil, 0, err
	}
	locked, err := editorCatLockedKeyIDs(r, tx, actor, project, targetLocale, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	waiting, err := sourcereview.Awaiting(r.Context(), tx, project.ID, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	canApprove := actor.CanApproveLocale(targetLocale)
	operationID := ""
	if len(candidates) > 1 {
		operationID = uuid.NewString()
	}
	if err := synctag.Tag(r.Context(), tx, synctag.UserOrSystem(actor.UserID).WithOperation(operationID)); err != nil {
		return nil, 0, err
	}
	replaced, unchanged := 0, len(ids)-len(candidates)
	skipped := editorCatReplaceSkipped{}
	translations := make([]editorCatReplacedTranslation, 0, len(candidates))
	activities := make([]editorCatActivityRow, 0, len(candidates))
	approvedTranslationIDs := []string{}
	allowances := straytext.ForProject(tx, actor.OrganizationID, project.ID)
	for _, c := range candidates {
		before, err := lockEditorCatTranslation(r.Context(), tx, actor.OrganizationID, c.keyID, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		if before == nil {
			unchanged++
			continue
		}
		// Find again in the text as it is now, not as the preview read it.
		c.targetText, c.status = before.Text, before.Status
		text, count := matcher.apply(c.targetText)
		if count == 0 || text == c.targetText {
			unchanged++
			continue
		}
		id := canonicalEditorCatID(c.keyID)
		allowed, err := allowances.For(r.Context(), targetLocale, c.sourceText, text)
		if err != nil {
			return nil, 0, err
		}
		if reason := editorCatReplaceSkipReason(c, text, targetLocale, locked[id], waiting[id], canApprove, qaPolicy, allowed); reason != "" {
			skipped.add(reason)
			continue
		}
		status := editorCatReplaceNextStatus(c.status)
		var reviewedBy *string
		var reviewedAt *time.Time
		if status == "approved" {
			// The person replacing may approve (the skip above), so they approve the new text.
			now := time.Now().UTC()
			reviewedBy, reviewedAt = &actor.UserID, &now
		}
		written, err := writeEditorCatManualTranslation(r.Context(), tx, editorCatManualTranslationWrite{
			OrganizationID: actor.OrganizationID,
			ProjectID:      project.ID,
			KeyID:          c.keyID,
			TargetLocale:   targetLocale,
			Text:           text,
			Status:         status,
			ReviewedBy:     reviewedBy,
			ReviewedAt:     reviewedAt,
			SourcePath:     c.sourcePath,
			Before:         before,
		})
		if err != nil {
			return nil, 0, err
		}
		qaCheck := runEditorCatQaCheck(editorCatQaCheckInput{
			Validation: c.validation(written.Text, targetLocale),
			Policy:     qaPolicy,
			Trigger:    "editor_replace",
		})
		revisionID, err := recordEditorCatRevision(r.Context(), tx, actor.OrganizationID, editorCatRevisionWrite{
			TranslationID: written.ID,
			Before:        before,
			AfterText:     written.Text,
			AfterStatus:   written.Status,
			ActorUserID:   actor.UserID,
			OperationID:   operationID,
			QaCheck:       encodeRevisionQaCheck(qaCheck),
		})
		if err != nil {
			return nil, 0, err
		}
		groupID, err := queryEditorCatGroupID(r.Context(), tx, actor.OrganizationID, project.ID, c.keyID)
		if err != nil {
			return nil, 0, err
		}
		payload := map[string]any{
			"projectId": project.ID, "segmentId": c.keyID, "sourcePath": written.SourcePath, "targetLocale": targetLocale,
			"groupId": groupID, "nextStatus": written.Status, "replace": true,
		}
		addEditorCatVersionFields(payload, before, written.Version)
		if revisionID != "" {
			payload["revisionId"] = revisionID
			qaCheck.QaActivityFields(payload)
		}
		activities = append(activities, editorCatActivityRow{SegmentID: c.keyID, Payload: payload})
		if written.Status == "approved" {
			approvedTranslationIDs = append(approvedTranslationIDs, written.ID)
		}
		translation := editorCatTranslation{
			Text:                  written.Text,
			ExternalTranslationID: &written.ID,
			IsApproved:            written.Status == "approved",
			Status:                written.Status,
		}
		translation.SetVersion(written.Version)
		translations = append(translations, editorCatReplacedTranslation{ExternalStringID: c.keyID, SourcePath: written.SourcePath, Translation: translation})
		replaced++
	}
	// Each event carries the operation's size, not its members: undo finds them through
	// revisions.operation_id, and a list on every event would grow with the square of the count.
	if operationID != "" {
		for _, activity := range activities {
			activity.Payload["operationId"] = operationID
			activity.Payload["operationMemberCount"] = len(activities)
		}
	}
	insertEditorCatActivities(r.Context(), tx, actor, "string_segment_translation_updated", activities)
	// Text that stays approved replaces the old text in the project's writable memories, as an
	// approving save does; a memory failure is logged and never fails the replace.
	projectmemory.WriteApprovedTranslationsBestEffort(r.Context(), tx, actor.OrganizationID, project.ID, approvedTranslationIDs)
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	noteRequest(r, "target_locale", targetLocale, "regex", body.Regex, "replaced", replaced, "unchanged", unchanged,
		"skipped_locked", skipped.Locked, "skipped_hidden", skipped.Hidden, "skipped_approved", skipped.Approved, "skipped_qa", skipped.Qa,
		"skipped_source_review", skipped.SourceReview)
	response := map[string]any{
		"replacedCount":  replaced,
		"unchangedCount": unchanged,
		"skipped":        skipped,
		"translations":   translations,
	}
	if operationID != "" && replaced > 0 {
		response["operationId"] = operationID
	}
	return response, 200, nil
}
