package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// stringsPerFile is how many strings each file of a large project holds.
const stringsPerFile = 100

// seedLargeProject fills the scope's project with files/0.json, files/1.json and so on, in main,
// with French and German translations. Every tenth string has no translation, and half of the
// others are approved. Neighbouring files repeat some source texts, as real projects do.
func seedLargeProject(tb testing.TB, scope *testenv.Scope, stringCount int) {
	tb.Helper()
	seedLargeProjectFiles(tb, scope, stringCount, stringsPerFile)
}

// seedLargeProjectFiles is seedLargeProject with another number of strings in each file.
func seedLargeProjectFiles(tb testing.TB, scope *testenv.Scope, stringCount, stringsPerFile int) {
	tb.Helper()
	exec := func(sql string, args ...any) {
		tb.Helper()
		_, err := scope.Pool.Exec(tb.Context(), sql, args...)
		require.NoError(tb, err)
	}
	exec(`update projects set source_locale = 'en', target_locales = '["fr","de"]'::jsonb where id = $1`, scope.ProjectID)
	exec(`
		insert into repository_source_files (organization_id, project_id, source_path)
		select $1, $2, 'files/' || file || '.json' from generate_series(0, ($3::int - 1) / $4::int) file`,
		scope.OrganizationID, scope.ProjectID, stringCount, stringsPerFile)
	exec(`
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, position
		)
		select $1, $2, f.id, 'screen.' || n || '.title', text, lower(text), n
		from generate_series(0, $3::int - 1) n
		cross join lateral (select case when n % 20 = 0 then 'Save changes' else 'Open the settings of product ' || n end as text) texts
		join repository_source_files f on f.project_id = $2 and f.source_path = 'files/' || (n / $4::int) || '.json'`,
		scope.OrganizationID, scope.ProjectID, stringCount, stringsPerFile)
	exec(`
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		select $1, $2, k.id, locale, 'Ouvrir ' || k.source_text, (case when k.position % 2 = 0 then 'approved' else 'draft' end)::project_translation_status
		from project_translation_keys k cross join unnest(array['fr', 'de']) locale
		where k.project_id = $2 and k.position % 10 <> 3`,
		scope.OrganizationID, scope.ProjectID)
	for _, table := range []string{"repository_source_files", "project_translation_keys", "project_translations"} {
		exec("analyze " + table)
	}
}

// seedLargeMemory attaches a memory of English and French entries to the scope's project and
// returns its ID. Sources have 4 to 20 words, and as in real text a few short words are in many of
// them. The entries are the same on every run.
func seedLargeMemory(tb testing.TB, scope *testenv.Scope, entryCount int) string {
	tb.Helper()
	return seedMemoryOfWords(tb, scope, entryCount, 20_000)
}

// seedMemoryOfWords is seedLargeMemory with sources of about vocabulary different words. The fewer
// there are, the more entries share words with a string.
func seedMemoryOfWords(tb testing.TB, scope *testenv.Scope, entryCount, vocabulary int) string {
	tb.Helper()
	memoryID := scope.MustMemory(tb, "", "Large TM")
	mustAttachMemory(tb, scope, scope.ProjectID, memoryID)
	_, err := scope.Pool.Exec(tb.Context(), `
		with vocabulary as materialized (
			select rank, translate(left(md5(rank::text), 2 + least(9, ln(rank + 1)::int)), '0123456789', 'ghijklmnop') as word
			from generate_series(0, $4::int) rank
		), picks as (
			select n, i, floor($4::int * power((hashtext(n || ':' || i) & 1048575) / 1048576.0, 4))::int as rank
			from generate_series(1, $3::int) n
			cross join generate_series(1, 20) i
			where i <= 4 + (n * 7919::bigint) % 17
		), sources as (
			select n, string_agg(word, ' ' order by i) as source
			from picks join vocabulary using (rank)
			group by n
		)
		insert into memory_entries (
			memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
			provenance, created_by_user_id, metadata
		)
		select $1, 'en', 'fr', source, source, 'x' || n, 'manual', $2, jsonb_build_object('segmentKey', 'key.' || n)
		from sources`, memoryID, scope.UserID, entryCount, vocabulary)
	require.NoError(tb, err)
	return memoryID
}

