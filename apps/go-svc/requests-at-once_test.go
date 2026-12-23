package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// requestsAtOnce is four requests for each database connection that one go-svc task has, so most
// of them wait for a connection while others hold one.
const requestsAtOnce = 4 * int(goSvcMaxDBConns)

// requireAllSucceedAtOnce sends requestsAtOnce requests at the same time. Requests that wait for
// each other's connection fail here with a 500 after the route's 30 second limit.
func requireAllSucceedAtOnce(t *testing.T, status int, send func(request int) *httptest.ResponseRecorder) {
	t.Helper()
	answers := make([]*httptest.ResponseRecorder, requestsAtOnce)
	testenv.AtOnce(requestsAtOnce, func(request int) { answers[request] = send(request) })
	for request, answer := range answers {
		require.Equal(t, status, answer.Code, "request %d: %s", request, answer.Body.String())
	}
}

// editorAtOnce is an editor on the production number of connections, with one French string per
// request.
type editorAtOnce struct {
	api   *editorCatAPI
	scope *testenv.Scope
	keys  []string
}

func newEditorAtOnce(t *testing.T) editorAtOnce {
	t.Helper()
	api, scope := editorCatTestAPI(t, "admin")
	api.Pool = limitedTestPool(t, goSvcMaxDBConns)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	e := editorAtOnce{api: api, scope: scope, keys: make([]string, requestsAtOnce)}
	for i := range e.keys {
		e.keys[i] = mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key.%d", i), fmt.Sprintf("Hello %d", i))
	}
	return e
}

func (e editorAtOnce) send(method, suffix, body string) *httptest.ResponseRecorder {
	return editorCatRequestScope(e.api, e.scope, method, editorCatPathFor(e.scope, "/files/detail/cat"+suffix), body)
}

func (e editorAtOnce) save(key, text string) *httptest.ResponseRecorder {
	return e.send(http.MethodPost, "/translations", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+key+`","text":"`+text+`"}`)
}

// translations counts the project's French translations with the text pattern and the status.
func (e editorAtOnce) translations(t *testing.T, textLike, status string) int {
	t.Helper()
	var count int
	require.NoError(t, e.scope.Pool.QueryRow(t.Context(), `
		select count(*) from project_translations
		where project_id = $1 and target_locale = 'fr' and text like $2 and status::text like $3`,
		e.scope.ProjectID, textLike, status).Scan(&count))
	return count
}

func TestEditorRequestsAtOnceFinishWithTheProductionPool(t *testing.T) {
	t.Run("save", func(t *testing.T) {
		e := newEditorAtOnce(t)
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder { return e.save(e.keys[i], "Bonjour") })
		require.Equal(t, requestsAtOnce, e.translations(t, "Bonjour", "%"))
	})

	t.Run("approve", func(t *testing.T) {
		e := newEditorAtOnce(t)
		for _, key := range e.keys {
			mustEditorCatTranslation(t, e.scope, key, "fr", "Bonjour", "draft")
		}
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			return e.send(http.MethodPatch, "/translations/status", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+e.keys[i]+`","status":"approved"}`)
		})
		require.Equal(t, requestsAtOnce, e.translations(t, "Bonjour", "approved"))
	})

	t.Run("restore an earlier translation", func(t *testing.T) {
		e := newEditorAtOnce(t)
		restore := make([][2]string, requestsAtOnce)
		for i, key := range e.keys {
			editorCatSave(t, e.api, e.scope, key, "Bonjour")
			editorCatSave(t, e.api, e.scope, key, "Salut")
			revisions := editorCatRevisions(t, e.api, e.scope, key)
			restore[i] = [2]string{revisions[1].ID, revisions[0].ID}
		}
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			return e.send(http.MethodPost, "/segments/"+e.keys[i]+"/revisions/"+restore[i][0]+"/restore",
				`{"sourcePath":"a.json","targetLocale":"fr","expectedCurrentRevisionId":"`+restore[i][1]+`"}`)
		})
		require.Equal(t, requestsAtOnce, e.translations(t, "Bonjour", "%"))
	})

	t.Run("replace", func(t *testing.T) {
		e := newEditorAtOnce(t)
		for _, key := range e.keys {
			mustEditorCatTranslation(t, e.scope, key, "fr", "Bonjour Acme", "draft")
		}
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			return e.send(http.MethodPost, "/replace", `{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+e.keys[i]+`"]}`)
		})
		require.Equal(t, requestsAtOnce, e.translations(t, "Bonjour Nova", "%"))
	})

	t.Run("open the list with its translations", func(t *testing.T) {
		e := newEditorAtOnce(t)
		requireAllSucceedAtOnce(t, http.StatusOK, func(int) *httptest.ResponseRecorder {
			return e.send(http.MethodGet, "/queue?sourcePath=*&targetLocale=fr&includeTargets=true", "")
		})
	})

	// Everyone works on one task, so different requests hold connections at the same moment.
	t.Run("everything together", func(t *testing.T) {
		e := newEditorAtOnce(t)
		for _, key := range e.keys {
			mustEditorCatTranslation(t, e.scope, key, "fr", "Bonjour Acme", "draft")
		}
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			key := e.keys[i]
			switch i % 4 {
			case 0:
				return e.save(key, "Salut")
			case 1:
				return e.send(http.MethodPatch, "/translations/status", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+key+`","status":"approved"}`)
			case 2:
				return e.send(http.MethodPost, "/replace", `{"sourcePath":"*","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+key+`"]}`)
			default:
				return e.send(http.MethodGet, "/queue?sourcePath=*&targetLocale=fr&includeTargets=true&grouped=true", "")
			}
		})
	})
}

