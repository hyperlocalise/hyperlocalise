package editor_export

import "fmt"

// Result is a serialized filtered CAT export payload.
type Result struct {
	Body        []byte
	ContentType string
	Extension   string
}

// Serialize encodes rows in the requested format.
func Serialize(format Format, rows []Row) (Result, error) {
	if len(rows) > MaxRows {
		return Result{}, fmt.Errorf("too many rows")
	}
	switch format {
	case FormatCSV:
		return Result{
			Body:        SerializeCSV(rows),
			ContentType: "text/csv; charset=utf-8",
			Extension:   "csv",
		}, nil
	case FormatDOCX:
		body, err := SerializeDOCX(rows)
		if err != nil {
			return Result{}, err
		}
		return Result{
			Body:        body,
			ContentType: docxContentType,
			Extension:   "docx",
		}, nil
	case FormatTMX:
		return Result{
			Body:        SerializeTMX(rows),
			ContentType: "application/x-tmx+xml; charset=utf-8",
			Extension:   "tmx",
		}, nil
	case FormatXLF:
		return Result{
			Body:        SerializeXLIFF(rows),
			ContentType: "application/x-xliff+xml; charset=utf-8",
			Extension:   "xlf",
		}, nil
	case FormatXLIFF:
		return Result{
			Body:        SerializeXLIFF(rows),
			ContentType: "application/xliff+xml; charset=utf-8",
			Extension:   "xliff",
		}, nil
	case FormatXLSX:
		body, err := SerializeXLSX(rows)
		if err != nil {
			return Result{}, err
		}
		return Result{
			Body:        body,
			ContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			Extension:   "xlsx",
		}, nil
	default:
		return Result{}, fmt.Errorf("unsupported export format")
	}
}

// SerializeForPerson encodes rows as Serialize does, for a file that a person opens: a CSV is safe
// to open in a spreadsheet.
func SerializeForPerson(format Format, rows []Row) (Result, error) {
	result, err := Serialize(format, rows)
	if err == nil && format == FormatCSV {
		result.Body = SerializeSpreadsheetCSV(rows)
	}
	return result, err
}

// Parse reads a bilingual CAT export back into rows.
func Parse(format Format, body []byte) ([]Row, error) {
	body = stripBOM(body)
	var (
		rows []Row
		err  error
	)
	switch format {
	case FormatCSV:
		rows, err = ParseCSV(body)
	case FormatDOCX:
		rows, err = ParseDOCX(body)
	case FormatTMX:
		rows, err = ParseTMX(body)
	case FormatXLF, FormatXLIFF:
		rows, err = ParseXLIFF(body)
	case FormatXLSX:
		rows, err = ParseXLSX(body)
	default:
		return nil, fmt.Errorf("unsupported export format")
	}
	if err != nil {
		return nil, err
	}
	if len(rows) > MaxRows {
		return nil, fmt.Errorf("too many rows")
	}
	return rows, nil
}
