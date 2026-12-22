package memoryinterchange

import (
	"fmt"
	"strings"
)

// Interchange formats a translation memory can be uploaded and exported in.
const (
	FORMAT_CSV   = "csv"
	FORMAT_TMX   = "tmx"
	FORMAT_XLIFF = "xliff"
	FORMAT_XLSX  = "xlsx"
)

// IsFormat reports whether a lower-case format name is supported.
func IsFormat(format string) bool {
	switch format {
	case FORMAT_CSV, FORMAT_TMX, FORMAT_XLIFF, FORMAT_XLSX:
		return true
	default:
		return false
	}
}

// EXPORT_METADATA_NONE is the export metadata option that leaves out every optional field.
const EXPORT_METADATA_NONE = "none"

// EXPORT_OPTION_VISIBLE_PROJECTS is the export attempt option go-svc sets to the projects the
// export may name: a list of project IDs, or EXPORT_VISIBLE_PROJECTS_ALL.
const (
	EXPORT_OPTION_VISIBLE_PROJECTS = "visibleProjects"
	EXPORT_VISIBLE_PROJECTS_ALL    = "all"
)

// ExportMetadata is the optional fields an export includes.
type ExportMetadata struct {
	// Keys includes string keys and the external keys that identify entries on re-import.
	Keys    bool
	Context bool
	Project bool
	Author  bool
	Dates   bool
}

// ParseExportMetadata reads a comma-separated metadata option: keys, context, project, author and
// dates, or "none". An empty option returns nil, which keeps the fields each format had before the
// option existed.
func ParseExportMetadata(raw string) (*ExportMetadata, error) {
	raw = strings.ToLower(strings.TrimSpace(raw))
	if raw == "" {
		return nil, nil
	}
	metadata := &ExportMetadata{}
	if raw == EXPORT_METADATA_NONE {
		return metadata, nil
	}
	for _, field := range strings.Split(raw, ",") {
		switch strings.TrimSpace(field) {
		case "keys":
			metadata.Keys = true
		case "context":
			metadata.Context = true
		case "project":
			metadata.Project = true
		case "author":
			metadata.Author = true
		case "dates":
			metadata.Dates = true
		default:
			return nil, fmt.Errorf("export metadata field %q is not supported", field)
		}
	}
	return metadata, nil
}

// selectFields returns the row with only the chosen optional fields.
func (m ExportMetadata) selectFields(row Candidate) Candidate {
	if !m.Keys {
		row.ExternalKey, row.SegmentKey = nil, ""
	}
	if !m.Context {
		row.Context = ""
	}
	if !m.Project {
		row.Project = ""
	}
	if !m.Author {
		row.CreatedBy, row.ChangedBy = "", ""
	}
	if !m.Dates {
		row.CreatedAt, row.ChangedAt = nil, nil
	}
	return row
}

// ExportError is an export the chosen format cannot hold. Its message is for the user.
type ExportError struct {
	Code    string
	Message string
}

func (e *ExportError) Error() string { return e.Message }

// ErrXLIFFLocalePairRequired refuses an XLIFF export of more than one locale pair.
var ErrXLIFFLocalePairRequired = &ExportError{
	Code: "xliff_locale_pair_required", Message: "An XLIFF 2.0 file holds one locale pair. Choose a source and a target locale.",
}

// ExportFile is a serialized export.
type ExportFile struct {
	Body        []byte
	ContentType string
	Extension   string
}

// SerializeExport writes entries in a format. With nil metadata, CSV and TMX keep the layout they
// had before the option existed, and the other formats include no optional fields.
func SerializeExport(format string, rows []Candidate, metadata *ExportMetadata) (ExportFile, error) {
	if metadata == nil {
		switch format {
		case FORMAT_CSV:
			body, err := SerializeCSV(rows)
			return ExportFile{Body: body, ContentType: "text/csv; charset=utf-8", Extension: "csv"}, err
		case FORMAT_TMX:
			return ExportFile{Body: SerializeTMX(rows), ContentType: "application/x-tmx+xml; charset=utf-8", Extension: "tmx"}, nil
		}
		metadata = &ExportMetadata{}
	}
	selected := make([]Candidate, len(rows))
	for i, row := range rows {
		selected[i] = metadata.selectFields(row)
	}
	var file ExportFile
	var err error
	switch format {
	case FORMAT_CSV:
		file = ExportFile{ContentType: "text/csv; charset=utf-8", Extension: "csv"}
		file.Body, err = serializeCSVTable(selected, *metadata)
	case FORMAT_TMX:
		file = ExportFile{Body: serializeTMXWithMetadata(selected), ContentType: "application/x-tmx+xml; charset=utf-8", Extension: "tmx"}
	case FORMAT_XLIFF:
		file = ExportFile{ContentType: "application/xliff+xml; charset=utf-8", Extension: "xlf"}
		file.Body, err = serializeXLIFF(selected)
	case FORMAT_XLSX:
		file = ExportFile{ContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", Extension: "xlsx"}
		file.Body, err = serializeXLSX(selected, *metadata)
	default:
		err = fmt.Errorf("unsupported memory interchange format %q", format)
	}
	return file, err
}
