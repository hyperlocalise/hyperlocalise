package notion

import (
	"html"
	"regexp"
	"strings"
)

// Subpage is a page that sits inside another one.
type Subpage struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	URL   string `json:"url"`
}

var (
	tagPattern       = regexp.MustCompile(`^<(/?)([a-z][a-z0-9_-]*)((?:\s+[a-z][a-z0-9_-]*(?:="[^"]*")?)*)\s*(/?)>`)
	attributePattern = regexp.MustCompile(`([a-z][a-z0-9_-]*)(?:="([^"]*)")?`)
	imagePattern     = regexp.MustCompile(`^!\[((?:\\.|[^\]\\])*)\]\((?:\\.|[^)\\])*\)`)
	fencePattern     = regexp.MustCompile("^[ \t]*(`{3,}|~{3,})")
	blankLines       = regexp.MustCompile(`\n[ \t]*(?:\n[ \t]*)+\n`)
)

// notionTags are the tags Notion adds to Markdown. Any other tag is text someone wrote.
var notionTags = map[string]bool{
	"audio": true, "b": true, "bookmark": true, "br": true, "callout": true, "column": true, "columns": true,
	"custom-block": true, "database": true, "date": true, "details": true, "embed": true, "file": true,
	"folder": true, "h1": true, "h2": true, "h3": true, "h4": true, "i": true, "image": true, "li": true,
	"link-preview": true, "meeting-notes": true, "mention": true, "mention-database": true,
	"mention-date": true, "mention-page": true, "mention-user": true, "ol": true, "p": true, "page": true,
	"pdf": true, "quote": true, "s": true, "span": true, "summary": true, "synced-block": true,
	"synced-block-reference": true, "synced_block": true, "synced_block_reference": true, "table": true,
	"table-of-contents": true, "table_of_contents": true, "tbody": true, "td": true, "th": true,
	"thead": true, "todo": true, "toggle": true, "tr": true, "u": true, "ul": true, "unknown": true, "video": true,
}

// PlainMarkdown turns Notion's flavor of Markdown into ordinary Markdown for people and models to
// read: headings, lists, tables and code stay, while colors, columns, images and links to files go.
// It also returns the pages inside this one, whose own text is not part of it.
func PlainMarkdown(source string) (string, []Subpage) {
	w := plainWriter{}
	lines := strings.SplitAfter(strings.ReplaceAll(source, "\r\n", "\n"), "\n")
	for i := 0; i < len(lines); {
		if fence := fencePattern.FindStringSubmatch(lines[i]); fence != nil {
			end := i + 1
			for end < len(lines) && !closesFence(lines[end], fence[1]) {
				end++
			}
			end = min(end+1, len(lines))
			w.out.WriteString(strings.Join(lines[i:end], ""))
			i = end
			continue
		}
		end := i + 1
		for end < len(lines) && !fencePattern.MatchString(lines[end]) {
			end++
		}
		w.text(strings.Join(lines[i:end], ""))
		i = end
	}
	text := blankLines.ReplaceAllString(w.out.String(), "\n\n")
	return strings.TrimSpace(text), w.subpages
}

func closesFence(line, fence string) bool {
	trimmed := strings.TrimSpace(line)
	return len(trimmed) >= len(fence) && strings.Trim(trimmed, fence[:1]) == ""
}

type plainWriter struct {
	out      strings.Builder
	subpages []Subpage
	// open is the page tag whose title is being written, and where that title starts.
	open      *Subpage
	openStart int
	// inTable is on inside a table written with tags, where a line break would end the row.
	inTable bool
	cells   int
	rows    int
}

