package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseExtreme fills a workspace the size of a very large client's and times what an
// integration asks of it. "make bench-extreme" runs it. A request that fails, or takes longer than
// writeTimeout and so would never reach the client, is a result and not a broken benchmark: it is
// counted in failed/op, and the others go on.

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

// extremeWorkspace is a workspace that BenchmarkDatabaseExtreme filled.
type extremeWorkspace struct {
	dbFixture
	strings, files                 int
	memory, glossary               string
	memoryEntries, glossaryEntries int
}

// The change log triggers only slow the setup down.
const (
	extremeSetupStart = `ALTER TABLE project_translation_keys DISABLE TRIGGER USER;
		ALTER TABLE project_translations DISABLE TRIGGER USER;`
	extremeSetupEnd = `ALTER TABLE project_translation_keys ENABLE TRIGGER USER;
		ALTER TABLE project_translations ENABLE TRIGGER USER;`
)

// seedExtremeStrings adds the project's files, its strings, and French and German translations of
// nine strings in ten. The strings were last changed one after another, a second apart.
func (w extremeWorkspace) seedExtremeStrings(b *testing.B) {
	b.Helper()
	inFile := max(w.strings/w.files, 1)
	tx, err := w.pool.Begin(b.Context())
	require.NoError(b, err)
	defer func() { _ = tx.Rollback(b.Context()) }()
	for _, statement := range []struct {
		sql  string
		args []any
	}{
		{sql: extremeSetupStart},
		{
			`INSERT INTO repository_source_files (organization_id, project_id, source_path)
			SELECT $1, $2, 'files/' || file || '.json' FROM generate_series(0, ($3::int - 1) / $4::int) file`,
			[]any{w.actor.OrganizationID, w.project, w.strings, inFile},
		},
		{sql: `ANALYZE repository_source_files`},
		{
			`INSERT INTO project_translation_keys
				(organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, position)
			SELECT $1, $2, f.id, 'screen.' || n || '.title', text, lower(text), n
			FROM generate_series(0, $3::int - 1) n
			CROSS JOIN LATERAL (SELECT CASE WHEN n % 20 = 0 THEN 'Save changes' ELSE 'Open the settings of product ' || n END AS text) texts
			JOIN repository_source_files f ON f.project_id = $2 AND f.source_path = 'files/' || (n / $4::int) || '.json'`,
			[]any{w.actor.OrganizationID, w.project, w.strings, inFile},
		},
		{
			`INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, updated_at)
			SELECT $1, $2, k.id, locale, 'Ouvrir ' || k.source_text,
				(CASE WHEN k.position % 2 = 0 THEN 'approved' ELSE 'draft' END)::project_translation_status,
				now() - k.position * interval '1 second'
			FROM project_translation_keys k CROSS JOIN unnest(ARRAY['fr', 'de']) locale
			WHERE k.project_id = $2 AND k.position % 10 <> 3`,
			[]any{w.actor.OrganizationID, w.project},
		},
		{sql: extremeSetupEnd},
	} {
		_, err := tx.Exec(b.Context(), statement.sql, statement.args...)
		require.NoError(b, err)
	}
	require.NoError(b, tx.Commit(b.Context()))
}

// seedExtremeMemory adds English and French entries. Sources have 4 to 20 words, and as in real
// text a few short words are in many of them.
func (w extremeWorkspace) seedExtremeMemory(b *testing.B) {
	b.Helper()
	w.exec(b, `INSERT INTO memories (id, organization_id, created_by_user_id, name) VALUES ($1, $2, $3, 'Large memory')`,
		w.memory, w.actor.OrganizationID, w.actor.UserID)
	w.exec(b, `WITH vocabulary AS MATERIALIZED (
			SELECT rank, translate(left(md5(rank::text), 2 + least(9, ln(rank + 1)::int)), '0123456789', 'ghijklmnop') AS word
			FROM generate_series(0, 20000) rank
		), picks AS (
			SELECT n, i, floor(20000 * power((hashtext(n || ':' || i) & 1048575) / 1048576.0, 4))::int AS rank
			FROM generate_series(1, $3::int) n CROSS JOIN generate_series(1, 20) i
			WHERE i <= 4 + (n * 7919::bigint) % 17
		), sources AS (
			SELECT n, string_agg(word, ' ' ORDER BY i) AS source FROM picks JOIN vocabulary USING (rank) GROUP BY n
		)
		INSERT INTO memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text,
			target_text, provenance, created_by_user_id, metadata)
		SELECT $1, 'en', 'fr', source, source, 'x' || n, 'manual', $2, jsonb_build_object('segmentKey', 'key.' || n)
		FROM sources`, w.memory, w.actor.UserID, w.memoryEntries)
}

