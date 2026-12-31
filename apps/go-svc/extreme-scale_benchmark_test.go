package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// The benchmarks named BenchmarkDatabaseExtreme... fill a workspace the size of a very large
// client's. "make bench-extreme" runs them. A request that fails here, such as one that takes
// longer than go-svc allows, is a result and not a broken benchmark: it is counted in failed/op,
// and the others go on.

// extremeSize is the default, or the number in the environment variable.
func extremeSize(b *testing.B, variable string, size int) int {
	b.Helper()
	value := os.Getenv(variable)
	if value == "" {
		return size
	}
	size, err := strconv.Atoi(value)
	require.NoError(b, err, variable)
	require.Positive(b, size, variable)
	return size
}

// benchmarkPeople times a request sent by this many people at the same time. Each operation is one
// request by each of them. It reports the middle and the slowest answer, and how many failed.
func benchmarkPeople(b *testing.B, name string, people int, send func() *httptest.ResponseRecorder) {
	b.Run(fmt.Sprintf("%s/people=%d", name, people), func(b *testing.B) {
		var times []time.Duration
		failed, failure := 0, ""
		for b.Loop() {
			answers := make([]*httptest.ResponseRecorder, people)
			took := make([]time.Duration, people)
			testenv.AtOnce(people, func(person int) {
				start := time.Now()
				answers[person] = send()
				took[person] = time.Since(start)
			})
			times = append(times, took...)
			for _, answer := range answers {
				require.True(b, answer.Code < http.StatusBadRequest || answer.Code >= http.StatusInternalServerError, answer.Body.String())
				if answer.Code >= http.StatusInternalServerError {
					failed++
					failure = fmt.Sprintf("%d %s", answer.Code, answer.Body)
				}
			}
		}
		slices.Sort(times)
		b.ReportMetric(float64(times[len(times)/2].Milliseconds()), "p50-ms")
		b.ReportMetric(float64(times[len(times)-1].Milliseconds()), "max-ms")
		b.ReportMetric(float64(failed)/float64(b.N), "failed/op")
		if failed > 0 {
			b.Logf("last failure: %.300s", failure)
		}
	})
}

// A project of EXTREME_STRINGS strings in many small files, and one with a single huge file.
func BenchmarkDatabaseExtremeProject(b *testing.B) {
	testenv.QuietLogs(b)
	stringCount := extremeSize(b, "EXTREME_STRINGS", 1_000_000)
	files := extremeSize(b, "EXTREME_FILES", 100_000)
	// About as many short strings as fit in the largest file go-svc takes, projectFileUploadMaxBytes.
	hugeFile := min(stringCount, 250_000)
	for _, shape := range []struct {
		name            string
		strings, inFile int
	}{
		{fmt.Sprintf("strings=%d/files=%d", stringCount, files), stringCount, max(stringCount/files, 1)},
		{fmt.Sprintf("strings=%d/files=1", hugeFile), hugeFile, hugeFile},
	} {
		b.Run(shape.name, func(b *testing.B) {
			editor, scope := editorCatTestAPI(b, "admin")
			seedLargeProjectFiles(b, scope, shape.strings, shape.inFile)
			_, err := scope.Pool.Exec(b.Context(), addFileVersionsSQL, scope.ProjectID)
			require.NoError(b, err)
			// As after the first load, which stores the word counts. BenchmarkDatabaseFirstProgress times that.
			_, err = scope.Pool.Exec(b.Context(), `update project_translation_keys set source_word_count = 6 where project_id = $1`, scope.ProjectID)
			require.NoError(b, err)
			_, err = scope.Pool.Exec(b.Context(), "vacuum analyze project_translation_keys, stored_files, repository_source_file_versions")
			require.NoError(b, err)
			pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
			editor.Pool = pool
			projects := &projectAPI{pool: pool, membership: scope.Membership("admin")}

			for _, list := range editorListRequests {
				open := func() *httptest.ResponseRecorder {
					return editorCatRequestScope(editor, scope, http.MethodGet, editorListPath(scope, list.query, shape.strings), "")
				}
				benchmarkPeople(b, list.name, 1, open)
				if list.name == "open one file" || list.name == "open all files" {
					benchmarkPeople(b, list.name, 50, open)
				}
			}
			for _, list := range editorScrollRequests {
				path := editorListPath(scope, list.query, shape.strings)
				var first struct {
					ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
				}
				require.NoError(b, json.Unmarshal(editorCatRequestScope(editor, scope, http.MethodGet, path, "").Body.Bytes(), &first))
				segments := first.ContentEditorQueue.Segments
				require.NotEmpty(b, segments)
				benchmarkPeople(b, "scroll: "+list.name, 1, func() *httptest.ResponseRecorder {
					next := fmt.Sprintf("%s&offset=%d&afterId=%s", path, len(segments), segments[len(segments)-1].ExternalStringID)
					return editorCatRequestScope(editor, scope, http.MethodGet, next, "")
				})
			}
			benchmarkPeople(b, "preview a replace", 1, func() *httptest.ResponseRecorder {
				return editorCatRequestScope(editor, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
					`{"sourcePath":"*","targetLocale":"fr","find":"Ouvrir","replace":"Voir"}`)
			})
			project := func(method, path string, body any) func() *httptest.ResponseRecorder {
				return func() *httptest.ResponseRecorder {
					return projectMutationRequest(projects, scope, method, scope.OrgPath("/projects/"+scope.ProjectID+path), body)
				}
			}
			benchmarkPeople(b, "GET locale-progress", 1, project(http.MethodGet, "/locale-progress", nil))
			benchmarkPeople(b, "GET file-progress", 1, project(http.MethodGet, "/file-progress?locale=fr", nil))
			benchmarkPeople(b, "GET files", 1, project(http.MethodGet, "/files", nil))
			benchmarkPeople(b, "GET branches", 1, project(http.MethodGet, "/branches", nil))
			round := 0
			benchmarkPeople(b, "create a branch", 1, func() *httptest.ResponseRecorder {
				round++
				return project(http.MethodPost, "/branches", map[string]any{"name": fmt.Sprintf("feature-%d", round)})()
			})
		})
	}
}

