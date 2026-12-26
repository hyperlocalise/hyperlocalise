package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

func TestExtractPdfPages(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	scan, err := translationfileparser.FixtureScannedPDF(7)
	require.NoError(t, err)
	mux := http.NewServeMux()
	registerRoutes(mux, newHandler(), mockSessionVerifier{})
	request := func(t *testing.T, query string, template []byte, signed bool) *httptest.ResponseRecorder {
		body := newPdfApplyMultipartBody(t, template, map[string]string{})
		req := httptest.NewRequest(http.MethodPost, "/internal/pdf/pages"+query, body)
		req.Header.Set("Content-Type", body.contentType)
		if signed {
			req.Header.Set(serverCallTokenHeader, serverCallToken())
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	t.Run("answers with the last pages and the page count", func(t *testing.T) {
		rec := request(t, "?first=5&count=5", scan, true)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, "7", rec.Header().Get("X-Hyperlocalise-Page-Count"))
		_, total, err := translationfileparser.ExtractPDFPages(t.Context(), rec.Body.Bytes(), 0, 1)
		require.NoError(t, err)
		require.Equal(t, 2, total)
	})
	t.Run("has no content past the last page", func(t *testing.T) {
		rec := request(t, "?first=7&count=5", scan, true)
		require.Equal(t, http.StatusNoContent, rec.Code)
		require.Equal(t, "7", rec.Header().Get("X-Hyperlocalise-Page-Count"))
	})
	t.Run("refuses a wrong range, a damaged file and other callers", func(t *testing.T) {
		require.Equal(t, http.StatusBadRequest, request(t, "?first=0", scan, true).Code)
		require.Equal(t, http.StatusBadRequest, request(t, "?first=-1&count=5", scan, true).Code)
		require.Equal(t, http.StatusUnprocessableEntity, request(t, "?first=0&count=5", []byte("%PDF-1.7"), true).Code)
		require.Equal(t, http.StatusUnauthorized, request(t, "?first=0&count=5", scan, false).Code)
	})
}

func TestApplyPdfWritesAScanWithItsText(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	scan, err := translationfileparser.FixtureScannedPDF(1)
	require.NoError(t, err)
	mux := http.NewServeMux()
	registerRoutes(mux, newHandler(), mockSessionVerifier{})
	body := newPdfApplyMultipartBody(t, scan, map[string]string{"page-1#1": "Contrat"}, map[string]string{"page-1#1": "Agreement", "page-1#2": "Signed"})
	req := httptest.NewRequest(http.MethodPost, "/internal/pdf/apply", body)
	req.Header.Set("Content-Type", body.contentType)
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	entries, err := translationfileparser.ReadPDFEntries(rec.Body.Bytes())
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, "Contrat Signed", entries[0].Text)
}