// Two people who loaded the same version cannot both save: one save is kept and the others are
// told that theirs is out of date.
func TestSavesOfOneStringAtOnceKeepOneTranslation(t *testing.T) {
	e := newEditorAtOnce(t)
	key := e.keys[0]
	mustEditorCatTranslation(t, e.scope, key, "fr", "Bonjour", "draft")

	answers := make([]*httptest.ResponseRecorder, requestsAtOnce)
	testenv.AtOnce(requestsAtOnce, func(i int) {
		answers[i] = e.send(http.MethodPost, "/translations", fmt.Sprintf(
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"%s","text":"Salut %d","baseVersion":1}`, key, i))
	})
	saved := -1
	for i, answer := range answers {
		if answer.Code == http.StatusOK {
			require.Equal(t, -1, saved, "requests %d and %d both saved over version 1", saved, i)
			saved = i
			continue
		}
		require.Equal(t, http.StatusConflict, answer.Code, answer.Body.String())
		require.Contains(t, answer.Body.String(), "stale_base")
	}
	require.NotEqual(t, -1, saved, "one save is kept")
	require.Equal(t, 1, e.translations(t, fmt.Sprintf("Salut %d", saved), "%"))
}

func TestOtherRequestsAtOnceFinishWithTheProductionPool(t *testing.T) {
	t.Run("create queries and open one", func(t *testing.T) {
		api, scope := issueSheetTestAPI(t, true)
		api.pool = limitedTestPool(t, goSvcMaxDBConns)
		identifiers := make([]string, requestsAtOnce)
		requireAllSucceedAtOnce(t, http.StatusCreated, func(i int) *httptest.ResponseRecorder {
			rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, ""), fmt.Sprintf(`{"title":"Question %d"}`, i)))
			var body struct {
				Issue struct {
					Identifier string `json:"identifier"`
				} `json:"issue"`
			}
			if json.Unmarshal(rec.Body.Bytes(), &body) == nil {
				identifiers[i] = body.Issue.Identifier
			}
			return rec
		})
		seen := map[string]bool{}
		for _, identifier := range identifiers {
			require.NotEmpty(t, identifier)
			require.False(t, seen[identifier], "two queries got the number %s", identifier)
			seen[identifier] = true
		}
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			return issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/"+identifiers[i]), ""))
		})
	})

	t.Run("add and list glossary concepts", func(t *testing.T) {
		api, scope := glossaryTestAPI(t, "admin")
		api.pool = limitedTestPool(t, goSvcMaxDBConns)
		glossary := glossaryCall(t, api, scope, http.MethodPost, scope.OrgPath("/glossaries"), `{"name":"Shop","sourceLocale":"en-US"}`, http.StatusCreated)["glossary"].(map[string]any)
		concepts := scope.OrgPath("/glossaries/" + glossary["id"].(string) + "/concepts")
		requireAllSucceedAtOnce(t, http.StatusCreated, func(i int) *httptest.ResponseRecorder {
			return glossaryRequest(api, scope, http.MethodPost, concepts, fmt.Sprintf(`{"primaryTerm":"Cart %d","terms":[{"locale":"fr-FR","term":"Panier %d"}]}`, i, i))
		})
		requireAllSucceedAtOnce(t, http.StatusOK, func(int) *httptest.ResponseRecorder {
			return glossaryRequest(api, scope, http.MethodGet, concepts, "")
		})
		require.Len(t, glossaryCall(t, api, scope, http.MethodGet, concepts, "", http.StatusOK)["concepts"], requestsAtOnce)
	})

	t.Run("create projects and branches, and read progress", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		plan, err := autumn.NewClient(autumn.Config{SecretKey: "test", HTTPClient: alwaysAllowAutumn{}})
		require.NoError(t, err)
		api := &projectAPI{pool: limitedTestPool(t, goSvcMaxDBConns), membership: scope.Membership("admin"), autumn: plan}
		projects := make([]string, requestsAtOnce)
		requireAllSucceedAtOnce(t, http.StatusCreated, func(i int) *httptest.ResponseRecorder {
			rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
				"name": fmt.Sprintf("Shop %d", i), "sourceLocale": "en", "targetLocales": []string{"fr"},
			})
			var body projectResponseBody
			if json.Unmarshal(rec.Body.Bytes(), &body) == nil {
				projects[i] = body.Project.ID
			}
			return rec
		})
		requireAllSucceedAtOnce(t, http.StatusCreated, func(i int) *httptest.ResponseRecorder {
			return projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+projects[i]+"/branches"), map[string]any{"name": "feature"})
		})
		requireAllSucceedAtOnce(t, http.StatusOK, func(i int) *httptest.ResponseRecorder {
			return projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+projects[i]+"/locale-progress"), nil)
		})
	})
}