// seedExtremeWork adds a glossary, and a tenth as many jobs, queries and QA findings as strings.
func (w extremeWorkspace) seedExtremeWork(b *testing.B) {
	b.Helper()
	w.exec(b, `INSERT INTO glossaries (id, organization_id, created_by_user_id, name, source_locale)
		VALUES ($1, $2, $3, 'Large glossary', 'en')`, w.glossary, w.actor.OrganizationID, w.actor.UserID)
	w.exec(b, `WITH concepts AS (
			INSERT INTO glossary_concepts (glossary_id, primary_term)
			SELECT $1, 'term ' || md5(n::text) FROM generate_series(1, $2::int / 2) n
			RETURNING id, primary_term
		)
		INSERT INTO glossary_terms (glossary_id, concept_id, locale, term, source_term, target_term)
		SELECT $1, id, locale, primary_term || ' ' || locale, primary_term, primary_term
		FROM concepts CROSS JOIN unnest(ARRAY['en', 'fr']) locale`, w.glossary, w.glossaryEntries)
	w.exec(b, `WITH added AS (
			INSERT INTO jobs (id, organization_id, project_id, created_by_user_id, kind, status, input_payload, created_at)
			SELECT 'job_' || $2 || '_' || n, $1, $2, $3, 'translation',
				(CASE WHEN n % 10 = 0 THEN 'waiting_for_review' ELSE 'succeeded' END)::job_status,
				jsonb_build_object('metadata', jsonb_build_object('title', 'Job ' || n), 'targetLocales', '["fr"]'::jsonb),
				now() - n * interval '1 minute'
			FROM generate_series(1, $4::int / 10) n
			RETURNING id
		)
		INSERT INTO translation_job_details (job_id, type) SELECT id, 'file' FROM added`,
		w.actor.OrganizationID, w.project, w.actor.UserID, w.strings)
	w.exec(b, `INSERT INTO issue_sheet_issues (organization_id, project_id, title, status, target_locale, translation_key_id,
			number, identifier, updated_at)
		SELECT k.organization_id, k.project_id, 'Question about ' || k.key,
			(ARRAY['open', 'in_progress', 'resolved', 'wont_fix'])[1 + k.position / 10 % 4], 'fr', k.id,
			k.position / 10 + 1, 'Q-' || k.position / 10 + 1, now() - k.position * interval '1 second'
		FROM project_translation_keys k WHERE k.project_id = $1 AND k.position % 10 = 0`, w.project)
	w.exec(b, `WITH run AS (
			INSERT INTO translation_qa_runs (organization_id, project_id, trigger, status, summary, completed_at)
			VALUES ($1, $2, 'manual', 'succeeded', '{}', now()) RETURNING id
		)
		INSERT INTO translation_qa_findings (run_id, organization_id, project_id, translation_key_id, translation_id,
			key, target_locale, check_type, severity, category, message, source_text, target_text)
		SELECT run.id, $1, $2, k.id, t.id, k.key, 'fr', 'terminology',
			CASE WHEN k.position % 20 = 0 THEN 'error' ELSE 'warning' END, 'terminology', 'Use the glossary term',
			k.source_text, t.text
		FROM run, project_translation_keys k
		JOIN project_translations t ON t.translation_key_id = k.id AND t.target_locale = 'fr'
		WHERE k.project_id = $2 AND k.position % 10 = 0`, w.actor.OrganizationID, w.project)
}

// extremeRequest is something an integration asks for.
type extremeRequest struct {
	name, method, path, body string
	// clients also sends the request from this many integrations at once.
	clients int
	// next times the page after path's, read with its cursor.
	next bool
	// export is for a file that is sent in parts, each with its own time to write it.
	export bool
}

