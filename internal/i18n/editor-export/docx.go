package editor_export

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
	// Word and LibreOffice write these characters as elements of their own.
	noBreakHyphen = '\u2011'
	softHyphen    = '\u00AD'

	docxContentType         = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	docxDocumentXMLPath     = "word/document.xml"
	maxDOCXDocumentXMLBytes = 64 << 20 // 64 MiB uncompressed limit
	docxContentTypesXML     = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
	docxPackageRelsXML      = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
	docxDocumentRelsXML     = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
	docxStylesXML           = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`
	docxDocumentXMLHeader   = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/></w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>`
	docxDocumentXMLFooter   = `</w:tbl><w:p/><w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`
)

// SerializeDOCX writes a bilingual Word (.docx) review document with a table using
// the same columns as CSV and XLSX exports.
func SerializeDOCX(rows []Row) ([]byte, error) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	parts := []struct {
		name string
		body string
	}{
		{"[Content_Types].xml", docxContentTypesXML},
		{"_rels/.rels", docxPackageRelsXML},
		{"word/_rels/document.xml.rels", docxDocumentRelsXML},
		{"word/styles.xml", docxStylesXML},
		{docxDocumentXMLPath, buildDOCXDocumentXML(rows)},
	}
	for _, part := range parts {
		w, err := zw.Create(part.name)
		if err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("write docx %s: %w", part.name, err)
		}
		if _, err := io.WriteString(w, part.body); err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("write docx %s: %w", part.name, err)
		}
	}
	if err := zw.Close(); err != nil {
		return nil, fmt.Errorf("close docx: %w", err)
	}
	return buf.Bytes(), nil
}

func buildDOCXDocumentXML(rows []Row) string {
	withInlineTags := rowsHaveInlineTags(rows)
	header := spreadsheetHeader(withInlineTags)

	var b strings.Builder
	b.Grow(len(docxDocumentXMLHeader) + len(docxDocumentXMLFooter) + (len(rows)+1)*512)
	b.WriteString(docxDocumentXMLHeader)

	// Repeating bold shaded header row.
	b.WriteString(`<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>`)
	for _, col := range header {
		b.WriteString(`<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">`)
		b.WriteString(escapeXML(col))
		b.WriteString(`</w:t></w:r></w:p></w:tc>`)
	}
	b.WriteString(`</w:tr>`)

	for _, row := range rows {
		b.WriteString(`<w:tr><w:trPr><w:cantSplit/></w:trPr>`)
		for _, cell := range spreadsheetCells(row, withInlineTags) {
			writeDOCXCell(&b, cell)
		}
		b.WriteString(`</w:tr>`)
	}

	b.WriteString(docxDocumentXMLFooter)
	return b.String()
}

func writeDOCXCell(b *strings.Builder, value string) {
	b.WriteString(`<w:tc>`)
	// A "\r" left in the text would come back from the XML as a second line break.
	lines := strings.Split(strings.ReplaceAll(value, "\r\n", "\n"), "\n")
	for _, line := range lines {
		if line == "" {
			b.WriteString(`<w:p/>`)
			continue
		}
		b.WriteString(`<w:p><w:r><w:t xml:space="preserve">`)
		b.WriteString(escapeXML(line))
		b.WriteString(`</w:t></w:r></w:p>`)
	}
	b.WriteString(`</w:tc>`)
}

// ParseDOCX reads a bilingual Word (.docx) export table back into rows.
// It scans top-level tables for the first table with a "key" column header,
// preserving multi-line cells, tabs, special hyphens and tracked insertions while
// ignoring tracked deletions and the old place of moved text.
func ParseDOCX(body []byte) ([]Row, error) {
	docXML, err := readDOCXDocumentXML(body)
	if err != nil {
		return nil, err
	}

	tables, err := extractDOCXTables(docXML)
	if err != nil {
		return nil, fmt.Errorf("parse docx: %w", err)
	}
	if len(tables) == 0 {
		return nil, fmt.Errorf("parse docx: document has no tables")
	}

	var (
		records [][]string
		index   map[string]int
		found   bool
	)
	for _, table := range tables {
		if len(table) == 0 {
			continue
		}
		candidate := csvColumnIndex(table[0])
		if _, ok := candidate["key"]; ok {
			records = table
			index = candidate
			found = true
			break
		}
	}
	if !found {
		return nil, fmt.Errorf("parse docx: missing key column")
	}

	rows := make([]Row, 0, len(records)-1)
	for _, record := range records[1:] {
		if row, ok := spreadsheetRow(record, index); ok {
			rows = append(rows, row)
		}
	}
	return rows, nil
}

