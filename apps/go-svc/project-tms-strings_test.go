package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/stretchr/testify/require"
)

func TestTMSStringSaveOverAChangedTranslation(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-password-that-is-long-enough-for-this")
	writes := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method != http.MethodGet:
			writes++
			_, _ = w.Write([]byte(`{"data":[{"data":{"id":10,"text":"Salut"}}]}`))
		case r.URL.Path == "/projects/1/languages/fr/translations":
			_, _ = w.Write([]byte(`{"data":[{"data":{"translationId":10,"text":"Bonjour","createdAt":"2026-12-01T10:00:00+00:00"}}]}`))
		default:
			_, _ = w.Write([]byte(`{"data":[]}`))
		}
	}))
	t.Cleanup(server.Close)
	api := &projectAPI{tms: &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x"}},
		http:   server.Client(),
	}}
	mux := http.NewServeMux()
	api.registerInternal(mux)

	for _, test := range []struct {
		name, locale, fields string
		refused              bool
	}{
		{"the person saw another text", "fr", `"text":"Salut","baseText":"Coucou"`, true},
		{"the person saw no translation", "fr", `"text":"Salut","baseText":""`, true},
		{"the person cleared a changed text", "fr", `"text":"","baseText":"Coucou"`, true},
		{"nothing changed", "fr", `"text":"Salut","baseText":"Bonjour"`, false},
		{"both wrote the same text", "fr", `"text":"Bonjour","baseText":"Coucou"`, false},
		{"still no translation", "de", `"text":"Salut","baseText":""`, false},
		{"the translation was removed", "de", `"text":"Salut","baseText":"Coucou"`, true},
		{"an older client", "fr", `"text":"Salut"`, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			writes = 0
			body := `{"organizationId":"org","providerKind":"crowdin","credentialId":"cred","externalProjectId":"1","externalStringId":"5","targetLocale":"` + test.locale + `",` + test.fields + `}`
			req := httptest.NewRequest(http.MethodPost, "/internal/tms/strings/save-translation", strings.NewReader(body))
			req.Header.Set(serverCallTokenHeader, serverCallToken())
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			if test.refused {
				require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), `"stale_base"`)
				require.Contains(t, rec.Body.String(), "changed in Crowdin")
				require.Zero(t, writes)
				return
			}
			require.NotContains(t, rec.Body.String(), "stale_base")
			require.NotZero(t, writes)
		})
	}
}