func (w extremeWorkspace) requests() []extremeRequest {
	project := "/v1/projects/" + w.project
	keys := make([]string, 0, maxSelectedStrings)
	for n := range maxSelectedStrings {
		keys = append(keys, fmt.Sprintf(`"screen.%d.title"`, n*(w.strings/maxSelectedStrings)))
	}
	recently := url.QueryEscape(time.Now().Add(-time.Hour).UTC().Format(time.RFC3339))
	return []extremeRequest{
		{name: "list strings", path: project + "/strings?limit=100", clients: 32},
		{name: "list strings, last page", path: fmt.Sprintf("%s/strings?limit=100&offset=%d", project, w.strings-100)},
		{name: "list strings, middle page", path: fmt.Sprintf("%s/strings?limit=100&offset=%d", project, w.strings/2)},
		{name: "list strings, middle page, next by cursor", path: fmt.Sprintf("%s/strings?limit=100&offset=%d", project, w.strings/2), next: true},
		{name: "list strings of a file", path: project + "/strings?limit=100&filePath=files/7.json"},
		{name: "search strings, common word", path: project + "/strings?limit=100&search=settings"},
		{name: "search strings, rare word", path: fmt.Sprintf("%s/strings?limit=100&search=product+%d", project, w.strings-1)},
		{name: "list strings by key prefix", path: project + "/strings?limit=100&keyPrefix=screen.123"},
		{name: "look up 1000 keys", method: http.MethodPost, path: project + "/strings/search", body: `{"limit":1000,"keys":[` + strings.Join(keys, ",") + `]}`},
		{name: "list translations", path: project + "/translations?limit=100&locale=fr", clients: 32},
		{name: "list translations, last page", path: fmt.Sprintf("%s/translations?limit=100&locale=fr&offset=%d", project, w.strings*9/10-100)},
		{name: "list translations, middle page", path: fmt.Sprintf("%s/translations?limit=100&locale=fr&offset=%d", project, w.strings*9/20)},
		{name: "list translations, middle page, next by cursor", path: fmt.Sprintf("%s/translations?limit=100&locale=fr&offset=%d", project, w.strings*9/20), next: true},
		{name: "list approved translations", path: project + "/translations?limit=100&locale=fr&status=approved"},
		{name: "list translations changed in the last hour", path: project + "/translations?limit=100&locale=fr&updatedSince=" + recently},
		{name: "locale progress", path: project + "/locales", clients: 32},
		{name: "list source files", path: project + "/source-files?limit=100"},
		{name: "list source files, last page", path: fmt.Sprintf("%s/source-files?limit=100&offset=%d", project, w.files-100)},
		{name: "list branches", path: project + "/branches"},
		{name: "export a bilingual file", path: project + "/bilingual-file?locale=fr&format=csv&filePath=files/7.json"},
		{name: "list metadata keys", path: "/v1/string-metadata-keys?projectId=" + w.project},
		{name: "list QA findings", path: project + "/qa/findings?limit=100"},
		{name: "list jobs", path: "/v1/jobs?limit=100", clients: 32},
		{name: "list jobs, last page", path: fmt.Sprintf("/v1/jobs?limit=100&offset=%d", w.strings/10-100)},
		{name: "list queries", path: "/v1/queries?limit=100"},
		{name: "list memory entries", path: "/v1/translation-memories/" + w.memory + "/entries?limit=100", clients: 32},
		{name: "list memory entries, last page", path: fmt.Sprintf("/v1/translation-memories/%s/entries?limit=100&offset=%d", w.memory, min(w.memoryEntries-100, 1_000_000))},
		{name: "list memory entries, offset 1,000,000, next by cursor", path: fmt.Sprintf("/v1/translation-memories/%s/entries?limit=100&offset=%d", w.memory, min(w.memoryEntries-100, 1_000_000)), next: true},
		{name: "search memory entries", path: "/v1/translation-memories/" + w.memory + "/entries?limit=100&search=cfcd"},
		{name: "export a memory", path: "/v1/translation-memories/" + w.memory + "/export?format=tmx&reviewStatus=all", export: true},
		{name: "list glossary terms", path: "/v1/glossaries/" + w.glossary + "/terms?limit=100"},
		{name: "search glossary terms", path: "/v1/glossaries/" + w.glossary + "/terms?limit=100&search=c4ca4238"},
	}
}

