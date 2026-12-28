package tmscatalog

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
)

func TestCrowdinStringsCroql(t *testing.T) {
	t.Parallel()
	const language = `count of languages summary where (language = @language:"fr" and `
	const untranslated = language + `is translated) = 0`
	for want, test := range map[string]struct {
		query  StringListQuery
		files  []int
		status string
	}{
		"":                                     {query: StringListQuery{Filter: "all"}},
		"(id of file = 10 or id of file = 20)": {files: []int{10, 20}},
		"id of file = 1 and is hidden":         {files: []int{1}, query: StringListQuery{Filter: "hidden"}},
		untranslated + " and not is hidden":    {query: StringListQuery{Filter: "untranslated"}, status: "untranslated"},
		"not is hidden and " + untranslated:    {query: StringListQuery{Filter: "not_hidden"}, status: "untranslated"},
		language + "is translated and not is approved) > 0 and count of comments where (has unresolved issue) = 0": {query: StringListQuery{Filter: "needs_review"}},
		`(identifier contains "a\\b \"c\"" or text contains "a\\b \"c\"") and ` + language + "is approved) > 0": {
			query: StringListQuery{Filter: "reviewed", Search: ` a\b "c" `},
		},
		`count of comments where (has unresolved issue and issueType = "general_question") > 0`: {query: StringListQuery{Filter: "has_issues", Qualifier: "general_question"}},
		language + "has icu syntax qa issues) > 0":                                              {query: StringListQuery{Filter: "qa_issues", Qualifier: "icu_syntax"}},
		language + "has qa issues) > 0":                                                         {query: StringListQuery{Filter: "qa_issues"}},
		language + "is translated by tm) > 0":                                                   {query: StringListQuery{Filter: "machine_translated", Qualifier: "tm"}},
		language + "is auto translated) > 0":                                                    {query: StringListQuery{Filter: "machine_translated"}},
		"added between '2026-01-01 00:00:00' and '2026-01-31 23:59:59' and count of labels where (id = 3) > 0 and count of labels where (id = 7) > 0 and type is icu and " +
			untranslated + " and count of comments > 0 and count of screenshots = 0 and not is hidden": {query: StringListQuery{Advanced: &StringFilter{
			AddedFrom: "2026-01-01", AddedTo: "2026-01-31", IncludeLabelMode: "include_all", IncludeLabelIDs: []string{"3", "7", "x"},
			StringType: "icu", TranslationStatus: "untranslated", Comments: "with", Screenshots: "without", Visibility: "visible",
		}}},
		"updated >= '2026-01-01 00:00:00' and count of labels = 0 and not (count of labels where (id = 3) > 0)": {query: StringListQuery{Advanced: &StringFilter{
			UpdatedFrom: "2026-01-01", WithoutLabels: true, ExcludeLabelIDs: []string{"3"},
		}}},
		"count of labels where (id = 3 or id = 7) > 0 and count of labels where (id = 9) = 0": {query: StringListQuery{Advanced: &StringFilter{
			IncludeLabelMode: "include_any", IncludeLabelIDs: []string{"3", "7"}, ExcludeLabelMode: "exclude_any", ExcludeLabelIDs: []string{"9"},
		}}},
		// A status with the quick filters that are on beside it. The status no longer leaves queries out.
		language + `is translated and not is approved) > 0 and count of comments where (has unresolved issue) > 0 and ` + language + "is translated by mt) > 0": {
			query: StringListQuery{Filter: "needs_review", Advanced: &StringFilter{Queries: "any", MachineTranslated: "mt"}},
		},
		// Any of the filters. The search and the files still narrow the list, and each status keeps its own rule about queries.
		`id of file = 1 and (identifier contains "a" or text contains "a") and ((` + language + "is translated and not is approved) > 0 and count of comments where (has unresolved issue) = 0) or (count of labels where (id = 3) > 0 and count of labels where (id = 7) > 0) or (count of comments where (has unresolved issue) > 0))": {
			files: []int{1},
			query: StringListQuery{Search: "a", Filter: "needs_review", Advanced: &StringFilter{Match: "any", Queries: "any", IncludeLabelIDs: []string{"3", "7"}}},
		},
		"count of comments > 0":    {query: StringListQuery{Filter: "with_comments"}},
		"count of screenshots = 0": {query: StringListQuery{Filter: "all", Advanced: &StringFilter{Match: "any", Screenshots: "without"}}},
		"((" + untranslated + " and not is hidden) or (" + language + "is approved) > 0)) and count of screenshots > 0": {
			query: StringListQuery{Filter: "all", Advanced: &StringFilter{Statuses: []string{"untranslated", "reviewed", "skipped"}, Screenshots: "with"}},
		},
	} {
		test.query.Locale = "fr"
		if got := crowdinStringsCroql(test.query, test.files, test.status); got != want {
			t.Errorf("croql = %s\nwant    %s", got, want)
		}
	}
}