// editorListRequests are the ways the editor asks for its list.
var editorListRequests = []struct{ name, query string }{
	{"open one file", "sourcePath=files/0.json"},
	{"open all files", "sourcePath=*"},
	{"open the last page", "sourcePath=*&offset=%[1]d"},
	{"group", "sourcePath=*&grouped=true"},
	{"search", "sourcePath=*&search=settings"},
	{"sort by untranslated", "sourcePath=*&queueSort=untranslated_first"},
	{"sort by last updated", "sourcePath=*&queueSort=updated_desc"},
	{"sort by source text", "sourcePath=*&queueSort=source_text_asc"},
	{"sort by translation", "sourcePath=*&queueSort=target_text_asc"},
	{"sort by translation length", "sourcePath=*&queueSort=target_length_desc"},
	{"sort by inline tags", "sourcePath=*&queueSort=inline_tags_desc"},
	{"group and sort by translation", "sourcePath=*&grouped=true&queueSort=target_text_asc"},
	{"filter by untranslated", "sourcePath=*&queueFilter=untranslated"},
	{"search whole words", "sourcePath=*&search=settings&queueAdvanced=" + url.QueryEscape(`{"wholeWord":true}`)},
	{"search a regular expression", "sourcePath=*&search=" + url.QueryEscape(`settings?\b.*\d$`) + "&queueAdvanced=" + url.QueryEscape(`{"regex":true}`)},
	{"filter by repeated", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"repetitions":"repeated"}`)},
	{"filter by not repeated", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"repetitions":"not_repeated"}`)},
	{"filter by only numbers", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"numbers":"only"}`)},
	{"filter by not only numbers", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"numbers":"not_only"}`)},
	{"filter by inline tags", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"inlineTags":"with"}`)},
	{"filter by no inline tags", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"inlineTags":"without"}`)},
	{"filter by memory match", "sourcePath=*&queueAdvanced=" + url.QueryEscape(`{"memoryMatchFrom":85,"memoryMatchTo":94}`)},
	{"match any filter", "sourcePath=*&queueFilter=untranslated&queueAdvanced=" + url.QueryEscape(`{"match":"any","comments":"with","statuses":["needs_review"],"qaIssues":"with"}`)},
}

// editorScrollRequests are lists that the editor reads on from the last string it has.
var editorScrollRequests = []struct{ name, query string }{
	{"all files", "sourcePath=*"},
	{"search", "sourcePath=*&search=settings"},
	{"filter by untranslated", "sourcePath=*&queueFilter=untranslated"},
	{"match any filter", "sourcePath=*&queueFilter=untranslated&queueAdvanced=" + url.QueryEscape(`{"match":"any","comments":"with","statuses":["needs_review"],"qaIssues":"with"}`)},
}

func editorListPath(scope *testenv.Scope, query string, stringCount int) string {
	if strings.Contains(query, "%[1]d") {
		query = fmt.Sprintf(query, stringCount-editorCatDefaultLimit)
	}
	return editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&includeTargets=true&"+query)
}

// maxStatementsForARead is above what any request below needs, and below one query for each file
// or for each string of a page.
const maxStatementsForARead = 25

// maxRoundTripsForAList is how often an unfiltered list waits for the database. The reads that do
// not need each other's rows go together, because go-svc reaches the database across a network.
const maxRoundTripsForAList = 9

