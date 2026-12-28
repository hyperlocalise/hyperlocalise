package spellcheck

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// stripPlaceholders blanks out interpolation syntax so variable names are
// never spell checked, while keeping user-visible text, including the text
// inside ICU plural/select branches.
//
// It understands:
//   - ICU arguments and formatters: {name}, {count, number}, {d, date, short}
//   - ICU plural/select/selectordinal scaffolding (argument, keyword,
//     selectors and offset are dropped, branch text is kept)
//   - double/triple brace interpolation used by i18next, Mustache,
//     Handlebars, Vue and Angular: {{ count }}, {{count, number}}, {{{html}}}
//   - .NET style format items: {0}, {0:N2}
//   - Unity formatters with placeholders in their text: {0:plural:{} gem|{} gems}
//   - Unreal argument modifiers, whose text is kept: {Count}|plural(one=gem,other=gems)
//
// Unlike a strict ICU parse it never gives up on malformed input: a message
// that mixes ICU with {{ }} interpolation, or has an unbalanced brace, still
// has its placeholders removed instead of being checked verbatim.
//
// Removed spans are replaced by a single placeholderGap so neighbouring words
// stay separated. Inside plural branches '#' is replaced by '0' so ordinal
// suffixes such as "#st" are treated like "1st" rather than as the word "st".
func stripPlaceholders(s string) string {
	if strings.IndexByte(s, '{') < 0 {
		return s
	}

	p := placeholderStripper{src: s}
	p.out.Grow(len(s))
	p.run()
	return p.out.String()
}

type braceFrameKind uint8

const (
	// frameOptions is the part of a plural/select between the keyword and the
	// closing brace: selectors and offsets are dropped, '{' opens a branch.
	frameOptions braceFrameKind = iota + 1
	// frameBranch is the user-visible text of one plural/select branch.
	frameBranch
	// frameText is a brace pair that is not a placeholder ("{some text}").
	// It is tracked so its '}' does not close an enclosing branch early.
	frameText
)

type braceFrame struct {
	kind   braceFrameKind
	plural bool
}

type placeholderStripper struct {
	src   string
	out   strings.Builder
	stack []braceFrame
}

func (p *placeholderStripper) top() (braceFrame, bool) {
	if len(p.stack) == 0 {
		return braceFrame{}, false
	}
	return p.stack[len(p.stack)-1], true
}

func (p *placeholderStripper) pop() {
	p.stack = p.stack[:len(p.stack)-1]
}

func (p *placeholderStripper) inPlural() bool {
	frame, ok := p.top()
	return ok && frame.plural
}

func (p *placeholderStripper) run() {
	s := p.src
	for i := 0; i < len(s); {
		frame, nested := p.top()

		if nested && frame.kind == frameOptions {
			switch s[i] {
			case '{':
				p.stack = append(p.stack, braceFrame{kind: frameBranch, plural: frame.plural})
			case '}':
				p.pop()
				p.out.WriteByte(placeholderGap)
			}
			// Selectors (one, other, =0, offset:1) and spacing are dropped.
			i++
			continue
		}

		switch s[i] {
		case '{':
			if end, ok := p.scanBraceExpression(i); ok {
				i = p.scanUnrealModifier(end)
				continue
			}
			// Not a placeholder (for example "{literal text}"): keep the
			// contents as text and only blank the brace itself.
			p.stack = append(p.stack, braceFrame{kind: frameText, plural: p.inPlural()})
			p.out.WriteByte(placeholderGap)
			i++
			continue
		case '}':
			if nested {
				p.pop()
			}
			p.out.WriteByte(placeholderGap)
			i++
			continue
		case '\'':
			// ICU escaped brace: '{' or '}'.
			if i+2 < len(s) && (s[i+1] == '{' || s[i+1] == '}') && s[i+2] == '\'' {
				p.out.WriteByte(placeholderGap)
				i += 3
				continue
			}
		case '#':
			if p.inPlural() {
				p.out.WriteByte('0')
				i++
				continue
			}
		}

		// Copy the run of ordinary text up to the next special byte at once.
		next := strings.IndexAny(s[i+1:], braceSpecialBytes)
		if next < 0 {
			p.out.WriteString(s[i:])
			return
		}
		p.out.WriteString(s[i : i+1+next])
		i += 1 + next
	}
}

// braceSpecialBytes are the bytes run() must inspect in branch/text frames.
const braceSpecialBytes = "{}'#"

