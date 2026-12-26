package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func internalEditorExportRequest(token string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	registerRoutes(mux, newHandler(), mockSessionVerifier{})
	req := httptest.NewRequest(http.MethodPost, "/internal/editor-export/filtered/serialize", strings.NewReader(
		`{"format":"csv","rows":[{"key":"hello","sourceText":"Hello","targetText":"Bonjour","sourceLocale":"en","targetLocale":"fr","sourcePath":"en.json"}]}`))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set(serverCallTokenHeader, token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestInternalEditorExportSerialize(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", testCookiePassword)

	require.Equal(t, http.StatusUnauthorized, internalEditorExportRequest("").Code)
	require.Equal(t, http.StatusUnauthorized, internalEditorExportRequest("wrong").Code)

	rec := internalEditorExportRequest(serverCallToken())
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Bonjour")

	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	require.Equal(t, http.StatusUnauthorized, internalEditorExportRequest(serverCallToken()).Code)
}