func TestOpeningAListTakesFewRoundTrips(t *testing.T) {
	const stringCount = 2 * stringsPerFile
	editor, scope := editorCatTestAPI(t, "admin")
	seedLargeProject(t, scope, stringCount)
	pool, statements := testenv.PoolWithConnections(t, goSvcMaxDBConns)
	editor.Pool = pool
	for _, query := range []string{"sourcePath=files/0.json", "sourcePath=*"} {
		count := statements.During(func() {
			rec := editorCatRequestScope(editor, scope, http.MethodGet, editorListPath(scope, query, stringCount), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		})
		require.LessOrEqual(t, count.RoundTrips, maxRoundTripsForAList, query)
	}
}

// A page far from the start is found another way, and must continue where the page before it ended.
func TestDeepPageContinuesTheList(t *testing.T) {
	const stringCount, overlap = editorCatDeepOffset + 30, 20
	for _, shape := range []struct {
		name, sourcePath string
		inFile           int
	}{
		{"all files", "*", stringsPerFile},
		{"one file", "files/0.json", stringCount},
	} {
		t.Run(shape.name, func(t *testing.T) {
			editor, scope := editorCatTestAPI(t, "admin")
			seedLargeProjectFiles(t, scope, stringCount, shape.inFile)
			page := func(offset int) (keys []string, total int) {
				rec := editorCatRequestScope(editor, scope, http.MethodGet,
					editorListPath(scope, fmt.Sprintf("sourcePath=%s&limit=50&offset=%d", shape.sourcePath, offset), stringCount), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				var body struct {
					ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
				for _, segment := range body.ContentEditorQueue.Segments {
					keys = append(keys, segment.Key)
				}
				return keys, body.ContentEditorQueue.Pagination.TotalCount
			}
			before, total := page(editorCatDeepOffset - overlap)
			require.Len(t, before, 50)
			require.Equal(t, stringCount, total)
			deep, total := page(editorCatDeepOffset)
			require.Equal(t, before[overlap:], deep)
			require.Equal(t, stringCount, total)
		})
	}
}

// One query for each string or file passes the other tests, and is slow only where each query
// crosses a network.
func TestReadsOfALargeProjectSendFewStatements(t *testing.T) {
	const stringCount = 30 * stringsPerFile
	editor, scope := editorCatTestAPI(t, "admin")
	seedLargeProject(t, scope, stringCount)
	pool, statements := testenv.PoolWithConnections(t, goSvcMaxDBConns)
	editor.Pool = pool
	projects := &projectAPI{pool: pool, membership: scope.Membership("admin")}

	check := func(name string, send func() *httptest.ResponseRecorder) {
		t.Run(name, func(t *testing.T) {
			count := statements.During(func() {
				rec := send()
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			})
			require.LessOrEqual(t, count.Sent, maxStatementsForARead)
		})
	}
	for _, list := range editorListRequests {
		check(list.name, func() *httptest.ResponseRecorder {
			return editorCatRequestScope(editor, scope, http.MethodGet, editorListPath(scope, list.query, stringCount), "")
		})
	}
	check("preview a replace", func() *httptest.ResponseRecorder {
		return editorCatRequestScope(editor, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
			`{"sourcePath":"*","targetLocale":"fr","find":"Ouvrir","replace":"Voir"}`)
	})
	for _, path := range []string{"/files", "/branches"} {
		check("GET "+path, func() *httptest.ResponseRecorder {
			return projectMutationRequest(projects, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+path), nil)
		})
	}
}

// seedLargeQaScan adds a finished, scored scan of the scope's project and returns its ID. It has
// about one finding for each translation, of every kind that the score treats differently: missing
// translations, wrong terms that repeat, errors that repeat only on the same source text, and
// errors marked by AI, some of which repeat what a check found. Every fiftieth finding is linked
// to a query. The project must come from seedLargeProject.
func seedLargeQaScan(tb testing.TB, scope *testenv.Scope, findingCount int) string {
	tb.Helper()
	exec := func(sql string, args ...any) {
		tb.Helper()
		_, err := scope.Pool.Exec(tb.Context(), sql, args...)
		require.NoError(tb, err)
	}
	runID := uuid.NewString()
	exec(`update projects set qa_scoring_policy = '{"enabled":true,"passThreshold":80}'::jsonb where id = $1`, scope.ProjectID)
	exec(`
		insert into translation_qa_runs (
			id, organization_id, project_id, trigger, status, finding_count, error_count, warning_count, summary, completed_at
		) values ($1, $2, $3, 'manual', 'succeeded', $4, $4, 0, '{"quality":{"version":3,"model":"mqm","threshold":80,"passed":true,
			"byLocale":{"fr":{"wordCount":500000},"de":{"wordCount":500000}}}}'::jsonb, now())`,
		runID, scope.OrganizationID, scope.ProjectID, findingCount)
	exec(`
		insert into translation_qa_findings (
			run_id, organization_id, project_id, translation_key_id, translation_id, source_path, key, target_locale,
			check_type, severity, category, message, related_tokens, source_text, target_text,
			origin, mqm_dimension, mqm_subcategory, mqm_severity, span_start, span_end
		)
		select $1, $2, $3, k.id, t.id, f.source_path, k.key, locale,
			kind.check_type, 'error', 'qa', kind.message, kind.tokens, k.source_text, coalesce(t.text, ''),
			kind.origin, kind.dimension, kind.subcategory, kind.severity, kind.span_start, kind.span_end
		from project_translation_keys k
		join repository_source_files f on f.id = k.repository_source_file_id
		cross join unnest(array['fr', 'de']) locale
		left join project_translations t on t.translation_key_id = k.id and t.target_locale = locale
		join lateral (values
			('not_localized', 'Target is empty', '[]'::jsonb, 'automatic', null, null, null, null::int, null::int, t.id is null),
			('glossary_violation', 'Use the approved term', jsonb_build_array('Term' || k.position / 10 % 400), 'automatic', null, null, null, null, null,
				t.id is not null and k.position % 10 in (0, 1, 2)),
			('numbers_mismatch', 'Numbers differ', jsonb_build_array(k.position::text), 'automatic', null, null, null, null, null,
				t.id is not null and k.position % 10 in (4, 5, 6)),
			('spelling', 'Check the spelling', jsonb_build_array('Ouvrir'), 'automatic', null, null, null, null, null,
				t.id is not null and k.position % 10 in (7, 8)),
			('quality_estimate', 'Misspelled word', '[]'::jsonb, 'ai', 'linguistic_conventions', 'spelling', 'minor', 0, 6,
				t.id is not null and k.position % 10 in (8, 9))
		) kind(check_type, message, tokens, origin, dimension, subcategory, severity, span_start, span_end, found) on kind.found
		where k.project_id = $3 and k.branch_name = 'main'
		order by k.position, locale
		limit $4`, runID, scope.OrganizationID, scope.ProjectID, findingCount)
	exec(`
		insert into issue_sheet_issues (organization_id, project_id, number, identifier, title, issue_type, metadata)
		select $1, $2, n, 'QA-' || n, 'Fix this finding', 'qa_failure', jsonb_build_object('qaFinding', jsonb_build_object('findingId', id, 'runId', run_id))
		from (select id, run_id, row_number() over (order by key, id) n from translation_qa_findings where run_id = $3) findings
		where n % 50 = 0`, scope.OrganizationID, scope.ProjectID, runID)
	for _, table := range []string{"translation_qa_runs", "translation_qa_findings", "issue_sheet_issues"} {
		exec("analyze " + table)
	}
	return runID
}
