package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/ingest"
	guidelinepg "github.com/hyperlocalise/hyperlocalise/internal/guidelines/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func guidelineTestHandler(scope *testenv.Scope, role string, guidelinesAllowed bool) *handler {
	h := newHandler()
	h.workspace = &workspaceAPI{
		pool:       scope.Pool,
		membership: scope.Membership(role),
	}
	h.knowledgeMemories = &knowledgeMemoryAPI{workspace: h.workspace, autumn: stubAutumnChecker{allowed: guidelinesAllowed}}
	return h
}

type recordingGuidelinePublisher struct {
	mu        sync.Mutex
	messages  []ingest.Message
	err       error
	onPublish func(ingest.Message)
}

func (p *recordingGuidelinePublisher) Publish(_ context.Context, message ingest.Message) error {
	if p.onPublish != nil {
		p.onPublish(message)
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.err != nil {
		return p.err
	}
	message.SchemaVersion = ingest.SchemaVersion
	if err := message.Validate(); err != nil {
		return err
	}
	p.messages = append(p.messages, message)
	return nil
}

func (p *recordingGuidelinePublisher) Ping(context.Context) error { return nil }

func (p *recordingGuidelinePublisher) last(t *testing.T) ingest.Message {
	t.Helper()
	p.mu.Lock()
	defer p.mu.Unlock()
	require.NotEmpty(t, p.messages)
	return p.messages[len(p.messages)-1]
}

type guidelineTestEnv struct {
	scope     *testenv.Scope
	handler   *handler
	publisher *recordingGuidelinePublisher
	objects   *objectstore.Registry
}

func newGuidelineTestEnv(t *testing.T, role string) *guidelineTestEnv {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role})
	h := guidelineTestHandler(scope, role, true)
	publisher := &recordingGuidelinePublisher{}
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{"r2-primary": memory.New()})
	require.NoError(t, err)
	h.knowledgeMemories.guidelineIngest = publisher
	h.guidelineDocuments = newGuidelineDocumentAPI(h.knowledgeMemories, registry, publisher)
	return &guidelineTestEnv{scope: scope, handler: h, publisher: publisher, objects: registry}
}

// asRole reuses this org with a different WorkOS role. Document uploads require
// an admin; guideline checks do not.
func (e *guidelineTestEnv) asRole(role string) *guidelineTestEnv {
	h := guidelineTestHandler(e.scope, role, true)
	h.knowledgeMemories.guidelineIngest = e.publisher
	h.guidelineDocuments = newGuidelineDocumentAPI(h.knowledgeMemories, e.objects, e.publisher)
	return &guidelineTestEnv{scope: e.scope, handler: h, publisher: e.publisher, objects: e.objects}
}

