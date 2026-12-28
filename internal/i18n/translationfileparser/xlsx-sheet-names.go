package translationfileparser

import (
	"archive/zip"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"
)

const (
	// xlsxMaxIndexPartBytes caps the parts that list a workbook's sheets.
	xlsxMaxIndexPartBytes    = 16 << 20
	xlsxDefaultWorkbookPart  = "xl/workbook.xml"
	xlsxOfficeDocumentSuffix = "/officeDocument"
	xlsxWorksheetSuffix      = "/worksheet"
)

type xlsxRelationship struct {
	ID     string `xml:"Id,attr"`
	Type   string `xml:"Type,attr"`
	Target string `xml:"Target,attr"`
}

// XLSXSheetNames lists the worksheets a workbook's strings are read from, in their order: the
// visible ones. It reads only the parts that name them, not the sheets.
func XLSXSheetNames(content io.ReaderAt, size int64) ([]string, error) {
	archive, err := zip.NewReader(content, size)
	if err != nil {
		return nil, fmt.Errorf("xlsx: open workbook: %w", err)
	}
	workbookPart := xlsxDefaultWorkbookPart
	rootRelationships, err := readXLSXRelationships(archive, "_rels/.rels")
	if err != nil {
		return nil, err
	}
	for _, relationship := range rootRelationships {
		if strings.HasSuffix(relationship.Type, xlsxOfficeDocumentSuffix) {
			workbookPart = strings.TrimPrefix(path.Clean(relationship.Target), "/")
			break
		}
	}

	var workbook struct {
		Sheets []struct {
			Name  string     `xml:"name,attr"`
			State string     `xml:"state,attr"`
			Attrs []xml.Attr `xml:",any,attr"`
		} `xml:"sheets>sheet"`
	}
	found, err := readXLSXIndexPart(archive, workbookPart, &workbook)
	if err != nil {
		return nil, err
	}
	if !found {
		return nil, errors.New("xlsx: the file has no workbook")
	}
	directory, file := path.Split(workbookPart)
	relationships, err := readXLSXRelationships(archive, directory+"_rels/"+file+".rels")
	if err != nil {
		return nil, err
	}
	worksheets := map[string]bool{}
	for _, relationship := range relationships {
		worksheets[relationship.ID] = strings.HasSuffix(relationship.Type, xlsxWorksheetSuffix)
	}

	names := []string{}
	for _, sheet := range workbook.Sheets {
		if sheet.State != "" && sheet.State != "visible" {
			continue
		}
		for _, attr := range sheet.Attrs {
			// A chart on a sheet of its own has no cells.
			if attr.Name.Local == "id" && worksheets[attr.Value] {
				names = append(names, sheet.Name)
				break
			}
		}
	}
	return names, nil
}

func readXLSXRelationships(archive *zip.Reader, name string) ([]xlsxRelationship, error) {
	var part struct {
		Relationships []xlsxRelationship `xml:"Relationship"`
	}
	_, err := readXLSXIndexPart(archive, name, &part)
	return part.Relationships, err
}

// readXLSXIndexPart decodes one part of the workbook into target, and reports whether it exists.
func readXLSXIndexPart(archive *zip.Reader, name string, target any) (bool, error) {
	for _, file := range archive.File {
		if !strings.EqualFold(file.Name, name) {
			continue
		}
		body, err := file.Open()
		if err != nil {
			return false, fmt.Errorf("xlsx: open %s: %w", name, err)
		}
		defer func() { _ = body.Close() }()
		if err := xml.NewDecoder(io.LimitReader(body, xlsxMaxIndexPartBytes)).Decode(target); err != nil {
			return false, fmt.Errorf("xlsx: read %s: %w", name, err)
		}
		return true, nil
	}
	return false, nil
}
