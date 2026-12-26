package textextract

import (
	"archive/zip"
	"bytes"
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Guideline files are uploaded by users: a damaged one must give an error, never a panic or an
// empty text that looks like a success.
func FuzzExtract(f *testing.F) {
	extractor := New(Options{})
	f.Cleanup(func() { _ = extractor.Close() })

	var docx bytes.Buffer
	archive := zip.NewWriter(&docx)
	// Stored, not compressed, so the fuzzer can change the XML itself.
	body, err := archive.CreateHeader(&zip.FileHeader{Name: docxBodyPath, Method: zip.Store})
	require.NoError(f, err)
	_, err = body.Write([]byte(`<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Use formal address.</w:t></w:r></w:p></w:body></w:document>`))
	require.NoError(f, err)
	require.NoError(f, archive.Close())

	f.Add("guide.docx", docx.Bytes())
	f.Add("guide.pdf", buildPDF("Use formal address."))
	f.Add("guide.txt", []byte("\ufeffUse formal address.\r\n\x00"))
	f.Fuzz(func(t *testing.T, filename string, content []byte) {
		result, err := extractor.Extract(context.Background(), Input{Filename: filename, Body: bytes.NewReader(content)})
		if err == nil {
			require.NotEmpty(t, strings.TrimSpace(result.Text))
		}
	})
}