func (e *guidelineTestEnv) serve(req *http.Request) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	registerRoutes(mux, e.handler, stubSessionVerifier{claims: AuthClaims{UserID: e.scope.WorkOSUserID}})
	req.Header.Set("Origin", "http://127.0.0.1")
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func (e *guidelineTestEnv) upload(t *testing.T, method, path, filename string, data []byte, fields map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for name, value := range fields {
		require.NoError(t, writer.WriteField(name, value))
	}
	part, err := writer.CreateFormFile("file", filename)
	require.NoError(t, err)
	_, err = part.Write(data)
	require.NoError(t, err)
	require.NoError(t, writer.Close())
	req := httptest.NewRequest(method, path, &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	return e.serve(req)
}

func (e *guidelineTestEnv) json(method, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	return e.serve(req)
}

func decodeGuidelineDocument(t *testing.T, rec *httptest.ResponseRecorder) guidelineDocumentRecord {
	t.Helper()
	var body struct {
		GuidelineDocument guidelineDocumentRecord `json:"guidelineDocument"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body.GuidelineDocument
}

func TestGuidelineUploadTellsTheWorkerToBillTheScan(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	for _, enabled := range []bool{true, false} {
		env.handler.guidelineDocuments.usageBilling = fixedUsageBilling(enabled)
		created := env.upload(t, http.MethodPost, env.scope.OrgPath("/guidelines/documents"), fmt.Sprintf("Billed %t.md", enabled), []byte("Use short sentences."), nil)
		require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
		require.Equal(t, enabled, env.publisher.last(t).Metered)
	}
}

func TestGuidelineDocumentLifecycle(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")

	created := env.upload(t, http.MethodPost, path, "Style guide.md", []byte("# Tone\n\nUse formal French."), map[string]string{"locale": "fr_fr", "mandatory": "true"})
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	doc := decodeGuidelineDocument(t, created)
	require.Equal(t, "processing", doc.Status)
	require.Equal(t, "Style guide", doc.Title)
	require.Equal(t, "text/markdown", doc.ContentType)
	require.Equal(t, "fr-FR", *doc.Locale)
	require.True(t, doc.Mandatory)
	require.Nil(t, doc.ProjectID)
	require.Equal(t, ingest.Message{SchemaVersion: 1, Operation: ingest.OperationExtractIndex, OrganizationID: env.scope.OrganizationID, DocumentID: doc.ID, RevisionID: doc.RevisionID}, env.publisher.last(t))

	var storageKey string
	require.NoError(t, env.scope.Pool.QueryRow(t.Context(), `select storage_key from guideline_documents where id = $1`, doc.ID).Scan(&storageKey))

	listed := env.json(http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, listed.Code)
	var list struct {
		GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
	}
	require.NoError(t, json.Unmarshal(listed.Body.Bytes(), &list))
	require.Len(t, list.GuidelineDocuments, 1)
	require.Nil(t, list.GuidelineDocuments[0].Content)

	// Simulate the worker so the source query sees a ready document.
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set status = 'ready', content = 'Use formal French.' where id = $1`, doc.ID)
	require.NoError(t, err)
	source := guidelinepg.NewWithPool(env.scope.Pool)
	french, err := source.Current(t.Context(), guidelines.Scope{OrganizationID: env.scope.OrganizationID, Locale: "fr-FR"})
	require.NoError(t, err)
	require.Len(t, french, 1)
	require.Equal(t, guidelinepg.UploadedDocumentID(doc.ID), french[0].ID)
	require.True(t, french[0].Mandatory)
	german, err := source.Current(t.Context(), guidelines.Scope{OrganizationID: env.scope.OrganizationID, Locale: "de-DE"})
	require.NoError(t, err)
	require.Empty(t, german)

	fetched := env.json(http.MethodGet, path+"/"+doc.ID, "")
	require.Equal(t, http.StatusOK, fetched.Code)
	require.Equal(t, "Use formal French.", *decodeGuidelineDocument(t, fetched).Content)

	downloaded := env.json(http.MethodGet, path+"/"+doc.ID+"/download", "")
	require.Equal(t, http.StatusOK, downloaded.Code, downloaded.Body.String())
	require.Contains(t, downloaded.Header().Get("Content-Disposition"), "Style%20guide.md")
	require.Equal(t, "# Tone\n\nUse formal French.", downloaded.Body.String())

	updated := env.json(http.MethodPut, path+"/"+doc.ID, `{"locale":null,"mandatory":false,"title":"Tone"}`)
	require.Equal(t, http.StatusAccepted, updated.Code, updated.Body.String())
	metadata := decodeGuidelineDocument(t, updated)
	require.Equal(t, "ready", metadata.Status)
	require.Nil(t, metadata.Locale)
	require.False(t, metadata.Mandatory)
	require.EqualValues(t, 2, metadata.Version)
	require.NotEqual(t, doc.RevisionID, metadata.RevisionID)
	require.Equal(t, metadata.RevisionID, env.publisher.last(t).RevisionID)

	replaced := env.upload(t, http.MethodPut, path+"/"+doc.ID, "v2.txt", []byte("Prefer vous."), nil)
	require.Equal(t, http.StatusAccepted, replaced.Code, replaced.Body.String())
	file := decodeGuidelineDocument(t, replaced)
	require.Equal(t, "processing", file.Status)
	require.Equal(t, "v2.txt", file.Filename)
	require.Equal(t, "Tone", file.Title)
	require.EqualValues(t, 3, file.Version)
	store, err := env.objects.Resolve("r2-primary")
	require.NoError(t, err)
	_, _, err = store.Get(t.Context(), storageKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)

	deleted := env.json(http.MethodDelete, path+"/"+doc.ID, "")
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())
	require.Equal(t, ingest.Message{SchemaVersion: 1, Operation: ingest.OperationDelete, OrganizationID: env.scope.OrganizationID, DocumentID: doc.ID, Version: 3}, env.publisher.last(t))
	require.Equal(t, http.StatusNotFound, env.json(http.MethodGet, path+"/"+doc.ID, "").Code)
}