func (w extremeWorkspace) benchmark(b *testing.B) {
	actor := w.actor
	actor.Permissions = authz.EffectivePermissions([]string{"files:read", "files:write", "jobs:read", "jobs:write", "memories:read"}, "admin")
	actor.Entitlements.Queries = true
	pool, _ := testenv.PoolWithConnections(b, publicAPIMaxDBConns)
	store := *w.store
	store.pool, store.reads = pool, newSharedReads()
	handler := newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return actor, nil }), &store, nil, withAPIPool(pool))
	for _, request := range w.requests() {
		if request.next {
			request.path = nextPagePath(b, handler, request.path)
		}
		if request.export {
			b.Run(request.name, func(b *testing.B) { benchmarkExtremeExport(b, handler, request) })
			continue
		}
		for _, clients := range slices.Compact([]int{1, max(request.clients, 1)}) {
			b.Run(fmt.Sprintf("%s/clients=%d", request.name, clients), func(b *testing.B) {
				var times []time.Duration
				failed, failure := 0, ""
				for b.Loop() {
					answers := make([]*httptest.ResponseRecorder, clients)
					took := make([]time.Duration, clients)
					testenv.AtOnce(clients, func(client int) {
						r := httptest.NewRequest(request.method, request.path, strings.NewReader(request.body))
						r.Header.Set("X-Api-Key", "hl_test")
						r.Header.Set("Content-Type", "application/json")
						start := time.Now()
						answers[client] = serve(handler, r)
						took[client] = time.Since(start)
					})
					times = append(times, took...)
					for client, answer := range answers {
						require.True(b, answer.Code == http.StatusOK || answer.Code >= http.StatusInternalServerError, answer.Body.String())
						if answer.Code != http.StatusOK || took[client] > writeTimeout {
							failed++
							failure = fmt.Sprintf("%d after %s", answer.Code, took[client])
						}
					}
				}
				slices.Sort(times)
				b.ReportMetric(float64(times[len(times)/2].Milliseconds()), "p50-ms")
				b.ReportMetric(float64(times[len(times)-1].Milliseconds()), "max-ms")
				b.ReportMetric(float64(failed)/float64(b.N), "failed/op")
				if failed > 0 {
					b.Logf("last failure: %s", failure)
				}
			})
		}
	}
}

// nextPagePath is the request for the page after path's, which has an offset.
func nextPagePath(b *testing.B, handler http.Handler, path string) string {
	b.Helper()
	r := httptest.NewRequest(http.MethodGet, path, nil)
	r.Header.Set("X-Api-Key", "hl_test")
	w := serve(handler, r)
	var body struct {
		Pagination pagination `json:"pagination"`
	}
	require.NoError(b, json.Unmarshal(w.Body.Bytes(), &body), w.Body.String())
	require.NotEmpty(b, body.Pagination.NextCursor)
	target, err := url.Parse(path)
	require.NoError(b, err)
	query := target.Query()
	query.Del("offset")
	query.Set("cursor", body.Pagination.NextCursor)
	target.RawQuery = query.Encode()
	return target.String()
}

// benchmarkExtremeExport also reports the most memory in use while the file is made: a task that uses
// more than it has is killed, and every request with it.
func benchmarkExtremeExport(b *testing.B, handler http.Handler, request extremeRequest) {
	server := httptest.NewServer(handler)
	defer server.Close()
	var received int64
	var peak uint64
	for b.Loop() {
		runtime.GC()
		stop, stopped := make(chan struct{}), make(chan struct{})
		go func() {
			defer close(stopped)
			for {
				var stats runtime.MemStats
				runtime.ReadMemStats(&stats)
				peak = max(peak, stats.HeapInuse)
				select {
				case <-stop:
					return
				case <-time.After(20 * time.Millisecond):
				}
			}
		}()
		r, err := http.NewRequestWithContext(b.Context(), http.MethodGet, server.URL+request.path, nil)
		require.NoError(b, err)
		r.Header.Set("X-Api-Key", "hl_test")
		response, err := server.Client().Do(r)
		require.NoError(b, err)
		require.Equal(b, http.StatusOK, response.StatusCode)
		received, err = io.Copy(io.Discard, response.Body)
		require.NoError(b, err)
		require.NoError(b, response.Body.Close())
		close(stop)
		<-stopped
	}
	b.ReportMetric(float64(received)/1e6, "file-MB")
	b.ReportMetric(float64(peak)/1e6, "peak-heap-MB")
}

func BenchmarkDatabaseExtreme(b *testing.B) {
	testenv.QuietLogs(b)
	w := extremeWorkspace{
		dbFixture:       newDBFixture(b),
		strings:         extremeSize(b, "EXTREME_STRINGS", 1_000_000),
		files:           extremeSize(b, "EXTREME_FILES", 100_000),
		memoryEntries:   extremeSize(b, "EXTREME_MEMORY_ENTRIES", 2_000_000),
		glossaryEntries: extremeSize(b, "EXTREME_GLOSSARY_TERMS", 200_000),
		memory:          uuid.NewString(),
		glossary:        uuid.NewString(),
	}
	w.seedExtremeStrings(b)
	w.seedExtremeMemory(b)
	w.seedExtremeWork(b)
	w.exec(b, `VACUUM ANALYZE`)
	w.benchmark(b)
}
