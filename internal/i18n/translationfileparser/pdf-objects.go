package translationfileparser

import (
	"bytes"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strconv"
)

// errPDFStructure is returned for a file that pdfFile cannot read or write safely. Callers then
// let PDFium handle the whole file.
var errPDFStructure = errors.New("pdf: unsupported file structure")

// maxPDFDepth caps how deep objects may be nested, so that a harmful file cannot use up the
// stack. PDFium allows page trees as deep.
const maxPDFDepth = 1024

// pdfFile holds the numbered objects of a PDF that PDFium saved. PDFium writes every object by
// itself with a plain cross-reference table, whatever the layout of the original, so this is no
// reader for PDFs in general.
type pdfFile struct {
	header  []byte
	objects map[int][]byte
	trailer []byte
}

func parsePDFFile(content []byte) (*pdfFile, error) {
	marker := bytes.LastIndex(content, []byte("startxref"))
	if marker < 0 {
		return nil, errPDFStructure
	}
	lexer := pdfLexer{data: content, pos: marker + len("startxref")}
	table, err := strconv.Atoi(string(lexer.next()))
	if err != nil || table < 0 || table >= marker {
		return nil, errPDFStructure
	}
	lexer = pdfLexer{data: content[:marker], pos: table}
	if string(lexer.next()) != "xref" {
		return nil, errPDFStructure
	}

	type location struct{ number, offset int }
	var locations []location
	for {
		token := lexer.next()
		if string(token) == "trailer" {
			break
		}
		first, firstErr := strconv.Atoi(string(token))
		count, countErr := strconv.Atoi(string(lexer.next()))
		if firstErr != nil || countErr != nil {
			return nil, errPDFStructure
		}
		for i := range count {
			offset, err := strconv.Atoi(string(lexer.next()))
			lexer.next()
			switch string(lexer.next()) {
			case "n":
				if err != nil || offset <= 0 || offset >= table {
					return nil, errPDFStructure
				}
				locations = append(locations, location{number: first + i, offset: offset})
			case "f":
			default:
				return nil, errPDFStructure
			}
		}
	}
	if len(locations) == 0 {
		return nil, errPDFStructure
	}
	slices.SortFunc(locations, func(a, b location) int { return a.offset - b.offset })

	file := &pdfFile{
		header:  content[:locations[0].offset],
		objects: make(map[int][]byte, len(locations)),
		trailer: bytes.TrimSpace(content[lexer.pos:marker]),
	}
	for i, at := range locations {
		end := table
		if i+1 < len(locations) {
			end = locations[i+1].offset
		}
		object := pdfLexer{data: content[:end], pos: at.offset}
		number := string(object.next())
		generation := string(object.next())
		// Another generation would need its number kept in the table and in references.
		if number != strconv.Itoa(at.number) || generation != "0" || string(object.next()) != "obj" {
			return nil, errPDFStructure
		}
		body, found := bytes.CutSuffix(bytes.TrimSpace(content[object.pos:end]), []byte("endobj"))
		if !found {
			return nil, errPDFStructure
		}
		file.objects[at.number] = bytes.TrimSpace(body)
	}
	return file, nil
}

// bytes writes the file with the objects the trailer leads to.
func (f *pdfFile) bytes() ([]byte, error) {
	used := f.reachable(f.trailer)
	numbers := slices.Sorted(maps.Keys(used))
	if len(numbers) == 0 {
		return nil, errPDFStructure
	}
	size := numbers[len(numbers)-1] + 1

	trailer, err := parsePDFDict(f.trailer)
	if err != nil {
		return nil, err
	}
	trailer.set("Size", []byte(strconv.Itoa(size)))

	var out bytes.Buffer
	out.Write(f.header)
	offsets := make([]int, size)
	for _, number := range numbers {
		offsets[number] = out.Len()
		fmt.Fprintf(&out, "%d 0 obj\n", number)
		out.Write(f.objects[number])
		out.WriteString("\nendobj\n")
	}
	table := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", size)
	for _, offset := range offsets[1:] {
		if offset == 0 {
			out.WriteString("0000000000 00000 f \n")
			continue
		}
		fmt.Fprintf(&out, "%010d 00000 n \n", offset)
	}
	fmt.Fprintf(&out, "trailer\n%s\nstartxref\n%d\n%%%%EOF\n", trailer.bytes(), table)
	return out.Bytes(), nil
}

