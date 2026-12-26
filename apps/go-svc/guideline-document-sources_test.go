package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/ingest"
	guidelinepg "github.com/hyperlocalise/hyperlocalise/internal/guidelines/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// notionWorkspace is a Notion with a few pages. Each connected person has a token of their own and
// opens the pages shared with them.
type notionWorkspace struct {
	stubPipesAccounts
	mu     sync.Mutex
	tokens map[string]string
	pages  map[string]*notionTestPage
	down   bool
}

type notionTestPage struct {
	title, markdown string
	trashed         bool
	unknownBlocks   []string
	// sharedWith holds the tokens that may open the page; empty means all.
	sharedWith []string
}

func (n *notionWorkspace) GetAccessToken(_ context.Context, slug string, params *workos.PipesGetAccessTokenParams) (*workos.DataIntegrationAccessTokenResponse, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	token, ok := n.tokens[params.UserID]
	if !ok || slug != "notion" {
		return nil, &workos.APIError{StatusCode: http.StatusNotFound, Code: "not_found"}
	}
	active := true
	return &workos.DataIntegrationAccessTokenResponse{Active: &active, AccessToken: &workos.DataIntegrationAccessTokenResponseAccessToken{AccessToken: token}}, nil
}

func (n *notionWorkspace) edit(change func()) {
	n.mu.Lock()
	defer n.mu.Unlock()
	change()
}

func (n *notionWorkspace) Do(req *http.Request) (*http.Response, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	rec := httptest.NewRecorder()
	answer := func(status int, body any) (*http.Response, error) {
		rec.WriteHeader(status)
		if err := json.NewEncoder(rec).Encode(body); err != nil {
			return nil, err
		}
		return rec.Result(), nil
	}
	if n.down {
		rec.Header().Set("Retry-After", "600")
		return answer(http.StatusTooManyRequests, map[string]string{"code": "rate_limited"})
	}
	token := strings.TrimPrefix(req.Header.Get("Authorization"), "Bearer ")
	describe := func(id string, page *notionTestPage) map[string]any {
		return map[string]any{
			"object": "page", "id": id, "url": "https://www.notion.so/" + strings.ReplaceAll(id, "-", ""), "in_trash": page.trashed,
			"last_edited_time": "2026-12-24T10:00:00.000Z",
			"properties":       map[string]any{"title": map[string]any{"type": "title", "title": []map[string]string{{"plain_text": page.title}}}},
		}
	}
	canOpen := func(page *notionTestPage) bool {
		for _, allowed := range page.sharedWith {
			if allowed == token {
				return true
			}
		}
		return len(page.sharedWith) == 0
	}
	path := strings.TrimPrefix(req.URL.Path, "/v1")
	if path == "/search" {
		var body struct {
			Query string `json:"query"`
		}
		raw, err := io.ReadAll(req.Body)
		if err != nil {
			return nil, err
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			return nil, err
		}
		results := []map[string]any{}
		for id, page := range n.pages {
			if canOpen(page) && strings.Contains(strings.ToLower(page.title), strings.ToLower(body.Query)) {
				results = append(results, describe(id, page))
			}
		}
		return answer(http.StatusOK, map[string]any{"results": results, "next_cursor": nil})
	}
	id, markdown := strings.CutSuffix(strings.TrimPrefix(path, "/pages/"), "/markdown")
	page, ok := n.pages[id]
	if !ok || !canOpen(page) {
		return answer(http.StatusNotFound, map[string]string{"code": "object_not_found"})
	}
	if markdown {
		return answer(http.StatusOK, map[string]any{"markdown": page.markdown, "truncated": len(page.unknownBlocks) > 0, "unknown_block_ids": page.unknownBlocks})
	}
	return answer(http.StatusOK, describe(id, page))
}

type guidelineSourceEnv struct {
	*guidelineTestEnv
	notion   *notionWorkspace
	activity *recordingActivityLogPublisher
	pageID   string
	page     *notionTestPage
}

