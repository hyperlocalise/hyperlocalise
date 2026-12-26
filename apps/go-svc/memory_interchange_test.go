package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func sampleMemoryCSV(n int) string {
	var b strings.Builder
	b.WriteString("source_locale,target_locale,source_text,target_text,match_score\n")
	for i := 0; i < n; i++ {
		fmt.Fprintf(&b, "en-US,fr-FR,Hello %d,Bonjour %d,100\n", i, i)
	}
	return b.String()
}

func sampleMemoryTMX(n int) string {
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?><tmx version="1.4"><header srclang="en-US"/><body>`)
	for i := 0; i < n; i++ {
		fmt.Fprintf(&b, `<tu tuid="tu-%d"><tuv xml:lang="en-US"><seg>Hello %d</seg></tuv><tuv xml:lang="fr-FR"><seg>Bonjour %d</seg></tuv></tu>`, i, i, i)
	}
	b.WriteString(`</body></tmx>`)
	return b.String()
}

func TestParseMemoryCSV(t *testing.T) {
	candidates, issues, _ := parseMemoryImport("csv", sampleMemoryCSV(3))
	require.Empty(t, issues)
	require.Len(t, candidates, 3)
	require.Equal(t, "en-US", candidates[0].SourceLocale)
	require.Equal(t, "fr-FR", candidates[0].TargetLocale)
	require.Equal(t, "Hello 0", candidates[0].SourceText)
	require.Equal(t, 100, candidates[0].MatchScore)
}

func TestParseMemoryTMX(t *testing.T) {
	candidates, issues, header := parseMemoryImport("tmx", sampleMemoryTMX(2))
	require.Empty(t, issues)
	require.NotNil(t, header)
	require.Equal(t, "en-US", *header)
	require.Len(t, candidates, 2)
	require.Equal(t, "Hello 0", candidates[0].SourceText)
	require.Equal(t, "Bonjour 1", candidates[1].TargetText)
	require.NotNil(t, candidates[0].Tuid)
}

func TestParseMemoryTMXInvalid(t *testing.T) {
	candidates, issues, header := parseMemoryImport("tmx", "<not-xml")
	require.Empty(t, candidates)
	require.Nil(t, header)
	require.NotEmpty(t, issues)
	require.Equal(t, "invalid_tmx", issues[0].Code)
}

func TestParseMemoryImportDispatch(t *testing.T) {
	csvCandidates, csvIssues, _ := parseMemoryImport("csv", sampleMemoryCSV(1))
	require.Empty(t, csvIssues)
	require.Len(t, csvCandidates, 1)

	tmxCandidates, tmxIssues, header := parseMemoryImport("tmx", sampleMemoryTMX(1))
	require.Empty(t, tmxIssues)
	require.Len(t, tmxCandidates, 1)
	require.NotNil(t, header)
}

func TestMemoryExportCSVHTTP(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=csv"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Header().Get("Content-Type"), "text/csv")
	require.Contains(t, rec.Body.String(), "source_locale")
	require.Contains(t, rec.Body.String(), "Bonjour")
}

func TestMemoryExportCSVEscapesFormulas(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "=1+1", "@SUM(A1)")
	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=csv"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	body := rec.Body.String()
	require.Contains(t, body, glossaryCSVFormulaEscapePrefix+"=1+1")
	require.Contains(t, body, glossaryCSVFormulaEscapePrefix+"@SUM(A1)")
	candidates, issues, _ := parseMemoryImport("csv", body)
	require.Empty(t, issues)
	require.Len(t, candidates, 1)
	require.Equal(t, "=1+1", candidates[0].SourceText)
	require.Equal(t, "@SUM(A1)", candidates[0].TargetText)
}

func TestMemoryImportApply(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	body := `{"format":"csv","content":"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour"}`
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"imported":1`)
	require.Contains(t, rec.Body.String(), `"importAttemptId"`)
}

