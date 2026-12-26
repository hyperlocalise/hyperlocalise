package editor_export

import (
	"archive/zip"
	"bytes"
	"io"
	"testing"

	"github.com/stretchr/testify/require"
)

func buildTestDOCXZip(t *testing.T, documentXML string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	parts := map[string]string{
		"[Content_Types].xml": docxContentTypesXML,
		"_rels/.rels":         docxPackageRelsXML,
		docxDocumentXMLPath:   documentXML,
	}
	for name, body := range parts {
		w, err := zw.Create(name)
		require.NoError(t, err)
		_, err = io.WriteString(w, body)
		require.NoError(t, err)
	}
	require.NoError(t, zw.Close())
	return buf.Bytes()
}

func TestSerializeDOCXProducesValidPackage(t *testing.T) {
	rows := []Row{
		{
			Key:          "home.title",
			SourceText:   "Hello\nworld & <friends>",
			TargetText:   "Bonjour\nle monde",
			SourceLocale: "en",
			TargetLocale: "fr",
			SourcePath:   "locales/en.json",
		},
		{
			Key:          "home.empty",
			SourceText:   "  leading and trailing  ",
			TargetText:   "",
			SourceLocale: "en",
			TargetLocale: "fr",
			SourcePath:   "locales/en.json",
		},
	}

	result, err := Serialize(FormatDOCX, rows)
	require.NoError(t, err)
	require.Equal(t, docxContentType, result.ContentType)
	require.Equal(t, "docx", result.Extension)

	zr, err := zip.NewReader(bytes.NewReader(result.Body), int64(len(result.Body)))
	require.NoError(t, err)

	var foundDocumentXML bool
	for _, f := range zr.File {
		rc, openErr := f.Open()
		require.NoError(t, openErr)
		data, readErr := io.ReadAll(rc)
		_ = rc.Close()
		require.NoError(t, readErr)
		requireValidXML(t, data)
		if f.Name == docxDocumentXMLPath {
			foundDocumentXML = true
		}
	}
	require.True(t, foundDocumentXML)

	parsed, err := ParseDOCX(result.Body)
	require.NoError(t, err)
	require.Equal(t, rows, parsed)
}

