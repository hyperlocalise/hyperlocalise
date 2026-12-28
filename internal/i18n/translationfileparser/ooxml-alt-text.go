package translationfileparser

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Pictures, shapes, charts, and tables in Office files can carry alternative text, which screen
// readers read aloud. It is an attribute, so it is read apart from the paragraphs:
//
//	<p:cNvPr id="4" name="Picture 3" descr="A map of the office"/>
//
// Each text is one entry, keyed by its part and the position of its element among all elements
// of the part that can have one, for example "ppt/slides/slide3.xml#alt:5". The title that older
// Office versions ask for is "ppt/slides/slide3.xml#alt:5:title".
//
// Word repeats a picture's text on its inner elements and on the copy for old versions. Texts
// that are the same within one drawing share the first one's entry.
//
// Alternative text is read only when the import settings ask for it, and written whenever a
// translation names it. The web app mirrors this file in src/lib/translation/ooxml/ooxml-alt-text.ts;
// keep both in sync.

const (
	ooxmlNamespaceVML    = "urn:schemas-microsoft-com:vml"
	ooxmlAltKeyInfix     = ooxmlKeySeparator + "alt:"
	ooxmlAltTitleSuffix  = ":title"
	ooxmlAltTextHintLine = "Read aloud to people who cannot see it."
)

var (
	ooxmlAttributePattern = regexp.MustCompile(`\s([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*')`)
	// Old Office versions fill in the name of the inserted file, which is not a description.
	ooxmlImageFilenamePattern = regexp.MustCompile(`(?i)^[^\n]*\.(?:png|jpe?g|gif|bmp|tiff?|emf|wmf|svg|webp)$`)
	ooxmlVMLShapes            = map[string]bool{
		"shape": true, "group": true, "rect": true, "roundrect": true, "oval": true, "line": true,
		"polyline": true, "arc": true, "curve": true, "image": true,
	}
)

type ooxmlAltText struct {
	node *ooxmlNode
	// valueStart and valueEnd hold the attribute's value with its quotes.
	valueStart, valueEnd int
	key                  string
	text                 string
	object               string
	// isCopy is set when an earlier text of the same drawing has this entry.
	isCopy bool
}

type ooxmlAltAttribute struct {
	name    string
	isTitle bool
}

// ooxmlAltAttributes lists where an element keeps its alternative text; nil when it has none.
func ooxmlAltAttributes(node *ooxmlNode) []ooxmlAltAttribute {
	switch {
	case node.local == "docPr" || node.local == "cNvPr":
		return []ooxmlAltAttribute{{name: "descr"}, {name: "title", isTitle: true}}
	case node.space == ooxmlNamespaceVML && ooxmlVMLShapes[node.local]:
		return []ooxmlAltAttribute{{name: "alt"}, {name: "title", isTitle: true}}
	case node.is(ooxmlNamespaceWord, "tblDescription"):
		return []ooxmlAltAttribute{{name: node.qualified("val")}}
	case node.is(ooxmlNamespaceWord, "tblCaption"):
		return []ooxmlAltAttribute{{name: node.qualified("val"), isTitle: true}}
	}
	return nil
}

func isOOXMLDrawing(node *ooxmlNode) bool {
	if node.is(ooxmlNamespaceMarkup, "AlternateContent") {
		return true
	}
	return node.space == ooxmlNamespaceWord && (node.local == "drawing" || node.local == "pict" || node.local == "object")
}

func scanOOXMLAltTexts(content []byte, root *ooxmlNode, partName string) []*ooxmlAltText {
	var out []*ooxmlAltText
	count := 0
	var walk func(node *ooxmlNode, drawing map[string]string)
	walk = func(node *ooxmlNode, drawing map[string]string) {
		for _, child := range node.children {
			inner := drawing
			if inner == nil && isOOXMLDrawing(child) {
				inner = map[string]string{}
			}
			if attributes := ooxmlAltAttributes(child); attributes != nil {
				index := count
				count++
				for _, attribute := range attributes {
					start, end, ok := findOOXMLAttribute(content, child, attribute.name)
					if !ok {
						continue
					}
					alt := &ooxmlAltText{node: child, valueStart: start, valueEnd: end, text: decodeOOXMLAltText(content[start+1 : end-1])}
					if alt.text == "" {
						continue
					}
					alt.key = partName + ooxmlAltKeyInfix + strconv.Itoa(index)
					if attribute.isTitle {
						alt.key += ooxmlAltTitleSuffix
					}
					if child.space == ooxmlNamespaceWord {
						alt.object = "table"
					} else if name, _ := child.attr("name"); name != "" {
						alt.object = name
					}
					if shared, ok := inner[alt.text]; ok {
						alt.key, alt.isCopy = shared, true
					} else if inner != nil {
						inner[alt.text] = alt.key
					}
					out = append(out, alt)
				}
			}
			walk(child, inner)
		}
	}
	walk(root, nil)
	return out
}

