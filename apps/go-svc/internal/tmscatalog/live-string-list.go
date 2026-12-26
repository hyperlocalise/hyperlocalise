package tmscatalog

import (
	"context"
	"strings"
	"time"
)

const (
	stringScanPageSize = 100
	// stringScanMaxPages bounds one request; the page it returns says where to go on.
	stringScanMaxPages = 50
	stringScanMaxTime  = 15 * time.Second
)

// LiveString is one source string in the editor's list.
type LiveString struct {
	ID         string  `json:"externalStringId"`
	Key        string  `json:"key"`
	SourceText string  `json:"sourceText"`
	Context    *string `json:"context"`
	Type       *string `json:"type"`
	Hidden     bool    `json:"isHidden,omitempty"`
	// The file the string is in, when the list spans several.
	SourcePath         string  `json:"sourcePath,omitempty"`
	Format             *string `json:"format,omitempty"`
	ExternalResourceID string  `json:"externalResourceId,omitempty"`
	ResourceType       string  `json:"resourceType,omitempty"`
}

// StringFilter is the editor's advanced filter. Only Crowdin can apply it.
type StringFilter struct {
	AddedFrom         string   `json:"addedFrom"`
	AddedTo           string   `json:"addedTo"`
	UpdatedFrom       string   `json:"updatedFrom"`
	UpdatedTo         string   `json:"updatedTo"`
	IncludeLabelMode  string   `json:"includeLabelMode"`
	IncludeLabelIDs   []string `json:"includeLabelIds"`
	ExcludeLabelMode  string   `json:"excludeLabelMode"`
	ExcludeLabelIDs   []string `json:"excludeLabelIds"`
	WithoutLabels     bool     `json:"withoutLabels"`
	StringType        string   `json:"stringType"`
	TranslationStatus string   `json:"translationStatus"`
	ApprovalStatus    string   `json:"approvalStatus"`
	QAIssues          string   `json:"qaIssues"`
	QAIssueType       string   `json:"qaIssueType"`
	Comments          string   `json:"comments"`
	Screenshots       string   `json:"screenshots"`
	Visibility        string   `json:"visibility"`
	// Quick filters that are on beside the list's own one: "any" or one qualifier.
	Queries           string `json:"queries"`
	MachineTranslated string `json:"machineTranslated"`
	// Match is matchAnyFilter for the strings that match at least one of the filters, the list's
	// own one included. Otherwise they match all of them.
	Match string `json:"match"`
	// Statuses are untranslated, needs_review and reviewed, when more than one is asked for.
	Statuses []string `json:"statuses"`
}

const matchAnyFilter = "any"

// anyQualifier asks for any value of a quick filter that a StringFilter field holds.
const anyQualifier = "any"

// StringListQuery asks for one page of strings. A page that reads on from
// another carries that page's cursors.
type StringListQuery struct {
	Locale string `json:"-"`
	Offset int    `json:"offset"`
	Limit  int    `json:"limit"`
	Search string `json:"search"`
	// Filter is a queue filter such as untranslated or has_issues, with its qualifier.
	Filter           string        `json:"queueFilter"`
	Qualifier        string        `json:"queueFilterQualifier"`
	Sort             string        `json:"queueSort"`
	Advanced         *StringFilter `json:"advancedFilter"`
	ScanPage         int           `json:"phraseScanPage"`
	ScanSkip         int           `json:"phraseScanSkip"`
	SortBucket       int           `json:"sortBucket"`
	SortBucketOffset int           `json:"sortBucketOffset"`
}

// withQueries reports whether the list keeps only strings with unresolved queries.
func (q StringListQuery) withQueries() bool {
	return q.Filter == "has_issues" || q.Advanced != nil && q.Advanced.Queries != ""
}

// StringListPage is a page of strings and, when there are more, where to read on.
type StringListPage struct {
	Strings              []LiveString
	HasMore              bool
	NextScanPage         *int
	NextScanSkip         *int
	NextSortBucket       *int
	NextSortBucketOffset *int
}

// StringLabel is a label strings can be filtered by.
type StringLabel struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

func (s LiveString) matches(search string) bool {
	search = strings.ToLower(strings.TrimSpace(search))
	return search == "" ||
		strings.Contains(strings.ToLower(s.Key), search) ||
		strings.Contains(strings.ToLower(s.SourceText), search) ||
		strings.Contains(strings.ToLower(deref(s.Context)), search)
}

// scanStrings fills a page from a TMS that can't filter the way the query asks:
// fetch answers page N of the TMS's own list, already filtered, and whether more
// pages follow. direct says that fetch drops nothing, so an offset can be jumped to.
func scanStrings(ctx context.Context, query StringListQuery, direct bool, fetch func(ctx context.Context, page int) ([]LiveString, bool, error)) (StringListPage, error) {
	page, skip := query.ScanPage, query.ScanSkip
	if page == 0 {
		page, skip = 1, query.Offset
		if direct {
			page, skip = query.Offset/stringScanPageSize+1, query.Offset%stringScanPageSize
		}
	}
	out := StringListPage{Strings: []LiveString{}}
	readOn := func(page, skip int) {
		out.HasMore, out.NextScanPage, out.NextScanSkip = true, &page, &skip
	}
	started := time.Now()
	for range stringScanMaxPages {
		found, more, err := fetch(ctx, page)
		if err != nil {
			return StringListPage{}, err
		}
		start := min(skip, len(found))
		take := min(query.Limit-len(out.Strings), len(found)-start)
		out.Strings = append(out.Strings, found[start:start+take]...)
		if start+take < len(found) {
			readOn(page, start+take)
			return out, nil
		}
		if !more {
			return out, nil
		}
		skip -= start
		page++
		if len(out.Strings) == query.Limit || time.Since(started) > stringScanMaxTime {
			break
		}
	}
	readOn(page, skip)
	return out, nil
}

// singleString is the list of a resource that is itself one string.
func singleString(item LiveString, query StringListQuery) StringListPage {
	page := StringListPage{Strings: []LiveString{}}
	if query.Offset == 0 && item.matches(query.Search) {
		page.Strings = append(page.Strings, item)
	}
	return page
}
