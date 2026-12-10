package translationfileparser

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

// Benchmarks for the formats that had none. Each fixture has a few hundred
// entries, the size of a real product catalog or document.

const formatBenchmarkEntries = 500

// benchmarkMarshal runs marshal over template with translated values.
func benchmarkMarshal(b *testing.B, template []byte, values map[string]string, marshal func([]byte, map[string]string) ([]byte, error)) {
	b.Helper()
	b.SetBytes(int64(len(template)))
	b.ReportAllocs()
	for b.Loop() {
		if _, err := marshal(template, values); err != nil {
			b.Fatal(err)
		}
	}
}

// zipFixtureWith zips an OOXML fixture directory with some parts replaced.
func zipFixtureWith(b *testing.B, dir string, replace map[string]string) []byte {
	b.Helper()
	parts := map[string][]byte{}
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		content, err := os.ReadFile(path)
		parts[filepath.ToSlash(rel)] = content
		return err
	})
	if err != nil {
		b.Fatalf("read fixture: %v", err)
	}
	for name, content := range replace {
		parts[name] = []byte(content)
	}
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	names := make([]string, 0, len(parts))
	for name := range parts {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		entry, err := writer.Create(name)
		if err != nil {
			b.Fatal(err)
		}
		if _, err := entry.Write(parts[name]); err != nil {
			b.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		b.Fatal(err)
	}
	return out.Bytes()
}

func ooxmlValues(b *testing.B, read func([]byte) ([]OOXMLEntry, error), content []byte) map[string]string {
	b.Helper()
	entries, err := read(content)
	if err != nil {
		b.Fatalf("read: %v", err)
	}
	if len(entries) < formatBenchmarkEntries {
		b.Fatalf("fixture read %d entries, want at least %d", len(entries), formatBenchmarkEntries)
	}
	values := make(map[string]string, len(entries))
	for _, entry := range entries {
		values[entry.Key] = entry.Text + " (traduit)"
	}
	return values
}

func largeDOCX(b *testing.B) []byte {
	var body strings.Builder
	body.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>`)
	for i := range formatBenchmarkEntries {
		fmt.Fprintf(&body, `<w:p><w:r><w:t xml:space="preserve">Paragraph %d explains the </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>terms</w:t></w:r><w:r><w:t xml:space="preserve"> of plan %d &amp; its limits.</w:t></w:r></w:p>`, i, i)
	}
	body.WriteString(`</w:body></w:document>`)
	return zipFixtureWith(b, filepath.Join("testdata", "ooxml", "docx-basic"), map[string]string{"word/document.xml": body.String()})
}

func largePPTX(b *testing.B) []byte {
	var slide strings.Builder
	slide.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>`)
	for i := range formatBenchmarkEntries {
		fmt.Fprintf(&slide, `<p:sp><p:nvSpPr><p:cNvPr id="%d" name="Text %d"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US"/><a:t>Bullet %d with </a:t></a:r><a:r><a:rPr lang="en-US" b="1"/><a:t>bold</a:t></a:r><a:r><a:rPr lang="en-US"/><a:t> text</a:t></a:r></a:p></p:txBody></p:sp>`, i+2, i, i)
	}
	slide.WriteString(`</p:spTree></p:cSld></p:sld>`)
	return zipFixtureWith(b, filepath.Join("testdata", "ooxml", "pptx-basic"), map[string]string{"ppt/slides/slide1.xml": slide.String()})
}