// scanBraceExpression handles a '{' at start. It returns the index just past
// the consumed span, after writing any replacement, or ok=false when the
// brace does not start a placeholder.
func (p *placeholderStripper) scanBraceExpression(start int) (int, bool) {
	s := p.src

	if start+1 < len(s) && s[start+1] == '{' {
		if end, ok := scanInterpolation(s, start); ok {
			p.out.WriteByte(placeholderGap)
			return end, true
		}
	}

	i := skipSpaces(s, start+1)
	nameEnd := scanArgumentName(s, i)
	if nameEnd == i {
		return 0, false
	}
	i = skipSpaces(s, nameEnd)
	if i >= len(s) {
		return 0, false
	}

	switch s[i] {
	case '}':
		p.out.WriteByte(placeholderGap)
		return i + 1, true
	case ':':
		// .NET format item such as {0:N2}.
		if end, ok := p.skipToClose(i + 1); ok {
			return end, true
		}
		// The text after a Unity formatter's name goes on to the closing brace.
		if head := unityFormatterHead.FindString(s[i+1:]); head != "" {
			p.stack = append(p.stack, braceFrame{kind: frameText, plural: p.inPlural()})
			p.out.WriteByte(placeholderGap)
			return i + 1 + len(head), true
		}
		return 0, false
	case ',':
	default:
		return 0, false
	}

	i = skipSpaces(s, i+1)
	keywordStart := i
	for i < len(s) && isASCIILetter(s[i]) {
		i++
	}
	keyword := s[keywordStart:i]
	i = skipSpaces(s, i)

	switch keyword {
	case "plural", "selectordinal", "select":
		if i < len(s) && s[i] == ',' {
			p.stack = append(p.stack, braceFrame{kind: frameOptions, plural: keyword != "select"})
			p.out.WriteByte(placeholderGap)
			return i + 1, true
		}
	}

	// Any other formatter ({n, number, ::currency/EUR}, {d, date, short}).
	return p.skipToClose(i)
}

var (
	unityFormatterHead = regexp.MustCompile(`^[a-z]+(?:\([^(){}]*\))?:`)
	unrealModifierHead = regexp.MustCompile(`^\|(?:plural|ordinal|gender|hpp)\(`)
	unrealPluralForm   = regexp.MustCompile(`^\s*(?:zero|one|two|few|many|other)\s*=`)
)

// scanUnrealModifier handles what can follow the '}' of an Unreal argument, such as
// |plural(one=gem,other=gems): it keeps the text of each form and drops the rest. It returns the
// index just past the modifier, or start when there is none.
func (p *placeholderStripper) scanUnrealModifier(start int) int {
	s := p.src
	head := unrealModifierHead.FindString(s[start:])
	if head == "" {
		return start
	}
	var forms []string
	depth, quoted := 0, false
	formStart := start + len(head)
	for i := formStart; i < len(s); i++ {
		switch c := s[i]; {
		case c == '"':
			// Unreal quotes a text that holds a comma or a bracket.
			quoted = !quoted
		case quoted:
		case c == '(' || c == '{':
			depth++
		case depth > 0 && (c == ')' || c == '}'):
			depth--
		case depth == 0 && (c == ',' || c == ')'):
			forms = append(forms, s[formStart:i])
			formStart = i + 1
			if c == ',' {
				continue
			}
			for _, form := range forms {
				p.out.WriteString(stripPlaceholders(form[len(unrealPluralForm.FindString(form)):]))
				p.out.WriteByte(placeholderGap)
			}
			return i + 1
		}
	}
	return start
}

// skipToClose consumes through the '}' that closes a simple placeholder.
// It refuses to cross a nested '{' so a malformed message never swallows
// branch text.
func (p *placeholderStripper) skipToClose(i int) (int, bool) {
	s := p.src
	for ; i < len(s); i++ {
		switch s[i] {
		case '}':
			p.out.WriteByte(placeholderGap)
			return i + 1, true
		case '{':
			return 0, false
		}
	}
	return 0, false
}

// scanInterpolation matches {{ expr }} and {{{ expr }}} spans whose
// expression contains no braces, consuming up to as many closing braces as
// there were opening ones.
func scanInterpolation(s string, start int) (int, bool) {
	open := 0
	for start+open < len(s) && s[start+open] == '{' {
		open++
	}

	contentStart := start + open
	rel := strings.IndexAny(s[contentStart:], "{}")
	if rel < 0 || s[contentStart+rel] != '}' {
		return 0, false
	}

	end := contentStart + rel
	closed := 0
	for end < len(s) && s[end] == '}' && closed < open {
		end++
		closed++
	}
	if closed < 2 {
		return 0, false
	}
	return end, true
}

// scanArgumentName returns the end of a placeholder name: ICU argument
// names, numeric indexes and dotted or $-prefixed paths such as user.name.
func scanArgumentName(s string, start int) int {
	i := start
	for i < len(s) {
		r, size := utf8.DecodeRuneInString(s[i:])
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsMark(r) ||
			r == '_' || r == '.' || r == '$' || r == '-' {
			i += size
			continue
		}
		break
	}
	return i
}

func skipSpaces(s string, i int) int {
	for i < len(s) && strings.IndexByte(" \t\n\r\v\f", s[i]) >= 0 {
		i++
	}
	return i
}

func isASCIILetter(ch byte) bool {
	return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')
}