func readDOCXDocumentXML(body []byte) ([]byte, error) {
	zr, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		return nil, fmt.Errorf("parse docx: %w", err)
	}
	for _, f := range zr.File {
		if !strings.EqualFold(f.Name, docxDocumentXMLPath) {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return nil, fmt.Errorf("parse docx: open %s: %w", f.Name, err)
		}
		data, readErr := io.ReadAll(io.LimitReader(rc, maxDOCXDocumentXMLBytes+1))
		_ = rc.Close()
		if readErr != nil {
			return nil, fmt.Errorf("parse docx: read %s: %w", f.Name, readErr)
		}
		if len(data) > maxDOCXDocumentXMLBytes {
			return nil, fmt.Errorf("parse docx: document exceeds size limit")
		}
		return data, nil
	}
	return nil, fmt.Errorf("parse docx: missing %s", docxDocumentXMLPath)
}

func extractDOCXTables(docXML []byte) ([][][]string, error) {
	decoder := xml.NewDecoder(bytes.NewReader(docXML))
	var (
		tables       [][][]string
		currentTable [][]string
		currentRow   []string
		cellLines    []string
		paraBuf      strings.Builder

		tableDepth int
		inRow      bool
		inCell     bool
		inPara     bool
		inText     bool
		delDepth   int

		// Inside a paragraph's properties, which hold no text: a tab there is a tab stop, and a
		// deletion there is of the paragraph's own line break.
		propertiesDepth int
		breakDeleted    bool
	)

	for {
		tok, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}

		switch t := tok.(type) {
		case xml.StartElement:
			local := xmlLocalName(t.Name)
			if local == "ppr" {
				propertiesDepth++
				continue
			}
			if propertiesDepth > 0 {
				if inPara && (local == "del" || local == "movefrom") {
					breakDeleted = true
				}
				continue
			}
			switch local {
			case "del", "movefrom":
				delDepth++
			case "tbl":
				tableDepth++
				if tableDepth == 1 {
					currentTable = nil
				}
			case "tr":
				if tableDepth == 1 {
					inRow = true
					currentRow = nil
				}
			case "tc":
				if tableDepth == 1 && inRow {
					inCell = true
					cellLines = nil
				}
			case "p":
				if inCell && tableDepth == 1 && delDepth == 0 {
					inPara = true
					// A paragraph whose line break was deleted goes on in this one.
					if !breakDeleted {
						paraBuf.Reset()
					}
					breakDeleted = false
				}
			case "t":
				if inPara && delDepth == 0 {
					inText = true
				}
			case "br", "cr":
				if inPara && delDepth == 0 {
					paraBuf.WriteByte('\n')
				}
			case "tab":
				if inPara && delDepth == 0 {
					paraBuf.WriteByte('\t')
				}
			case "nobreakhyphen":
				if inPara && delDepth == 0 {
					paraBuf.WriteRune(noBreakHyphen)
				}
			case "softhyphen":
				if inPara && delDepth == 0 {
					paraBuf.WriteRune(softHyphen)
				}
			}

		case xml.CharData:
			if inText && delDepth == 0 {
				paraBuf.Write(t)
			}

		case xml.EndElement:
			local := xmlLocalName(t.Name)
			if local == "ppr" {
				propertiesDepth--
				continue
			}
			if propertiesDepth > 0 {
				continue
			}
			switch local {
			case "del", "movefrom":
				if delDepth > 0 {
					delDepth--
				}
			case "t":
				inText = false
			case "p":
				if inPara && tableDepth == 1 && delDepth == 0 {
					if !breakDeleted {
						cellLines = append(cellLines, paraBuf.String())
					}
					inPara = false
					inText = false
				}
			case "tc":
				if inCell && tableDepth == 1 {
					if breakDeleted {
						// No paragraph followed to take the text.
						cellLines = append(cellLines, paraBuf.String())
						breakDeleted = false
					}
					currentRow = append(currentRow, strings.Join(cellLines, "\n"))
					inCell = false
					inPara = false
					inText = false
				}
			case "tr":
				if inRow && tableDepth == 1 {
					currentTable = append(currentTable, currentRow)
					inRow = false
				}
			case "tbl":
				if tableDepth == 1 {
					tables = append(tables, currentTable)
					currentTable = nil
				}
				if tableDepth > 0 {
					tableDepth--
				}
			}
		}
	}

	return tables, nil
}