func TestGuidelineDocumentUploadRejectsUnsupportedAndMarksEnqueueFailure(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")

	binary := env.upload(t, http.MethodPost, path, "notes.txt", []byte{0x00, 0x01, 0x02, 0xff, 0xfe}, nil)
	require.Equal(t, http.StatusUnsupportedMediaType, binary.Code, binary.Body.String())
	image := env.upload(t, http.MethodPost, path, "scan.png", []byte("\x89PNG\r\n\x1a\n0000"), nil)
	require.Equal(t, http.StatusUnsupportedMediaType, image.Code, image.Body.String())
	badLocale := env.upload(t, http.MethodPost, path, "a.txt", []byte("text"), map[string]string{"locale": "not a locale!"})
	require.Equal(t, http.StatusBadRequest, badLocale.Code, badLocale.Body.String())

	env.publisher.err = errors.New("queue down")
	failed := env.upload(t, http.MethodPost, path, "a.txt", []byte("Always use the Oxford comma."), nil)
	require.Equal(t, http.StatusAccepted, failed.Code, failed.Body.String())
	doc := decodeGuidelineDocument(t, failed)
	require.Equal(t, "failed", doc.Status)
	require.Equal(t, "guideline_ingest_enqueue_failed", *doc.ErrorCode)

	env.handler.guidelineDocuments.publisher = nil
	unavailable := env.upload(t, http.MethodPost, path, "a.txt", []byte("text"), nil)
	require.Equal(t, http.StatusServiceUnavailable, unavailable.Code)
	require.Contains(t, unavailable.Body.String(), "guideline_ingest_unavailable")
}

func TestGuidelineDocumentDeleteWithoutIngestPublisher(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")

	created := env.upload(t, http.MethodPost, path, "remove-me.md", []byte("# Gone\n"), nil)
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	doc := decodeGuidelineDocument(t, created)

	env.handler.guidelineDocuments.publisher = nil
	deleted := env.json(http.MethodDelete, path+"/"+doc.ID, "")
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())
	require.Equal(t, http.StatusNotFound, env.json(http.MethodGet, path+"/"+doc.ID, "").Code)
}

func TestGuidelineRoutesRequireAutumnGuidelinesFeature(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	env.handler.knowledgeMemories.autumn = stubAutumnChecker{allowed: false}

	listed := env.json(http.MethodGet, env.scope.OrgPath("/guidelines/documents"), "")
	require.Equal(t, http.StatusForbidden, listed.Code, listed.Body.String())
	require.Contains(t, listed.Body.String(), "feature_unavailable")

	env.handler.knowledgeMemories.autumn = nil
	unconfigured := env.json(http.MethodGet, env.scope.OrgPath("/guidelines/documents"), "")
	require.Equal(t, http.StatusForbidden, unconfigured.Code, unconfigured.Body.String())
}

func TestGuidelineDocumentListPagination(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	ids := make([]string, 3)
	for i := range ids {
		rec := env.upload(t, http.MethodPost, path, "doc"+strconv.Itoa(i)+".txt", []byte("rule"), nil)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		ids[i] = decodeGuidelineDocument(t, rec).ID
	}

	first := env.json(http.MethodGet, path+"?limit=2", "")
	require.Equal(t, http.StatusOK, first.Code, first.Body.String())
	var page1 struct {
		GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
		NextCursor         string                    `json:"nextCursor"`
		Pagination         struct {
			Limit    int  `json:"limit"`
			Returned int  `json:"returned"`
			HasMore  bool `json:"hasMore"`
		} `json:"pagination"`
	}
	require.NoError(t, json.Unmarshal(first.Body.Bytes(), &page1))
	require.Len(t, page1.GuidelineDocuments, 2)
	require.True(t, page1.Pagination.HasMore)
	require.NotEmpty(t, page1.NextCursor)

	second := env.json(http.MethodGet, path+"?limit=2&cursor="+url.QueryEscape(page1.NextCursor), "")
	require.Equal(t, http.StatusOK, second.Code, second.Body.String())
	var page2 struct {
		GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
		NextCursor         *string                   `json:"nextCursor"`
		Pagination         struct {
			HasMore bool `json:"hasMore"`
		} `json:"pagination"`
	}
	require.NoError(t, json.Unmarshal(second.Body.Bytes(), &page2))
	require.Len(t, page2.GuidelineDocuments, 1)
	require.False(t, page2.Pagination.HasMore)
	require.Nil(t, page2.NextCursor)

	seen := map[string]bool{}
	for _, record := range append(page1.GuidelineDocuments, page2.GuidelineDocuments...) {
		seen[record.ID] = true
	}
	require.Len(t, seen, 3)
	for _, id := range ids {
		require.True(t, seen[id])
	}

	badCursor := env.json(http.MethodGet, path+"?cursor=not-valid", "")
	require.Equal(t, http.StatusBadRequest, badCursor.Code)
	require.Contains(t, badCursor.Body.String(), "invalid_guideline_document_cursor")
}

