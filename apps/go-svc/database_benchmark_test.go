package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// The benchmarks named BenchmarkDatabase... need Postgres. "make bench-database" runs them, each
// with the number of connections that one production task has.

func BenchmarkDatabaseEditorList(b *testing.B) {
	testenv.QuietLogs(b)
	for _, stringCount := range []int{10_000, 100_000} {
		b.Run(fmt.Sprintf("strings=%d", stringCount), func(b *testing.B) {
			api, scope := editorCatTestAPI(b, "admin")
			seedLargeProject(b, scope, stringCount)
			api.Pool, _ = testenv.PoolWithConnections(b, goSvcMaxDBConns)
			for _, list := range editorListRequests {
				b.Run(list.name, func(b *testing.B) {
					for b.Loop() {
						rec := editorCatRequestScope(api, scope, http.MethodGet, editorListPath(scope, list.query, stringCount), "")
						require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
					}
				})
			}
		})
	}
}

// Each operation is one save or approval by every person at the same time.
func BenchmarkDatabaseEditorSave(b *testing.B) {
	testenv.QuietLogs(b)
	api, scope := editorCatTestAPI(b, "admin")
	seedLargeProject(b, scope, 10_000)
	api.Pool, _ = testenv.PoolWithConnections(b, goSvcMaxDBConns)
	var keys []string
	require.NoError(b, scope.Pool.QueryRow(b.Context(), `
		select array_agg(id::text order by position) from project_translation_keys
		where project_id = $1 and position < $2`, scope.ProjectID, stringsPerFile).Scan(&keys))

	send := func(method, route, body string) *httptest.ResponseRecorder {
		return editorCatRequestScope(api, scope, method, editorCatPathFor(scope, "/files/detail/cat"+route), body)
	}
	for _, people := range []int{1, 4, 16} {
		run := func(name string, request func(round, person int) *httptest.ResponseRecorder) {
			b.Run(fmt.Sprintf("%s/people=%d", name, people), func(b *testing.B) {
				round := 0
				for b.Loop() {
					round++
					answers := make([]*httptest.ResponseRecorder, people)
					testenv.AtOnce(people, func(person int) { answers[person] = request(round, person) })
					for _, rec := range answers {
						require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
					}
				}
			})
		}
		run("save", func(round, person int) *httptest.ResponseRecorder {
			return send(http.MethodPost, "/translations", fmt.Sprintf(
				`{"sourcePath":"files/0.json","targetLocale":"fr","externalStringId":"%s","text":"Bonjour %d de %d"}`, keys[person], round, people))
		})
		// Approve in odd rounds and take the approval back in even ones, so that every round writes.
		run("approve", func(round, person int) *httptest.ResponseRecorder {
			status := []string{"needs_review", "approved"}[round%2]
			return send(http.MethodPatch, "/translations/status", fmt.Sprintf(
				`{"sourcePath":"files/0.json","targetLocale":"fr","externalStringId":"%s","status":"%s"}`, keys[person], status))
		})
	}
}

// The branch holds a copy of all strings, and each operation merges the changed ones into main.
func BenchmarkDatabaseBranchMerge(b *testing.B) {
	testenv.QuietLogs(b)
	for _, changed := range []int{500, 4_000} {
		b.Run(fmt.Sprintf("changed=%d", changed), func(b *testing.B) {
			_, scope := editorCatTestAPI(b, "admin")
			seedLargeProject(b, scope, 10_000)
			pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
			api := &projectAPI{pool: pool, membership: scope.Membership("admin")}
			branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
			round := 0
			for b.Loop() {
				b.StopTimer()
				round++
				branch := fmt.Sprintf("feature-%d", round)
				created := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": branch})
				require.Equal(b, http.StatusCreated, created.Code, created.Body.String())
				text := fmt.Sprintf("Reworded %d ", round)
				_, err := scope.Pool.Exec(b.Context(), `
					update project_translation_keys set source_text = $3 || key, normalized_source_text = lower($3 || key)
					where project_id = $1 and branch_name = $2 and position < $4`, scope.ProjectID, branch, text, changed)
				require.NoError(b, err)
				b.StartTimer()

				merged := projectMutationRequest(api, scope, http.MethodPost, branches+"/"+branch+"/merge", map[string]any{"strategy": "use_branch"})

				b.StopTimer()
				require.Equal(b, http.StatusOK, merged.Code, merged.Body.String())
				var reworded int
				require.NoError(b, scope.Pool.QueryRow(b.Context(), `
					select count(*) from project_translation_keys
					where project_id = $1 and branch_name = 'main' and starts_with(source_text, $2)`, scope.ProjectID, text).Scan(&reworded))
				require.Equal(b, changed, reworded)
				b.StartTimer()
			}
		})
	}
}

func progressRequest(b *testing.B, scope *testenv.Scope, pool *pgxpool.Pool, path string) {
	b.Helper()
	api := &projectAPI{pool: pool, membership: scope.Membership("admin")}
	rec := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+path), nil)
	require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
}

func BenchmarkDatabaseProgress(b *testing.B) {
	testenv.QuietLogs(b)
	const stringCount = 100_000
	_, scope := editorCatTestAPI(b, "admin")
	seedLargeProject(b, scope, stringCount)
	// As after the first load, which stores the word counts.
	_, err := scope.Pool.Exec(b.Context(), `update project_translation_keys set source_word_count = 5 where project_id = $1`, scope.ProjectID)
	require.NoError(b, err)
	pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
	for _, path := range []string{"/locale-progress", "/file-progress?locale=fr"} {
		b.Run(fmt.Sprintf("strings=%d%s", stringCount, path), func(b *testing.B) {
			for b.Loop() {
				progressRequest(b, scope, pool, path)
			}
		})
	}
}

// The first load of a new project counts the words of every string.
func BenchmarkDatabaseFirstProgress(b *testing.B) {
	testenv.QuietLogs(b)
	const stringCount = 100_000
	b.Run(fmt.Sprintf("strings=%d", stringCount), func(b *testing.B) {
		pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
		for b.Loop() {
			b.StopTimer()
			_, scope := editorCatTestAPI(b, "admin")
			seedLargeProject(b, scope, stringCount)
			b.StartTimer()
			progressRequest(b, scope, pool, "/locale-progress")
		}
	})
}
