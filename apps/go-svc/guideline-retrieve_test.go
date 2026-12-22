package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	guidelinepg "github.com/hyperlocalise/hyperlocalise/internal/guidelines/postgres"
	"github.com/stretchr/testify/require"
)

type fakeGuidelineRetriever struct {
	mu       sync.Mutex
	byLocale map[string]guidelines.Result
	scopes   []guidelines.Scope
	limits   []int
}

func (f *fakeGuidelineRetriever) Retrieve(_ context.Context, scope guidelines.Scope, _ string, limit int) (guidelines.Result, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.scopes = append(f.scopes, scope)
	f.limits = append(f.limits, limit)
	return f.byLocale[scope.Locale], nil
}

func serveGuidelineRetrieve(env *guidelineTestEnv, body string, authenticated bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/internal/guidelines/retrieve", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if authenticated {
		req.Header.Set(serverCallTokenHeader, serverCallToken())
	}
	rec := httptest.NewRecorder()
	mux := http.NewServeMux()
	registerRoutes(mux, env.handler, stubSessionVerifier{})
	mux.ServeHTTP(rec, req)
	return rec
}

func TestCollectUploadedInterleavesLocalesAndSkipsTypedGuidelines(t *testing.T) {
	typed := guidelines.Document{ID: "workspace:org", Content: "Typed", Mandatory: true}
	mandatory := guidelines.Document{ID: "doc:m", Content: "Whole", Mandatory: true}
	collected := collectUploaded([]guidelines.Result{
		{
			Mandatory:       []guidelines.Document{typed, mandatory},
			Passages:        []guidelines.Chunk{{ID: "t", DocumentID: typed.ID}, {ID: "m1", DocumentID: "doc:m"}, {ID: "a1", DocumentID: "doc:a"}, {ID: "a2", DocumentID: "doc:a"}},
			SearchAvailable: true,
		},
		{
			Mandatory:       []guidelines.Document{mandatory},
			Passages:        []guidelines.Chunk{{ID: "b1", DocumentID: "doc:b"}, {ID: "a1", DocumentID: "doc:a"}, {ID: "b2", DocumentID: "doc:b"}},
			SearchAvailable: true,
		},
	}, 3)
	require.True(t, collected.searchAvailable)
	require.Equal(t, map[string]string{"doc:m": "Whole"}, collected.mandatory)
	require.Equal(t, []string{"doc:m", "doc:b", "doc:a"}, collected.order)
	ids := make([]string, 0, len(collected.passages))
	for _, passage := range collected.passages {
		ids = append(ids, passage.ID)
	}
	require.Equal(t, []string{"b1", "a1", "b2"}, ids)

	partial := collectUploaded([]guidelines.Result{{SearchAvailable: true}, {SearchAvailable: false}}, 3)
	require.False(t, partial.searchAvailable)
}

func TestCollectUploadedClearsConflictingRevisions(t *testing.T) {
	collected := collectUploaded([]guidelines.Result{
		{Passages: []guidelines.Chunk{{ID: "a1", DocumentID: "doc:a", RevisionID: "r1"}, {ID: "b1", DocumentID: "doc:b", RevisionID: "r1"}}},
		{Passages: []guidelines.Chunk{{ID: "a2", DocumentID: "doc:a", RevisionID: "r2"}, {ID: "b2", DocumentID: "doc:b", RevisionID: "r1"}}},
	}, 4)
	require.Equal(t, map[string]string{"doc:a": "", "doc:b": "r1"}, collected.revisions)
}

func guidelineRevision(t *testing.T, env *guidelineTestEnv, rowID string) string {
	t.Helper()
	var revisionID string
	require.NoError(t, env.scope.Pool.QueryRow(t.Context(), `select revision_id::text from guideline_documents where id = $1`, rowID).Scan(&revisionID))
	return revisionID
}

