package translationfileparser

import (
	"archive/zip"
	"bytes"
	"context"
	"io"
	"maps"
	"testing"
	"unicode/utf8"

	"github.com/klippa-app/go-pdfium"
	"github.com/stretchr/testify/require"
)

// These fuzz targets hold more formats to the rule of parser_fuzz_test.go: a file that reads
// can be written with translations. Most also check that each translation is read back.

func FuzzDOCXBody(f *testing.F)             { fuzzOfficePart(f, "docx", "word/document.xml") }
func FuzzPPTXSlide(f *testing.F)            { fuzzOfficePart(f, "pptx", "ppt/slides/slide1.xml") }
func FuzzXLSXSheet(f *testing.F)            { fuzzOfficePart(f, "xlsx", "xl/worksheets/sheet1.xml") }
func FuzzXLSXSharedStrings(f *testing.F)    { fuzzOfficePart(f, "xlsx", "xl/sharedStrings.xml") }
func FuzzStringsdictRoundTrip(f *testing.F) { fuzzFormatRoundTrip(f, "apple stringsdict") }
func FuzzMDXRoundTrip(f *testing.F)         { fuzzFormatRoundTrip(f, "mdx") }

// fuzzOfficePart fuzzes the XML of one part. A changed byte in the zip package itself only
// tells that its checksum is wrong.
func fuzzOfficePart(f *testing.F, name, part string) {
	f.Helper()
	format := roundTripFormatNamed(f, name)
	sample := format.sample(&testing.T{})
	f.Add(zipPart(f, sample, part))
	f.Fuzz(func(t *testing.T, content []byte) {
		requireTranslationsReadBack(t, format, replaceZipPart(t, sample, part, content))
	})
}

func FuzzJSONRoundTrip(f *testing.F)  { fuzzJSON(f, "en.json") }
func FuzzJSONCRoundTrip(f *testing.F) { fuzzJSON(f, "en.jsonc") }

func fuzzJSON(f *testing.F, path string) {
	f.Helper()
	f.Add([]byte(`{"home":{"title":"Hello","limit":1,"items":["a",{"b":"c"}]},"a.b":"d"}`))
	f.Add([]byte(`{"welcome":{"defaultMessage":"Hi","description":"Greeting"}}`))
	f.Add([]byte("{\n  // Title\n  \"home\": { /* note */ \"title\": \"Hello\", },\n}"))
	format := jsonRoundTripFormat(path)
	f.Fuzz(func(t *testing.T, content []byte) {
		if !utf8.Valid(content) {
			return
		}
		requireTranslationsReadBack(t, format, content)
	})
}

func FuzzLiquidRoundTrip(f *testing.F) {
	format := roundTripFormatNamed(f, "liquid")
	f.Add(format.sample(&testing.T{}))
	f.Fuzz(func(t *testing.T, content []byte) {
		values, err := format.parse(content)
		// Attribute values are written escaped, and control characters mark placeholders.
		if err != nil || bytes.ContainsAny(content, "=\x1e\x1f") {
			return
		}
		out, err := format.marshal(content, values)
		require.NoError(t, err)
		require.Equal(t, string(content), string(out))
	})
}

func FuzzPDFReadWrite(f *testing.F) {
	// Starting PDFium takes seconds, which the fuzzer would count as a slow input.
	require.NoError(f, withPDFiumInstance(context.Background(), func(pdfium.Pdfium) error { return nil }))
	f.Add(manualPDF(2, 3))
	fixture, err := FixtureSingleBlockPDF()
	require.NoError(f, err)
	f.Add(fixture)
	f.Fuzz(func(t *testing.T, content []byte) {
		entries, err := ReadPDFEntries(content)
		if err != nil {
			return
		}
		values := make(map[string]string, len(entries))
		for _, entry := range entries {
			values[entry.Key] = "Texte"
		}
		out, _, err := MarshalPDF(content, values)
		require.NoError(t, err)
		require.NotEmpty(t, out)
	})
}

func roundTripFormatNamed(tb testing.TB, name string) roundTripFormat {
	tb.Helper()
	for _, format := range roundTripFormats() {
		if format.name == name {
			return format
		}
	}
	tb.Fatalf("no round-trip format %q", name)
	return roundTripFormat{}
}

func jsonRoundTripFormat(path string) roundTripFormat {
	return roundTripFormat{
		name:  path,
		path:  path,
		parse: strategyParse(path),
		marshal: func(template []byte, values map[string]string) ([]byte, error) {
			return MarshalJSONTarget(path, template, values, nil)
		},
	}
}

// requireTranslationsReadBack translates every string of a file that reads, and requires the
// written file to hold exactly those translations.
func requireTranslationsReadBack(t *testing.T, format roundTripFormat, content []byte) {
	t.Helper()
	source, err := format.parse(content)
	if err != nil {
		return
	}
	translated := make(map[string]string, len(source))
	for key, value := range source {
		if !utf8.ValidString(value) {
			return
		}
		translated[key] = "Zz " + value
	}
	out, err := format.marshal(content, maps.Clone(translated))
	require.NoError(t, err)
	got, err := format.parse(out)
	require.NoError(t, err)
	require.Equal(t, translated, got)
}

func zipPart(tb testing.TB, archive []byte, name string) []byte {
	tb.Helper()
	reader, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	require.NoError(tb, err)
	part, err := reader.Open(name)
	require.NoError(tb, err)
	content, err := io.ReadAll(part)
	require.NoError(tb, err)
	return content
}

// replaceZipPart returns the package with one part's content replaced.
func replaceZipPart(tb testing.TB, archive []byte, name string, content []byte) []byte {
	tb.Helper()
	reader, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	require.NoError(tb, err)
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for _, file := range reader.File {
		if file.Name != name {
			require.NoError(tb, writer.Copy(file))
			continue
		}
		part, err := writer.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store})
		require.NoError(tb, err)
		_, err = part.Write(content)
		require.NoError(tb, err)
	}
	require.NoError(tb, writer.Close())
	return out.Bytes()
}
