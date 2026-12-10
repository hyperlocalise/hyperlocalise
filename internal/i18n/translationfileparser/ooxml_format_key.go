package translationfileparser

import (
	"slices"
	"strings"
)

// Run properties that change nothing a reader sees. Word and PowerPoint write them unevenly
// across runs (proofing language, spell-check state, kerning, font hints), so two copies of a
// paragraph that look identical can carry different bytes. Mirrored in
// apps/hyperlocalise-web/src/lib/translation/ooxml/ooxml-format-key.ts.
var (
	ooxmlInvisibleFormatElements = map[string]bool{
		"lang":       true,
		"noProof":    true,
		"kern":       true,
		"webHidden":  true,
		"specVanish": true,
		"rPrChange":  true,
	}
	ooxmlInvisibleFormatAttrs = map[string]bool{
		"hint":     true,
		"lang":     true,
		"altLang":  true,
		"dirty":    true,
		"err":      true,
		"noProof":  true,
		"smtClean": true,
		"smtId":    true,
		"bmk":      true,
		"kern":     true,
	}
)

// ooxmlFormatKey is the visible formatting of a run's properties element: equal keys look the
// same on the page. Spans compare keys, and each span still writes its first run's bytes.
func ooxmlFormatKey(props []byte) string {
	if len(props) == 0 {
		return ""
	}
	root, err := parseOOXMLTree(props)
	if err != nil || len(root.children) != 1 {
		return string(props)
	}
	element := root.children[0]
	attrs := ooxmlFormatAttrs(element)
	children := ooxmlFormatChildren(element)
	if len(attrs) == 0 && len(children) == 0 {
		return ""
	}
	return ooxmlFormatNodeKey(element.local, attrs, children)
}

func ooxmlFormatAttrs(node *ooxmlNode) []string {
	attrs := make([]string, 0, len(node.attrs))
	for _, attr := range node.attrs {
		if attr.Name.Space == "xmlns" || (attr.Name.Space == "" && attr.Name.Local == "xmlns") {
			continue
		}
		if ooxmlInvisibleFormatAttrs[attr.Name.Local] {
			continue
		}
		attrs = append(attrs, attr.Name.Local+"="+attr.Value)
	}
	slices.Sort(attrs)
	return attrs
}

func ooxmlFormatChildren(node *ooxmlNode) []string {
	children := make([]string, 0, len(node.children))
	for _, child := range node.children {
		if ooxmlInvisibleFormatElements[child.local] {
			continue
		}
		attrs := ooxmlFormatAttrs(child)
		grandchildren := ooxmlFormatChildren(child)
		// rFonts with only a hint left names no font.
		if len(attrs) == 0 && len(grandchildren) == 0 && len(child.attrs) > 0 {
			continue
		}
		children = append(children, ooxmlFormatNodeKey(child.local, attrs, grandchildren))
	}
	slices.Sort(children)
	return children
}

func ooxmlFormatNodeKey(local string, attrs, children []string) string {
	var b strings.Builder
	b.WriteString(local)
	b.WriteByte('[')
	b.WriteString(strings.Join(attrs, ","))
	b.WriteString("]{")
	b.WriteString(strings.Join(children, ""))
	b.WriteByte('}')
	return b.String()
}
