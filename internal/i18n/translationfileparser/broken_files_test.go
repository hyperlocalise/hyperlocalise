package translationfileparser

import (
	"bytes"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func TestUnclosedTagKeepsTheRestOfTheFile(t *testing.T) {
	// The quote after "terms is missing, so the tag runs to the end of the file.
	page := `<h1>Welcome</h1><p>Read the <a href="/terms>terms</a> first.</p><p>Thank you</p>`
	for name, marshal := range map[string]func([]byte, map[string]string) ([]byte, error){
		"html":   withoutDiagnostics(MarshalHTML),
		"liquid": withoutDiagnostics(MarshalLiquid),
	} {
		t.Run(name, func(t *testing.T) {
			format := roundTripFormatNamed(t, name)
			values, err := format.parse([]byte(page))
			require.NoError(t, err)
			for key, value := range values {
				values[key] = strings.Replace(value, "Welcome", "Bienvenue", 1)
			}
			out, err := marshal([]byte(page), values)
			require.NoError(t, err)
			require.Equal(t, strings.Replace(page, "Welcome", "Bienvenue", 1), string(out))
		})
	}
}

func TestMarkdownImageInsideALinkKeepsItsClosingBracket(t *testing.T) {
	for _, source := range []string{
		"[![Build](badge.svg)](https://ci.example.com)\n",
		"[![Build](badge.svg) ](https://ci.example.com)\n",
		"- See [![Build][badge]](https://ci.example.com) first\n",
	} {
		for _, mdx := range []bool{false, true} {
			values, err := MarkdownParser{MDX: mdx}.Parse([]byte(source))
			require.NoError(t, err)
			require.NotEmpty(t, values)
			for key, value := range values {
				values[key] = strings.Replace(value, "Build", "Compilation", 1)
			}
			require.Equal(t, strings.Replace(source, "Build", "Compilation", 1), string(MarshalMarkdown([]byte(source), values, mdx)))
		}
	}
}

func TestJSONWithOneInvalidMessageAlwaysReadsTheSame(t *testing.T) {
	// Not every entry is a message, so this is ordinary JSON and "defaultMessage" is a key.
	content := []byte(`{"title":"Hello","form":{"defaultMessage":["Name","Email"]}}`)
	want := map[string]string{"title": "Hello", "form.defaultMessage[0]": "Name", "form.defaultMessage[1]": "Email"}
	for range 50 {
		values, err := JSONParser{}.Parse(content)
		require.NoError(t, err)
		require.Equal(t, want, values)
		_, err = MarshalJSONTarget("en.json", content, values, nil)
		require.NoError(t, err)
	}
	for range 50 {
		_, err := JSONParser{}.Parse([]byte(`{"title":{"defaultMessage":"Hello"},"form":{"defaultMessage":["Name"]}}`))
		require.ErrorContains(t, err, "must be string")
	}
}

func TestJSONKeySpelledTwiceReadsAndWritesTheSameString(t *testing.T) {
	for source, want := range map[string]string{
		`{"home.title":"Read","home":{"title":"Other"}}`:             `{"home.title":"Lu","home":{"title":"Other"}}`,
		`{"a":{"b.c":"Other"},"a.b":{"c":"Read"}}`:                   `{"a":{"b.c":"Other"},"a.b":{"c":"Lu"}}`,
		`{"a":{"b":{"c":"Other"},"b.c":"Other"},"a.b":{"c":"Read"}}`: `{"a":{"b":{"c":"Other"},"b.c":"Other"},"a.b":{"c":"Lu"}}`,
		`{"":{"title":"Other"},"title":"Read"}`:                      `{"":{"title":"Other"},"title":"Lu"}`,
	} {
		for range 20 {
			values, err := JSONParser{}.Parse([]byte(source))
			require.NoError(t, err)
			require.Len(t, values, 1, source)
			for key, value := range values {
				require.Equal(t, "Read", value, source)
				values[key] = "Lu"
			}
			out, err := MarshalJSONTarget("en.json", []byte(source), values, nil)
			require.NoError(t, err)
			require.JSONEq(t, want, string(out))
		}
	}
}

func TestJSONContextFieldsKeepOneOrder(t *testing.T) {
	content := []byte(`{"title":{"text":"Hello","note":"Home page","description":"Greeting"}}`)
	for range 50 {
		entries, err := JSONParser{}.ParseIngestEntries(content, JSONImportOptions{ContextFields: []string{"note", "description"}})
		require.NoError(t, err)
		require.Equal(t, "Greeting\nHome page", entries["title.text"].Context)
	}
}

func TestJSONEmptyKeysAreTranslated(t *testing.T) {
	for source, want := range map[string]string{
		`{"home":{"":"Hello"}}`:             `{"home":{"":"Bonjour"}}`,
		`{"":{"title":"Hello"}}`:            `{"":{"title":"Bonjour"}}`,
		`{"home":{"":{"cta":"Hello"}}}`:     `{"home":{"":{"cta":"Bonjour"}}}`,
		`{"":{"":{"title":"Hello"}}}`:       `{"":{"":{"title":"Bonjour"}}}`,
		`{"":{"":{"":"Hello"}}}`:            `{"":{"":{"":"Bonjour"}}}`,
		`{"":{".title":"Hello","title":1}}`: `{"":{".title":"Bonjour","title":1}}`,
	} {
		values, err := JSONParser{}.Parse([]byte(source))
		require.NoError(t, err)
		require.Len(t, values, 1)
		for key := range values {
			values[key] = "Bonjour"
		}
		out, err := MarshalJSONTarget("en.json", []byte(source), values, nil)
		require.NoError(t, err)
		require.JSONEq(t, want, string(out))
	}
}

func TestOfficeParagraphWithPlaceholdersIsNotRewrittenWithItsOwnText(t *testing.T) {
	format := roundTripFormatNamed(t, "docx")
	content := replaceZipPart(t, format.sample(t), "word/document.xml", []byte(
		`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>`+
			`<w:r w:rsidR="00A1"><w:t>Read the </w:t></w:r><w:proofErr/><w:r><w:rPr><w:b/></w:rPr><w:t>terms</w:t></w:r></w:p></w:body></w:document>`))
	values, err := format.parse(content)
	require.NoError(t, err)
	out, err := format.marshal(content, values)
	require.NoError(t, err)
	require.Equal(t, string(zipPart(t, content, "word/document.xml")), string(zipPart(t, out, "word/document.xml")))
}

// Other tools can leave text in the cells a merged range hides. Writing it would replace the
// text the range shows.
func TestXLSXHiddenTextOfAMergedRangeDoesNotReplaceItsShownText(t *testing.T) {
	format := roundTripFormatNamed(t, "xlsx")
	cell := func(address, text string) string {
		return `<c r="` + address + `" t="inlineStr"><is><t>` + text + `</t></is></c>`
	}
	for name, tc := range map[string]struct{ rows, merged, shown string }{
		"cells": {
			`<row r="1">` + cell("A1", "Shown") + cell("B1", "Hidden") + `</row>`, "A1:B1", "A1",
		},
		"target column": {
			`<row r="1">` + cell("A1", "Key") + cell("B1", "English") + cell("C1", "French") + `</row>` +
				`<row r="2">` + cell("A2", "a") + cell("B2", "Shown") + `</row>` +
				`<row r="3">` + cell("A3", "b") + cell("B3", "Hidden") + `</row>`, "C2:C3", "C2",
		},
	} {
		t.Run(name, func(t *testing.T) {
			content := replaceZipPart(t, format.sample(t), "xl/worksheets/sheet1.xml", []byte(
				`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`+tc.rows+
					`</sheetData><mergeCells><mergeCell ref="`+tc.merged+`"/></mergeCells></worksheet>`))
			values, err := ParseXLSXLocale(content, "en", "en")
			require.NoError(t, err)
			require.Len(t, values, 2)
			for key, value := range values {
				values[key] = value + " (fr)"
			}
			out, err := MarshalXLSX(content, values, "en", "fr")
			require.NoError(t, err)
			workbook, err := excelize.OpenReader(bytes.NewReader(out))
			require.NoError(t, err)
			defer func() { _ = workbook.Close() }()
			got, err := workbook.GetCellValue("Strings", tc.shown)
			require.NoError(t, err)
			require.Equal(t, "Shown (fr)", got)
		})
	}
}

// Each row has text in the first column and a number in the last of Excel's 16,384 columns. The
// file is about 30 KB and needed 9 GB.
func TestXLSXWithFarApartCellsIsRefused(t *testing.T) {
	format := roundTripFormatNamed(t, "xlsx")
	build := func(rows int) []byte {
		var data strings.Builder
		for row := range rows {
			fmt.Fprintf(&data, `<row r="%[1]d"><c r="A%[1]d" t="inlineStr"><is><t>Text</t></is></c><c r="XFD%[1]d"><v>1</v></c></row>`, row+1)
		}
		return replaceZipPart(t, format.sample(t), "xl/worksheets/sheet1.xml", []byte(
			`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`+data.String()+`</sheetData></worksheet>`))
	}

	values, err := ParseXLSXLocale(build(3), "en", "en")
	require.NoError(t, err)
	require.Len(t, values, 3)

	_, err = ParseXLSXLocale(build(2000), "en", "en")
	require.ErrorIs(t, err, ErrXLSXTooSparse)
}
