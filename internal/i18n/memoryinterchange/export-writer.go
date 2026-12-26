package memoryinterchange

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"io"
	"strconv"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
)

// StreamsExport reports whether NewExportWriter writes the format.
func StreamsExport(format string) bool {
	return format == FormatCSV || format == FormatTMX
}

// ExportWriter writes a CSV or TMX export one entry at a time, so an export of millions of entries
// does not have to fit in memory. It writes the same file as SerializeExport.
type ExportWriter struct {
	ContentType string
	Extension   string

	write func(Candidate) error
	close func() error
}

// Write adds an entry.
func (w *ExportWriter) Write(row Candidate) error { return w.write(row) }

// Close writes the end of the file. It does not close the underlying writer.
func (w *ExportWriter) Close() error { return w.close() }

// NewExportWriter writes the start of the file. sourceLocale is only for TMX: the source locale of
// every entry, empty without entries, or editor_export.TMX_ALL_SOURCE_LANGUAGES when they differ.
func NewExportWriter(w io.Writer, format string, metadata *ExportMetadata, sourceLocale string) (*ExportWriter, error) {
	contentType, extension := exportFileType(format)
	writer := &ExportWriter{ContentType: contentType, Extension: extension}
	switch format {
	case FormatCSV:
		return writer, writer.startCSV(w, metadata)
	case FormatTMX:
		return writer, writer.startTMX(w, metadata, sourceLocale)
	default:
		return nil, fmt.Errorf("memory interchange format %q can not be written one entry at a time", format)
	}
}

func (w *ExportWriter) startCSV(out io.Writer, metadata *ExportMetadata) error {
	if _, err := io.WriteString(out, "\ufeff"); err != nil {
		return err
	}
	rows := csv.NewWriter(out)
	rows.UseCRLF = true
	w.close = func() error {
		rows.Flush()
		return rows.Error()
	}
	if metadata == nil {
		w.write = func(row Candidate) error {
			return rows.Write([]string{
				escapeFormula(row.SourceLocale), escapeFormula(row.TargetLocale), escapeFormula(row.SourceText), escapeFormula(row.TargetText),
				strconv.Itoa(row.MatchScore), row.ReviewStatus, escapeFormula(row.Context),
			})
		}
		return rows.Write([]string{
			columnSourceLocale, columnTargetLocale, columnSourceText, columnTargetText, columnMatchScore, columnReviewStatus, columnContext,
		})
	}
	columns := tableColumns(*metadata)
	cells := make([]string, len(columns))
	w.write = func(row Candidate) error {
		row = metadata.selectFields(row)
		for i, column := range columns {
			cells[i] = escapeFormula(tableCell(row, column))
		}
		return rows.Write(cells)
	}
	return rows.Write(columns)
}

func (w *ExportWriter) startTMX(out io.Writer, metadata *ExportMetadata, sourceLocale string) error {
	units, err := editor_export.NewTMXWriter(out, sourceLocale)
	if err != nil {
		return err
	}
	w.close = units.Close
	w.write = func(row Candidate) error {
		if metadata == nil {
			row.SegmentKey, row.Project = "", ""
		} else {
			row = metadata.selectFields(row)
		}
		return units.Write(tmxRow(row))
	}
	return nil
}

func serializeRows(rows []Candidate, format string, metadata *ExportMetadata) ([]byte, error) {
	var body bytes.Buffer
	if format == FormatTMX {
		body.Grow(editor_export.XMLDocumentOverheadBytes + len(rows)*editor_export.XMLTranslationUnitBytes)
	}
	writer, err := NewExportWriter(&body, format, metadata, sharedSourceLocale(rows))
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		if err := writer.Write(row); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return body.Bytes(), nil
}

// sharedSourceLocale is the source locale NewExportWriter takes for the rows.
func sharedSourceLocale(rows []Candidate) string {
	shared := ""
	for _, row := range rows {
		switch {
		case row.SourceLocale == "" || row.SourceLocale == shared:
		case shared == "":
			shared = row.SourceLocale
		default:
			return editor_export.TMX_ALL_SOURCE_LANGUAGES
		}
	}
	return shared
}