func stringIDs(items []LiveString) string {
	ids := make([]string, len(items))
	for i, item := range items {
		ids[i] = item.ID
	}
	return strings.Join(ids, ",")
}

// readAll follows a list's cursors as the web app does.
func readAll(t *testing.T, query StringListQuery, read func(StringListQuery) (StringListPage, error)) []string {
	t.Helper()
	pages := []string{}
	for range 20 {
		page, err := read(query)
		if err != nil {
			t.Fatal(err)
		}
		pages = append(pages, stringIDs(page.Strings))
		if !page.HasMore {
			return pages
		}
		query.Offset += len(page.Strings)
		query.ScanPage, query.ScanSkip, query.SortBucket, query.SortBucketOffset = 0, 0, 0, 0
		if page.NextScanPage != nil {
			query.ScanPage, query.ScanSkip = *page.NextScanPage, *page.NextScanSkip
		}
		if page.NextSortBucket != nil {
			query.SortBucket, query.SortBucketOffset = *page.NextSortBucket, *page.NextSortBucketOffset
		}
	}
	t.Fatalf("the list never ends: %v", pages)
	return nil
}

func TestScanStringsReadsEveryStringOnce(t *testing.T) {
	t.Parallel()
	const total = 250
	for _, direct := range []bool{true, false} {
		for _, limit := range []int{30, 100, 120, 1000} {
			fetch := func(_ context.Context, page int) ([]LiveString, bool, error) {
				found := []LiveString{}
				for i := (page - 1) * stringScanPageSize; i < min(page*stringScanPageSize, total); i++ {
					// A filtered list has gaps: nothing on page 2 matches.
					if direct || page != 2 {
						found = append(found, LiveString{ID: strconv.Itoa(i)})
					}
				}
				return found, page*stringScanPageSize < total, nil
			}
			ids := strings.Split(strings.Join(readAll(t, StringListQuery{Limit: limit}, func(query StringListQuery) (StringListPage, error) {
				return scanStrings(t.Context(), query, direct, fetch)
			}), ","), ",")
			want := total
			if !direct {
				want -= stringScanPageSize
			}
			seen := map[string]bool{}
			for _, id := range ids {
				seen[id] = true
			}
			if len(ids) != want || len(seen) != want {
				t.Errorf("direct %v, limit %d: read %d strings, %d different", direct, limit, len(ids), len(seen))
			}
			// Jumping in by offset alone lands on the same string.
			page, err := scanStrings(t.Context(), StringListQuery{Offset: 110, Limit: 1}, direct, fetch)
			wantID := map[bool]string{true: "110", false: "210"}[direct]
			if err != nil || stringIDs(page.Strings) != wantID {
				t.Errorf("direct %v: offset 110 = %v, %v", direct, page.Strings, err)
			}
		}
	}
}

func TestScanStringsStopsAtItsBudget(t *testing.T) {
	t.Parallel()
	page, err := scanStrings(t.Context(), StringListQuery{Limit: 10}, false, func(context.Context, int) ([]LiveString, bool, error) {
		return nil, true, nil
	})
	if err != nil || !page.HasMore || *page.NextScanPage != stringScanMaxPages+1 || *page.NextScanSkip != 0 {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
}

// crowdinStringsServer serves /strings: each status or plain query has its own strings.
func crowdinStringsServer(t *testing.T, serve func(query url.Values) (int, string)) StringEditor {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/projects/1/strings":
			status, body := serve(r.URL.Query())
			w.WriteHeader(status)
			_, _ = w.Write([]byte(body))
		case "/projects/1/files":
			_, _ = w.Write([]byte(`{"data":[
				{"data":{"id":8,"name":"b.json","path":"/b.json","type":"json"}},
				{"data":{"id":7,"name":"a.json","path":"/a.json","type":"json"}}]}`))
		case "/projects/1/branches", "/projects/1/directories":
			_, _ = w.Write([]byte(crowdinEmptyList))
		case "/projects/1/labels":
			_, _ = w.Write([]byte(`{"data":[{"data":{"id":3,"title":"Legal"}}]}`))
		default:
			t.Errorf("unexpected request %s", r.URL)
		}
	}))
	t.Cleanup(srv.Close)
	editor, err := NewStringEditor("crowdin", Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	return editor
}

