package textextract

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strings"
)

const (
	docxBodyPath = "word/document.xml"
	// Bounds decompressed XML relative to the uploaded archive to reject zip bombs.
	docxMaxExpansion = 8
	docxMediaType    = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	zipSignature     = "PK\x03\x04"
	// Office wraps a password-protected file in an OLE container, which holds
	// it in a stream with this UTF-16LE name.
	oleSignature        = "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
	oleEncryptedPackage = "E\x00n\x00c\x00r\x00y\x00p\x00t\x00e\x00d\x00P\x00a\x00c\x00k\x00a\x00g\x00e\x00"
)

func isDOCX(data []byte) bool {
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return false
	}
	for _, file := range archive.File {
		if file.Name == docxBodyPath {
			return true
		}
	}
	return false
}

func isEncryptedOffice(data []byte) bool {
	return bytes.HasPrefix(data, []byte(oleSignature)) && bytes.Contains(data, []byte(oleEncryptedPackage))
}

// isUnreadableDOCX reports whether a file that claims to be a DOCX is encrypted
// or is an archive that does not open. extractDOCX returns the reason.
func isUnreadableDOCX(data []byte) bool {
	if isEncryptedOffice(data) {
		return true
	}
	if !bytes.HasPrefix(data, []byte(zipSignature)) {
		return false
	}
	_, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	return err != nil
}

// extractDOCX reads body paragraphs. Headers, footers and comments are omitted
// because they rarely carry guideline rules and often repeat on every page.
func extractDOCX(data []byte, maxBytes int64) (string, error) {
	if isEncryptedOffice(data) {
		return "", ErrEncrypted
	}
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrMalformed, err)
	}
	var body *zip.File
	for _, file := range archive.File {
		if file.Name == docxBodyPath {
			body = file
			break
		}
	}
	if body == nil {
		return "", ErrUnsupportedFormat
	}
	// Scale the ratio to the uploaded archive. MaxBytes remains an absolute ceiling.
	limit := min(int64(len(data)), maxBytes) * docxMaxExpansion
	if body.UncompressedSize64 > uint64(limit) {
		return "", ErrTooLarge
	}
	rc, err := body.Open()
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrMalformed, err)
	}
	defer func() { _ = rc.Close() }()
	// The declared size is attacker-controlled, so the stream is bounded too.
	limited := &io.LimitedReader{R: rc, N: limit + 1}
	text, err := docxText(limited)
	if limited.N <= 0 {
		return "", ErrTooLarge
	}
	return text, err
}

func docxText(r io.Reader) (string, error) {
	decoder := xml.NewDecoder(r)
	var b strings.Builder
	inText := false
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return b.String(), nil
		}
		if err != nil {
			return "", fmt.Errorf("%w: %v", ErrMalformed, err)
		}
		switch t := token.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "t":
				inText = true
			case "tab":
				b.WriteByte('\t')
			case "br", "cr":
				b.WriteByte('\n')
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "t":
				inText = false
			case "p":
				b.WriteString("\n\n")
			}
		case xml.CharData:
			if inText {
				b.Write(t)
			}
		}
	}
}
