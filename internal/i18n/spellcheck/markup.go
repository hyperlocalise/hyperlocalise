package spellcheck

import "strings"

// placeholderGap replaces removed content that a reader sees between two words,
// such as a placeholder or a code span. It is whitespace, so it separates words,
// but unlike a space it is never part of an accepted phrase: "Hyper Localise"
// does not match "Hyper {name} Localise".
const placeholderGap = '\v'

// inlineTagGap replaces a tag that only formats text, such as <b> or a custom
// <link>. It separates words like a space, but a reader sees nothing there, so
// the phrase "Node.js" also matches "Node.<b>js</b>".
const inlineTagGap = '\f'

// spacedTags are the HTML tags that show as a break or an object, and the XLIFF
// placeholders. Any other tag is taken as formatting, because rich-text messages
// name their own.
var spacedTags = func() map[string]bool {
	tags := map[string]bool{}
	for _, name := range strings.Fields(`
		address article aside blockquote body br button canvas caption center dd
		details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3
		h4 h5 h6 head header hr html iframe img input legend li main nav object ol
		optgroup option p ph picture pre script section select style summary svg
		table tbody td textarea tfoot th thead title tr ul video x`) {
		tags[name] = true
	}
	return tags
}()

// tagGap returns what replaces an HTML tag: an inlineTagGap for formatting, and
// a space for a break, an object or a self-closing tag.
func tagGap(tag string) byte {
	name := strings.TrimPrefix(tag[1:], "/")
	if end := strings.IndexAny(name, " \t\r\n/>"); end >= 0 {
		name = name[:end]
	}
	if strings.HasSuffix(tag, "/>") || spacedTags[strings.ToLower(name)] {
		return ' '
	}
	return inlineTagGap
}

// stripMarkup replaces HTML tags with their tagGap, and internal placeholder
// sentinels and Markdown code spans with a placeholderGap, so adjacent words
// remain separated.
func stripMarkup(s string) string {
	if !strings.ContainsAny(s, "\x1e<`") {
		return s
	}

	var b strings.Builder
	b.Grow(len(s))

	for i := 0; i < len(s); {
		switch s[i] {
		case '\x1e':
			if end, ok := scanSentinel(s, i); ok {
				b.WriteByte(placeholderGap)
				i = end
				continue
			}
		case '<':
			if end, ok := scanHTMLTag(s, i); ok {
				b.WriteByte(tagGap(s[i:end]))
				i = end
				continue
			}
		case '`':
			if end, ok := scanCodeSpan(s, i); ok {
				b.WriteByte(placeholderGap)
				i = end
				continue
			}
		}
		b.WriteByte(s[i])
		i++
	}
	return b.String()
}

// scanSentinel matches an internal placeholder delimited by ASCII
// record separator (\x1e) and unit separator (\x1f).
func scanSentinel(s string, start int) (int, bool) {
	end := strings.IndexByte(s[start+1:], '\x1f')
	if end < 0 {
		return 0, false
	}
	return start + 1 + end + 1, true
}

// scanHTMLTag matches an HTML-tag-shaped span through its unquoted closing
// '>', so '>' inside quoted attribute values does not terminate the tag.
// This also strips Markdown autolinks such as <https://example.com>.
func scanHTMLTag(s string, start int) (int, bool) {
	i := start + 1
	if i >= len(s) {
		return 0, false
	}
	next := s[i]
	if next == '/' {
		i++
		if i >= len(s) {
			return 0, false
		}
		next = s[i]
	}
	if !isHTMLTagLead(next) {
		return 0, false
	}

	var quote byte
	for j := i; j < len(s); j++ {
		ch := s[j]
		if quote != 0 {
			if ch == quote {
				quote = 0
			}
			continue
		}
		switch ch {
		case '"', '\'':
			quote = ch
		case '>':
			return j + 1, true
		}
	}
	return 0, false
}

func isHTMLTagLead(ch byte) bool {
	return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '!' || ch == '?'
}

// scanCodeSpan matches a Markdown code span whose closing backtick run has
// the same length as its opening run.
func scanCodeSpan(s string, start int) (int, bool) {
	i := start
	for i < len(s) && s[i] == '`' {
		i++
	}
	fenceLen := i - start

	for i < len(s) {
		if s[i] != '`' {
			i++
			continue
		}
		j := i
		for j < len(s) && s[j] == '`' {
			j++
		}
		if j-i == fenceLen {
			return j, true
		}
		i = j
	}
	return 0, false
}