func TestGuidelineDocumentListPaginationSameMillisecond(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	base := time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC)
	ids := make([]string, 4)
	for i := range ids {
		rec := env.upload(t, http.MethodPost, path, "doc"+strconv.Itoa(i)+".txt", []byte("rule"), nil)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		ids[i] = decodeGuidelineDocument(t, rec).ID
	}
	// Newest first when ordered by created_at desc: .500456, .500123, .500050, .400000.
	// Page 1 (limit 2) ends at .500123; a millisecond cursor would skip .500050 on page 2.
	stamps := []time.Time{
		base.Add(500456 * time.Microsecond),
		base.Add(500123 * time.Microsecond),
		base.Add(500050 * time.Microsecond),
		base.Add(400000 * time.Microsecond),
	}
	for i, id := range ids {
		_, err := env.scope.Pool.Exec(t.Context(),
			`update guideline_documents set created_at = $2 where id = $1::uuid`, id, stamps[i])
		require.NoError(t, err)
	}

	first := env.json(http.MethodGet, path+"?limit=2", "")
	require.Equal(t, http.StatusOK, first.Code, first.Body.String())
	var page1 struct {
		GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
		NextCursor         string                    `json:"nextCursor"`
	}
	require.NoError(t, json.Unmarshal(first.Body.Bytes(), &page1))
	require.Len(t, page1.GuidelineDocuments, 2)
	require.Equal(t, ids[0], page1.GuidelineDocuments[0].ID)
	require.Equal(t, ids[1], page1.GuidelineDocuments[1].ID)
	require.NotEmpty(t, page1.NextCursor)

	second := env.json(http.MethodGet, path+"?limit=2&cursor="+url.QueryEscape(page1.NextCursor), "")
	require.Equal(t, http.StatusOK, second.Code, second.Body.String())
	var page2 struct {
		GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
	}
	require.NoError(t, json.Unmarshal(second.Body.Bytes(), &page2))
	require.Len(t, page2.GuidelineDocuments, 2)
	require.Equal(t, ids[2], page2.GuidelineDocuments[0].ID)
	require.Equal(t, ids[3], page2.GuidelineDocuments[1].ID)
}

func TestGuidelineDocumentListHonorsLegacyColumns(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	projectID := env.scope.MustProject(t, "", "Owned")
	otherID := env.scope.MustProject(t, "project_legacy_"+env.scope.Slug, "Other")
	upload := func(name string) string {
		t.Helper()
		rec := env.upload(t, http.MethodPost, path, name+".md", []byte(name), nil)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		return decodeGuidelineDocument(t, rec).ID
	}
	owned := upload("owned")
	french := upload("french")
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_documents set project_id = $2 where id = $1`, owned, projectID)
	require.NoError(t, err)
	_, err = env.scope.Pool.Exec(t.Context(), `update guideline_documents set locales = '{}', locale = 'fr-FR' where id = $1`, french)
	require.NoError(t, err)

	ids := func(query string) []string {
		t.Helper()
		rec := env.json(http.MethodGet, path+query, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			GuidelineDocuments []guidelineDocumentRecord `json:"guidelineDocuments"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		got := make([]string, 0, len(body.GuidelineDocuments))
		for _, document := range body.GuidelineDocuments {
			got = append(got, document.ID)
		}
		return got
	}

	require.ElementsMatch(t, []string{owned, french}, ids(""))
	require.ElementsMatch(t, []string{owned}, ids("?project="+url.QueryEscape(projectID)))
	require.Empty(t, ids("?project="+url.QueryEscape(otherID)))
	require.ElementsMatch(t, []string{owned, french}, ids("?locale=fr-FR"))
	require.ElementsMatch(t, []string{owned}, ids("?locale=de-DE"))
}

