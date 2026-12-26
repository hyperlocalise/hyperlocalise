package memoryinterchange

import (
	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
)

// ExportDocument writes the file that SerializeCSV or SerializeTMX makes, part by part, for a memory
// too large to hold: Start, then Entries any number of times, then End.
type ExportDocument struct {
	// Format is FormatCSV or FormatTMX.
	Format string
	// SourceLocale is the source locale of every entry, or editor_export.TMX_ALL_SOURCE_LANGUAGES when
	// they differ. Only TMX names it. Empty is an export without entries.
	SourceLocale string
}

func (d ExportDocument) tmx() editor_export.TMXDocument {
	return editor_export.TMXDocument{SourceLocale: d.SourceLocale}
}

// Start is the file up to its first entry.
func (d ExportDocument) Start() []byte {
	if d.Format == FormatCSV {
		return []byte(csvHeader)
	}
	return []byte(d.tmx().Start())
}

// Entries is the given entries.
func (d ExportDocument) Entries(rows []Candidate) ([]byte, error) {
	if d.Format == FormatCSV {
		return csvRecords(rows)
	}
	return []byte(d.tmx().Units(tmxRows(withoutStringMetadata(rows)))), nil
}

// End is the file after its last entry.
func (d ExportDocument) End() []byte {
	if d.Format == FormatCSV {
		return nil
	}
	return []byte(d.tmx().End())
}
