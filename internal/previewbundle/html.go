package previewbundle

import (
	"bytes"
	"strings"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// contentSecurityPolicy is added to every page as a second line of defense. The renderer
// also loads the page in a sandboxed frame without scripts.
const contentSecurityPolicy = "default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; " +
	"form-action 'none'; frame-src 'none'; connect-src 'none'; img-src 'self' blob: data:; " +
	"font-src 'self' blob: data:; style-src 'self' 'unsafe-inline' blob:; media-src 'none'"

// removedElements are dropped with their content: they run code, embed other documents,
// change how URLs resolve, or hold text the serializer writes unescaped.
var removedElements = map[string]struct{}{
	"script": {}, "noscript": {}, "iframe": {}, "frame": {}, "frameset": {}, "object": {},
	"embed": {}, "applet": {}, "base": {}, "portal": {}, "fencedframe": {}, "xmp": {},
	"plaintext": {}, "noembed": {}, "noframes": {}, "param": {},
	// SVG animation can set href to a javascript: URL; a static snapshot does not need it.
	"set": {}, "animate": {}, "animatemotion": {}, "animatetransform": {}, "discard": {},
	"handler": {}, "listener": {},
}

// removedAttributes run code, send requests or point outside the page.
var removedAttributes = map[string]struct{}{
	"srcdoc": {}, "formaction": {}, "action": {}, "ping": {}, "target": {}, "integrity": {},
	"crossorigin": {}, "nonce": {}, "manifest": {}, "longdesc": {}, "cite": {}, "codebase": {},
	"archive": {}, "profile": {}, "lowsrc": {}, "dynsrc": {}, "http-equiv": {}, "download": {},
	"attributionsrc": {}, "itemtype": {}, "itemid": {}, "data": {}, "classid": {}, "xmlns": {},
	"xml:base": {}, "popovertargetaction": {},
}

var imageKinds = []fileKind{kindImage}

type htmlSanitizer struct {
	resolver *resolver
	css      *cssSanitizer
	// nodes collects each data-hl-node value with how many elements carry it.
	nodes map[string]int
}

// sanitizeHTML parses index.html, removes active content, keeps resource URLs to files in
// the archive and returns the rendered page with the node IDs it holds.
func sanitizeHTML(source []byte, r *resolver, css *cssSanitizer) ([]byte, map[string]int, bool) {
	first, nodes, ok := sanitizeHTMLOnce(source, r, css)
	if !ok {
		return nil, nil, false
	}
	// Serializing a tree and parsing it again can produce a different tree. Run the result
	// through once more without recording problems: if it changes, the page relies on a
	// parser quirk and is refused rather than published in a form that was not checked.
	quiet := &resolver{files: r.files, problems: &problemList{}, warnings: &problemList{}}
	second, _, ok := sanitizeHTMLOnce(first, quiet, &cssSanitizer{resolver: quiet})
	if !ok || !bytes.Equal(first, second) {
		r.problems.addf(CodeHTMLInvalid, EntryPath, "index.html does not keep the same structure when it is read again; check for misnested tags or markup inside SVG and MathML")
		return nil, nil, false
	}
	return first, nodes, true
}

func sanitizeHTMLOnce(source []byte, r *resolver, css *cssSanitizer) ([]byte, map[string]int, bool) {
	doc, err := html.Parse(bytes.NewReader(source))
	if err != nil {
		r.problems.addf(CodeHTMLInvalid, EntryPath, "index.html cannot be parsed")
		return nil, nil, false
	}
	s := &htmlSanitizer{resolver: r, css: css, nodes: map[string]int{}}
	s.walk(doc)
	s.addPolicy(doc)
	var out bytes.Buffer
	if err := html.Render(&out, doc); err != nil {
		r.problems.addf(CodeHTMLInvalid, EntryPath, "index.html cannot be written back")
		return nil, nil, false
	}
	return out.Bytes(), s.nodes, true
}

func (s *htmlSanitizer) walk(n *html.Node) {
	for child := n.FirstChild; child != nil; {
		next := child.NextSibling
		switch child.Type {
		case html.CommentNode:
			n.RemoveChild(child)
		case html.ElementNode:
			if s.keepElement(child) {
				s.walk(child)
			} else {
				n.RemoveChild(child)
			}
		case html.DoctypeNode, html.TextNode:
		default:
			n.RemoveChild(child)
		}
		child = next
	}
}

// keepElement sanitizes one element's attributes and reports whether it stays.
func (s *htmlSanitizer) keepElement(n *html.Node) bool {
	name := strings.ToLower(n.Data)
	if _, removed := removedElements[name]; removed {
		if name == "script" || name == "iframe" || name == "object" || name == "embed" || name == "applet" || name == "frame" {
			s.resolver.warnings.addf(CodeActiveContentRemoved, EntryPath, "removed a <%s> element", name)
		}
		return false
	}
	if n.Namespace == "" {
		switch n.DataAtom {
		case atom.Meta:
			if hasAttr(n, "http-equiv") {
				return false
			}
		case atom.Link:
			return s.keepLink(n)
		case atom.Style:
			s.sanitizeStyleElement(n)
		}
	} else if name == "style" {
		s.sanitizeStyleElement(n)
	}
	s.sanitizeAttributes(n)
	return true
}

// keepLink keeps <link rel="stylesheet"> to a stylesheet in the archive.
func (s *htmlSanitizer) keepLink(n *html.Node) bool {
	rel := strings.Fields(strings.ToLower(attrValue(n, "rel")))
	if len(rel) != 1 || rel[0] != "stylesheet" {
		return false
	}
	href, ok := attrLookup(n, "href")
	if !ok {
		return false
	}
	resolved, outcome := s.resolver.resolve(href, EntryPath, "", []fileKind{kindCSS}, false)
	if outcome != resolvedLocal {
		return false
	}
	kept := []html.Attribute{{Key: "rel", Val: "stylesheet"}, {Key: "href", Val: resolved}}
	if media, ok := attrLookup(n, "media"); ok {
		kept = append(kept, html.Attribute{Key: "media", Val: media})
	}
	n.Attr = kept
	return true
}

func (s *htmlSanitizer) sanitizeStyleElement(n *html.Node) {
	var text strings.Builder
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		if child.Type == html.TextNode {
			text.WriteString(child.Data)
		}
	}
	for n.FirstChild != nil {
		n.RemoveChild(n.FirstChild)
	}
	sanitized := escapeStyleText(s.css.sanitize(text.String(), EntryPath, ""))
	if sanitized != "" {
		n.AppendChild(&html.Node{Type: html.TextNode, Data: sanitized})
	}
}

