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
	words, ok := ooxmlFormatWords(props)
	if !ok {
		return string(props)
	}
	return strings.Join(words, " ")
}

// ooxmlFormatWords lists a run's visible formatting as sorted words such as "b", "i=0",
// "color=C00000" or "solidFill(srgbClr=FF0000)". ok is false when props cannot be read.
func ooxmlFormatWords(props []byte) ([]string, bool) {
	if len(props) == 0 {
		return nil, true
	}
	root, err := parseOOXMLTree(props)
	if err != nil || len(root.children) != 1 {
		return nil, false
	}
	element := root.children[0]
	words := append(ooxmlFormatAttrs(element), ooxmlFormatChildren(element)...)
	slices.Sort(words)
	return words, true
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
		attrs = append(attrs, attr.Name.Local+"="+ooxmlFormatValue(attr.Value))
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
		switch {
		case len(attrs) == 0 && len(grandchildren) == 0:
			// rFonts with only a hint left names no font.
			if len(child.attrs) == 0 {
				children = append(children, child.local)
			}
		case len(grandchildren) == 0 && len(attrs) == 1 && strings.HasPrefix(attrs[0], "val="):
			children = append(children, child.local+strings.TrimPrefix(attrs[0], "val"))
		default:
			children = append(children, child.local+"("+strings.Join(append(attrs, grandchildren...), ",")+")")
		}
	}
	slices.Sort(children)
	return children
}

// ooxmlFormatValue quotes a value that would otherwise blur the word it sits in.
func ooxmlFormatValue(value string) string {
	if value != "" && !strings.ContainsAny(value, " ,()=<>\"\t\n") {
		return value
	}
	return `"` + strings.ReplaceAll(value, `"`, "'") + `"`
}
