package translationfileparser

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"unicode/utf16"
	"unicode/utf8"
)

// trimUTF8BOM drops a leading UTF-8 byte order mark. Windows editors and some
// translation tools write one; JSON and most line-based readers reject it.
func trimUTF8BOM(content []byte) []byte {
	return bytes.TrimPrefix(content, utf8BOM)
}

// keepUTF8BOM puts back the byte order mark template started with, so a written
// file keeps the encoding signature of the file it was written into.
func keepUTF8BOM(template, out []byte) []byte {
	if !bytes.HasPrefix(template, utf8BOM) || bytes.HasPrefix(out, utf8BOM) {
		return out
	}
	return append(append(make([]byte, 0, len(out)+len(utf8BOM)), utf8BOM...), out...)
}

// textEncoding is how a text file was stored, so a writer can store it the same way.
type textEncoding struct {
	utf8BOM bool
	// utf16 is set for UTF-16 files, which start with a byte order mark.
	utf16     bool
	bigEndian bool
}

// decodeText returns content as UTF-8 without a byte order mark, reading UTF-16
// when a UTF-16 byte order mark says so. Apple .strings files written by Xcode
// and genstrings are often UTF-16.
func decodeText(content []byte) ([]byte, textEncoding, error) {
	switch {
	case bytes.HasPrefix(content, utf8BOM):
		return content[len(utf8BOM):], textEncoding{utf8BOM: true}, nil
	case len(content) >= 2 && content[0] == 0xFF && content[1] == 0xFE:
		decoded, err := decodeUTF16(content[2:], binary.LittleEndian)
		return decoded, textEncoding{utf16: true}, err
	case len(content) >= 2 && content[0] == 0xFE && content[1] == 0xFF:
		decoded, err := decodeUTF16(content[2:], binary.BigEndian)
		return decoded, textEncoding{utf16: true, bigEndian: true}, err
	}
	return content, textEncoding{}, nil
}

func decodeUTF16(content []byte, order binary.ByteOrder) ([]byte, error) {
	if len(content)%2 != 0 {
		return nil, fmt.Errorf("utf-16 content has an odd number of bytes")
	}
	units := make([]uint16, len(content)/2)
	for i := range units {
		units[i] = order.Uint16(content[i*2:])
	}
	runes := utf16.Decode(units)
	out := make([]byte, 0, len(runes))
	for _, r := range runes {
		out = utf8.AppendRune(out, r)
	}
	return out, nil
}

// encode stores UTF-8 text the way the original file was stored.
func (e textEncoding) encode(text []byte) []byte {
	if e.utf16 {
		var order binary.AppendByteOrder = binary.LittleEndian
		bom := []byte{0xFF, 0xFE}
		if e.bigEndian {
			order = binary.BigEndian
			bom = []byte{0xFE, 0xFF}
		}
		units := utf16.Encode([]rune(string(text)))
		out := make([]byte, len(bom), len(bom)+len(units)*2)
		copy(out, bom)
		for _, unit := range units {
			out = order.AppendUint16(out, unit)
		}
		return out
	}
	if e.utf8BOM {
		return append(append(make([]byte, 0, len(text)+len(utf8BOM)), utf8BOM...), text...)
	}
	return text
}
