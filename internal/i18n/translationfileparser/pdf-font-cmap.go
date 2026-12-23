package translationfileparser

import (
	"encoding/binary"
	"maps"
	"slices"

	"golang.org/x/image/font/sfnt"
)

const (
	sfntHeaderSize      = 12
	sfntTableRecordSize = 16
	// The head table holds a number that makes the whole font add up to sfntChecksumTotal.
	sfntAdjustmentOffset = 8
	sfntChecksumTotal    = 0xB1B0AFBA
)

// pdfFontForRunes returns a TrueType font whose character map lists only the given runes.
// PDFium writes a width for each listed character into the PDF and looks through all of them for
// every page it writes, and the largest bundled font lists over 20,000. Glyphs keep their
// numbers, so text looks the same. It returns data itself when the font has another layout.
func pdfFontForRunes(data []byte, runes map[rune]struct{}) []byte {
	font, err := sfnt.Parse(data)
	if err != nil || len(data) < sfntHeaderSize {
		return data
	}
	glyphs := make(map[rune]sfnt.GlyphIndex, len(runes))
	var buffer sfnt.Buffer
	for char := range runes {
		if glyph, err := font.GlyphIndex(&buffer, char); err == nil && glyph != 0 {
			glyphs[char] = glyph
		}
	}
	if len(glyphs) == 0 {
		return data
	}

	tableCount := int(binary.BigEndian.Uint16(data[4:]))
	directoryEnd := sfntHeaderSize + tableCount*sfntTableRecordSize
	if len(data) < directoryEnd {
		return data
	}
	out := slices.Clone(data[:directoryEnd])
	replaced := false
	adjustment := 0
	for i := range tableCount {
		record := out[sfntHeaderSize+i*sfntTableRecordSize:][:sfntTableRecordSize]
		start := uint64(binary.BigEndian.Uint32(record[8:]))
		end := start + uint64(binary.BigEndian.Uint32(record[12:]))
		if end > uint64(len(data)) {
			return data
		}
		table := data[start:end]
		if string(record[:4]) == "cmap" {
			table = sfntCharacterMap(glyphs)
			binary.BigEndian.PutUint32(record[4:], sfntChecksum(table))
			replaced = true
		}
		if string(record[:4]) == "head" && len(table) >= sfntAdjustmentOffset+4 {
			adjustment = len(out) + sfntAdjustmentOffset
		}
		binary.BigEndian.PutUint32(record[8:], uint32(len(out)))
		binary.BigEndian.PutUint32(record[12:], uint32(len(table)))
		out = append(out, table...)
		// Tables start at a multiple of four.
		out = append(out, make([]byte, (4-len(out)%4)%4)...)
	}
	if !replaced || adjustment == 0 {
		return data
	}
	binary.BigEndian.PutUint32(out[adjustment:], 0)
	binary.BigEndian.PutUint32(out[adjustment:], sfntChecksumTotal-sfntChecksum(out))
	return out
}

// sfntCharacterMap writes a cmap table with one format 12 subtable for full Unicode.
func sfntCharacterMap(glyphs map[rune]sfnt.GlyphIndex) []byte {
	type group struct{ first, last, glyph uint32 }
	var groups []group
	for _, char := range slices.Sorted(maps.Keys(glyphs)) {
		code, glyph := uint32(char), uint32(glyphs[char])
		if len(groups) > 0 {
			last := &groups[len(groups)-1]
			if code == last.last+1 && glyph == last.glyph+code-last.first {
				last.last = code
				continue
			}
		}
		groups = append(groups, group{first: code, last: code, glyph: glyph})
	}

	const (
		platformWindows     = 3
		encodingFullUnicode = 10
		subtableOffset      = 12
		subtableHeaderSize  = 16
		groupSize           = 12
	)
	var table []byte
	table = binary.BigEndian.AppendUint16(table, 0) // Version.
	table = binary.BigEndian.AppendUint16(table, 1) // Subtables.
	table = binary.BigEndian.AppendUint16(table, platformWindows)
	table = binary.BigEndian.AppendUint16(table, encodingFullUnicode)
	table = binary.BigEndian.AppendUint32(table, subtableOffset)
	table = binary.BigEndian.AppendUint16(table, 12) // Format.
	table = binary.BigEndian.AppendUint16(table, 0)
	table = binary.BigEndian.AppendUint32(table, uint32(subtableHeaderSize+len(groups)*groupSize))
	table = binary.BigEndian.AppendUint32(table, 0) // Any language.
	table = binary.BigEndian.AppendUint32(table, uint32(len(groups)))
	for _, group := range groups {
		table = binary.BigEndian.AppendUint32(table, group.first)
		table = binary.BigEndian.AppendUint32(table, group.last)
		table = binary.BigEndian.AppendUint32(table, group.glyph)
	}
	return table
}

// sfntChecksum adds up a table or font whose length is a multiple of four.
func sfntChecksum(table []byte) uint32 {
	var sum uint32
	for i := 0; i+4 <= len(table); i += 4 {
		sum += binary.BigEndian.Uint32(table[i:])
	}
	return sum
}