func TestTMSStringRoutes(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-password-that-is-long-enough-for-this")
	refusal := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if refusal != 0 {
			w.WriteHeader(refusal)
			_, _ = w.Write([]byte(`{"error":{"message":"No"}}`))
			return
		}
		switch r.URL.Path {
		case "/projects/1/languages/fr/translations":
			_, _ = w.Write([]byte(`{"data":[{"data":{"translationId":10,"text":"Bonjour","createdAt":"2026-12-01T10:00:00+00:00"}}]}`))
		case "/projects/1/strings":
			_, _ = w.Write([]byte(`{"data":[{"data":{"id":5,"fileId":7,"identifier":"title","text":"Hello","type":"text"}},{"data":{"id":6,"fileId":7,"identifier":"body","text":"Read","type":"text"}}]}`))
		case "/projects/1/files/7/download":
			_, _ = w.Write([]byte(`{"data":{"url":"http://` + r.Host + `/storage/7"}}`))
		case "/storage/7":
			_, _ = w.Write([]byte(`{"title":"Hello"}`))
		case "/projects/1/labels":
			_, _ = w.Write([]byte(`{"data":[{"data":{"id":3,"title":"Legal"}}]}`))
		case "/projects/1/approvals", "/projects/1/comments":
			_, _ = w.Write([]byte(`{"data":[]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	api := &projectAPI{tms: &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x"}},
		http:   server.Client(),
	}}
	mux := http.NewServeMux()
	api.registerInternal(mux)
	send := func(token, action, kind, fields string) *httptest.ResponseRecorder {
		body := `{"organizationId":"org","providerKind":"` + kind + `","credentialId":"cred","externalProjectId":"1",` + fields + `}`
		req := httptest.NewRequest(http.MethodPost, "/internal/tms/strings/"+action, strings.NewReader(body))
		req.Header.Set(serverCallTokenHeader, token)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	const fields = `"externalStringId":"5","targetLocale":"fr"`

	require.Equal(t, http.StatusUnauthorized, send("wrong", "translation", "crowdin", fields).Code)
	require.Equal(t, http.StatusNotFound, send(serverCallToken(), "delete", "crowdin", fields).Code)
	require.Equal(t, http.StatusBadRequest, send(serverCallToken(), "translation", "crowdin", `"externalStringId":"5"`).Code)
	require.Equal(t, http.StatusBadRequest, send(serverCallToken(), "add-comment", "crowdin", fields).Code)
	require.Equal(t, http.StatusBadRequest, send(serverCallToken(), "set-hidden", "crowdin", `"isHidden":true`).Code)

	read := send(serverCallToken(), "translation", "crowdin", fields)
	require.Equal(t, http.StatusOK, read.Code, read.Body.String())
	require.JSONEq(t, `{"translation":{"text":"Bonjour","externalTranslationId":"10","isApproved":false}}`, read.Body.String())
	require.JSONEq(t, `{"comments":[]}`, send(serverCallToken(), "comments", "crowdin", fields).Body.String())
	require.JSONEq(t, `{"updatedCount":2}`, send(serverCallToken(), "set-hidden", "crowdin", `"externalStringIds":["5","6"],"isHidden":true`).Body.String())

	const list = `"targetLocale":"fr","sourcePath":"app/home.json","externalResourceId":"7","list":{"offset":0,"limit":1}`
	listed := send(serverCallToken(), "list", "crowdin", list)
	require.Equal(t, http.StatusOK, listed.Code, listed.Body.String())
	require.JSONEq(t, `{"sourcePath":"app/home.json","filename":"home.json","targetLocale":"fr","truncated":true,
		"provider":{"kind":"crowdin","resourceType":"file","externalProjectId":"1","externalResourceId":"7","externalUrl":null,"syncState":"synced","sourceLocale":null,"targetLocales":[],"localeReadiness":{},"revision":null,"format":null,"lastSyncedAt":null},
		"pagination":{"offset":0,"limit":1,"returnedCount":1,"totalCount":2,"hasMore":true},
		"segments":[{"externalStringId":"5","key":"title","sourceText":"Hello","context":null,"type":"text"}]}`, listed.Body.String())
	require.Equal(t, http.StatusBadRequest, send(serverCallToken(), "list", "crowdin", strings.Replace(list, `"limit":1`, `"limit":0`, 1)).Code)
	const file = `"sourcePath":"app/home.json","externalResourceId":"7"`
	opened := send(serverCallToken(), "file", "crowdin", file+`,"includeContent":true`)
	require.Equal(t, http.StatusOK, opened.Code, opened.Body.String())
	require.Contains(t, opened.Body.String(), `"content":{"byteSize":17,"text":"{\"title\":\"Hello\"}"}`)
	require.Contains(t, opened.Body.String(), `"filename":"home.json"`)
	require.Contains(t, send(serverCallToken(), "file", "crowdin", file).Body.String(), `"content":null`)
	require.Contains(t, send(serverCallToken(), "file", "phrase", file+`,"includeContent":true`).Body.String(), `"content":null`)
	require.Contains(t, send(serverCallToken(), "file", "crowdin", strings.Replace(file, `"7"`, `"8"`, 1)+`,"includeContent":true`).Body.String(), `"strings":[{"externalStringId":"5"`)
	refusal = http.StatusForbidden
	require.Contains(t, send(serverCallToken(), "file", "crowdin", file+`,"includeContent":true`).Body.String(), `"content":null`)
	refusal = 0
	require.JSONEq(t, `{"labels":[{"id":"3","title":"Legal"}]}`, send(serverCallToken(), "labels", "crowdin", `"targetLocale":""`).Body.String())

	for _, test := range []struct {
		refusal              int
		action, kind, fields string
		status               int
		code                 string
	}{
		{0, "list-project", "phrase", `"targetLocale":"fr","list":{"limit":1}`, http.StatusNotImplemented, "provider_cat_unsupported"},
		{0, "resolve-comment", "crowdin", `"externalCommentId":"x"`, http.StatusBadRequest, "invalid_crowdin_project_or_comment_id"},
		{0, "translation", "crowdin", fields + `,"sourcePath":"k","externalResourceId":"7","resourceType":"key"`, http.StatusNotImplemented, "provider_cat_unsupported"},
		{0, "resolve-comment", "lokalise", `"externalCommentId":"1"`, http.StatusNotImplemented, "provider_cat_unsupported"},
		{http.StatusUnauthorized, "file", "crowdin", file + `,"includeContent":true`, http.StatusUnauthorized, "crowdin_auth_invalid"},
		{http.StatusUnauthorized, "translation", "crowdin", fields, http.StatusUnauthorized, "crowdin_auth_invalid"},
		{http.StatusForbidden, "comments", "lokalise", fields, http.StatusUnauthorized, "lokalise_auth_invalid"},
		{http.StatusServiceUnavailable, "comments", "crowdin", fields, http.StatusServiceUnavailable, "tms_provider_unavailable"},
	} {
		refusal = test.refusal
		rec := send(serverCallToken(), test.action, test.kind, test.fields)
		require.Equal(t, test.status, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"`+test.code+`"`)
	}

	refusal = 0
	api.tms.tokens = stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x", AuthMode: "oauth"}}
	phraseTMS := send(serverCallToken(), "file", "phrase", file+`,"includeContent":true`)
	require.Equal(t, http.StatusOK, phraseTMS.Code, phraseTMS.Body.String())
	require.Contains(t, phraseTMS.Body.String(), `"content":null`)
	require.Equal(t, http.StatusNotImplemented, send(serverCallToken(), "file", "phrase", `"sourcePath":"app/home.json"`).Code)
}