func (w *plainWriter) text(source string) {
	for i := 0; i < len(source); {
		rest := source[i:]
		switch source[i] {
		case '\\':
			// Notion escapes "<" so that it is not read as a tag. Markdown's own escapes stay.
			if len(rest) > 1 {
				if rest[1] == '<' || rest[1] == '>' {
					w.out.WriteByte(rest[1])
				} else {
					w.out.WriteString(rest[:2])
				}
				i += 2
				continue
			}
		case '`':
			if span := codeSpan(rest); span != "" {
				w.out.WriteString(span)
				i += len(span)
				continue
			}
		case '!':
			if image := imagePattern.FindStringSubmatch(rest); image != nil {
				w.out.WriteString(image[1])
				i += len(image[0])
				continue
			}
		case '<':
			if tag := tagPattern.FindStringSubmatch(rest); tag != nil && notionTags[tag[2]] {
				w.tag(tag[2], tag[1] == "/", tag[4] == "/", attributes(tag[3]))
				i += len(tag[0])
				continue
			}
		case '\n':
			if w.inTable {
				i++
				continue
			}
		}
		w.out.WriteByte(source[i])
		i++
	}
}

func codeSpan(source string) string {
	ticks := len(source) - len(strings.TrimLeft(source, "`"))
	end := strings.Index(source[ticks:], source[:ticks])
	if end < 0 || strings.Contains(source[ticks:ticks+end], "\n\n") {
		return ""
	}
	return source[:2*ticks+end]
}

func attributes(source string) map[string]string {
	found := map[string]string{}
	for _, match := range attributePattern.FindAllStringSubmatch(source, -1) {
		found[match[1]] = html.UnescapeString(match[2])
	}
	return found
}

func (w *plainWriter) tag(name string, closing, selfClosing bool, attrs map[string]string) {
	switch name {
	case "h1", "h2", "h3", "h4":
		if !closing {
			w.out.WriteString(headingMark(name))
		}
	case "toggle":
		if !closing {
			w.out.WriteString(headingMark(attrs["heading"]))
		}
	case "li":
		if closing {
			w.out.WriteByte('\n')
		} else {
			w.out.WriteString("- ")
		}
	case "todo":
		if !closing {
			if _, done := attrs["checked"]; done && attrs["checked"] != "false" {
				w.out.WriteString("- [x] ")
			} else {
				w.out.WriteString("- [ ] ")
			}
		}
	case "br":
		w.out.WriteByte(' ')
	case "date", "mention-date":
		if closing {
			return
		}
		w.out.WriteString(attrs["start"])
		if attrs["end"] != "" {
			w.out.WriteString(" to " + attrs["end"])
		}
	case "page", "database":
		w.pageTag(name, closing, selfClosing, attrs)
	case "table":
		w.inTable = !closing
		w.rows, w.cells = 0, 0
		w.out.WriteByte('\n')
	case "tr":
		w.rowTag(closing)
	case "td", "th":
		if closing {
			w.out.WriteString(" |")
		} else {
			w.cells++
			w.out.WriteByte(' ')
		}
	}
}

func (w *plainWriter) rowTag(closing bool) {
	if !closing {
		w.cells = 0
		w.out.WriteByte('|')
		return
	}
	w.out.WriteByte('\n')
	w.rows++
	// Markdown tables need a line under their first row.
	if w.rows == 1 {
		w.out.WriteString("|" + strings.Repeat(" --- |", w.cells) + "\n")
	}
}

func (w *plainWriter) pageTag(name string, closing, selfClosing bool, attrs map[string]string) {
	if !closing {
		if name == "page" && !selfClosing {
			w.open = &Subpage{ID: PageIDFromLink(attrs["url"]), URL: attrs["url"]}
			w.openStart = w.out.Len()
		}
		return
	}
	if name != "page" || w.open == nil {
		return
	}
	w.open.Title = strings.TrimSpace(w.out.String()[w.openStart:])
	if w.open.ID != "" {
		w.subpages = append(w.subpages, *w.open)
	}
	w.open = nil
}

func headingMark(level string) string {
	if len(level) == 2 && level[0] == 'h' && level[1] >= '1' && level[1] <= '6' {
		return strings.Repeat("#", int(level[1]-'0')) + " "
	}
	return ""
}