func newGuidelineSourceEnv(t *testing.T) *guidelineSourceEnv {
	t.Helper()
	env := newGuidelineTestEnv(t, "admin")
	page := &notionTestPage{title: "Style guide", markdown: "## Tone\n\nUse formal French."}
	pageID := uuid.NewString()
	workspace := &notionWorkspace{tokens: map[string]string{env.scope.WorkOSUserID: "owner"}, pages: map[string]*notionTestPage{pageID: page}}
	source := &guidelineSourceEnv{guidelineTestEnv: env, notion: workspace, pageID: pageID, page: page, activity: &recordingActivityLogPublisher{}}
	source.connect(env.handler)
	return source
}

func (e *guidelineSourceEnv) connect(h *handler) {
	h.workspace.activityLog = e.activity
	h.pipes = &pipesAPI{pool: e.scope.Pool, membership: h.workspace.membership, accounts: e.notion, providerHTTP: e.notion}
	h.guidelineDocuments.pipes = h.pipes
}

func (e *guidelineSourceEnv) link(t *testing.T) guidelineDocumentRecord {
	t.Helper()
	linked := e.json(http.MethodPost, e.scope.OrgPath("/guidelines/documents/links"), `{"provider":"notion","externalId":"`+e.pageID+`","isGlobal":true}`)
	require.Equal(t, http.StatusCreated, linked.Code, linked.Body.String())
	return decodeGuidelineDocument(t, linked)
}

func (e *guidelineSourceEnv) get(t *testing.T, id string) guidelineDocumentRecord {
	t.Helper()
	fetched := e.json(http.MethodGet, e.scope.OrgPath("/guidelines/documents/"+id), "")
	require.Equal(t, http.StatusOK, fetched.Code, fetched.Body.String())
	return decodeGuidelineDocument(t, fetched)
}

func (e *guidelineSourceEnv) check(id string) *httptest.ResponseRecorder {
	return e.json(http.MethodPost, e.scope.OrgPath("/guidelines/documents/"+id+"/source/check"), "")
}

