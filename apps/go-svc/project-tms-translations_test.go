package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/stretchr/testify/require"
)

func TestSaveTMSTranslations(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-password-that-is-long-enough-for-this")
	imported := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer := func(data string) { _, _ = w.Write([]byte(`{"response":{"code":"SUCCESS","data":` + data + `}}`)) }
		switch r.Method + " " + r.URL.Path {
		case "GET /files-api/v2/projects/p1/file/status":
			answer(`{"fileType":"` + strings.TrimPrefix(r.URL.Query().Get("fileUri"), "app.") + `"}`)
		case "GET /files-api/v2/projects/p1/file":
			_, _ = w.Write([]byte(`{"a":"Hello"}`))
		case "GET /strings-api/v2/projects/p1/source-strings":
			answer(`{"items":[{"hashcode":"h1","stringText":"Hello"}]}`)
		case "POST /files-api/v2/projects/p1/locales/fr/file/import":
			imported = true
			answer(`{"stringCount":1}`)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	account := "acct"
	api := &projectAPI{tms: &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x", AccountID: &account}},
		http:   server.Client(),
	}}
	mux := http.NewServeMux()
	api.registerInternal(mux)
	send := func(token, file, translations string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/internal/tms/translations", strings.NewReader(`{"organizationId":"org","providerKind":"smartling","credentialId":"cred","externalProjectId":"p1","externalFileId":"`+file+`","targetLocale":"fr","translations":`+translations+`}`))
		req.Header.Set(serverCallTokenHeader, token)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	require.Equal(t, http.StatusUnauthorized, send("wrong", "app.json", `[{"externalStringId":"h1","text":"Bonjour"}]`).Code)
	require.Equal(t, http.StatusBadRequest, send(serverCallToken(), "app.json", `[{"externalStringId":"h1","text":" "}]`).Code)
	require.False(t, imported)

	saved := send(serverCallToken(), "app.json", `[{"externalStringId":"h1","text":"Bonjour"},{"externalStringId":"gone","text":"x"}]`)
	require.Equal(t, http.StatusOK, saved.Code, saved.Body.String())
	require.JSONEq(t, `{"failures":[{"externalStringId":"gone","message":"Smartling no longer has this string in the file"}]}`, saved.Body.String())
	require.True(t, imported)

	unsupported := send(serverCallToken(), "app.docx", `[{"externalStringId":"h1","text":"Bonjour"}]`)
	require.Equal(t, http.StatusBadGateway, unsupported.Code)
	require.Contains(t, unsupported.Body.String(), "docx")
}