func findOOXMLAttribute(content []byte, node *ooxmlNode, name string) (start, end int, ok bool) {
	tag := content[node.start:node.startTagEnd]
	for _, match := range ooxmlAttributePattern.FindAllSubmatchIndex(tag, -1) {
		if string(tag[match[2]:match[3]]) == name {
			return node.start + match[4], node.start + match[5], true
		}
	}
	return 0, 0, false
}

// decodeOOXMLAltText reads an attribute value. XML turns line breaks written as they are into
// spaces; the ones Office keeps are written as character references.
func decodeOOXMLAltText(raw []byte) string {
	flat := strings.NewReplacer("\r\n", " ", "\r", " ", "\n", " ", "\t", " ").Replace(string(raw))
	return strings.TrimSpace(normalizeOOXMLText(decodeOOXMLText([]byte(flat))))
}

func isOOXMLAltTextTranslatable(text string) bool {
	return ooxmlHasLetter(text) && !ooxmlImageFilenamePattern.MatchString(text)
}

type ooxmlPositionedEntry struct {
	start int
	entry OOXMLEntry
}

// ooxmlPartEntriesWithAltText lists a part's paragraphs and alternative texts in file order.
func ooxmlPartEntriesWithAltText(part ooxmlPart, root *ooxmlNode, paragraphs []*ooxmlParagraph, location string) []OOXMLEntry {
	starts := make(map[string]int, len(paragraphs))
	for _, paragraph := range paragraphs {
		if !paragraph.isFallback {
			starts[ooxmlEntryKey(part.name, paragraph.index)] = paragraph.node.start
		}
	}
	var positioned []ooxmlPositionedEntry
	for _, entry := range ooxmlPartEntries(part.name, paragraphs) {
		positioned = append(positioned, ooxmlPositionedEntry{start: starts[entry.Key], entry: entry})
	}
	for _, alt := range scanOOXMLAltTexts(part.content, root, part.name) {
		if alt.isCopy || !isOOXMLAltTextTranslatable(alt.text) {
			continue
		}
		context := location
		if alt.object != "" {
			context += ", " + alt.object
		}
		context += ", alternative text\n" + ooxmlAltTextHintLine
		positioned = append(positioned, ooxmlPositionedEntry{
			start: alt.node.start,
			entry: OOXMLEntry{Key: alt.key, Text: alt.text, Context: context},
		})
	}
	slices.SortStableFunc(positioned, func(a, b ooxmlPositionedEntry) int { return a.start - b.start })
	entries := make([]OOXMLEntry, 0, len(positioned))
	for _, item := range positioned {
		entries = append(entries, item.entry)
	}
	return entries
}

// applyOOXMLAltTexts puts translated alternative texts into the renderer and reports whether
// any differs from its source text.
func applyOOXMLAltTexts(renderer *ooxmlRenderer, root *ooxmlNode, partName string, values map[string]string) bool {
	prefix := partName + ooxmlAltKeyInfix
	named := false
	for key := range values {
		if strings.HasPrefix(key, prefix) {
			named = true
			break
		}
	}
	if !named {
		return false
	}
	changed := false
	for _, alt := range scanOOXMLAltTexts(renderer.content, root, partName) {
		value := strings.TrimSpace(normalizeOOXMLText(values[alt.key]))
		if value == "" || value == alt.text || !isOOXMLAltTextTranslatable(alt.text) {
			continue
		}
		renderer.replaceAttribute(alt.node, alt.valueStart, alt.valueEnd, quoteOOXMLAttribute(value))
		changed = true
	}
	return changed
}

func quoteOOXMLAttribute(value string) []byte {
	escaped := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "\n", "&#10;", "\t", "&#9;").Replace(value)
	return []byte(`"` + escaped + `"`)
}
