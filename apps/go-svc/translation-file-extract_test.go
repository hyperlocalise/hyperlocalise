package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

func postTranslationFileExtract(t *testing.T, mux *http.ServeMux, token string, source []byte, request any) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	encoded, err := json.Marshal(request)
	require.NoError(t, err)
	require.NoError(t, form.WriteField(translationFileRenderRequestFormName, string(encoded)))
	file, err := form.CreateFormFile(translationFileRenderSourceFormName, "source")
	require.NoError(t, err)
	_, err = file.Write(source)
	require.NoError(t, err)
	require.NoError(t, form.Close())

	req := httptest.NewRequest(http.MethodPost, "/internal/translation-files/extract", &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	if token != "" {
		req.Header.Set(serverCallTokenHeader, token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

// decodeExtractedEntries returns the extracted strings by key, without the file order.
func decodeExtractedEntries(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	entries := decodeExtractedOutput(t, rec)
	delete(entries, translationfileparser.EntriesOrderMetaKey)
	return entries
}

func decodeExtractedOutput(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body struct {
		Entries map[string]any `json:"entries"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Entries
}

func TestExtractTranslationFileReadsNestedJSONKeys(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"home":{"title":"Welcome","items":["One","Two"]},"cta":"Sign up for {count} seats"}`),
		translationFileExtractRequest{SourcePath: "locales/en.json", Locale: "en"},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	entries := decodeExtractedEntries(t, rec)
	require.Equal(t, "Welcome", entries["home.title"])
	require.Equal(t, "One", entries["home.items[0]"])
	require.Equal(t, "Two", entries["home.items[1]"])
	require.Equal(t, "Sign up for {count} seats", entries["cta"])
	require.Len(t, entries, 4)
	// The keys in the order the file has them, for the editor.
	require.Equal(t,
		[]any{"home.title", "home.items[0]", "home.items[1]", "cta"},
		decodeExtractedOutput(t, rec)[translationfileparser.EntriesOrderMetaKey],
	)
}

func TestExtractTranslationFileAppliesJSONImportSettings(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"banner":{"content":"Trade now","context":"Headline","char_limit":20},"content":{"content":"Join","context":"Button","char_limit":8}}`),
		translationFileExtractRequest{
			SourcePath:     "records.json",
			Locale:         "en",
			ImportSettings: json.RawMessage(`{"json":{"keyPaths":["*.content"],"contextFields":["context"],"characterLimitFields":["char_limit"]}}`),
		},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	entries := decodeExtractedEntries(t, rec)
	require.Len(t, entries, 2)
	require.Equal(t, map[string]any{"text": "Join", "context": "Button", "maxLength": float64(8)}, entries["content.content"])
	require.Contains(t, entries, "banner.content")
}

func TestExtractTranslationFileRefusesInvalidImportSettings(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"a":"b"}`),
		translationFileExtractRequest{SourcePath: "en.json", Locale: "en", ImportSettings: json.RawMessage(`[1]`)},
	)

	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestExtractTranslationFileSplitsWithABuiltInTemplate(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"intro":"Hello there. Welcome back."}`),
		translationFileExtractRequest{SourcePath: "en.json", Locale: "en", SRX: "default"},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	entries := decodeExtractedEntries(t, rec)
	require.Contains(t, entries, "intro#srx.0")
	require.Contains(t, entries, "intro#srx.1")
	require.NotContains(t, entries, "intro")
}

func TestExtractTranslationFileNeverReadsAnSRXPath(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"intro":"Hello."}`),
		translationFileExtractRequest{SourcePath: "en.json", SRX: "/etc/passwd"},
	)

	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestExtractTranslationFileRefusesAFileItCannotRead(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token,
		[]byte(`{"broken":`),
		translationFileExtractRequest{SourcePath: "en.json"},
	)

	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "extract_failed")
	require.NotContains(t, rec.Body.String(), "broken")
}

func TestExtractTranslationFileNeedsTheServerToken(t *testing.T) {
	mux, _ := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, "",
		[]byte(`{"a":"b"}`),
		translationFileExtractRequest{SourcePath: "en.json"},
	)

	require.Equal(t, http.StatusUnauthorized, rec.Code)
}
