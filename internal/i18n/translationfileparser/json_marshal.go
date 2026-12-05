package translationfileparser

import (
	"bytes"
	"encoding/json"
)

// MarshalJSONIndent encodes v as indented JSON with a trailing newline.
// HTML-sensitive characters (<, >, &) are not escaped so locale files with
// ICU rich-text tags remain readable in version control.
func MarshalJSONIndent(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
