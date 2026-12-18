package previewbundle

import (
	"strconv"
	"strings"
	"unicode/utf8"
)

// The CSS sanitizer tokenizes like a browser (CSS Syntax Level 3) closely enough to find
// every place a stylesheet can load something: url() in its quoted and unquoted forms,
// @import, and strings inside image-set() and src(). Identifiers are compared after their
// escapes are decoded, so `\75 rl(` is a url() as it is to a browser. Everything else is
// copied through unchanged, comments included, so the output tokenizes the same way.

type cssTokenType int

const (
	cssOther cssTokenType = iota
	cssWhitespace
	cssComment
	cssString
	cssBadString
	cssIdent
	cssFunction
	cssURL
	cssBadURL
	cssAtKeyword
	cssOpenParen
	cssCloseParen
	cssSemicolon
	cssOpenBrace
	cssCloseBrace
)

type cssToken struct {
	kind cssTokenType
	raw  string
	// value is the decoded name of an identifier, function or at-keyword, or the decoded
	// content of a string or url token.
	value string
}

type cssTokenizer struct {
	s   string
	pos int
}

func tokenizeCSS(s string) []cssToken {
	t := cssTokenizer{s: s}
	var tokens []cssToken
	for t.pos < len(t.s) {
		tokens = append(tokens, t.next())
	}
	return tokens
}

func (t *cssTokenizer) peek(offset int) byte {
	if t.pos+offset < len(t.s) {
		return t.s[t.pos+offset]
	}
	return 0
}

func isCSSWhitespace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'
}

func isHexDigit(c byte) bool {
	return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}

func isNameStart(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c >= 0x80
}

func isNameChar(c byte) bool {
	return isNameStart(c) || (c >= '0' && c <= '9') || c == '-'
}

// validEscape reports whether the two bytes at offset start an escape.
func (t *cssTokenizer) validEscape(offset int) bool {
	return t.peek(offset) == '\\' && t.peek(offset+1) != '\n' && t.peek(offset+1) != '\r' &&
		t.peek(offset+1) != '\f' && t.pos+offset+1 < len(t.s)
}

func (t *cssTokenizer) startsIdent(offset int) bool {
	c := t.peek(offset)
	switch {
	case c == '-':
		next := t.peek(offset + 1)
		return isNameStart(next) || next == '-' || t.validEscape(offset+1)
	case isNameStart(c):
		return true
	case c == '\\':
		return t.validEscape(offset)
	}
	return false
}

// consumeEscape reads an escape after its backslash and returns the character.
func (t *cssTokenizer) consumeEscape() rune {
	if t.pos >= len(t.s) {
		return utf8.RuneError
	}
	if isHexDigit(t.s[t.pos]) {
		start := t.pos
		for t.pos < len(t.s) && t.pos-start < 6 && isHexDigit(t.s[t.pos]) {
			t.pos++
		}
		value, _ := strconv.ParseUint(t.s[start:t.pos], 16, 32)
		if t.pos < len(t.s) && isCSSWhitespace(t.s[t.pos]) {
			if t.s[t.pos] == '\r' && t.peek(1) == '\n' {
				t.pos++
			}
			t.pos++
		}
		if value == 0 || (value >= 0xD800 && value <= 0xDFFF) || value > 0x10FFFF {
			return utf8.RuneError
		}
		return rune(value)
	}
	r, size := utf8.DecodeRuneInString(t.s[t.pos:])
	t.pos += size
	return r
}

func (t *cssTokenizer) consumeName() string {
	var b strings.Builder
	for t.pos < len(t.s) {
		c := t.s[t.pos]
		switch {
		case isNameChar(c):
			b.WriteByte(c)
			t.pos++
		case t.validEscape(0):
			t.pos++
			b.WriteRune(t.consumeEscape())
		default:
			return b.String()
		}
	}
	return b.String()
}

