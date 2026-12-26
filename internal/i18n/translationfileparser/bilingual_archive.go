package translationfileparser

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"
)

// bilingualArchiveMaxDocumentBytes caps the decompressed document to guard against zip bombs.
const bilingualArchiveMaxDocumentBytes = 128 << 20

// bilingualArchive is the zip around a memoQ .mqxlz document, or nil for a plain file. Next to the
// document it holds a skeleton, which memoQ needs back to make the finished file.
type bilingualArchive struct {
	reader   *zip.Reader
	document *zip.File
}

// readBilingualArchive returns the XLIFF document in content. It looks at the bytes, not at the
// file name, so a renamed file still opens.
func readBilingualArchive(content []byte) ([]byte, *bilingualArchive, error) {
	if !bytes.HasPrefix(content, []byte("PK\x03\x04")) {
		return content, nil, nil
	}
	reader, err := zip.NewReader(bytes.NewReader(content), int64(len(content)))
	if err != nil {
		return nil, nil, fmt.Errorf("open archive: %w", err)
	}
	var document *zip.File
	for _, file := range reader.File {
		if !strings.EqualFold(path.Ext(file.Name), ".mqxliff") {
			continue
		}
		if document != nil {
			return nil, nil, errors.New("the archive holds more than one document")
		}
		document = file
	}
	if document == nil {
		return nil, nil, errors.New("the archive holds no .mqxliff document")
	}
	entry, err := document.Open()
	if err != nil {
		return nil, nil, fmt.Errorf("open %q: %w", document.Name, err)
	}
	defer func() { _ = entry.Close() }()
	out, err := io.ReadAll(io.LimitReader(entry, bilingualArchiveMaxDocumentBytes+1))
	if err != nil {
		return nil, nil, fmt.Errorf("read %q: %w", document.Name, err)
	}
	if len(out) > bilingualArchiveMaxDocumentBytes {
		return nil, nil, fmt.Errorf("%q exceeds %d bytes", document.Name, bilingualArchiveMaxDocumentBytes)
	}
	return out, &bilingualArchive{reader: reader, document: document}, nil
}

// withDocument returns the file with its document replaced. Every other entry of an archive is
// copied without recompression.
func (a *bilingualArchive) withDocument(document []byte) ([]byte, error) {
	if a == nil {
		return document, nil
	}
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	if err := writer.SetComment(a.reader.Comment); err != nil {
		return nil, fmt.Errorf("set archive comment: %w", err)
	}
	for _, file := range a.reader.File {
		if file != a.document {
			if err := writer.Copy(file); err != nil {
				return nil, fmt.Errorf("copy %q: %w", file.Name, err)
			}
			continue
		}
		entry, err := writer.CreateHeader(&zip.FileHeader{
			Name:          file.Name,
			Comment:       file.Comment,
			Method:        file.Method,
			Modified:      file.Modified,
			ExternalAttrs: file.ExternalAttrs,
		})
		if err != nil {
			return nil, fmt.Errorf("create %q: %w", file.Name, err)
		}
		if _, err := entry.Write(document); err != nil {
			return nil, fmt.Errorf("write %q: %w", file.Name, err)
		}
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("finalize archive: %w", err)
	}
	return out.Bytes(), nil
}
