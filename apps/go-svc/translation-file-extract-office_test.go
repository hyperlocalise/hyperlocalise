package main

import (
	"archive/zip"
	"bytes"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

// The Word fixture shared by the Go parser and the app's TypeScript Office reader.
const docxBasicFixtureDir = "../../internal/i18n/translationfileparser/testdata/ooxml/docx-basic"

func zipFixtureDir(t *testing.T, dir string) []byte {
	t.Helper()
	var names []string
	require.NoError(t, filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(dir, path)
		names = append(names, filepath.ToSlash(rel))
		return err
	}))
	slices.Sort(names)
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for _, name := range names {
		content, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(name)))
		require.NoError(t, err)
		entry, err := writer.Create(name)
		require.NoError(t, err)
		_, err = entry.Write(content)
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())
	return out.Bytes()
}

func buildExtractWorkbook(t *testing.T, cells map[string]string) []byte {
	t.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	for cell, value := range cells {
		require.NoError(t, workbook.SetCellValue("Sheet1", cell, value))
	}
	buffer, err := workbook.WriteToBuffer()
	require.NoError(t, err)
	return buffer.Bytes()
}

// extractedText is an entry's text, whether `hl entries` wrote it bare or with metadata.
func extractedText(t *testing.T, value any) string {
	t.Helper()
	switch typed := value.(type) {
	case string:
		return typed
	case map[string]any:
		text, ok := typed["text"].(string)
		require.True(t, ok, "entry without text: %#v", typed)
		return text
	default:
		t.Fatalf("unexpected entry %#v", value)
		return ""
	}
}

// A translated Word file, as "Use translation as source" sends it, reads back with the
// original's keys and the translations as text.
func TestExtractTranslationFileRoundTripsAWordFile(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)
	original := zipFixtureDir(t, docxBasicFixtureDir)
	entries, err := translationfileparser.ReadDOCXEntries(original)
	require.NoError(t, err)
	require.NotEmpty(t, entries)

	keys := make([]string, 0, len(entries))
	translations := map[string]string{}
	for _, entry := range entries {
		keys = append(keys, entry.Key)
		// Paragraphs with inline placeholders keep their text.
		if !strings.Contains(entry.Text, "\x1e") {
			translations[entry.Key] = "English " + entry.Key
		}
	}
	require.NotEmpty(t, translations)
	translated, err := translationfileparser.MarshalDOCX(original, translations)
	require.NoError(t, err)

	rec := postTranslationFileExtract(t, mux, token, translated,
		translationFileExtractRequest{SourcePath: "requests/report.docx"},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	got := decodeExtractedEntries(t, rec)
	gotKeys := make([]string, 0, len(got))
	for key := range got {
		gotKeys = append(gotKeys, key)
	}
	slices.Sort(keys)
	slices.Sort(gotKeys)
	require.Equal(t, keys, gotKeys)
	for key, text := range translations {
		require.Equal(t, text, extractedText(t, got[key]), key)
	}
}

// A multilingual sheet sent in English is read by its English column once English is the
// project's source language, under the same keys.
func TestExtractTranslationFileRoundTripsAMultilingualWorkbook(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)
	original := buildExtractWorkbook(t, map[string]string{
		"A1": "Key", "B1": "Chinese",
		"A2": "home.title", "B2": "欢迎",
		"A3": "home.cta", "B3": "开始免费试用",
	})
	translated, err := translationfileparser.MarshalXLSX(original, map[string]string{
		"home.title": "Welcome",
		"home.cta":   "Start free trial",
	}, "zh-CN", "en-US")
	require.NoError(t, err)

	rec := postTranslationFileExtract(t, mux, token, translated,
		translationFileExtractRequest{SourcePath: "requests/prices.xlsx", SourceLocale: "en-US", Locale: "en-US"},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	got := decodeExtractedEntries(t, rec)
	require.Len(t, got, 2)
	require.Equal(t, "Welcome", extractedText(t, got["home.title"]))
	require.Equal(t, "Start free trial", extractedText(t, got["home.cta"]))
}

// A sheet read cell by cell keeps each string's cell as its key once translated in place.
func TestExtractTranslationFileRoundTripsACellLayoutWorkbook(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)
	original := buildExtractWorkbook(t, map[string]string{
		"A1": "套餐", "B1": "价格",
		"A2": "入门版", "C4": "按年计费",
	})
	translations := map[string]string{
		"Sheet1!A1": "Plan",
		"Sheet1!B1": "Price",
		"Sheet1!A2": "Starter",
		"Sheet1!C4": "Billed yearly",
	}
	translated, err := translationfileparser.MarshalXLSX(original, translations, "zh-CN", "en-US")
	require.NoError(t, err)

	rec := postTranslationFileExtract(t, mux, token, translated,
		translationFileExtractRequest{SourcePath: "requests/prices.xlsx", SourceLocale: "en-US", Locale: "en-US"},
	)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	got := decodeExtractedEntries(t, rec)
	require.Len(t, got, len(translations))
	for key, text := range translations {
		require.Equal(t, text, extractedText(t, got[key]), key)
	}
}
