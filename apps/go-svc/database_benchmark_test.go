package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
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
			pool, statements := testenv.PoolWithConnections(b, goSvcMaxDBConns)
			api.Pool = pool
			for _, list := range editorListRequests {
				b.Run(list.name, func(b *testing.B) {
					var count testenv.StatementCount
					for b.Loop() {
						count = statements.During(func() {
							rec := editorCatRequestScope(api, scope, http.MethodGet, editorListPath(scope, list.query, stringCount), "")
							require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
						})
					}
					// The database is next to the benchmark, and across a network from go-svc. Each
					// round trip adds that distance to the time.
					b.ReportMetric(float64(count.RoundTrips), "round-trips/op")
				})
			}
		})
	}
}

// Each operation is one file opened by every person at the same time. With more people than
// connections, some wait for a connection. Run it with a network delay in front of the database, as
// go-svc has, because each round trip holds a connection for that long.
func BenchmarkDatabaseEditorOpenAtOnce(b *testing.B) {
	testenv.QuietLogs(b)
	api, scope := editorCatTestAPI(b, "admin")
	seedLargeProject(b, scope, 10_000)
	for _, people := range []int{4, 16, 32} {
		for _, connections := range []int32{4, 8, goSvcMaxDBConns, 2 * goSvcMaxDBConns} {
			b.Run(fmt.Sprintf("people=%d/connections=%d", people, connections), func(b *testing.B) {
				pool, _ := testenv.PoolWithConnections(b, connections)
				task := &editorCatAPI{Pool: pool, membership: api.membership}
				for b.Loop() {
					answers := make([]*httptest.ResponseRecorder, people)
					testenv.AtOnce(people, func(person int) {
						answers[person] = editorCatRequestScope(task, scope, http.MethodGet,
							editorListPath(scope, "sourcePath=files/0.json", 10_000), "")
					})
					for _, rec := range answers {
						require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
					}
				}
			})
		}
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

// A new branch starts as a copy of all strings and translations of main.
func BenchmarkDatabaseBranchCreate(b *testing.B) {
	testenv.QuietLogs(b)
	for _, stringCount := range []int{10_000, 100_000} {
		b.Run(fmt.Sprintf("strings=%d", stringCount), func(b *testing.B) {
			_, scope := editorCatTestAPI(b, "admin")
			seedLargeProject(b, scope, stringCount)
			pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
			api := &projectAPI{pool: pool, membership: scope.Membership("admin")}
			branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
			round := 0
			for b.Loop() {
				round++
				created := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": fmt.Sprintf("feature-%d", round)})
				require.Equal(b, http.StatusCreated, created.Code, created.Body.String())
				require.Contains(b, created.Body.String(), fmt.Sprintf(`"keyCount":%d`, stringCount))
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
	for _, path := range []string{"/locale-progress", "/file-progress?locale=fr", "/file-progress"} {
		b.Run(fmt.Sprintf("strings=%d%s", stringCount, path), func(b *testing.B) {
			for b.Loop() {
				progressRequest(b, scope, pool, path)
			}
		})
	}
}

// Each operation is the first progress read after a job translated one file into one of 14 languages,
// or every file into all of them. The one file has half of the project's strings and the others are in
// small files, so that Postgres looks the translations up string by string, as it does in production.
func BenchmarkDatabaseProgressAfterJob(b *testing.B) {
	testenv.QuietLogs(b)
	const stringCount = 20_000
	_, scope := editorCatTestAPI(b, "admin")
	seedLargeProjectFiles(b, scope, stringCount, 100)
	exec := func(sql string) {
		b.Helper()
		_, err := scope.Pool.Exec(b.Context(), sql, scope.ProjectID)
		require.NoError(b, err)
	}
	exec(`
		update project_translation_keys set source_word_count = 5, repository_source_file_id = case when position < 10000 then
			(select id from repository_source_files where project_id = $1 and source_path = 'files/0.json')
			else repository_source_file_id end
		where project_id = $1`)
	exec(`
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		select t.organization_id, t.project_id, t.translation_key_id, 'l' || n, t.text, t.status
		from project_translations t, generate_series(1, 12) n where t.project_id = $1 and t.target_locale = 'fr'`)
	exec(`update projects set target_locales = '["fr","de"]'::jsonb || (select jsonb_agg('l' || n) from generate_series(1, 12) n) where id = $1`)
	for _, table := range []string{"project_translation_keys", "project_translations"} {
		_, err := scope.Pool.Exec(b.Context(), "analyze "+table)
		require.NoError(b, err)
	}

	pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
	api := &projectAPI{pool: pool, membership: scope.Membership("admin")}
	require.NoError(b, api.recountProgress(b.Context(), scope.OrganizationID, scope.ProjectID))
	// The mark stays, so that every operation counts the language again.
	api.savingProgress.Store(true)
	for _, job := range []struct{ name, files string }{
		{"one file and language", `f.source_path = 'files/0.json' and locale = 'l9'`},
		{"every file and language", `true`},
	} {
		exec(`delete from translation_progress_marks where project_id = $1`)
		exec(`
			insert into translation_progress_marks (project_id, branch_name, file_id, target_locale)
			select f.project_id, f.branch_name, f.id, locale
			from projects p join repository_source_files f on f.project_id = p.id, jsonb_array_elements_text(p.target_locales) locale
			where p.id = $1 and ` + job.files)
		for _, path := range []string{"/locale-progress", "/file-progress?locale=l9", "/file-progress?locale=de"} {
			b.Run(fmt.Sprintf("strings=%d/%s%s", stringCount, job.name, path), func(b *testing.B) {
				for b.Loop() {
					rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+path))
					require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
				}
			})
		}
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

func BenchmarkDatabaseQaReport(b *testing.B) {
	testenv.QuietLogs(b)
	for _, findingCount := range []int{10_000, 100_000} {
		b.Run(fmt.Sprintf("findings=%d", findingCount), func(b *testing.B) {
			api, scope := qaReportTestAPI(b, "admin")
			// Two languages with about 1.1 findings for each string and language.
			seedLargeProject(b, scope, findingCount/2)
			runID := seedLargeQaScan(b, scope, findingCount)
			api.pool, _ = testenv.PoolWithConnections(b, goSvcMaxDBConns)

			send := func(b *testing.B, method, path, body string) {
				b.Helper()
				rec := qaReportRequest(api, scope, method, path, body)
				require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
			}
			findings := scope.OrgPath("/qa-reports/findings?limit=100&offset=")
			for _, read := range []struct{ name, path string }{
				{"list first page", findings + "0"},
				{"list last page", fmt.Sprintf("%s%d", findings, findingCount-100)},
				{"filter by check", findings + "0&checkType=glossary_violation&locale=fr"},
				{"open the scan", scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/" + runID)},
			} {
				b.Run(read.name, func(b *testing.B) {
					for b.Loop() {
						send(b, http.MethodGet, read.path, "")
					}
				})
			}

			// The scan above has errors only. In this one, one finding in a hundred is an error.
			setSeverity := func(errors int) {
				_, err := scope.Pool.Exec(b.Context(), `update translation_qa_findings
					set severity = case when abs(hashtext(id::text)) % 100 < $2 then 'error' else 'warning' end where run_id = $1`, runID, errors)
				require.NoError(b, err)
				_, err = scope.Pool.Exec(b.Context(), "vacuum analyze translation_qa_findings")
				require.NoError(b, err)
			}
			setSeverity(1)
			b.Run("list first page with few errors", func(b *testing.B) {
				for b.Loop() {
					send(b, http.MethodGet, findings+"0", "")
				}
			})
			setSeverity(100)

			// As after a deployment or a scan, when the task has not read this scan before.
			b.Run("list first page of an unread scan", func(b *testing.B) {
				for b.Loop() {
					task := &qaReportAPI{pool: api.pool, membership: api.membership}
					rec := qaReportRequest(task, scope, http.MethodGet, findings+"0", "")
					require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
				}
			})

			// The QA pages' exports read their findings page by page, up to 20,000 of them.
			for _, export := range []struct{ name, path string }{
				{"export the scorecard", scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/" + runID + "?status=all&limit=1000&offset=")},
				{"export the workspace", scope.OrgPath("/qa-reports/findings?status=all&limit=1000&offset=")},
			} {
				b.Run(export.name, func(b *testing.B) {
					for b.Loop() {
						for offset := 0; offset < min(findingCount, 20_000); offset += qaFindingsMaxLimit {
							send(b, http.MethodGet, export.path+strconv.Itoa(offset), "")
						}
					}
				})
			}

			for _, count := range []int{1, 100} {
				b.Run(fmt.Sprintf("ignore/findings=%d", count), func(b *testing.B) {
					var ids []string
					require.NoError(b, scope.Pool.QueryRow(b.Context(), `select array_agg(id::text) from (
						select id from translation_qa_findings where run_id = $1 order by id limit $2) f`, runID, count).Scan(&ids))
					encoded, err := json.Marshal(ids)
					require.NoError(b, err)
					round := 0
					for b.Loop() {
						// Ignore in odd rounds and reopen in even ones, so that every round writes.
						round++
						status := []string{"open", "ignored"}[round%2]
						send(b, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
							fmt.Sprintf(`{"findingIds":%s,"status":"%s","reason":"Correct as it is"}`, encoded, status))
					}
				})
			}

			// The part of finishing a scan that go-svc does. The web app carries reviews over.
			b.Run("score a finished scan", func(b *testing.B) {
				body := fmt.Sprintf(`{"organizationId":"%s","projectId":"%s","runId":"%s","wordCountByLocale":{"fr":500000,"de":500000},"totalWordCountByLocale":{"fr":500000,"de":500000}}`,
					scope.OrganizationID, scope.ProjectID, runID)
				for b.Loop() {
					rec := httptest.NewRecorder()
					api.internalScore(rec, httptest.NewRequest(http.MethodPost, "/internal/qa/score", strings.NewReader(body)))
					require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
				}
			})
		})
	}
}

// The matches for one string and for a page of the grid, from a memory of 200,000 entries in one
// language, next to another workspace's memory of the same size. Every fourth string's source is
// in the memory as it is, and the others are changed.
func BenchmarkDatabaseEditorMemoryMatches(b *testing.B) {
	testenv.QuietLogs(b)
	const entryCount = 200_000
	_, other := editorCatTestAPI(b, "translator")
	seedLargeMemory(b, other, entryCount)
	api, scope := editorCatTestAPI(b, "translator")
	memoryID := seedLargeMemory(b, scope, entryCount)
	_, err := scope.Pool.Exec(b.Context(), "vacuum analyze memory_entries")
	require.NoError(b, err)
	benchmarkMemoryMatches(b, api, scope, memoryID)
}

// The matches from a memory of 30,000 entries, for strings that share words with few entries and with
// most of them. As after a translation job, some entries are new: the word index has not merged them
// yet, so each search of it also reads them one by one.
func BenchmarkDatabaseEditorMemorySearch(b *testing.B) {
	testenv.QuietLogs(b)
	for _, memory := range []struct {
		name       string
		vocabulary int
	}{{"varied words", 20_000}, {"repeated words", 200}} {
		b.Run(memory.name, func(b *testing.B) {
			_, other := editorCatTestAPI(b, "translator")
			api, scope := editorCatTestAPI(b, "translator")
			memoryID := seedMemoryOfWords(b, scope, 30_000, memory.vocabulary)
			_, err := scope.Pool.Exec(b.Context(), "vacuum analyze memory_entries")
			require.NoError(b, err)
			// Few enough that autovacuum does not merge them while the benchmark runs.
			seedMemoryOfWords(b, other, 2_500, memory.vocabulary)
			benchmarkMemoryMatches(b, api, scope, memoryID)
		})
	}
}

// benchmarkMemoryMatches times the matches for one string and for a page of the grid. The memory must
// come from seedLargeMemory.
func benchmarkMemoryMatches(b *testing.B, api *editorCatAPI, scope *testenv.Scope, memoryID string) {
	b.Helper()
	rows, err := scope.Pool.Query(b.Context(), `
		select source_text from memory_entries where memory_id = $1 order by hashtext(source_text), id limit $2`,
		memoryID, 4*editorCatTmBestMatchMaxSegments)
	require.NoError(b, err)
	sources, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(b, err)
	segments := make([]editorCatTmBestMatchSegment, len(sources))
	for i, source := range sources {
		if i%4 != 0 {
			source += " changed"
		}
		segments[i] = editorCatTmBestMatchSegment{ExternalStringID: fmt.Sprintf("s%d", i), SourceText: source}
	}
	pool, _ := testenv.PoolWithConnections(b, goSvcMaxDBConns)
	api.Pool = pool
	request := func(b *testing.B, path string, payload any) {
		b.Helper()
		body, err := json.Marshal(payload)
		require.NoError(b, err)
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/"+path), string(body))
		require.Equal(b, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(b, rec.Body.String(), "matchPercent")
	}

	b.Run("one string", func(b *testing.B) {
		// The strings differ a lot in length, so each operation asks for ten.
		for b.Loop() {
			for _, segment := range segments[:10] {
				request(b, "concordance", map[string]string{"sourceLocale": "en", "targetLocale": "fr", "sourceText": segment.SourceText})
			}
		}
	})
	b.Run("a page of the grid", func(b *testing.B) {
		for page := 0; b.Loop(); page++ {
			start := page % 4 * editorCatTmBestMatchMaxSegments
			request(b, "tm-best-matches", editorCatTmBestMatchesBody{
				SourceLocale: "en", TargetLocale: "fr", Segments: segments[start : start+editorCatTmBestMatchMaxSegments],
			})
		}
	})
}