func (s *htmlSanitizer) sanitizeAttributes(n *html.Node) {
	name := strings.ToLower(n.Data)
	kept := n.Attr[:0]
	for _, attr := range n.Attr {
		key := strings.ToLower(attr.Key)
		if attr.Namespace != "" {
			// Only xlink:href is read as a URL; other namespaced attributes are dropped.
			if attr.Namespace != "xlink" || key != "href" {
				continue
			}
			key = "xlink:href"
		}
		if strings.HasPrefix(key, "on") {
			s.resolver.warnings.addf(CodeActiveContentRemoved, EntryPath, "removed the %s event handler", key)
			continue
		}
		if _, removed := removedAttributes[key]; removed {
			continue
		}
		switch key {
		case NodeAttribute:
			id := strings.TrimSpace(attr.Val)
			if id != "" {
				s.nodes[id]++
			}
			attr.Val = id
		case "style":
			attr.Val = s.css.sanitize(attr.Val, EntryPath, "")
		case "src", "poster", "background":
			resolved, outcome := s.resolver.resolve(attr.Val, EntryPath, "", imageKinds, false)
			if outcome == resolvedDrop {
				continue
			}
			attr.Val = resolved
		case "srcset", "imagesrcset":
			value, ok := s.sanitizeSrcset(attr.Val)
			if !ok {
				continue
			}
			attr.Val = value
		case "href", "xlink:href":
			value, ok := s.sanitizeHref(n, name, attr.Val)
			if !ok {
				continue
			}
			attr.Val = value
		}
		kept = append(kept, attr)
	}
	n.Attr = kept
}