func TestMemoryImportCorrectsTheSourceOfAnEntryWithTheSameTuid(t *testing.T) {
	for _, conflictMode := range []string{"add", "overwrite"} {
		t.Run(conflictMode, func(t *testing.T) {
			api, scope := memoryTestAPI(t, "admin")
			id := scope.MustMemory(t, "", "Product TM")
			importTMX := func(source, target string) memoryImportResponse {
				t.Helper()
				content := fmt.Sprintf(`<tmx version="1.4"><header srclang="en-US"/><body><tu tuid="checkout"><tuv xml:lang="en-US"><seg>%s</seg></tuv><tuv xml:lang="fr-FR"><seg>%s</seg></tuv></tu></body></tmx>`, source, target)
				body, err := json.Marshal(map[string]any{"format": "tmx", "content": content, "conflictMode": conflictMode})
				require.NoError(t, err)
				rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories/"+id+"/entries/import"), string(body))
				require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
				var response memoryImportResponse
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
				return response
			}

			require.Equal(t, 1, importTMX("Chekout", "Paiement").Report.Created)
			corrected := importTMX("Checkout", "Règlement")
			require.Equal(t, 1, corrected.Report.Updated)
			require.Zero(t, corrected.Report.Created)

			rows, err := scope.Pool.Query(t.Context(), `select source_text || '|' || normalized_source_text || '|' || target_text from memory_entries where memory_id=$1`, id)
			require.NoError(t, err)
			entries, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			require.Equal(t, []string{"Checkout|" + memoryinterchange.NormalizeSourceText("Checkout") + "|Règlement"}, entries)
		})
	}
}

type memoryImportResponse struct {
	Report struct {
		Created int `json:"created"`
		Updated int `json:"updated"`
	} `json:"report"`
}

func TestMemoryImportAttemptReport(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	body := `{"format":"csv","content":"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour"}`
	importRec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
	require.Equal(t, 201, importRec.Code, importRec.Body.String())
	var payload struct {
		ImportAttemptID string `json:"importAttemptId"`
	}
	require.NoError(t, json.Unmarshal(importRec.Body.Bytes(), &payload))
	require.NotEmpty(t, payload.ImportAttemptID)
	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts/"+payload.ImportAttemptID+"/report"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Header().Get("Content-Type"), "json")
	require.Contains(t, rec.Header().Get("Content-Disposition"), "attachment")
	require.Contains(t, rec.Body.String(), payload.ImportAttemptID)
}

func TestMemoryImportForbiddenForMember(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	id := scope.MustMemory(t, "", "Product TM")
	body := `{"format":"csv","content":"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour"}`
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
	require.Equal(t, 403, rec.Code)
}

func TestMemoryImportAttemptStatus(t *testing.T) {
	require.Equal(t, "completed", memoryImportAttemptStatus(nil))
	require.Equal(t, "completed", memoryImportAttemptStatus(map[string]any{}))
	require.Equal(t, "completed", memoryImportAttemptStatus(map[string]any{"failed": 0, "created": 4}))
	require.Equal(t, "partially_successful", memoryImportAttemptStatus(map[string]any{"totalRead": 1, "failed": 1, "created": 0}))
	require.Equal(t, "partially_successful", memoryImportAttemptStatus(map[string]any{"totalRead": 2, "failed": 3, "created": 2}))
	require.Equal(t, "completed", memoryImportAttemptStatus(map[string]any{"failed": 1.0}))
	require.Equal(t, "failed", memoryImportAttemptStatus(map[string]any{"totalRead": 0, "failed": 1}))
}

func TestMemoryImportAttemptStatusOnPartialParseErrors(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	tmx := `<?xml version="1.0" encoding="UTF-8"?><tmx version="1.4"><header srclang="en-US"/><body>` +
		`<tu tuid="good"><tuv xml:lang="en-US"><seg>Hello</seg></tuv><tuv xml:lang="fr-FR"><seg>Bonjour</seg></tuv></tu>` +
		`<tu tuid="bad"><tuv xml:lang="en-US"><seg>Only one locale</seg></tuv></tu>` +
		`</body></tmx>`
	body, err := json.Marshal(map[string]string{"format": "tmx", "content": tmx})
	require.NoError(t, err)
	importRec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), string(body))
	require.Equal(t, 201, importRec.Code, importRec.Body.String())
	var payload struct {
		Imported        int    `json:"imported"`
		ImportAttemptID string `json:"importAttemptId"`
	}
	require.NoError(t, json.Unmarshal(importRec.Body.Bytes(), &payload))
	require.Equal(t, 1, payload.Imported)
	require.NotEmpty(t, payload.ImportAttemptID)

	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts/"+payload.ImportAttemptID), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"partially_successful"`)
	require.Contains(t, rec.Body.String(), `"invalid_tu"`)
}

