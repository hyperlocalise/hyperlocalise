package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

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

// editorListRequests are the ways the editor asks for its list.
var editorListRequests = []struct{ name, query string }{
	{"open one file", "sourcePath=files/0.json"},
	{"open all files", "sourcePath=*"},
	{"open the last page", "sourcePath=*&offset=%[1]d"},
	{"group", "sourcePath=*&grouped=true"},
	{"search", "sourcePath=*&search=settings"},
	{"sort by untranslated", "sourcePath=*&queueSort=untranslated_first"},
	{"sort by last updated", "sourcePath=*&queueSort=updated_desc"},
	{"filter by untranslated", "sourcePath=*&queueFilter=untranslated"},
}

func editorListPath(scope *testenv.Scope, query string, stringCount int) string {
	if strings.Contains(query, "%") {
		query = fmt.Sprintf(query, stringCount-editorCatDefaultLimit)
	}
	return editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&includeTargets=true&"+query)
}

// A page of a large project must need no more statements than a page of a small one. One query for
// each string or file passes the other tests, and is slow only where each query crosses a network.
func TestReadsSendTheSameStatementsForALargerProject(t *testing.T) {
	// Both sizes fill a page in every list, the untranslated ones included.
	const small, large = 6 * stringsPerFile, 24 * stringsPerFile
	type count struct {
		request string
		testenv.StatementCount
	}
	countAll := func(stringCount int) []count {
		editor, scope := editorCatTestAPI(t, "admin")
		seedLargeProject(t, scope, stringCount)
		pool, statements := testenv.PoolWithConnections(t, goSvcMaxDBConns)
		editor.Pool = pool
		projects := &projectAPI{pool: pool, membership: scope.Membership("admin")}

		var counts []count
		add := func(name string, send func() *httptest.ResponseRecorder) {
			counts = append(counts, count{name, statements.During(func() {
				rec := send()
				require.Equal(t, http.StatusOK, rec.Code, "%s: %s", name, rec.Body.String())
			})})
		}
		for _, list := range editorListRequests {
			add(list.name, func() *httptest.ResponseRecorder {
				return editorCatRequestScope(editor, scope, http.MethodGet, editorListPath(scope, list.query, stringCount), "")
			})
		}
		add("preview a replace", func() *httptest.ResponseRecorder {
			return editorCatRequestScope(editor, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
				`{"sourcePath":"*","targetLocale":"fr","find":"Ouvrir","replace":"Voir"}`)
		})
		for _, path := range []string{"/files", "/branches"} {
			add("GET "+path, func() *httptest.ResponseRecorder {
				return projectMutationRequest(projects, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+path), nil)
			})
		}
		return counts
	}
	require.Equal(t, countAll(small), countAll(large))
}