// sweep runs the schedule as if the last check of the guideline was hours ago.
func (e *guidelineSourceEnv) sweep(t *testing.T, id string) {
	t.Helper()
	_, err := e.scope.Pool.Exec(t.Context(), `update guideline_document_sources set attempted_at = now() - interval '2 hours' where document_id = $1`, id)
	require.NoError(t, err)
	rec := httptest.NewRecorder()
	e.handler.guidelineDocuments.sweepSources(rec, httptest.NewRequest(http.MethodPost, "/internal/guidelines/sources/sweep", nil).WithContext(t.Context()))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func (e *guidelineSourceEnv) notices(t *testing.T, id string) int {
	t.Helper()
	var count int
	require.NoError(t, e.scope.Pool.QueryRow(t.Context(), `select count(*) from issue_notifications
		where guideline_document_id = $1 and type = 'guideline_source_failed' and recipient_user_id = $2`, id, e.scope.UserID).Scan(&count))
	return count
}

func (e *guidelineSourceEnv) events() []string {
	types := make([]string, 0, len(e.activity.events))
	for _, event := range e.activity.events {
		types = append(types, event.EventType)
	}
	return types
}

func TestLinkedGuidelineFollowsItsPage(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	doc := env.link(t)
	require.Equal(t, "Style guide", doc.Title)
	require.Equal(t, "ready", doc.Status)
	require.Equal(t, "notion", doc.Source.Provider)
	require.Nil(t, doc.Source.ErrorCode)
	require.Equal(t, ingest.OperationExtractIndex, env.publisher.last(t).Operation)
	require.Equal(t, "# Style guide\n\n## Tone\n\nUse formal French.", *env.get(t, doc.ID).Content)

	// Nothing changed: no new version, only a later check.
	env.sweep(t, doc.ID)
	same := env.get(t, doc.ID)
	require.Equal(t, doc.RevisionID, same.RevisionID)
	require.Greater(t, same.Source.CheckedAt, doc.Source.CheckedAt)

	env.notion.edit(func() { env.page.title, env.page.markdown = "Voice", "## Tone\n\nUse vous." })
	env.sweep(t, doc.ID)
	changed := env.get(t, doc.ID)
	require.Equal(t, "Voice", changed.Title, "an untouched title follows the page")
	require.Equal(t, "# Voice\n\n## Tone\n\nUse vous.", *changed.Content)
	require.EqualValues(t, 2, changed.Version)
	require.Equal(t, changed.RevisionID, env.publisher.last(t).RevisionID)
	require.Equal(t, []string{"guideline_document_linked", "guideline_document_source_changed"}, env.events())
	require.Equal(t, "system", env.activity.events[1].ActorKind)

	// Checks and translations read the new text at once.
	current, err := guidelinepg.NewWithPool(env.scope.Pool).Current(t.Context(), guidelines.Scope{OrganizationID: env.scope.OrganizationID})
	require.NoError(t, err)
	require.Len(t, current, 1)
	require.Contains(t, current[0].Content, "Use vous.")

	// A title someone chose stays.
	require.Equal(t, http.StatusAccepted, env.json(http.MethodPut, env.scope.OrgPath("/guidelines/documents/"+doc.ID), `{"title":"French voice"}`).Code)
	env.notion.edit(func() { env.page.title = "Voice and tone" })
	checked := env.check(doc.ID)
	require.Equal(t, http.StatusOK, checked.Code, checked.Body.String())
	require.Contains(t, checked.Body.String(), `"changed":true`)
	require.Equal(t, "French voice", decodeGuidelineDocument(t, checked).Title)
	require.Contains(t, env.check(doc.ID).Body.String(), `"changed":false`)
}

func TestLinkedGuidelineKeepsItsTextWhenThePageIsLost(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	doc := env.link(t)
	text := *env.get(t, doc.ID).Content
	lose := map[string]func(){
		"source_trashed":      func() { env.page.trashed = true },
		"source_not_found":    func() { delete(env.notion.pages, env.pageID) },
		"no_text":             func() { env.page.markdown = "![](https://files.example.com/a.png)" },
		"source_disconnected": func() { delete(env.notion.tokens, env.scope.WorkOSUserID) },
	}
	for code, change := range lose {
		env.notion.edit(change)
		env.sweep(t, doc.ID)
		lost := env.get(t, doc.ID)
		require.NotNil(t, lost.Source.ErrorCode, code)
		require.Equal(t, code, *lost.Source.ErrorCode)
		require.Equal(t, "ready", lost.Status)
		require.Equal(t, text, *lost.Content)
		require.Equal(t, 1, env.notices(t, doc.ID))

		// People hear about it once, however often it is checked.
		_, err := env.scope.Pool.Exec(t.Context(), `delete from issue_notifications where guideline_document_id = $1`, doc.ID)
		require.NoError(t, err)
		env.sweep(t, doc.ID)
		require.Zero(t, env.notices(t, doc.ID))

		env.notion.edit(func() {
			env.page.trashed, env.page.markdown = false, "## Tone\n\nUse formal French."
			env.notion.pages[env.pageID] = env.page
			env.notion.tokens[env.scope.WorkOSUserID] = "owner"
		})
		env.sweep(t, doc.ID)
		require.Nil(t, env.get(t, doc.ID).Source.ErrorCode)
	}

	// An outage is not a problem with the page: the next check tries again.
	env.notion.edit(func() { env.notion.down = true })
	env.sweep(t, doc.ID)
	require.Nil(t, env.get(t, doc.ID).Source.ErrorCode)
	unavailable := env.check(doc.ID)
	require.Equal(t, http.StatusServiceUnavailable, unavailable.Code)
	require.Contains(t, unavailable.Body.String(), "guideline_source_unavailable")
}

func TestLinkedGuidelineIsReadOnlyUntilUnlinked(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	doc := env.link(t)
	path := env.scope.OrgPath("/guidelines/documents/" + doc.ID)
	refused := env.upload(t, http.MethodPut, path, "mine.md", []byte("Mine."), nil)
	require.Equal(t, http.StatusConflict, refused.Code, refused.Body.String())
	require.Contains(t, refused.Body.String(), "guideline_document_linked")

	again := env.json(http.MethodPost, env.scope.OrgPath("/guidelines/documents/links"), `{"provider":"notion","externalId":"`+env.pageID+`"}`)
	require.Equal(t, http.StatusConflict, again.Code, again.Body.String())
	require.Contains(t, again.Body.String(), doc.ID, "the answer names the guideline that is there")

	unlinked := env.json(http.MethodDelete, path+"/source", "")
	require.Equal(t, http.StatusOK, unlinked.Code, unlinked.Body.String())
	kept := decodeGuidelineDocument(t, unlinked)
	require.Nil(t, kept.Source)
	require.Contains(t, *kept.Content, "Use formal French.")
	require.Equal(t, http.StatusNotFound, env.check(doc.ID).Code)
	require.Equal(t, http.StatusAccepted, env.upload(t, http.MethodPut, path, "mine.md", []byte("Mine."), nil).Code)
	require.Contains(t, env.events(), "guideline_document_unlinked")
	env.link(t)
}

func TestLinkRefusesPagesWithoutUsableText(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	path := env.scope.OrgPath("/guidelines/documents/links")
	for _, test := range []struct {
		change func()
		body   string
		status int
		code   string
	}{
		{func() {}, `{"provider":"notion","externalId":"` + uuid.NewString() + `"}`, http.StatusNotFound, "source_not_found"},
		{func() {}, `{"provider":"notion","externalId":"nope"}`, http.StatusBadRequest, "invalid_guideline_document"},
		{func() {}, `{"provider":"dropbox","externalId":"` + env.pageID + `"}`, http.StatusBadRequest, "invalid_guideline_document"},
		{func() { env.page.markdown = "" }, "", http.StatusUnprocessableEntity, "no_text"},
		{func() { env.page.trashed = true }, "", http.StatusUnprocessableEntity, "source_trashed"},
		{func() { env.notion.tokens = nil }, "", http.StatusConflict, "source_disconnected"},
	} {
		env.notion.edit(test.change)
		body := test.body
		if body == "" {
			body = `{"provider":"notion","externalId":"` + env.pageID + `"}`
		}
		refused := env.json(http.MethodPost, path, body)
		require.Equal(t, test.status, refused.Code, refused.Body.String())
		require.Contains(t, refused.Body.String(), test.code)
	}
	member := env.asRole("translator")
	env.connect(member.handler)
	require.Equal(t, http.StatusForbidden, member.json(http.MethodPost, path, `{"provider":"notion","externalId":"`+env.pageID+`"}`).Code)
}

func TestLinkedGuidelineSaysWhatIsMissing(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	env.page.markdown = strings.Repeat("Use formal French. ", 4000) + "\n\n<page url=\"https://www.notion.so/" + strings.ReplaceAll(uuid.NewString(), "-", "") + "\">Terms</page>"
	env.page.unknownBlocks = []string{uuid.NewString()}
	linked := env.json(http.MethodPost, env.scope.OrgPath("/guidelines/documents/links"), `{"provider":"notion","externalId":"`+env.pageID+`","locales":["fr_fr"]}`)
	require.Equal(t, http.StatusCreated, linked.Code, linked.Body.String())
	doc := decodeGuidelineDocument(t, linked)
	require.True(t, doc.Truncated)
	require.True(t, doc.Source.Incomplete)
	require.Equal(t, []string{"fr-FR"}, doc.Locales)
	require.Contains(t, linked.Body.String(), `"title":"Terms"`)
}

func TestCheckNowTakesOverFromSomeoneWhoLostAccess(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	doc := env.link(t)
	// The person who linked the page is gone; an admin with their own Notion account checks it.
	_, err := env.scope.Pool.Exec(t.Context(), `update guideline_document_sources set connected_by_workos_user_id = 'user_gone' where document_id = $1`, doc.ID)
	require.NoError(t, err)
	env.sweep(t, doc.ID)
	require.Equal(t, "source_disconnected", *env.get(t, doc.ID).Source.ErrorCode)
	checked := env.check(doc.ID)
	require.Equal(t, http.StatusOK, checked.Code, checked.Body.String())
	require.Nil(t, decodeGuidelineDocument(t, checked).Source.ErrorCode)
	env.notion.edit(func() { env.page.markdown = "New." })
	env.sweep(t, doc.ID)
	require.Contains(t, *env.get(t, doc.ID).Content, "New.")
}

func TestSourceTextIsNotSavedOnADeletedGuideline(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	doc := env.link(t)
	require.Equal(t, http.StatusNoContent, env.json(http.MethodDelete, env.scope.OrgPath("/guidelines/documents/"+doc.ID), "").Code)
	api := env.handler.guidelineDocuments
	source := guidelineSourceText{externalID: env.pageID, title: "Style guide", text: "New."}
	changed, err := api.saveSourceCheck(t.Context(), guidelineSourceLink{documentID: doc.ID, organizationID: env.scope.OrganizationID, contentHash: "old"}, source, nil)
	require.NoError(t, err)
	require.False(t, changed)
	require.NoError(t, api.saveSourceProblem(t.Context(), guidelineSourceLink{documentID: doc.ID, organizationID: env.scope.OrganizationID}, guidelineSourceTrashed, nil))

	// Two checks that read the same change save it once.
	again := env.link(t)
	link := guidelineSourceLink{documentID: again.ID, organizationID: env.scope.OrganizationID, contentHash: guidelineSourceText{text: "# Style guide\n\n## Tone\n\nUse formal French."}.hash()}
	first, saved, err := api.replaceSourceText(t.Context(), link, source)
	require.NoError(t, err)
	require.True(t, saved)
	_, saved, err = api.replaceSourceText(t.Context(), link, source)
	require.NoError(t, err)
	require.False(t, saved)
	store, err := env.objects.Resolve(first.storageLocationID)
	require.NoError(t, err)
	_, _, err = store.Get(t.Context(), first.storageKey)
	require.NotErrorIs(t, err, objectstore.ErrNotFound)
}

func TestNotionPagePicker(t *testing.T) {
	env := newGuidelineSourceEnv(t)
	env.notion.pages[uuid.NewString()] = &notionTestPage{title: "Private notes", sharedWith: []string{"someone-else"}}
	path := env.scope.OrgPath("/pipes/notion/pages")
	found := env.json(http.MethodGet, path+"?query=style", "")
	require.Equal(t, http.StatusOK, found.Code, found.Body.String())
	require.Contains(t, found.Body.String(), env.pageID)
	require.NotContains(t, env.json(http.MethodGet, path, "").Body.String(), "Private notes")
	byLink := env.json(http.MethodGet, path+"?query=https://www.notion.so/Style-guide-"+strings.ReplaceAll(env.pageID, "-", ""), "")
	require.Contains(t, byLink.Body.String(), env.pageID)
	require.Equal(t, http.StatusBadRequest, env.json(http.MethodGet, path+"?query="+strings.Repeat("a", 201), "").Code)
	require.Equal(t, http.StatusBadRequest, env.json(http.MethodGet, path+"?kind=comment", "").Code)
	env.notion.tokens = nil
	require.Contains(t, env.json(http.MethodGet, path, "").Body.String(), "pipes_not_connected")
}
