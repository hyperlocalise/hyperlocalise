package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/stretchr/testify/require"
)

func TestTMSMatchRoutes(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-password-that-is-long-enough-for-this")
	refusal := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if refusal != 0 {
			w.WriteHeader(refusal)
			return
		}
		_, _ = w.Write([]byte(`{"data":[]}`))
	}))
	t.Cleanup(server.Close)
	api := &projectAPI{tms: &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x"}},
		http:   server.Client(),
	}}
	mux := http.NewServeMux()
	api.registerInternal(mux)
	send := func(token, search, kind, fields string) *httptest.ResponseRecorder {
		body := `{"organizationId":"org","providerKind":"` + kind + `","credentialId":"cred","sourceLanguage":"en","targetLanguage":"fr",` + fields + `}`
		req := httptest.NewRequest(http.MethodPost, "/internal/tms/matches/"+search, strings.NewReader(body))
		req.Header.Set(serverCallTokenHeader, token)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	const text = `"expressions":["Sign in"]`
	const project = text + `,"externalProjectId":"1","limit":10`

	for _, test := range []struct {
		name, token, search, kind, fields string
		refusal, status                   int
		body                              string
	}{
		{name: "no token", token: "wrong", search: "glossary", kind: "crowdin", fields: project, status: http.StatusUnauthorized},
		{name: "unknown search", search: "other", kind: "crowdin", fields: project, status: http.StatusNotFound},
		{name: "no text", search: "glossary", kind: "crowdin", fields: `"expressions":[],"externalProjectId":"1"`, status: http.StatusBadRequest},
		{name: "blank text", search: "glossary", kind: "crowdin", fields: `"expressions":[" "],"externalProjectId":"1"`, status: http.StatusBadRequest},
		{name: "memory without a limit", search: "memory", kind: "crowdin", fields: text + `,"externalProjectId":"1"`, status: http.StatusBadRequest},
		{name: "memory without a project", search: "memory", kind: "crowdin", fields: text + `,"limit":1`, status: http.StatusBadRequest},
		{name: "Lokalise glossary without a project", search: "glossary", kind: "lokalise", fields: text, status: http.StatusBadRequest},
		{name: "Crowdin glossary without a project", search: "glossary", kind: "crowdin", fields: text, status: http.StatusOK, body: `{"matches":[]}`},
		{name: "memory", search: "memory", kind: "crowdin", fields: project, status: http.StatusOK, body: `{"matches":[]}`},
		{name: "not in Phrase Strings", search: "memory", kind: "phrase", fields: project, status: http.StatusNotImplemented},
		{name: "bad credentials", search: "memory", kind: "crowdin", fields: project, refusal: http.StatusUnauthorized, status: http.StatusUnauthorized, body: `"crowdin_auth_invalid"`},
		{name: "TMS down", search: "glossary", kind: "crowdin", fields: project, refusal: http.StatusBadGateway, status: http.StatusServiceUnavailable},
	} {
		t.Run(test.name, func(t *testing.T) {
			refusal = test.refusal
			token := test.token
			if token == "" {
				token = serverCallToken()
			}
			rec := send(token, test.search, test.kind, test.fields)
			require.Equal(t, test.status, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), test.body)
		})
	}
}
