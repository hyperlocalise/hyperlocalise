package translationfileparser

import (
	"bytes"
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testgrowth"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

const growthStrings = 2_000

// growthFormats has a file of any number of strings for each format. Every string gives at
// least one entry.
var growthFormats = []struct {
	path    string
	content func(tb testing.TB, strings int) []byte
}{
	{"en.json", lines(`{`, `"key.%[1]d": {"title": "Title %[1]d"}`, ",\n", `}`)},
	{"en.jsonc", lines(`{`, "// Screen %[1]d\n\"key.%[1]d\": \"Title %[1]d\"", ",\n", `}`)},
	{"en.arb", lines(`{"@@locale": "en",`, `"key%[1]d": "Title %[1]d", "@key%[1]d": {"description": "Screen %[1]d"}`, ",\n", `}`)},
	{"en.yaml", lines("", "screen_%[1]d:\n  title: \"Title %[1]d\"\n", "", "")},
	{"en.toml", lines("", "[screen_%[1]d]\ntitle = \"Title %[1]d\"\n", "", "")},
	{"en.ini", lines("", "[screen_%[1]d]\ntitle = Title %[1]d\n", "", "")},
	{"en.properties", lines("", "key.%[1]d = Title %[1]d\n", "", "")},
	{"en.php", lines("<?php\nreturn [\n", "  'key%[1]d' => 'Title %[1]d',\n", "", "];\n")},
	{"en.js", lines("export default {\n", `  "key%[1]d": "Title %[1]d"`, ",\n", "\n}\n")},
	{"en.ts", lines("export default {\n", `  "key%[1]d": "Title %[1]d"`, ",\n", "\n}\n")},
	{"en.ftl", lines("", "message%[1]d = Title %[1]d\n    .label = Label %[1]d\n", "", "")},
	{"en.po", lines("msgid \"\"\nmsgstr \"\"\n\"Content-Type: text/plain; charset=UTF-8\\n\"\n\n", "msgid \"Title %[1]d\"\nmsgstr \"\"\n\n", "", "")},
	{"en.csv", lines("key,en,fr\n", "key.%[1]d,Title %[1]d,\n", "", "")},
	{"en.strings", lines("", "/* Screen %[1]d */\n\"key.%[1]d\" = \"Title %[1]d\";\n", "", "")},
	{"en.stringsdict", lines(
		`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>`,
		`<key>key_%[1]d</key><dict><key>NSStringLocalizedFormatKey</key><string>%%#@files@</string><key>files</key><dict>`+
			`<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>NSStringFormatValueTypeKey</key><string>d</string>`+
			`<key>one</key><string>%%d file %[1]d</string><key>other</key><string>%%d files %[1]d</string></dict></dict>`, "\n",
		`</dict></plist>`)},
	{"res/values/strings.xml", lines("<resources>\n", "  <string name=\"key_%[1]d\">Title %[1]d</string>\n", "", "</resources>\n")},
	{"Labels.resx", lines("<root>\n", "  <data name=\"Label%[1]d\" xml:space=\"preserve\"><value>Title %[1]d</value></data>\n", "", "</root>\n")},
	{"en.xliff", lines(
		`<?xml version="1.0" encoding="UTF-8"?><xliff version="1.2"><file source-language="en" target-language="fr" datatype="plaintext" original="a"><body>`,
		`<trans-unit id="u%[1]d"><source>Title %[1]d</source></trans-unit>`, "\n", `</body></file></xliff>`)},
	{"app_fr.ts", lines(
		"<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!DOCTYPE TS>\n<TS version=\"2.1\" language=\"fr_FR\" sourcelanguage=\"en\"><context><name>Window</name>\n",
		"<message><source>Title %[1]d</source><translation type=\"unfinished\"></translation></message>\n", "", "</context></TS>\n")},
	{"page.html", lines("<html><body>\n", "<p>Paragraph %[1]d tells you <b>about</b> the product.</p>\n", "", "</body></html>\n")},
	{"page.liquid", lines("", "<p>Paragraph %[1]d for {{ customer.name }}.</p>\n", "", "")},
	{"page.adoc", lines("= Guide\n\n", "Paragraph %[1]d with *bold* text.\n\n", "", "")},
	{"notes.txt", lines("", "Paragraph %[1]d of the notes.\n\n", "", "")},
	{"video.srt", lines("", "%[1]d\n00:00:01,000 --> 00:00:02,500\nCaption %[1]d\n\n", "", "")},
	{"diagram.svg", lines(`<svg xmlns="http://www.w3.org/2000/svg">`, `<text x="10" y="%[1]d">Label %[1]d</text>`, "\n", `</svg>`)},
	{"guide.docx", func(t testing.TB, n int) []byte {
		body := lines(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>`,
			`<w:p><w:r><w:t xml:space="preserve">Paragraph %[1]d is </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r></w:p>`, "", `</w:body></w:document>`)(t, n)
		return zipFixtureWith(t, filepath.Join("testdata", "ooxml", "docx-basic"), map[string]string{"word/document.xml": string(body)})
	}},
	{"slides.pptx", func(t testing.TB, n int) []byte {
		slide := lines(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>`,
			`<p:sp><p:txBody><a:bodyPr/><a:p><a:r><a:t>Bullet %[1]d</a:t></a:r></a:p></p:txBody></p:sp>`, "", `</p:spTree></p:cSld></p:sld>`)(t, n)
		return zipFixtureWith(t, filepath.Join("testdata", "ooxml", "pptx-basic"), map[string]string{"ppt/slides/slide1.xml": string(slide)})
	}},
	{"strings.xlsx", func(t testing.TB, n int) []byte {
		workbook := excelize.NewFile()
		defer func() { _ = workbook.Close() }()
		require.NoError(t, workbook.SetSheetRow("Sheet1", "A1", &[]any{"Key", "en", "fr"}))
		for i := range n {
			require.NoError(t, workbook.SetSheetRow("Sheet1", fmt.Sprintf("A%d", i+2), &[]any{fmt.Sprintf("key.%d", i), fmt.Sprintf("Title %d", i), ""}))
		}
		var out bytes.Buffer
		require.NoError(t, workbook.Write(&out))
		return out.Bytes()
	}},
}

// lines makes a text file from a header, one part per string with its number, and a footer.
func lines(header, part, separator, footer string) func(testing.TB, int) []byte {
	return func(_ testing.TB, n int) []byte {
		var b strings.Builder
		b.WriteString(header)
		for i := range n {
			if i > 0 {
				b.WriteString(separator)
			}
			fmt.Fprintf(&b, part, i+1)
		}
		b.WriteString(footer)
		return []byte(b.String())
	}
}

// readForUpload reads a file as an upload does.
func readForUpload(tb testing.TB, path string, content []byte) map[string]IngestEntry {
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale(path, content, "en", "en")
	require.NoError(tb, err)
	return entries
}

// writeForDownload writes a file with translated values, as a download does.
func writeForDownload(tb testing.TB, path string, content []byte, values map[string]string) []byte {
	var out []byte
	var err error
	switch filepath.Ext(path) {
	case ".html":
		out, _ = MarshalHTML(content, values)
	case ".txt":
		out = MarshalPlainText(content, values)
	case ".srt":
		out, err = MarshalSubtitles(content, values, SubtitleSRT)
	case ".docx":
		out, err = MarshalDOCX(content, values)
	case ".pptx":
		out, err = MarshalPPTX(content, values)
	case ".xlsx":
		out, err = MarshalXLSX(content, values, "en", "fr")
	default:
		out, err = MarshalTargetFromSource(path, content, values, "en", "fr")
	}
	require.NoError(tb, err)
	return out
}

func translatedValues(entries map[string]IngestEntry) map[string]string {
	values := make(map[string]string, len(entries))
	for key, entry := range entries {
		values[key] = "ZZ " + entry.Text
	}
	return values
}

// Markdown and string catalogs are in TestLargeFilesTakeTimeInProportionToTheirSize.
func TestEveryFormatTakesTimeInProportionToItsSize(t *testing.T) {
	for _, format := range growthFormats {
		t.Run("read "+format.path, func(t *testing.T) {
			testgrowth.Require(t, growthStrings, func(size int) func() {
				content := format.content(t, size)
				return func() { require.GreaterOrEqual(t, len(readForUpload(t, format.path, content)), size) }
			})
		})
		t.Run("write "+format.path, func(t *testing.T) {
			testgrowth.Require(t, growthStrings, func(size int) func() {
				content := format.content(t, size)
				values := translatedValues(readForUpload(t, format.path, content))
				// Read back once, so a file written without its translations is not timed as a success.
				written := writeForDownload(t, format.path, content, values)
				if filepath.Ext(format.path) != ".xlsx" && filepath.Ext(format.path) != ".docx" && filepath.Ext(format.path) != ".pptx" {
					require.GreaterOrEqual(t, bytes.Count(written, []byte("ZZ ")), size)
				}
				return func() { writeForDownload(t, format.path, content, values) }
			})
		})
	}
}

// "make bench-large" runs BenchmarkFormats.
func BenchmarkFormats(b *testing.B) {
	for _, format := range growthFormats {
		content := format.content(b, 10_000)
		values := translatedValues(readForUpload(b, format.path, content))
		name := strings.ReplaceAll(format.path, "/", "-")
		b.Run("read/"+name, func(b *testing.B) {
			for b.Loop() {
				readForUpload(b, format.path, content)
			}
		})
		b.Run("write/"+name, func(b *testing.B) {
			for b.Loop() {
				writeForDownload(b, format.path, content, values)
			}
		})
	}
}