func crowdinStringsBody(query url.Values, fileID int, ids ...int) string {
	offset, _ := strconv.Atoi(query.Get("offset"))
	limit, _ := strconv.Atoi(query.Get("limit"))
	items := []string{}
	for _, id := range ids[min(offset, len(ids)):min(offset+limit, len(ids))] {
		items = append(items, fmt.Sprintf(`{"data":{"id":%d,"fileId":%d,"identifier":"key.%d","text":"Text %d","context":"Home","type":"text","isHidden":false}}`, id, fileID, id, id))
	}
	return `{"data":[` + strings.Join(items, ",") + `]}`
}

func TestCrowdinListStrings(t *testing.T) {
	t.Parallel()
	file := File{ExternalResourceID: "7", ResourceType: "file", SourcePath: "a.json"}
	editor := crowdinStringsServer(t, func(query url.Values) (int, string) {
		if query.Get("fileId") != "7" || query.Has("croql") {
			t.Errorf("query = %v", query)
		}
		return http.StatusOK, crowdinStringsBody(query, 7, 1, 2, 3)
	})
	pages := readAll(t, StringListQuery{Locale: "fr", Limit: 2}, func(query StringListQuery) (StringListPage, error) {
		return editor.ListStrings(t.Context(), "1", file, query)
	})
	if strings.Join(pages, "|") != "1,2|3" {
		t.Fatalf("pages = %v", pages)
	}

	editor = crowdinStringsServer(t, func(url.Values) (int, string) {
		return http.StatusOK, `{"data":[{"data":{"id":9,"fileId":7,"identifier":" ","text":{"one": "Day", "other": "Days"},"context":null,"type":"icu","isHidden":true}}]}`
	})
	page, err := editor.ListStrings(t.Context(), "1", file, StringListQuery{Locale: "fr", Limit: 2})
	if err != nil || len(page.Strings) != 1 || page.Strings[0].Key != "9" || page.Strings[0].SourceText != `{"one":"Day","other":"Days"}` || !page.Strings[0].Hidden {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	if labels, err := editor.StringLabels(t.Context(), "1"); err != nil || len(labels) != 1 || labels[0] != (StringLabel{"3", "Legal"}) {
		t.Fatalf("labels, err = %v, %v", labels, err)
	}
	_, err = editor.ListStrings(t.Context(), "1", File{ExternalResourceID: "x"}, StringListQuery{Limit: 1})
	requireInputError(t, err, "invalid_crowdin_project_or_file_id")
}

func TestCrowdinListStringsUntranslatedFirst(t *testing.T) {
	t.Parallel()
	editor := crowdinStringsServer(t, func(query url.Values) (int, string) {
		croql := query.Get("croql")
		if !strings.HasPrefix(croql, "id of file = 7 and ") {
			t.Errorf("croql = %s", croql)
		}
		switch {
		case strings.Contains(croql, "is translated) = 0"):
			return http.StatusOK, crowdinStringsBody(query, 7, 1, 2, 3)
		case strings.Contains(croql, "not is approved"):
			return http.StatusOK, crowdinStringsBody(query, 7)
		default:
			return http.StatusOK, crowdinStringsBody(query, 7, 4, 5)
		}
	})
	pages := readAll(t, StringListQuery{Locale: "fr", Limit: 2, Sort: "untranslated_first"}, func(query StringListQuery) (StringListPage, error) {
		return editor.ListStrings(t.Context(), "1", File{ExternalResourceID: "7"}, query)
	})
	if strings.Join(pages, "|") != "1,2|3,4|5" {
		t.Fatalf("pages = %v", pages)
	}
}

func TestCrowdinListProjectStrings(t *testing.T) {
	t.Parallel()
	croql := ""
	status := http.StatusOK
	editor := crowdinStringsServer(t, func(query url.Values) (int, string) {
		croql = query.Get("croql")
		return status, crowdinStringsBody(query, 8, 1)
	})
	query := StringListQuery{Locale: "fr", Limit: 2}
	page, file, err := editor.ListProjectStrings(t.Context(), "1", nil, query)
	if err != nil || file.SourcePath != "a.json" || croql != "(id of file = 7 or id of file = 8)" {
		t.Fatalf("file, croql, err = %+v, %s, %v", file, croql, err)
	}
	if len(page.Strings) != 1 || page.Strings[0].SourcePath != "b.json" || page.Strings[0].ExternalResourceID != "8" || page.Strings[0].ResourceType != "file" {
		t.Fatalf("page = %+v", page)
	}
	// A string of a file outside the ones asked for is left out.
	page, _, err = editor.ListProjectStrings(t.Context(), "1", []string{"a.json"}, query)
	if err != nil || len(page.Strings) != 0 || croql != "id of file = 7" {
		t.Fatalf("page, croql, err = %+v, %s, %v", page, croql, err)
	}
	page, file, err = editor.ListProjectStrings(t.Context(), "1", []string{"gone.json"}, query)
	if err != nil || len(page.Strings) != 0 || file != nil {
		t.Fatalf("page, file, err = %+v, %v, %v", page, file, err)
	}
	status = http.StatusRequestURITooLong
	_, _, err = editor.ListProjectStrings(t.Context(), "1", nil, query)
	requireInputError(t, err, "crowdin_cat_all_files_query_too_large")
}

func TestLokaliseListStrings(t *testing.T) {
	t.Parallel()
	const keys = `{"keys":[
		{"key_id":1,"key_name":{"ios":"a","android":"a","web":"home.title","other":"a"},"filenames":{"ios":"","android":"","web":"app.json","other":""},"description":"","context":"Header","is_plural":false,"translations":[{"translation_id":5,"language_iso":"en","translation":"Welcome"}]},
		{"key_id":2,"key_name":"other","filenames":{"ios":"app.json","android":"","web":"b.json","other":""},"translations":[]},
		{"key_id":3,"key_name":"days","filenames":"app.json","is_plural":true,"translations":[]}]}`
	const list = "GET /projects/p.1/keys?filter_filenames=app.json&filter_platforms=web&filter_translation_lang_ids=640&include_translations=1&limit=100&page=1"
	editor, _ := stringsTestEditor(t, "lokalise", stringsRoutes{
		"GET /projects/p.1":           `{"project_id":"p.1","base_language_id":640,"base_language_iso":"en"}`,
		"GET /projects/p.1/languages": `{"languages":[{"lang_id":640,"lang_iso":"en"},{"lang_id":673,"lang_iso":"fr"}]}`,
		list:                          keys,
		"GET /projects/p.1/keys?filter_key_ids=1&filter_translation_lang_ids=640&include_translations=1": keys,
	})
	file := File{ExternalResourceID: "web::app.json", ResourceType: "file"}
	page, err := editor.ListStrings(t.Context(), "p.1", file, StringListQuery{Locale: "fr", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "1,3" || page.HasMore {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	first, second := page.Strings[0], page.Strings[1]
	if first.Key != "home.title" || first.SourceText != "Welcome" || deref(first.Context) != "Header" || second.SourceText != "days" || deref(second.Type) != "plural" {
		t.Fatalf("strings = %+v", page.Strings)
	}
	page, err = editor.ListStrings(t.Context(), "p.1", file, StringListQuery{Locale: "fr", Limit: 50, Search: "welc"})
	if err != nil || stringIDs(page.Strings) != "1" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	page, err = editor.ListStrings(t.Context(), "p.1", File{ExternalResourceID: "1", ResourceType: "key"}, StringListQuery{Locale: "fr", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "1" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	_, err = editor.ListStrings(t.Context(), "p.1", file, StringListQuery{Locale: "de", Limit: 50})
	requireInputError(t, err, "lokalise_target_locale_not_found")
	_, err = editor.ListStrings(t.Context(), "p.1", file, StringListQuery{Locale: "fr", Limit: 50, Filter: "has_issues"})
	requireInputError(t, err, "lokalise_cat_queue_filter_unsupported")
}

func TestPhraseListStrings(t *testing.T) {
	t.Parallel()
	const key = `{"id":"k1","name":"home.title","description":"Header","data_type":"string","tags":["x"]}`
	editor, writes := stringsTestEditor(t, "phrase", stringsRoutes{
		"GET /projects/p1/locales":      `[{"id":"l1","name":"english","code":"en","default":true},{"id":"l2","name":"french","code":"fr"}]`,
		"POST /projects/p1/keys/search": `[` + key + `,{"id":"k2","name":"home.body","data_type":"string"}]`,
		"GET /projects/p1/keys/k1":      key,
		"GET /projects/p1/translations": `[{"id":"t1","content":"Welcome","key":{"id":"k1","name":"home.title"},"locale":{"id":"l1"}}]`,
	})
	file := File{ExternalResourceID: "feature/a::u1", ResourceType: "file"}
	page, err := editor.ListStrings(t.Context(), "p1", file, StringListQuery{Locale: "fr", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "k1,k2" || page.HasMore {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	if first := page.Strings[0]; first.SourceText != "Welcome" || deref(first.Context) != "Header" || page.Strings[1].SourceText != "home.body" {
		t.Fatalf("strings = %+v", page.Strings)
	}
	requireWrites(t, *writes, recordedRequest{"POST /projects/p1/keys/search", `{"q":"uploads:u1","branch":"feature/a"}`})
	page, err = editor.ListStrings(t.Context(), "p1", file, StringListQuery{Locale: "fr", Limit: 50, Search: "welc"})
	if err != nil || stringIDs(page.Strings) != "k1" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	page, err = editor.ListStrings(t.Context(), "p1", File{ExternalResourceID: "k1", ResourceType: "key"}, StringListQuery{Locale: "fr", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "k1" || page.Strings[0].SourceText != "Welcome" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	if _, _, err := editor.ListProjectStrings(t.Context(), "p1", nil, StringListQuery{}); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("err = %v", err)
	}
}

func TestSmartlingListStrings(t *testing.T) {
	t.Parallel()
	const strs = `{"response":{"code":"SUCCESS","data":{"totalCount":2,"items":[
		{"hashcode":"h1","stringText":"Welcome","parsedStringText":"Welcome","stringVariant":"home","keys":[{"key":"/other","fileUri":"b.json"},{"key":"/home/title","fileUri":"app.json"}]},
		{"hashcode":"h2","stringText":"Bye","keys":[]}]}}}`
	editor, writes := stringsTestEditor(t, "smartling", stringsRoutes{
		"GET /strings-api/v2/projects/p1/source-strings?fileUri=app.json&limit=100&offset=0": strs,
		"GET /strings-api/v2/projects/p1/source-strings?fileUri=app.json&hashcodes=h1":       strs,
		"POST /issues-api/v2/projects/p1/issues/list":                                        `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"issueUid":"i1","string":{"hashcode":"h2","localeId":"fr-FR"},"issueStateCode":"OPENED"}]}}}`,
	})
	file := File{ExternalResourceID: "app.json", ResourceType: "file"}
	page, err := editor.ListStrings(t.Context(), "p1", file, StringListQuery{Locale: "fr-FR", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "h1,h2" || page.Strings[0].Key != "/home/title" || page.Strings[1].Key != "h2" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	page, err = editor.ListStrings(t.Context(), "p1", file, StringListQuery{Locale: "fr-FR", Limit: 50, Filter: "has_issues"})
	if err != nil || stringIDs(page.Strings) != "h2" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
	requireWrites(t, *writes, recordedRequest{"POST /issues-api/v2/projects/p1/issues/list", `{"issueStateCodes":["OPENED"],"stringFilter":{"hashcodes":["h1","h2"],"localeIds":["fr-FR"]},"limit":100,"offset":0}`})
	page, err = editor.ListStrings(t.Context(), "p1", File{ExternalResourceID: "app.json::h1", ResourceType: "key"}, StringListQuery{Locale: "fr-FR", Limit: 50})
	if err != nil || stringIDs(page.Strings) != "h1" {
		t.Fatalf("page, err = %+v, %v", page, err)
	}
}
