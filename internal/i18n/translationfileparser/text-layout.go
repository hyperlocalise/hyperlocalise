package translationfileparser

import (
	"bytes"
)

// textLayout is what a text file has around its content: a UTF-8 byte order mark, and Windows
// line endings. Writers that build a file anew lose both, so they write plain text and put the
// layout of the file they were given back.
type textLayout struct {
	utf8BOM bool
	// crlf is set when every line of the file ends in \r\n. A file that mixes line endings
	// keeps them where its writer does.
	crlf bool
}

// splitTextLayout returns content without its byte order mark and with \n line endings, and the
// layout that restores them.
func splitTextLayout(content []byte) ([]byte, textLayout) {
	layout := textLayout{utf8BOM: bytes.HasPrefix(content, utf8BOM)}
	content = trimUTF8BOM(content)
	crlfLines := bytes.Count(content, []byte("\r\n"))
	if crlfLines > 0 && crlfLines == bytes.Count(content, []byte("\n")) {
		layout.crlf = true
		content = bytes.ReplaceAll(content, []byte("\r\n"), []byte("\n"))
	}
	return content, layout
}

// restore puts the layout on text that a writer made from the plain content.
func (l textLayout) restore(text []byte) []byte {
	if l.crlf {
		// A translation can hold \r\n of its own.
		text = bytes.ReplaceAll(text, []byte("\r\n"), []byte("\n"))
		text = bytes.ReplaceAll(text, []byte("\n"), []byte("\r\n"))
	}
	if l.utf8BOM {
		text = append(append(make([]byte, 0, len(utf8BOM)+len(text)), utf8BOM...), text...)
	}
	return text
}

// keepTextLayout runs write on the plain text of template and gives the result the layout
// template has.
func keepTextLayout(template []byte, write func(plain []byte) ([]byte, error)) ([]byte, error) {
	plain, layout := splitTextLayout(template)
	out, err := write(plain)
	if err != nil {
		return nil, err
	}
	return layout.restore(out), nil
}
