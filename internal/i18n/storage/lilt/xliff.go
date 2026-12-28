package lilt

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

// unit is one string of an XLIFF 1.2 file. Its key is the id of the trans-unit.
type unit struct {
	Key    string
	Source string
	Target string
	// SegmentIDs are the LILT segments of the target. LILT can split a string into sentences.
	SegmentIDs []int64
}

// pushedState has LILT fill in the target and leave it for a person to confirm. Without a state, LILT
// drops a target that is the same as its source. See https://support.lilt.com/kb/xliff-status-handling.
const pushedState = "needs-review-translation"

// untranslatedStates mark targets that hold no translation yet.
var untranslatedStates = map[string]bool{"new": true, "needs-translation": true, "needs-l10n": true}

func writeXLIFF(name, sourceLanguage, targetLanguage string, units []unit) []byte {
	var out bytes.Buffer
	text := func(value string) string {
		var escaped bytes.Buffer
		// Writing to a buffer can't fail.
		_ = xml.EscapeText(&escaped, []byte(value))
		return escaped.String()
	}
	out.WriteString(xml.Header)
	fmt.Fprintf(&out, `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
<file original="%s" datatype="plaintext" source-language="%s" target-language="%s">
<body>
`, text(name), text(sourceLanguage), text(targetLanguage))
	for _, item := range units {
		key := text(item.Key)
		fmt.Fprintf(&out, `<trans-unit id="%s" resname="%s" xml:space="preserve"><source>%s</source><target state="%s">%s</target></trans-unit>
`, key, key, text(item.Source), pushedState, text(item.Target))
	}
	out.WriteString("</body>\n</file>\n</xliff>\n")
	return out.Bytes()
}

func attribute(element xml.StartElement, name string) string {
	for _, attr := range element.Attr {
		if attr.Name.Local == name {
			return attr.Value
		}
	}
	return ""
}

func parseXLIFF(data []byte) ([]unit, error) {
	decoder := xml.NewDecoder(bytes.NewReader(data))
	var units []unit
	var current *unit
	// text is the element that is being read: the source or the target of the current unit.
	var text *strings.Builder
	var source, target strings.Builder
	untranslated := false

	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return units, nil
		}
		if err != nil {
			return nil, fmt.Errorf("read XLIFF: %w", err)
		}
		switch element := token.(type) {
		case xml.StartElement:
			switch element.Name.Local {
			case "trans-unit":
				current = &unit{Key: attribute(element, "id")}
				source.Reset()
				target.Reset()
				untranslated = false
			case "alt-trans", "seg-source", "note":
				// Suggestions from a memory also have a target.
				if err := decoder.Skip(); err != nil {
					return nil, fmt.Errorf("read XLIFF: %w", err)
				}
				continue
			case "source":
				text = &source
			case "target":
				text = &target
				untranslated = untranslatedStates[attribute(element, "state")]
			}
			if current != nil && text == &target {
				if id, err := strconv.ParseInt(attribute(element, "segmentId"), 10, 64); err == nil {
					current.SegmentIDs = append(current.SegmentIDs, id)
				}
			}
		case xml.CharData:
			if text != nil {
				text.Write(element)
			}
		case xml.EndElement:
			switch element.Name.Local {
			case "source", "target":
				text = nil
			case "trans-unit":
				if current == nil {
					continue
				}
				current.Source = source.String()
				if !untranslated {
					current.Target = target.String()
				}
				units = append(units, *current)
				current = nil
			}
		}
	}
}