func TestGuidelineRetrieveDropsDocumentsChangedAfterRetrieval(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	rows := map[string]string{}
	for _, name := range []string{"kept", "replaced", "processing", "rescoped"} {
		rows[name] = seedReadyGuideline(t, env, path, "Rule for "+name+".")
	}
	chunk := func(name string) guidelines.Chunk {
		return guidelines.Chunk{ID: name, DocumentID: guidelinepg.UploadedDocumentID(rows[name]), RevisionID: guidelineRevision(t, env, rows[name]), Text: "Rule for " + name + "."}
	}
	retriever := &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{
		"fr-FR": {
			Mandatory:       []guidelines.Document{{ID: guidelinepg.UploadedDocumentID(rows["replaced"]), RevisionID: guidelineRevision(t, env, rows["replaced"]), Content: "Rule for replaced.", Mandatory: true}},
			Passages:        []guidelines.Chunk{chunk("kept"), chunk("processing"), chunk("rescoped")},
			SearchAvailable: true,
		},
	}}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{retriever: retriever, pool: env.scope.Pool}

	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set revision_id = gen_random_uuid(), version = version + 1 where id = $1`, rows["replaced"])
	require.NoError(t, err)
	_, err = env.scope.Pool.Exec(t.Context(), `update guideline_documents set status = 'processing' where id = $1`, rows["processing"])
	require.NoError(t, err)
	// Empty locales means every locale, so a locale-column update alone stays in scope.
	_, err = env.scope.Pool.Exec(t.Context(), `update guideline_documents set locales = '{de-DE}', locale = 'de-DE' where id = $1`, rows["rescoped"])
	require.NoError(t, err)

	rec := serveGuidelineRetrieve(env, `{"organizationId":"`+env.scope.OrganizationID+`","locales":["fr-FR"],"query":"rule"}`, true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var result guidelineRetrieveResult
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	require.Len(t, result.Documents, 1)
	require.Equal(t, guidelinepg.UploadedDocumentID(rows["kept"]), result.Documents[0].ID)
	require.Equal(t, []retrievedGuidelinePassage{{ID: "kept", DocumentID: guidelinepg.UploadedDocumentID(rows["kept"]), Text: "Rule for kept."}}, result.Passages)
}

func TestDropUnrelatedPassages(t *testing.T) {
	passages := []guidelines.Chunk{{ID: "related"}, {ID: "limit"}, {ID: "near"}, {ID: "far"}}
	result := guidelines.Result{
		Passages:  passages,
		Relevance: map[string]float64{"related": 0.9, "limit": guidelineMinRelevance, "near": 0.29, "far": 0.1},
	}
	dropped, highest := dropUnrelatedPassages(&result)
	require.Equal(t, 2, dropped)
	require.InDelta(t, 0.29, highest, 1e-9)
	require.Equal(t, []guidelines.Chunk{{ID: "related"}, {ID: "limit"}}, result.Passages)

	unscored := guidelines.Result{Passages: passages}
	dropped, _ = dropUnrelatedPassages(&unscored)
	require.Zero(t, dropped)
	require.Equal(t, passages, unscored.Passages)
}

func TestGuidelineRetrieveLeavesOutGuidelinesThatDoNotMatch(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	passages := []guidelines.Chunk{}
	ids := map[string]string{}
	for _, name := range []string{"related", "unrelated"} {
		row := seedReadyGuideline(t, env, path, "Rule for "+name+".")
		ids[name] = guidelinepg.UploadedDocumentID(row)
		passages = append(passages, guidelines.Chunk{ID: name, DocumentID: ids[name], RevisionID: guidelineRevision(t, env, row), Text: "Rule for " + name + "."})
	}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{pool: env.scope.Pool, retriever: &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{
		"fr-FR": {Passages: passages, Relevance: map[string]float64{"related": 0.9, "unrelated": 0.1}, SearchAvailable: true},
	}}}

	rec := serveGuidelineRetrieve(env, `{"organizationId":"`+env.scope.OrganizationID+`","locales":["fr-FR"],"query":"rule"}`, true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var result guidelineRetrieveResult
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	require.True(t, result.SearchAvailable)
	require.Len(t, result.Documents, 1)
	require.Equal(t, ids["related"], result.Documents[0].ID)
	require.Len(t, result.Passages, 1)
	require.Equal(t, "related", result.Passages[0].ID)
}

func TestNormalizeRetrieveLocales(t *testing.T) {
	locales, err := normalizeRetrieveLocales([]string{"fr_fr", "FR-fr", "de"})
	require.NoError(t, err)
	require.Equal(t, []string{"fr-FR", "de"}, locales)

	none, err := normalizeRetrieveLocales(nil)
	require.NoError(t, err)
	require.Equal(t, []string{""}, none)

	_, err = normalizeRetrieveLocales([]string{""})
	require.Error(t, err)
	_, err = normalizeRetrieveLocales(make([]string, guidelineRetrieveMaxLocales+1))
	require.Error(t, err)
}

func TestGuidelineRetrieveReturnsUploadedDocumentsOnly(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	projectID := env.scope.MustProject(t, "", "Project")
	mandatoryRow := seedReadyGuideline(t, env, env.scope.OrgPath("/guidelines/documents"), "Never translate Acme.")
	searchedRow := seedReadyGuideline(t, env, env.scope.OrgPath("/guidelines/documents"), "Use vous.\n\nKeep sentences short.")
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set is_global = true where id = any($1::uuid[])`, []string{mandatoryRow, searchedRow})
	require.NoError(t, err)
	mandatoryID, searchedID := guidelinepg.UploadedDocumentID(mandatoryRow), guidelinepg.UploadedDocumentID(searchedRow)
	searchedRevision := guidelineRevision(t, env, searchedRow)

	typed := guidelines.Document{ID: "workspace:" + env.scope.OrganizationID, Content: "Typed note", Mandatory: true}
	mandatory := guidelines.Document{ID: mandatoryID, RevisionID: guidelineRevision(t, env, mandatoryRow), Content: "Never translate Acme.", Mandatory: true}
	retriever := &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{
		"fr-FR": {
			Mandatory:       []guidelines.Document{typed, mandatory},
			Passages:        []guidelines.Chunk{{ID: "typed", DocumentID: typed.ID, Text: "Typed note"}, {ID: "m1", DocumentID: mandatoryID, RevisionID: mandatory.RevisionID, Text: "Never translate Acme."}, {ID: "p1", DocumentID: searchedID, RevisionID: searchedRevision, Text: "Use vous."}},
			SearchAvailable: true,
		},
		"de-DE": {
			Mandatory:       []guidelines.Document{typed, mandatory},
			Passages:        []guidelines.Chunk{{ID: "p2", DocumentID: searchedID, RevisionID: searchedRevision, Text: "Keep sentences short."}, {ID: "p1", DocumentID: searchedID, RevisionID: searchedRevision, Text: "Use vous."}},
			SearchAvailable: true,
		},
	}}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{retriever: retriever, pool: env.scope.Pool}

	body := `{"organizationId":"` + env.scope.OrganizationID + `","projectId":"` + projectID + `","locales":["fr_fr","de-DE","fr-FR"],"query":"Acme","limit":3}`
	require.Equal(t, http.StatusUnauthorized, serveGuidelineRetrieve(env, body, false).Code)

	rec := serveGuidelineRetrieve(env, body, true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var result guidelineRetrieveResult
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	require.True(t, result.SearchAvailable)
	require.Len(t, result.Documents, 2)
	require.Equal(t, mandatoryID, result.Documents[0].ID)
	require.True(t, result.Documents[0].Mandatory)
	require.Equal(t, "Never translate Acme.", result.Documents[0].Content)
	require.NotEmpty(t, result.Documents[0].Title)
	require.Equal(t, mandatory.RevisionID, result.Documents[0].RevisionID)
	require.Positive(t, result.Documents[0].Version)
	require.Equal(t, searchedID, result.Documents[1].ID)
	require.False(t, result.Documents[1].Mandatory)
	require.Empty(t, result.Documents[1].Content)
	require.Equal(t, searchedRevision, result.Documents[1].RevisionID)
	require.Equal(t, []retrievedGuidelinePassage{
		{ID: "p2", DocumentID: searchedID, Text: "Keep sentences short."},
		{ID: "p1", DocumentID: searchedID, Text: "Use vous."},
	}, result.Passages)

	require.Len(t, retriever.scopes, 2)
	for i, scope := range retriever.scopes {
		require.Equal(t, projectID, scope.ProjectID)
		require.Equal(t, 6, retriever.limits[i])
	}
}