// reachable returns the objects that values refer to, directly or through other objects.
func (f *pdfFile) reachable(values ...[]byte) map[int]struct{} {
	found := map[int]struct{}{}
	pending := slices.Clone(values)
	for len(pending) > 0 {
		value := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		for _, reference := range pdfReferences(value) {
			body, exists := f.objects[reference.number]
			if _, seen := found[reference.number]; seen || !exists {
				continue
			}
			found[reference.number] = struct{}{}
			pending = append(pending, body)
		}
	}
	return found
}

func (f *pdfFile) maxNumber() int {
	number := 0
	for candidate := range f.objects {
		number = max(number, candidate)
	}
	return number
}

// resolve returns the object that value refers to, or value itself when it is no reference.
func (f *pdfFile) resolve(value []byte) []byte {
	references := pdfReferences(value)
	if len(references) == 1 && references[0].start == 0 && references[0].end == len(value) {
		return f.objects[references[0].number]
	}
	return value
}

// pdfPage is a page's object with the values it inherits from the page tree.
type pdfPage struct {
	number int
	dict   *pdfDict
}

// pages returns the pages in order.
func (f *pdfFile) pages() ([]pdfPage, error) {
	trailer, err := parsePDFDict(f.trailer)
	if err != nil {
		return nil, err
	}
	catalog, err := parsePDFDict(f.resolve(trailer.get("Root")))
	if err != nil {
		return nil, err
	}

	var pages []pdfPage
	seen := map[int]struct{}{}
	inheritable := []string{"Resources", "MediaBox", "CropBox", "Rotate"}
	var visit func(node []byte, inherited map[string][]byte, depth int) error
	visit = func(node []byte, inherited map[string][]byte, depth int) error {
		references := pdfReferences(node)
		if len(references) != 1 || depth > maxPDFDepth {
			return errPDFStructure
		}
		number := references[0].number
		// A page listed twice cannot get two texts, and a loop has no end.
		if _, twice := seen[number]; twice {
			return errPDFStructure
		}
		seen[number] = struct{}{}
		dict, err := parsePDFDict(f.objects[number])
		if err != nil {
			return err
		}
		inherited = maps.Clone(inherited)
		for _, key := range inheritable {
			if value := dict.get(key); value != nil {
				inherited[key] = value
			}
		}
		kids := dict.get("Kids")
		if kids == nil {
			for key, value := range inherited {
				dict.set(key, value)
			}
			pages = append(pages, pdfPage{number: number, dict: dict})
			return nil
		}
		kids = f.resolve(kids)
		for _, kid := range pdfReferences(kids) {
			if err := visit(kids[kid.start:kid.end], inherited, depth+1); err != nil {
				return err
			}
		}
		return nil
	}
	if err := visit(catalog.get("Pages"), map[string][]byte{}, 0); err != nil {
		return nil, err
	}
	return pages, nil
}

// pdfDict is a dictionary whose values are kept as written.
type pdfDict struct {
	keys   []string
	values map[string][]byte
}

// parsePDFDict reads an object that is a dictionary. A stream is not one here.
func parsePDFDict(body []byte) (*pdfDict, error) {
	lexer := pdfLexer{data: body}
	if string(lexer.next()) != "<<" {
		return nil, errPDFStructure
	}
	dict := &pdfDict{values: map[string][]byte{}}
	for {
		token := lexer.next()
		if string(token) == ">>" {
			break
		}
		if len(token) == 0 || token[0] != '/' {
			return nil, errPDFStructure
		}
		value := lexer.value()
		if value == nil {
			return nil, errPDFStructure
		}
		dict.set(string(token[1:]), value)
	}
	if lexer.next() != nil {
		return nil, errPDFStructure
	}
	return dict, nil
}

func (d *pdfDict) get(key string) []byte { return d.values[key] }

func (d *pdfDict) set(key string, value []byte) {
	if _, exists := d.values[key]; !exists {
		d.keys = append(d.keys, key)
	}
	d.values[key] = value
}

func (d *pdfDict) bytes() []byte {
	var out bytes.Buffer
	out.WriteString("<<")
	for _, key := range d.keys {
		fmt.Fprintf(&out, "/%s %s", key, d.values[key])
	}
	out.WriteString(">>")
	return out.Bytes()
}

// pdfReference is a reference such as "12 0 R" and where it stands in its object.
type pdfReference struct{ number, start, end int }