func TestParseDOCXHandlesWordEditsAndTrackedChanges(t *testing.T) {
	docXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Translator review notes</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Project</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Demo</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Key</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Source_Locale</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Target_Locale</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Source_Text</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Target_Text</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Source_Path</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>nav.home</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>en</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>fr</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Line 1</w:t><w:br/><w:t>Line 2</w:t><w:tab/><w:t>End</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Accueil </w:t></w:r><w:del><w:r><w:delText>ancien</w:delText></w:r></w:del><w:ins><w:r><w:t>nouveau</w:t></w:r></w:ins></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>locales/en.json</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p/></w:tc>
        <w:tc><w:p><w:r><w:t>en</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>fr</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Blank key skipped</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Ignored</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>locales/en.json</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`

	rows, err := ParseDOCX(buildTestDOCXZip(t, docXML))
	require.NoError(t, err)
	require.Equal(t, []Row{{
		Key:          "nav.home",
		SourceLocale: "en",
		TargetLocale: "fr",
		SourceText:   "Line 1\nLine 2\tEnd",
		TargetText:   "Accueil nouveau",
		SourcePath:   "locales/en.json",
	}}, rows)
}

func TestParseDOCXReadsTargetCellsAsWordShowsThem(t *testing.T) {
	const deletedBreak = `<w:pPr><w:rPr><w:del w:id="1" w:author="R"/></w:rPr></w:pPr>`
	tests := map[string]struct{ cell, want string }{
		"special hyphens": {
			`<w:p><w:r><w:t>co</w:t><w:noBreakHyphen/><w:t>op so</w:t><w:softHyphen/><w:t>ft</w:t></w:r></w:p>`,
			"co\u2011op so\u00ADft",
		},
		"tab stops are not tabs": {
			`<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Un</w:t><w:tab/><w:t>Deux</w:t></w:r></w:p>`,
			"Un\tDeux",
		},
		"deleted last line": {
			`<w:p>` + deletedBreak + `<w:r><w:t>Un</w:t></w:r></w:p><w:p><w:del><w:r><w:delText>Deux</w:delText></w:r></w:del></w:p>`,
			"Un",
		},
		"deleted first line": {
			`<w:p>` + deletedBreak + `<w:del><w:r><w:delText>Un</w:delText></w:r></w:del></w:p><w:p><w:r><w:t>Deux</w:t></w:r></w:p>`,
			"Deux",
		},
		"joined lines": {
			`<w:p>` + deletedBreak + `<w:r><w:t>Un </w:t></w:r></w:p><w:p><w:r><w:t>Deux</w:t></w:r></w:p><w:p><w:r><w:t>Trois</w:t></w:r></w:p>`,
			"Un Deux\nTrois",
		},
		"deleted break with nothing after": {
			`<w:p>` + deletedBreak + `<w:r><w:t>Un</w:t></w:r></w:p>`,
			"Un",
		},
		"moved text": {
			`<w:p><w:moveFrom><w:r><w:t>Un. </w:t></w:r></w:moveFrom><w:r><w:t>Deux. </w:t></w:r><w:moveTo><w:r><w:t>Un.</w:t></w:r></w:moveTo></w:p>`,
			"Deux. Un.",
		},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			cell := func(content string) string { return `<w:tc>` + content + `</w:tc>` }
			text := func(value string) string { return cell(`<w:p><w:r><w:t>` + value + `</w:t></w:r></w:p>`) }
			body := buildTestDOCXZip(t, `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr>`+
				text("key")+text("target_text")+text("source_path")+`</w:tr><w:tr>`+
				text("k")+cell(tt.cell)+text("en.json")+`</w:tr></w:tbl></w:body></w:document>`)
			rows, err := ParseDOCX(body)
			require.NoError(t, err)
			require.Equal(t, []Row{{Key: "k", TargetText: tt.want, SourcePath: "en.json"}}, rows)
		})
	}
}

func TestDOCXRoundTripWritesWindowsLineBreaksOnce(t *testing.T) {
	body, err := SerializeDOCX([]Row{{Key: "k", TargetText: "Un\r\nDeux"}})
	require.NoError(t, err)
	rows, err := ParseDOCX(body)
	require.NoError(t, err)
	require.Equal(t, "Un\nDeux", rows[0].TargetText)
}

func TestParseDOCXErrors(t *testing.T) {
	t.Run("rejects invalid zip", func(t *testing.T) {
		_, err := ParseDOCX([]byte("not a docx"))
		require.Error(t, err)
	})

	t.Run("rejects zip missing word/document.xml", func(t *testing.T) {
		var buf bytes.Buffer
		zw := zip.NewWriter(&buf)
		w, err := zw.Create("[Content_Types].xml")
		require.NoError(t, err)
		_, err = io.WriteString(w, docxContentTypesXML)
		require.NoError(t, err)
		require.NoError(t, zw.Close())

		_, err = ParseDOCX(buf.Bytes())
		require.Error(t, err)
		require.Contains(t, err.Error(), "missing word/document.xml")
	})

	t.Run("rejects document with no tables", func(t *testing.T) {
		body := buildTestDOCXZip(t, `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>`)
		_, err := ParseDOCX(body)
		require.Error(t, err)
		require.Contains(t, err.Error(), "no tables")
	})

	t.Run("rejects table without key column", func(t *testing.T) {
		body := buildTestDOCXZip(t, `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>source_text</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>target_text</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`)
		_, err := ParseDOCX(body)
		require.Error(t, err)
		require.Contains(t, err.Error(), "missing key column")
	})
}