func memoryEntryReviewStatus(t *testing.T, pool interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}, memoryID, sourceText string,
) (string, string) {
	t.Helper()
	var status, target string
	require.NoError(t, pool.QueryRow(t.Context(), `select review_status, target_text from memory_entries where memory_id=$1 and source_text=$2`, memoryID, sourceText).Scan(&status, &target))
	return status, target
}

func TestMemoryImportInlineReviewStatusAndConflictMode(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	path := scope.OrgPath("/translation-memories/" + id + "/entries/import")
	csv := func(target string) string {
		return `"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,` + target + `"`
	}

	// A file of unknown origin is imported for review, not approved.
	rec := memoryRequest(api, scope, "POST", path, `{"format":"csv","content":`+csv("Bonjour")+`}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	status, _ := memoryEntryReviewStatus(t, scope.Pool, id, "Hello")
	require.Equal(t, "pending", status)

	// Add mode (default) keeps the existing entry.
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='rejected' where memory_id=$1`, id)
	require.NoError(t, err)
	rec = memoryRequest(api, scope, "POST", path, `{"format":"csv","content":`+csv("Salut")+`}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"skipped":1`)
	status, target := memoryEntryReviewStatus(t, scope.Pool, id, "Hello")
	require.Equal(t, "rejected", status)
	require.Equal(t, "Bonjour", target)

	// Overwrite replaces the text and resets the status to the import's.
	rec = memoryRequest(api, scope, "POST", path, `{"format":"csv","content":`+csv("Salut")+`,"conflictMode":"overwrite"}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	status, target = memoryEntryReviewStatus(t, scope.Pool, id, "Hello")
	require.Equal(t, "pending", status)
	require.Equal(t, "Salut", target)

	rec = memoryRequest(api, scope, "POST", path, `{"format":"csv","content":`+csv("Coucou")+`,"conflictMode":"overwrite","reviewStatus":"approved"}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	status, target = memoryEntryReviewStatus(t, scope.Pool, id, "Hello")
	require.Equal(t, "approved", status)
	require.Equal(t, "Coucou", target)

	for _, body := range []string{
		`{"format":"csv","content":` + csv("x") + `,"reviewStatus":"rejected"}`,
		`{"format":"csv","content":` + csv("x") + `,"conflictMode":"replace"}`,
	} {
		rec = memoryRequest(api, scope, "POST", path, body)
		require.Equal(t, 400, rec.Code, body)
	}
}

func TestMemoryExportDefaultsToApprovedEntries(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	draftID := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Cart", "Panier")
	rejectedID := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Pay", "Payer")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending', metadata='{"context":"checkout"}'::jsonb where id=$1`, draftID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update memory_entries set review_status='rejected' where id=$1`, rejectedID)
	require.NoError(t, err)
	base := scope.OrgPath("/translation-memories/" + id + "/entries/export")

	rec := memoryRequest(api, scope, "GET", base+"?format=tmx", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	body := rec.Body.String()
	require.Contains(t, body, "Bonjour")
	require.NotContains(t, body, "Panier")
	require.NotContains(t, body, "Payer")
	require.Contains(t, body, `creationdate="`)
	require.Contains(t, body, `changedate="`)

	rec = memoryRequest(api, scope, "GET", base+"?format=csv", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "Panier")

	rec = memoryRequest(api, scope, "GET", base+"?format=tmx&reviewStatus=all", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	body = rec.Body.String()
	require.Contains(t, body, "Panier")
	require.Contains(t, body, `<prop type="x-review-status">pending</prop>`)
	require.Contains(t, body, `<prop type="x-review-status">rejected</prop>`)
	require.Contains(t, body, `<prop type="x-context">checkout</prop>`)

	rec = memoryRequest(api, scope, "GET", base+"?format=tmx&reviewStatus=draft", "")
	require.Equal(t, 400, rec.Code, rec.Body.String())
}