func (t *cssTokenizer) next() cssToken {
	start := t.pos
	c := t.s[t.pos]
	switch {
	case isCSSWhitespace(c):
		for t.pos < len(t.s) && isCSSWhitespace(t.s[t.pos]) {
			t.pos++
		}
		return cssToken{kind: cssWhitespace, raw: t.s[start:t.pos]}
	case c == '/' && t.peek(1) == '*':
		end := strings.Index(t.s[t.pos+2:], "*/")
		if end < 0 {
			t.pos = len(t.s)
		} else {
			t.pos += 2 + end + 2
		}
		return cssToken{kind: cssComment, raw: t.s[start:t.pos]}
	case c == '"' || c == '\'':
		return t.consumeString(c)
	case c == '@' && t.startsIdent(1):
		t.pos++
		name := t.consumeName()
		return cssToken{kind: cssAtKeyword, raw: t.s[start:t.pos], value: name}
	case t.startsIdent(0):
		return t.consumeIdentLike()
	case c == '(':
		t.pos++
		return cssToken{kind: cssOpenParen, raw: "("}
	case c == ')':
		t.pos++
		return cssToken{kind: cssCloseParen, raw: ")"}
	case c == ';':
		t.pos++
		return cssToken{kind: cssSemicolon, raw: ";"}
	case c == '{':
		t.pos++
		return cssToken{kind: cssOpenBrace, raw: "{"}
	case c == '}':
		t.pos++
		return cssToken{kind: cssCloseBrace, raw: "}"}
	case c == '\\':
		// A backslash that does not start an escape stands for itself.
		t.pos++
		return cssToken{kind: cssOther, raw: `\`}
	}
	_, size := utf8.DecodeRuneInString(t.s[t.pos:])
	t.pos += size
	return cssToken{kind: cssOther, raw: t.s[start:t.pos]}
}

func (t *cssTokenizer) consumeString(quote byte) cssToken {
	start := t.pos
	t.pos++
	var b strings.Builder
	for t.pos < len(t.s) {
		switch c := t.s[t.pos]; c {
		case quote:
			t.pos++
			return cssToken{kind: cssString, raw: t.s[start:t.pos], value: b.String()}
		case '\n', '\r', '\f':
			// An unescaped newline ends the string as a bad string; the newline is not
			// part of it.
			return cssToken{kind: cssBadString, raw: t.s[start:t.pos], value: b.String()}
		case '\\':
			t.pos++
			if t.pos >= len(t.s) {
				continue
			}
			if next := t.s[t.pos]; next == '\n' || next == '\f' {
				t.pos++
				continue
			} else if next == '\r' {
				t.pos++
				if t.pos < len(t.s) && t.s[t.pos] == '\n' {
					t.pos++
				}
				continue
			}
			b.WriteRune(t.consumeEscape())
		default:
			r, size := utf8.DecodeRuneInString(t.s[t.pos:])
			b.WriteRune(r)
			t.pos += size
		}
	}
	return cssToken{kind: cssString, raw: t.s[start:t.pos], value: b.String()}
}

func (t *cssTokenizer) consumeIdentLike() cssToken {
	start := t.pos
	name := t.consumeName()
	if t.peek(0) != '(' {
		return cssToken{kind: cssIdent, raw: t.s[start:t.pos], value: name}
	}
	t.pos++
	if !strings.EqualFold(name, "url") {
		return cssToken{kind: cssFunction, raw: t.s[start:t.pos], value: name}
	}
	// url( followed by a quote is a function whose argument is a string token.
	ahead := t.pos
	for ahead < len(t.s) && isCSSWhitespace(t.s[ahead]) {
		ahead++
	}
	if ahead < len(t.s) && (t.s[ahead] == '"' || t.s[ahead] == '\'') {
		return cssToken{kind: cssFunction, raw: t.s[start:t.pos], value: name}
	}
	return t.consumeURL(start)
}

// consumeURL reads an unquoted url( ... ) token; start is where `url` began.
func (t *cssTokenizer) consumeURL(start int) cssToken {
	for t.pos < len(t.s) && isCSSWhitespace(t.s[t.pos]) {
		t.pos++
	}
	var b strings.Builder
	for t.pos < len(t.s) {
		c := t.s[t.pos]
		switch {
		case c == ')':
			t.pos++
			return cssToken{kind: cssURL, raw: t.s[start:t.pos], value: b.String()}
		case isCSSWhitespace(c):
			for t.pos < len(t.s) && isCSSWhitespace(t.s[t.pos]) {
				t.pos++
			}
			if t.pos >= len(t.s) || t.s[t.pos] == ')' {
				if t.pos < len(t.s) {
					t.pos++
				}
				return cssToken{kind: cssURL, raw: t.s[start:t.pos], value: b.String()}
			}
			return t.consumeBadURL(start)
		case c == '"' || c == '\'' || c == '(' || c < 0x20 || c == 0x7f:
			return t.consumeBadURL(start)
		case c == '\\':
			if !t.validEscape(0) {
				return t.consumeBadURL(start)
			}
			t.pos++
			b.WriteRune(t.consumeEscape())
		default:
			r, size := utf8.DecodeRuneInString(t.s[t.pos:])
			b.WriteRune(r)
			t.pos += size
		}
	}
	return cssToken{kind: cssURL, raw: t.s[start:t.pos], value: b.String()}
}

// consumeBadURL skips the rest of a malformed url(), which a browser ignores.
func (t *cssTokenizer) consumeBadURL(start int) cssToken {
	for t.pos < len(t.s) {
		c := t.s[t.pos]
		if c == ')' {
			t.pos++
			break
		}
		if t.validEscape(0) {
			t.pos++
			t.consumeEscape()
			continue
		}
		t.pos++
	}
	return cssToken{kind: cssBadURL, raw: t.s[start:t.pos]}
}

// cssActiveNames are property and function names old browsers run as code.
var cssActiveNames = map[string]struct{}{
	"expression": {}, "behavior": {}, "-ms-behavior": {}, "-moz-binding": {}, "javascript": {},
}

// cssStringURLFunctions take a URL as a bare string argument.
var cssStringURLFunctions = map[string]struct{}{
	"image-set": {}, "-webkit-image-set": {}, "src": {},
}

var cssResourceKinds = []fileKind{kindImage, kindFont}

type cssSanitizer struct {
	resolver *resolver
}

// sanitize rewrites a stylesheet from the archive file at from. Relative URLs resolve
// against baseDir. Inline styles and <style> elements pass the document's directory.
func (s *cssSanitizer) sanitize(css, from, baseDir string) string {
	tokens := tokenizeCSS(css)
	var out strings.Builder
	out.Grow(len(css))
	// stack holds the open functions and parentheses, so a string can be read as a URL
	// when it is a direct argument of image-set() or src().
	var stack []string
	for i := 0; i < len(tokens); i++ {
		token := tokens[i]
		switch token.kind {
		case cssAtKeyword:
			name := strings.ToLower(token.value)
			if name == "import" || name == "namespace" {
				end := cssStatementEnd(tokens, i)
				if name == "namespace" {
					// A namespace URL names a namespace; it is never loaded.
					for _, kept := range tokens[i : end+1] {
						out.WriteString(kept.raw)
					}
				} else {
					out.WriteString(s.sanitizeImport(tokens[i:end+1], from, baseDir))
				}
				i = end
				continue
			}
			out.WriteString(token.raw)
		case cssURL:
			out.WriteString(s.rewriteURL(token.value, from, baseDir, cssResourceKinds))
		case cssBadURL:
			// Browsers ignore a malformed url(); drop it so nothing can read it otherwise.
			out.WriteString(`url("")`)
		case cssFunction:
			name := strings.ToLower(token.value)
			if _, active := cssActiveNames[name]; active {
				s.resolver.warnings.addf(CodeActiveContentRemoved, from, "removed the CSS %s() function", name)
				out.WriteString("x-removed(")
				stack = append(stack, "x-removed")
				continue
			}
			if name == "url" {
				// url("...") with a quoted argument: read past whitespace to the string.
				j := i + 1
				for j < len(tokens) && (tokens[j].kind == cssWhitespace || tokens[j].kind == cssComment) {
					j++
				}
				if j < len(tokens) && (tokens[j].kind == cssString || tokens[j].kind == cssBadString) {
					out.WriteString("url(")
					out.WriteString(cssQuote(s.resolveValue(tokens[j].value, from, baseDir, cssResourceKinds)))
					stack = append(stack, "url")
					i = j
					continue
				}
			}
			out.WriteString(token.raw)
			stack = append(stack, name)
		case cssOpenParen:
			stack = append(stack, "")
			out.WriteString(token.raw)
		case cssCloseParen:
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			out.WriteString(token.raw)
		case cssString, cssBadString:
			if len(stack) > 0 {
				if _, ok := cssStringURLFunctions[stack[len(stack)-1]]; ok {
					out.WriteString(cssQuote(s.resolveValue(token.value, from, baseDir, cssResourceKinds)))
					continue
				}
			}
			out.WriteString(token.raw)
		case cssIdent:
			if _, active := cssActiveNames[strings.ToLower(token.value)]; active {
				s.resolver.warnings.addf(CodeActiveContentRemoved, from, "removed the CSS %s property", strings.ToLower(token.value))
				out.WriteString("x-removed")
				continue
			}
			out.WriteString(token.raw)
		default:
			out.WriteString(token.raw)
		}
	}
	return out.String()
}

// cssStatementEnd is the index of the semicolon that ends the at-rule starting at start,
// or of the last token before a block or the end.
func cssStatementEnd(tokens []cssToken, start int) int {
	for j := start + 1; j < len(tokens); j++ {
		switch tokens[j].kind {
		case cssSemicolon:
			return j
		case cssOpenBrace, cssCloseBrace:
			return j - 1
		}
	}
	return len(tokens) - 1
}

// sanitizeImport keeps an @import of a stylesheet in the archive and drops any other.
func (s *cssSanitizer) sanitizeImport(statement []cssToken, from, baseDir string) string {
	j := 1
	for j < len(statement) && (statement[j].kind == cssWhitespace || statement[j].kind == cssComment) {
		j++
	}
	if j >= len(statement) {
		return ""
	}
	var target string
	next := j + 1
	switch statement[j].kind {
	case cssString, cssURL:
		target = statement[j].value
	case cssFunction:
		if !strings.EqualFold(statement[j].value, "url") {
			return ""
		}
		k := j + 1
		for k < len(statement) && statement[k].kind == cssWhitespace {
			k++
		}
		if k >= len(statement) || statement[k].kind != cssString {
			return ""
		}
		target = statement[k].value
		k++
		for k < len(statement) && statement[k].kind == cssWhitespace {
			k++
		}
		if k >= len(statement) || statement[k].kind != cssCloseParen {
			return ""
		}
		next = k + 1
	default:
		return ""
	}
	resolved, outcome := s.resolver.resolve(target, from, baseDir, []fileKind{kindCSS}, false)
	if outcome != resolvedLocal {
		return ""
	}
	var out strings.Builder
	out.WriteString("@import url(")
	out.WriteString(cssQuote(resolved))
	out.WriteString(")")
	// Media queries and layers after the URL load nothing.
	for _, token := range statement[next:] {
		if token.kind == cssURL || token.kind == cssFunction && strings.EqualFold(token.value, "url") {
			return ""
		}
		out.WriteString(token.raw)
	}
	if last := statement[len(statement)-1]; last.kind != cssSemicolon {
		out.WriteString(";")
	}
	return out.String()
}

func (s *cssSanitizer) rewriteURL(value, from, baseDir string, allowed []fileKind) string {
	return `url(` + cssQuote(s.resolveValue(value, from, baseDir, allowed)) + `)`
}

// resolveValue is the URL to write, or "" when the reference is removed. An empty url()
// loads nothing.
func (s *cssSanitizer) resolveValue(value, from, baseDir string, allowed []fileKind) string {
	resolved, outcome := s.resolver.resolve(value, from, baseDir, allowed, true)
	if outcome == resolvedDrop {
		return ""
	}
	return resolved
}

// cssQuote writes a double-quoted CSS string. Characters that could end the string, the
// declaration or an HTML <style> element are escaped.
func cssQuote(value string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range value {
		switch {
		case r == '"' || r == '\\' || r == '<' || r == '>' || r < 0x20 || r == 0x7f:
			b.WriteString(`\` + strconv.FormatInt(int64(r), 16) + ` `)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('"')
	return b.String()
}

// escapeStyleText keeps a stylesheet inside its <style> element: `</` could close it.
// Outside strings and comments `</` is not valid CSS, and inside them `<\/` reads the same.
func escapeStyleText(css string) string {
	var b strings.Builder
	for i := 0; i < len(css); i++ {
		if css[i] == '<' && i+1 < len(css) && css[i+1] == '/' {
			b.WriteString(`<\/`)
			i++
			continue
		}
		b.WriteByte(css[i])
	}
	return b.String()
}
