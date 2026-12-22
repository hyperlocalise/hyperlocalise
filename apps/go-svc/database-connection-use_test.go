package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// limitedTestPool is a pool with exactly the given number of connections. With one, a request
// that asks for a second connection while it holds the first cannot finish.
func limitedTestPool(t *testing.T, connections int32) *pgxpool.Pool {
	t.Helper()
	config, err := pgxpool.ParseConfig(os.Getenv(testenv.EnvDatabaseURL))
	require.NoError(t, err)
	config.MaxConns = connections
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func TestEditorCatSavesAtOnceFinishWithTheProductionPool(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.Pool = limitedTestPool(t, goSvcMaxDBConns)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	const saves = 4 * int(goSvcMaxDBConns)
	keyIDs := make([]string, saves)
	for i := range keyIDs {
		keyIDs[i] = mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key.%d", i), "Hello")
	}

	codes := make([]int, saves)
	var wg sync.WaitGroup
	for i, keyID := range keyIDs {
		wg.Go(func() {
			codes[i] = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
				`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Bonjour"}`).Code
		})
	}
	wg.Wait()
	for _, code := range codes {
		require.Equal(t, http.StatusOK, code)
	}
}

func TestRequestsNeedOneConnectionAtATime(t *testing.T) {
	t.Run("save every copy of a string and undo it", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "admin")
		api.Pool = limitedTestPool(t, 1)
		first := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "member.a", "Member")
		mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "b.json"), "member.b", "Member")
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+first+`","text":"Membre","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		var operationID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			select distinct operation_id from project_translation_revisions
			where project_id=$1 and operation_id is not null`, scope.ProjectID).Scan(&operationID))
		rec = editorCatRequestScope(api, scope, http.MethodPost,
			editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape(operationID)+"/undo"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("search the editor's list and find its next untranslated string", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "admin")
		seedEditorCatCommonWord(t, scope, 3)
		api.Pool = limitedTestPool(t, 1)
		for _, query := range []string{"/queue?search=common", "/queue?search=common&grouped=true", "/queue?search=common&offset=100", "/queue?includeTargets=true", "/queue/next-untranslated?search=common"} {
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat"+query+"&sourcePath=*&targetLocale=fr"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		}
	})

	t.Run("open a query", func(t *testing.T) {
		api, scope := issueSheetTestAPI(t, true)
		api.pool = limitedTestPool(t, 1)
		_, identifier := mustIssueSheetIssue(t, scope, 1, "Which tone?")
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/"+identifier), ""))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("list a glossary's concepts with their terms", func(t *testing.T) {
		api, scope := glossaryTestAPI(t, "admin")
		glossary := glossaryCall(t, api, scope, http.MethodPost, scope.OrgPath("/glossaries"), `{"name":"Shop","sourceLocale":"en-US"}`, http.StatusCreated)["glossary"].(map[string]any)
		base := scope.OrgPath("/glossaries/" + glossary["id"].(string) + "/concepts")
		glossaryCall(t, api, scope, http.MethodPost, base, `{"primaryTerm":"Cart","terms":[{"locale":"fr-FR","term":"Panier"}]}`, http.StatusCreated)
		glossaryCall(t, api, scope, http.MethodPost, base, `{"primaryTerm":"Parcel","terms":[{"locale":"fr-FR","term":"Colis"}]}`, http.StatusCreated)

		api.pool = limitedTestPool(t, 1)
		terms := map[string]string{}
		for _, concept := range glossaryRows(glossaryCall(t, api, scope, http.MethodGet, base, "", http.StatusOK)["concepts"]) {
			for _, term := range glossaryRows(concept["terms"]) {
				if term["locale"] == "fr-FR" {
					terms[concept["primaryTerm"].(string)] = term["term"].(string)
				}
			}
		}
		require.Equal(t, map[string]string{"Cart": "Panier", "Parcel": "Colis"}, terms)
	})

	t.Run("change the permissions of someone else's API key", func(t *testing.T) {
		env := newAPIKeyTestEnv(t, "admin")
		key := env.mustCreate(t, env.addMember(t, "developer"), `{"name":"CI","permissions":["jobs:read"]}`).APIKey
		env.api.pool = limitedTestPool(t, 1)
		rec := env.request(env.owner, http.MethodPatch, "/"+key.ID, `{"permissions":["jobs:read","jobs:write"]}`)
		require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
		var raw []byte
		require.NoError(t, env.scope.Pool.QueryRow(t.Context(), `select permissions from organization_api_keys where id=$1`, key.ID).Scan(&raw))
		var permissions []string
		require.NoError(t, json.Unmarshal(raw, &permissions))
		require.Equal(t, []string{"jobs:read", "jobs:write"}, permissions)
	})
}