func TestGuidelineDocumentAccessControl(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	projectID := env.scope.MustProject(t, "", "Project")
	projectPath := env.scope.OrgPath("/projects/" + projectID + "/guidelines/documents")
	workspacePath := env.scope.OrgPath("/guidelines/documents")

	// Project-scoped writes are retired; creation happens on the org route.
	retired := env.upload(t, http.MethodPost, projectPath, "glossary.txt", []byte("Never translate Acme."), nil)
	require.Equal(t, http.StatusGone, retired.Code, retired.Body.String())

	created := env.upload(t, http.MethodPost, workspacePath, "glossary.txt", []byte("Never translate Acme."), nil)
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	doc := decodeGuidelineDocument(t, created)
	require.Nil(t, doc.ProjectID)
	require.Equal(t, "", env.publisher.last(t).ProjectID)

	// Org documents stay reachable through the deprecated project read path.
	require.Equal(t, http.StatusOK, env.json(http.MethodGet, projectPath+"/"+doc.ID, "").Code)
	listed := env.json(http.MethodGet, projectPath, "")
	require.Equal(t, http.StatusOK, listed.Code)
	require.Contains(t, listed.Body.String(), doc.ID)

	other := newGuidelineTestEnv(t, "admin")
	crossOrg := other.json(http.MethodGet, other.scope.OrgPath("/guidelines/documents/"+doc.ID), "")
	require.Equal(t, http.StatusNotFound, crossOrg.Code)
	outsider := other.json(http.MethodGet, env.scope.OrgPath("/guidelines/documents/"+doc.ID), "")
	require.Equal(t, http.StatusForbidden, outsider.Code, outsider.Body.String())
	require.Contains(t, outsider.Body.String(), `"organization_access_denied"`)
	foreignProject := other.json(http.MethodGet, other.scope.OrgPath("/projects/"+projectID+"/guidelines/documents"), "")
	require.Equal(t, http.StatusNotFound, foreignProject.Code)

	member := newGuidelineTestEnv(t, "member")
	forbidden := member.upload(t, http.MethodPost, member.scope.OrgPath("/guidelines/documents"), "a.txt", []byte("text"), nil)
	require.Equal(t, http.StatusForbidden, forbidden.Code)
}

// Only the people who manage guidelines open them. Everyone else gets them through checks and the
// editor's guidance, whatever project the document belongs to.
func TestGuidelineDocumentReadsAreForManagers(t *testing.T) {
	env := newGuidelineTestEnv(t, "admin")
	projectID := env.scope.MustProject(t, "", "Project")
	path := env.scope.OrgPath("/guidelines/documents")
	created := env.upload(t, http.MethodPost, path, "voice.txt", []byte("Address readers formally."), nil)
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	doc := decodeGuidelineDocument(t, created)
	projectPath := env.scope.OrgPath("/projects/" + projectID + "/guidelines/documents")
	reads := []string{
		path,
		path + "/" + doc.ID,
		path + "/" + doc.ID + "/download",
		path + "/" + doc.ID + "/projects",
		path + "/assignments",
		projectPath,
		projectPath + "/" + doc.ID,
		projectPath + "/" + doc.ID + "/download",
	}

	for _, role := range []string{"admin", "localization_manager"} {
		manager := env.asRole(role)
		for _, read := range reads {
			rec := manager.json(http.MethodGet, read, "")
			require.Equal(t, http.StatusOK, rec.Code, "%s %s: %s", role, read, rec.Body.String())
		}
	}
	for _, role := range []string{"developer", "reviewer", "translator", "member"} {
		person := env.asRole(role)
		for _, read := range reads {
			rec := person.json(http.MethodGet, read, "")
			require.Equal(t, http.StatusForbidden, rec.Code, "%s %s: %s", role, read, rec.Body.String())
			require.NotContains(t, rec.Body.String(), "voice")
			require.NotContains(t, rec.Body.String(), doc.ID)
		}
	}
}