// sanitizeHref keeps in-page links and, on SVG elements that load an image, files in the
// archive. Navigation to other pages is removed: a preview is one page.
func (s *htmlSanitizer) sanitizeHref(n *html.Node, name, value string) (string, bool) {
	if n.Namespace == "svg" && (name == "image" || name == "feimage") {
		resolved, outcome := s.resolver.resolve(value, EntryPath, "", imageKinds, true)
		return resolved, outcome != resolvedDrop
	}
	trimmed := strings.TrimSpace(value)
	if strings.HasPrefix(trimmed, "#") && !strings.ContainsAny(trimmed, "\t\n\r") {
		return trimmed, true
	}
	return "", false
}

// sanitizeSrcset checks each candidate URL of a srcset and drops those that are removed.
func (s *htmlSanitizer) sanitizeSrcset(value string) (string, bool) {
	var kept []string
	for _, candidate := range parseSrcset(value) {
		resolved, outcome := s.resolver.resolve(candidate.url, EntryPath, "", imageKinds, false)
		if outcome != resolvedLocal {
			continue
		}
		if candidate.descriptor != "" {
			kept = append(kept, resolved+" "+candidate.descriptor)
		} else {
			kept = append(kept, resolved)
		}
	}
	if len(kept) == 0 {
		return "", false
	}
	return strings.Join(kept, ", "), true
}

type srcsetCandidate struct {
	url, descriptor string
}

// parseSrcset follows the HTML srcset rules closely enough that a URL with commas in it,
// such as a data URL, stays one candidate.
func parseSrcset(value string) []srcsetCandidate {
	var candidates []srcsetCandidate
	isSpace := func(c byte) bool { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' }
	i := 0
	for i < len(value) {
		for i < len(value) && (isSpace(value[i]) || value[i] == ',') {
			i++
		}
		if i >= len(value) {
			break
		}
		start := i
		for i < len(value) && !isSpace(value[i]) {
			i++
		}
		url := value[start:i]
		descriptor := ""
		if strings.HasSuffix(url, ",") {
			url = strings.TrimRight(url, ",")
		} else {
			descStart := i
			depth := 0
			for i < len(value) {
				c := value[i]
				if c == '(' {
					depth++
				} else if c == ')' && depth > 0 {
					depth--
				} else if c == ',' && depth == 0 {
					break
				}
				i++
			}
			descriptor = strings.Join(strings.Fields(value[descStart:i]), " ")
		}
		if url != "" {
			candidates = append(candidates, srcsetCandidate{url: url, descriptor: descriptor})
		}
	}
	return candidates
}

// addPolicy puts a Content-Security-Policy meta first in <head>. The sanitizer removed any
// http-equiv meta, so there is exactly one.
func (s *htmlSanitizer) addPolicy(doc *html.Node) {
	head := findElement(doc, atom.Head)
	if head == nil {
		return
	}
	meta := &html.Node{Type: html.ElementNode, Data: "meta", DataAtom: atom.Meta, Attr: []html.Attribute{
		{Key: "http-equiv", Val: "Content-Security-Policy"},
		{Key: "content", Val: contentSecurityPolicy},
	}}
	head.InsertBefore(meta, head.FirstChild)
}

func findElement(n *html.Node, a atom.Atom) *html.Node {
	if n.Type == html.ElementNode && n.DataAtom == a && n.Namespace == "" {
		return n
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		if found := findElement(child, a); found != nil {
			return found
		}
	}
	return nil
}

func hasAttr(n *html.Node, key string) bool {
	_, ok := attrLookup(n, key)
	return ok
}

func attrValue(n *html.Node, key string) string {
	value, _ := attrLookup(n, key)
	return value
}

func attrLookup(n *html.Node, key string) (string, bool) {
	for _, attr := range n.Attr {
		if attr.Namespace == "" && strings.EqualFold(attr.Key, key) {
			return attr.Val, true
		}
	}
	return "", false
}