// pdfReferences finds the references in an object. The data of a stream holds none.
func pdfReferences(body []byte) []pdfReference {
	var references []pdfReference
	lexer := pdfLexer{data: body}
	// The two tokens before the current one, with the start of the first.
	var first, second []byte
	firstStart, secondStart := 0, 0
	for {
		token := lexer.next()
		if token == nil || string(token) == "stream" {
			return references
		}
		start := lexer.pos - len(token)
		if string(token) == "R" && pdfIsInteger(first) && pdfIsInteger(second) {
			if number, err := strconv.Atoi(string(first)); err == nil {
				references = append(references, pdfReference{number: number, start: firstStart, end: lexer.pos})
			}
		}
		first, firstStart = second, secondStart
		second, secondStart = token, start
	}
}

// replacePDFReferences returns body with each reference pointed at the number that renumber
// gives for it.
func replacePDFReferences(body []byte, renumber func(int) (int, error)) ([]byte, error) {
	var out []byte
	written := 0
	for _, reference := range pdfReferences(body) {
		number, err := renumber(reference.number)
		if err != nil {
			return nil, err
		}
		if number == reference.number {
			continue
		}
		out = append(out, body[written:reference.start]...)
		out = fmt.Appendf(out, "%d 0 R", number)
		written = reference.end
	}
	if written == 0 {
		return body, nil
	}
	return append(out, body[written:]...), nil
}

func pdfIsInteger(token []byte) bool {
	for _, char := range token {
		if char < '0' || char > '9' {
			return false
		}
	}
	return len(token) > 0
}

// pdfLexer splits the text of a PDF into tokens. A string counts as one token.
type pdfLexer struct {
	data []byte
	pos  int
}

func pdfIsSpace(char byte) bool {
	return char == 0 || char == '\t' || char == '\n' || char == '\f' || char == '\r' || char == ' '
}

func pdfIsDelimiter(char byte) bool {
	return bytes.IndexByte([]byte("()<>[]{}/%"), char) >= 0
}

// next returns the next token, or nil at the end or at a string that never closes.
func (l *pdfLexer) next() []byte {
	for l.pos < len(l.data) {
		if l.data[l.pos] == '%' {
			for l.pos < len(l.data) && l.data[l.pos] != '\n' && l.data[l.pos] != '\r' {
				l.pos++
			}
			continue
		}
		if !pdfIsSpace(l.data[l.pos]) {
			break
		}
		l.pos++
	}
	if l.pos >= len(l.data) {
		return nil
	}

	start := l.pos
	rest := l.data[start:]
	switch {
	case rest[0] == '(':
		return l.literalString()
	case bytes.HasPrefix(rest, []byte("<<")), bytes.HasPrefix(rest, []byte(">>")):
		l.pos += 2
	case rest[0] == '<':
		end := bytes.IndexByte(rest, '>')
		if end < 0 {
			l.pos = len(l.data)
			return nil
		}
		l.pos += end + 1
	default:
		l.pos++
		if pdfIsDelimiter(rest[0]) && rest[0] != '/' {
			break
		}
		for l.pos < len(l.data) && !pdfIsSpace(l.data[l.pos]) && !pdfIsDelimiter(l.data[l.pos]) {
			l.pos++
		}
	}
	return l.data[start:l.pos]
}

func (l *pdfLexer) literalString() []byte {
	start := l.pos
	depth := 0
	for l.pos < len(l.data) {
		char := l.data[l.pos]
		l.pos++
		switch char {
		case '\\':
			l.pos++
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				return l.data[start:l.pos]
			}
		}
	}
	l.pos = len(l.data)
	return nil
}

// value returns the next whole value: a token, a reference, an array or a dictionary.
func (l *pdfLexer) value() []byte {
	token := l.next()
	if token == nil {
		return nil
	}
	start := l.pos - len(token)
	switch string(token) {
	case "<<", "[":
		for depth := 1; depth > 0; {
			switch token := l.next(); string(token) {
			case "":
				return nil
			case "<<", "[":
				depth++
			case ">>", "]":
				depth--
			}
		}
	case ">>", "]":
		return nil
	default:
		if !pdfIsInteger(token) {
			break
		}
		ahead := *l
		if pdfIsInteger(ahead.next()) && string(ahead.next()) == "R" {
			l.pos = ahead.pos
		}
	}
	return l.data[start:l.pos]
}