func TestGuidelineRetrieveHonorsLegacyColumns(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	projectID := env.scope.MustProject(t, "", "Owned")
	otherID := env.scope.MustProject(t, "project_legacy_"+env.scope.Slug, "Other")
	path := env.scope.OrgPath("/guidelines/documents")
	owned := seedReadyGuideline(t, env, path, "Owned by the project.")
	french := seedReadyGuideline(t, env, path, "French only.")
	everywhere := seedReadyGuideline(t, env, path, "All locales.")
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set project_id = $2, is_global = false, locales = '{}' where id = $1::uuid`, owned, projectID)
	require.NoError(t, err)
	_, err = env.scope.Pool.Exec(t.Context(), `update guideline_documents set locales = '{}', locale = 'fr-FR', is_global = true where id = $1::uuid`, french)
	require.NoError(t, err)
	_, err = env.scope.Pool.Exec(t.Context(), `update guideline_documents set is_global = true where id = $1::uuid`, everywhere)
	require.NoError(t, err)

	chunk := func(rowID, name string) guidelines.Chunk {
		return guidelines.Chunk{ID: name, DocumentID: guidelinepg.UploadedDocumentID(rowID), RevisionID: guidelineRevision(t, env, rowID), Text: name}
	}
	passages := []guidelines.Chunk{chunk(owned, "owned"), chunk(french, "french"), chunk(everywhere, "everywhere")}
	retriever := &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{
		"fr-FR": {Passages: passages, SearchAvailable: true},
		"de-DE": {Passages: passages, SearchAvailable: true},
	}}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{retriever: retriever, pool: env.scope.Pool}

	retrieve := func(projectID, locale string) []string {
		t.Helper()
		body := `{"organizationId":"` + env.scope.OrganizationID + `","projectId":"` + projectID + `","locales":["` + locale + `"],"query":"rule"}`
		rec := serveGuidelineRetrieve(env, body, true)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var result guidelineRetrieveResult
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
		ids := make([]string, 0, len(result.Documents))
		for _, document := range result.Documents {
			ids = append(ids, document.ID)
		}
		return ids
	}

	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(owned),
		guidelinepg.UploadedDocumentID(french),
		guidelinepg.UploadedDocumentID(everywhere),
	}, retrieve(projectID, "fr-FR"))
	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(french),
		guidelinepg.UploadedDocumentID(everywhere),
	}, retrieve(otherID, "fr-FR"))
	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(owned),
		guidelinepg.UploadedDocumentID(everywhere),
	}, retrieve(projectID, "de-DE"))
}

func TestGuidelineRetrieveValidation(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	retriever := &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{}}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{retriever: retriever, pool: env.scope.Pool}
	org := env.scope.OrganizationID

	for name, body := range map[string]string{
		"organization": `{"organizationId":"nope","query":"x"}`,
		"locale":       `{"organizationId":"` + org + `","locales":["not a locale!"],"query":"x"}`,
		"limit":        `{"organizationId":"` + org + `","query":"x","limit":99}`,
		"too many":     `{"organizationId":"` + org + `","locales":["a","b","c","d","e","f","g","h","i"],"query":"x"}`,
		"malformed":    `{"organizationId":`,
	} {
		rec := serveGuidelineRetrieve(env, body, true)
		require.Equal(t, http.StatusBadRequest, rec.Code, name+": "+rec.Body.String())
		require.Contains(t, rec.Body.String(), "invalid_guideline_retrieve", name)
	}

	other := newGuidelineTestEnv(t, "admin")
	foreignProject := other.scope.MustProject(t, "", "Other")
	foreign := serveGuidelineRetrieve(env, `{"organizationId":"`+org+`","projectId":"`+foreignProject+`","query":"x"}`, true)
	require.Equal(t, http.StatusNotFound, foreign.Code, foreign.Body.String())

	empty := serveGuidelineRetrieve(env, `{"organizationId":"`+org+`","query":"x"}`, true)
	require.Equal(t, http.StatusOK, empty.Code, empty.Body.String())
	require.JSONEq(t, `{"documents":[],"passages":[],"searchAvailable":false}`, empty.Body.String())
	require.Equal(t, []guidelines.Scope{{OrganizationID: org}}, retriever.scopes[len(retriever.scopes)-1:])
}

func TestGuidelineRetrieveHonorsDocumentProjectAssignments(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	assignedID := env.scope.MustProject(t, env.scope.ProjectID, "Assigned")
	otherID := env.scope.MustProject(t, "project_other_"+env.scope.Slug, "Other")
	workspacePath := env.scope.OrgPath("/guidelines/documents")

	globalRow := seedReadyGuideline(t, env, workspacePath, "Applies everywhere.")
	assignedRow := seedReadyGuideline(t, env, workspacePath, "Assigned project only.")
	unassignedRow := seedReadyGuideline(t, env, workspacePath, "Applies to no project.")
	ownedRow := seedReadyGuideline(t, env, workspacePath, "Owned by other.")
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set is_global = true where id = $1::uuid`, globalRow)
	require.NoError(t, err)
	attach := env.json(http.MethodPost, workspacePath+"/"+assignedRow+"/projects", `{"projectId":"`+assignedID+`"}`)
	require.Equal(t, http.StatusOK, attach.Code, attach.Body.String())
	attachOther := env.json(http.MethodPost, workspacePath+"/"+ownedRow+"/projects", `{"projectId":"`+otherID+`"}`)
	require.Equal(t, http.StatusOK, attachOther.Code, attachOther.Body.String())

	chunk := func(rowID, name string) guidelines.Chunk {
		return guidelines.Chunk{
			ID: name, DocumentID: guidelinepg.UploadedDocumentID(rowID),
			RevisionID: guidelineRevision(t, env, rowID), Text: name,
		}
	}
	retriever := &fakeGuidelineRetriever{byLocale: map[string]guidelines.Result{
		"": {
			Passages: []guidelines.Chunk{
				chunk(globalRow, "everywhere"),
				chunk(assignedRow, "assigned"),
				chunk(unassignedRow, "unassigned"),
				chunk(ownedRow, "owned"),
			},
			SearchAvailable: true,
		},
	}}
	env.handler.guidelineRetrieve = &guidelineRetrieveAPI{retriever: retriever, pool: env.scope.Pool}

	retrieve := func(projectID string) []string {
		t.Helper()
		body := `{"organizationId":"` + env.scope.OrganizationID + `","query":"rule"`
		if projectID != "" {
			body += `,"projectId":"` + projectID + `"`
		}
		body += `}`
		rec := serveGuidelineRetrieve(env, body, true)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var result guidelineRetrieveResult
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
		ids := make([]string, 0, len(result.Documents))
		for _, document := range result.Documents {
			ids = append(ids, document.ID)
		}
		return ids
	}

	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(globalRow),
		guidelinepg.UploadedDocumentID(assignedRow),
	}, retrieve(assignedID))
	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(globalRow),
		guidelinepg.UploadedDocumentID(ownedRow),
	}, retrieve(otherID))
	require.ElementsMatch(t, []string{
		guidelinepg.UploadedDocumentID(globalRow),
		guidelinepg.UploadedDocumentID(assignedRow),
		guidelinepg.UploadedDocumentID(unassignedRow),
		guidelinepg.UploadedDocumentID(ownedRow),
	}, retrieve(""))
}