func BenchmarkDOCXRead(b *testing.B) {
	content := largeDOCX(b)
	ooxmlValues(b, ReadDOCXEntries, content)
	b.SetBytes(int64(len(content)))
	b.ReportAllocs()
	for b.Loop() {
		if _, err := ReadDOCXEntries(content); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkDOCXMarshal(b *testing.B) {
	content := largeDOCX(b)
	benchmarkMarshal(b, content, ooxmlValues(b, ReadDOCXEntries, content), MarshalDOCX)
}

func BenchmarkPPTXRead(b *testing.B) {
	content := largePPTX(b)
	ooxmlValues(b, ReadPPTXEntries, content)
	b.SetBytes(int64(len(content)))
	b.ReportAllocs()
	for b.Loop() {
		if _, err := ReadPPTXEntries(content); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkPPTXMarshal(b *testing.B) {
	content := largePPTX(b)
	benchmarkMarshal(b, content, ooxmlValues(b, ReadPPTXEntries, content), MarshalPPTX)
}

func largeXLSX(b *testing.B) []byte {
	b.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	sheet := "Strings"
	if err := workbook.SetSheetName("Sheet1", sheet); err != nil {
		b.Fatal(err)
	}
	rows := [][]any{{"Key", "English", "French", "Context"}}
	for i := range formatBenchmarkEntries {
		rows = append(rows, []any{fmt.Sprintf("screen.%d.title", i), fmt.Sprintf("Welcome to screen %d", i), "", "Title"})
	}
	for index, row := range rows {
		cell, err := excelize.CoordinatesToCellName(1, index+1)
		if err != nil {
			b.Fatal(err)
		}
		if err := workbook.SetSheetRow(sheet, cell, &row); err != nil {
			b.Fatal(err)
		}
	}
	buffer, err := workbook.WriteToBuffer()
	if err != nil {
		b.Fatal(err)
	}
	return buffer.Bytes()
}

func BenchmarkXLSXParse(b *testing.B) {
	content := largeXLSX(b)
	parse := func(content []byte) (map[string]string, error) { return ParseXLSXLocale(content, "en", "en") }
	benchmarkFixtureValues(b, parse, content, formatBenchmarkEntries)
	benchmarkParse(b, parse, content)
}

func BenchmarkXLSXMarshal(b *testing.B) {
	content := largeXLSX(b)
	values := benchmarkFixtureValues(b, func(content []byte) (map[string]string, error) {
		return ParseXLSXLocale(content, "en", "en")
	}, content, formatBenchmarkEntries)
	benchmarkMarshal(b, content, values, func(template []byte, values map[string]string) ([]byte, error) {
		return MarshalXLSX(template, values, "en", "fr")
	})
}

func largeSVG() []byte {
	var sb strings.Builder
	sb.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="9000"><title>Diagram</title>` + "\n")
	for i := range formatBenchmarkEntries {
		fmt.Fprintf(&sb, `  <g><text x="10" y="%d">Label %d</text><text x="200" y="%d"><tspan>Value</tspan> <tspan>%d &amp; more</tspan></text></g>`+"\n", i*18, i, i*18, i)
	}
	sb.WriteString("</svg>\n")
	return []byte(sb.String())
}

func BenchmarkSVGParse(b *testing.B) {
	content := largeSVG()
	benchmarkFixtureValues(b, SVGParser{}.Parse, content, formatBenchmarkEntries)
	benchmarkParse(b, SVGParser{}.Parse, content)
}

func BenchmarkSVGMarshal(b *testing.B) {
	content := largeSVG()
	benchmarkMarshal(b, content, benchmarkFixtureValues(b, SVGParser{}.Parse, content, formatBenchmarkEntries), MarshalSVG)
}

func largeLottie() []byte {
	var sb strings.Builder
	sb.WriteString(`{"v":"5.7.4","fr":30,"ip":0,"op":60,"w":100,"h":100,"layers":[`)
	for i := range formatBenchmarkEntries {
		if i > 0 {
			sb.WriteByte(',')
		}
		fmt.Fprintf(&sb, `{"ty":5,"nm":"Text %d","ind":%d,"ks":{"o":{"a":0,"k":100}},"t":{"d":{"k":[{"s":{"t":"Caption number %d","f":"Arial","s":12,"j":0},"t":0}]}}}`, i, i+1, i)
	}
	sb.WriteString(`]}`)
	return []byte(sb.String())
}

func lottieParse(content []byte) (map[string]string, error) {
	values, _, err := ParseLottie(content)
	return values, err
}

func BenchmarkLottieParse(b *testing.B) {
	content := largeLottie()
	benchmarkFixtureValues(b, lottieParse, content, formatBenchmarkEntries)
	benchmarkParse(b, lottieParse, content)
}

func BenchmarkLottieMarshal(b *testing.B) {
	content := largeLottie()
	benchmarkMarshal(b, content, benchmarkFixtureValues(b, lottieParse, content, formatBenchmarkEntries), MarshalLottie)
}

func largePlainText() []byte {
	var sb strings.Builder
	for i := range formatBenchmarkEntries {
		fmt.Fprintf(&sb, "Paragraph %d of the release notes, wrapped\nover a second line with details.\n\n", i)
	}
	return []byte(sb.String())
}

func BenchmarkPlainTextParse(b *testing.B) {
	content := largePlainText()
	benchmarkFixtureValues(b, PlainTextParser{}.Parse, content, formatBenchmarkEntries)
	benchmarkParse(b, PlainTextParser{}.Parse, content)
}

func BenchmarkPlainTextMarshal(b *testing.B) {
	content := largePlainText()
	benchmarkMarshal(b, content, benchmarkFixtureValues(b, PlainTextParser{}.Parse, content, formatBenchmarkEntries), func(template []byte, values map[string]string) ([]byte, error) {
		return MarshalPlainText(template, values), nil
	})
}

func largeRESX() []byte {
	var sb strings.Builder
	sb.WriteString(`<?xml version="1.0" encoding="utf-8"?>` + "\n<root>\n")
	for i := range formatBenchmarkEntries {
		fmt.Fprintf(&sb, "  <data name=\"Label%d\" xml:space=\"preserve\">\n    <value>Label %d &amp; hint</value>\n    <comment>Screen %d</comment>\n  </data>\n", i, i, i)
	}
	sb.WriteString("</root>\n")
	return []byte(sb.String())
}

func BenchmarkRESXParse(b *testing.B) {
	content := largeRESX()
	benchmarkFixtureValues(b, GenericXMLParser{}.Parse, content, formatBenchmarkEntries)
	benchmarkParse(b, GenericXMLParser{}.Parse, content)
}

func BenchmarkRESXMarshal(b *testing.B) {
	content := largeRESX()
	benchmarkMarshal(b, content, benchmarkFixtureValues(b, GenericXMLParser{}.Parse, content, formatBenchmarkEntries), MarshalGenericXML)
}