func TestGuidelineDocumentSweepRepublishesLostMessages(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	ids := map[string]string{}
	for _, name := range []string{"stuck", "unindexed", "indexed", "enqueue_failed", "fresh"} {
		rec := env.upload(t, http.MethodPost, path, name+".txt", []byte("Rule for "+name), nil)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		ids[name] = decodeGuidelineDocument(t, rec).ID
	}
	pool := env.scope.Pool
	_, err := pool.Exec(t.Context(), `update guideline_documents set enqueued_at = now() - interval '1 hour' where id = any($1::uuid[])`,
		[]string{ids["stuck"], ids["unindexed"], ids["indexed"], ids["enqueue_failed"]})
	require.NoError(t, err)
	_, err = pool.Exec(t.Context(), `update guideline_documents set status = 'failed', error_code = 'guideline_ingest_enqueue_failed' where id = $1`, ids["enqueue_failed"])
	require.NoError(t, err)
	_, err = pool.Exec(t.Context(), `update guideline_documents set status = 'ready' where id = any($1::uuid[])`, []string{ids["unindexed"], ids["indexed"]})
	require.NoError(t, err)
	_, err = pool.Exec(t.Context(), `update guideline_documents set indexed_revision_id = revision_id where id = $1`, ids["indexed"])
	require.NoError(t, err)
	env.publisher.messages = nil
	var enqueueFailedStatusAtPublish string
	env.publisher.onPublish = func(message ingest.Message) {
		if message.DocumentID != ids["enqueue_failed"] {
			return
		}
		require.NoError(t, pool.QueryRow(t.Context(), `select status from guideline_documents where id = $1`, message.DocumentID).Scan(&enqueueFailedStatusAtPublish))
	}

	unauthorized := env.serve(httptest.NewRequest(http.MethodPost, "/internal/guidelines/sweep", nil))
	require.Equal(t, http.StatusUnauthorized, unauthorized.Code)

	req := httptest.NewRequest(http.MethodPost, "/internal/guidelines/sweep", nil)
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	rec := env.serve(req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	republished := map[string]bool{}
	for _, message := range env.publisher.messages {
		if message.OrganizationID == env.scope.OrganizationID {
			require.Equal(t, ingest.OperationExtractIndex, message.Operation)
			republished[message.DocumentID] = true
		}
	}
	require.Equal(t, map[string]bool{ids["stuck"]: true, ids["unindexed"]: true, ids["enqueue_failed"]: true}, republished)

	var stillOld int
	require.NoError(t, pool.QueryRow(t.Context(), `select count(*) from guideline_documents where id = any($1::uuid[]) and enqueued_at < now() - interval '15 minutes'`,
		[]string{ids["stuck"], ids["unindexed"], ids["enqueue_failed"]}).Scan(&stillOld))
	require.Zero(t, stillOld)

	var recoveredStatus string
	require.NoError(t, pool.QueryRow(t.Context(), `select status from guideline_documents where id = $1`, ids["enqueue_failed"]).Scan(&recoveredStatus))
	require.Equal(t, "processing", recoveredStatus)
	require.Equal(t, "processing", enqueueFailedStatusAtPublish)
}

func TestGuidelineDocumentSweepRemarksEnqueueFailedWhenPublishFails(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	created := env.upload(t, http.MethodPost, path, "retry.txt", []byte("Always use vous."), nil)
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	id := decodeGuidelineDocument(t, created).ID
	pool := env.scope.Pool
	_, err := pool.Exec(t.Context(), `update guideline_documents set status = 'failed', error_code = 'guideline_ingest_enqueue_failed', enqueued_at = now() - interval '1 hour' where id = $1`, id)
	require.NoError(t, err)
	env.publisher.err = errors.New("sqs unavailable")

	req := httptest.NewRequest(http.MethodPost, "/internal/guidelines/sweep", nil)
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	rec := env.serve(req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"failed":1`)

	var status, errorCode string
	require.NoError(t, pool.QueryRow(t.Context(), `select status, error_code from guideline_documents where id = $1`, id).Scan(&status, &errorCode))
	require.Equal(t, "failed", status)
	require.Equal(t, "guideline_ingest_enqueue_failed", errorCode)
}

func TestGuidelineDocumentSweepGivesUpOnDocumentsThatNeverFinish(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	env := newGuidelineTestEnv(t, "admin")
	path := env.scope.OrgPath("/guidelines/documents")
	pool := env.scope.Pool
	upload := func(name string) string {
		rec := env.upload(t, http.MethodPost, path, name, []byte("Always use vous."), nil)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		return decodeGuidelineDocument(t, rec).ID
	}
	stuck, unindexed := upload("stuck.txt"), upload("unindexed.txt")
	_, err := pool.Exec(t.Context(), `update guideline_documents set status = 'ready' where id = $1`, unindexed)
	require.NoError(t, err)

	// sweep runs the job as if the last message was sent an hour ago, and
	// reports which of the two documents it sent again.
	sweep := func() map[string]bool {
		_, err := pool.Exec(t.Context(), `update guideline_documents set enqueued_at = now() - interval '1 hour' where id = any($1::uuid[])`, []string{stuck, unindexed})
		require.NoError(t, err)
		env.publisher.messages = nil
		req := httptest.NewRequest(http.MethodPost, "/internal/guidelines/sweep", nil)
		req.Header.Set(serverCallTokenHeader, serverCallToken())
		rec := env.serve(req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		sent := map[string]bool{}
		for _, message := range env.publisher.messages {
			if message.DocumentID == stuck || message.DocumentID == unindexed {
				sent[message.DocumentID] = true
			}
		}
		return sent
	}
	state := func(id string) (status, errorCode string, attempts int) {
		require.NoError(t, pool.QueryRow(t.Context(), `select status, coalesce(error_code, ''), sweep_attempts from guideline_documents where id = $1`, id).
			Scan(&status, &errorCode, &attempts))
		return status, errorCode, attempts
	}

	// A message that could not be sent is not a try.
	env.publisher.err = errors.New("sqs unavailable")
	sweep()
	env.publisher.err = nil
	_, _, attempts := state(stuck)
	require.Zero(t, attempts)

	for range guidelineSweepMaxAttempts {
		require.Equal(t, map[string]bool{stuck: true, unindexed: true}, sweep())
	}
	status, _, attempts := state(stuck)
	require.Equal(t, "processing", status)
	require.Equal(t, guidelineSweepMaxAttempts, attempts)

	require.Equal(t, map[string]bool{unindexed: true}, sweep())
	status, errorCode, _ := state(stuck)
	require.Equal(t, "failed", status)
	require.Equal(t, "processing_stalled", errorCode)
	status, _, attempts = state(unindexed)
	require.Equal(t, "ready", status)
	require.Zero(t, attempts)
	require.Equal(t, map[string]bool{unindexed: true}, sweep())

	// Indexing needs a model, so a ready document waits until AI is switched on again.
	_, err = pool.Exec(t.Context(), `update organizations set ai_disabled = true where id = $1`, env.scope.OrganizationID)
	require.NoError(t, err)
	require.Empty(t, sweep())
	// So does a scan that only a model can read.
	_, err = pool.Exec(t.Context(), `update guideline_documents set error_code = 'ai_disabled' where id = $1`, stuck)
	require.NoError(t, err)
	require.Empty(t, sweep())
	_, err = pool.Exec(t.Context(), `update organizations set ai_disabled = false where id = $1`, env.scope.OrganizationID)
	require.NoError(t, err)
	require.Equal(t, map[string]bool{stuck: true, unindexed: true}, sweep())
	status, errorCode, _ = state(stuck)
	require.Equal(t, "processing", status)
	require.Empty(t, errorCode)

	// A new file starts over.
	replaced := env.upload(t, http.MethodPut, path+"/"+stuck, "stuck.txt", []byte("Always use tu."), nil)
	require.Equal(t, http.StatusAccepted, replaced.Code, replaced.Body.String())
	status, errorCode, attempts = state(stuck)
	require.Equal(t, "processing", status)
	require.Empty(t, errorCode)
	require.Zero(t, attempts)
	require.Equal(t, map[string]bool{stuck: true, unindexed: true}, sweep())
}