// One memory of EXTREME_MEMORY_ENTRIES entries in one language pair.
func BenchmarkDatabaseExtremeMemory(b *testing.B) {
	testenv.QuietLogs(b)
	entryCount := extremeSize(b, "EXTREME_MEMORY_ENTRIES", 2_000_000)
	b.Run(fmt.Sprintf("entries=%d", entryCount), func(b *testing.B) {
		editor, scope := editorCatTestAPI(b, "admin")
		memoryID := seedLargeMemory(b, scope, entryCount)
		_, err := scope.Pool.Exec(b.Context(), "vacuum analyze memory_entries")
		require.NoError(b, err)
		var commonWord, wholeSource string
		require.NoError(b, scope.Pool.QueryRow(b.Context(), `
			select word, (select source_text from memory_entries where memory_id = $1 and length(source_text) between 60 and 90 order by id limit 1)
			from (select unnest(string_to_array(source_text, ' ')) word from (
				select source_text from memory_entries where memory_id = $1 limit 1000) some_entries) words
			group by word order by count(*) desc limit 1`, memoryID).Scan(&commonWord, &wholeSource))
		editor.Pool, _ = testenv.PoolWithConnections(b, goSvcMaxDBConns)
		memories := &memoryAPI{pool: editor.Pool, membership: scope.Membership("admin")}

		for _, read := range []struct{ name, path string }{
			{"list memories", ""},
			{"library totals", "/totals"},
			{"open the memory", "/" + memoryID + "/entries"},
			{"search a common word", "/" + memoryID + "/entries?search=" + url.QueryEscape(commonWord)},
			{"search a whole sentence", "/" + memoryID + "/entries?search=" + url.QueryEscape(wholeSource)},
			{"review summary", "/" + memoryID + "/entries/review-summary"},
		} {
			for _, people := range []int{1, 50} {
				benchmarkPeople(b, read.name, people, func() *httptest.ResponseRecorder {
					return memoryRequest(memories, scope, http.MethodGet, scope.OrgPath("/translation-memories"+read.path), "")
				})
			}
		}
		benchmarkMemoryMatches(b, editor, scope, memoryID)
	})
}
