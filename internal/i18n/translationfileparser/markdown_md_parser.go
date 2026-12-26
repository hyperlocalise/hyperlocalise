package translationfileparser

import (
	"bytes"
	"cmp"
	"crypto/sha256"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/yuin/goldmark/v2/ast"
	"github.com/yuin/goldmark/v2/extension"
	extast "github.com/yuin/goldmark/v2/extension/ast"
	"github.com/yuin/goldmark/v2/parser"
	textm "github.com/yuin/goldmark/v2/text"
)

var standardMarkdownParser = parser.New(parser.WithExtensions(
	extension.NewTableParser(),
	extension.NewStrikethroughParser(),
	extension.NewTaskListItemParser(),
	extension.NewDefinitionListParser(),
	extension.NewFootnoteParser(),
))

type markdownSpanCandidate struct {
	start     int
	stop      int
	path      string
	yamlPlain bool
}

func parseMarkdownDocument(content []byte, mdx bool) (markdownDocument, map[string]string) {
	if mdx {
		return parseMarkdownMDXDocument(content)
	}
	return parseMarkdownASTDocument(content)
}

func parseMarkdownASTDocument(content []byte) (markdownDocument, map[string]string) {
	// BOLT OPTIMIZATION: Fast-path for strings without CRLF to avoid redundant bytes.ReplaceAll allocations.
	if bytes.Contains(content, []byte("\r\n")) {
		content = bytes.ReplaceAll(content, []byte("\r\n"), []byte("\n"))
	}
	candidates, bodyStart := collectFrontmatterCandidates(content)
	candidates = append(candidates, collectMarkdownBodyCandidates(content[bodyStart:], bodyStart)...)
	slices.SortFunc(candidates, func(a, b markdownSpanCandidate) int {
		if c := cmp.Compare(a.start, b.start); c != 0 {
			return c
		}
		return cmp.Compare(a.stop, b.stop)
	})

	doc := markdownDocument{parts: make([]markdownPart, 0, len(candidates)*2+1)}
	entries := map[string]string{}
	pathOccurrences := map[string]int{}
	cursor := 0

	for _, candidate := range candidates {
		if candidate.start < cursor || candidate.stop <= candidate.start {
			continue
		}
		if candidate.start > cursor {
			doc.parts = append(doc.parts, markdownPart{literal: string(content[cursor:candidate.start])})
		}

		raw := string(content[candidate.start:candidate.stop])
		if isIntercomCalloutFence(raw) {
			doc.parts = append(doc.parts, markdownPart{literal: raw})
			cursor = candidate.stop
			continue
		}
		placeholdered, placeholders, plainText := protectStandardMarkdownInlineSyntax(raw)
		if !isTranslatableChunk(plainText) {
			doc.parts = append(doc.parts, markdownPart{literal: raw})
			cursor = candidate.stop
			continue
		}

		part := markdownPart{
			source:            placeholdered,
			placeholders:      placeholders,
			path:              candidate.path,
			yamlPlain:         candidate.yamlPlain,
			sourceSyntaxCount: rawHTMLSyntaxStartCount(placeholdered),
		}
		assignMarkdownKeyedPart(&part, pathOccurrences)
		doc.parts = append(doc.parts, part)
		entries[part.key] = part.source
		cursor = candidate.stop
	}

	if cursor < len(content) {
		doc.parts = append(doc.parts, markdownPart{literal: string(content[cursor:])})
	}

	return doc, entries
}

func collectFrontmatterCandidates(content []byte) ([]markdownSpanCandidate, int) {
	// BOLT OPTIMIZATION: Avoid strings.SplitAfter(string(content), "\n") to reduce allocations for large files.
	s := string(content)
	idx := strings.IndexByte(s, '\n')
	if idx < 0 {
		return nil, 0
	}
	firstLine := s[:idx+1]
	if strings.TrimSpace(firstLine) != "---" {
		return nil, 0
	}

	candidates := []markdownSpanCandidate{}
	offset := len(firstLine)
	s = s[offset:]

	for len(s) > 0 {
		idx = strings.IndexByte(s, '\n')
		var line string
		if idx < 0 {
			line = s
		} else {
			line = s[:idx+1]
		}

		trimmed := strings.TrimSpace(line)
		if trimmed == "---" {
			return candidates, offset + len(line)
		}

		body := strings.TrimSuffix(line, "\n")
		body = strings.TrimSuffix(body, "\r")
		colon := strings.IndexByte(body, ':')
		if colon <= 0 {
			offset += len(line)
			s = s[len(line):]
			continue
		}

		key := strings.TrimSpace(body[:colon])
		if key == "" {
			offset += len(line)
			s = s[len(line):]
			continue
		}

		valuePart := body[colon+1:]
		lead := len(valuePart) - len(strings.TrimLeftFunc(valuePart, unicode.IsSpace))
		if lead >= len(valuePart) {
			offset += len(line)
			s = s[len(line):]
			continue
		}

		valueRest := valuePart[lead:]
		if len(valueRest) < 2 {
			offset += len(line)
			s = s[len(line):]
			continue
		}

		quote := valueRest[0]
		if quote != '"' && quote != '\'' {
			// Plain (unquoted) scalar value
			plainValue := strings.TrimSpace(valueRest)
			if plainValue == "" || strings.HasPrefix(plainValue, "-") ||
				strings.HasPrefix(plainValue, "[") || strings.HasPrefix(plainValue, "{") ||
				strings.HasPrefix(plainValue, "|") || strings.HasPrefix(plainValue, ">") {
				offset += len(line)
				s = s[len(line):]
				continue
			}
			if isTranslatableChunk(plainValue) {
				valueStart := offset + colon + 1 + lead
				valueEnd := valueStart + len(plainValue)
				candidates = append(candidates, markdownSpanCandidate{
					start:     valueStart,
					stop:      valueEnd,
					path:      "frontmatter/" + key,
					yamlPlain: true,
				})
			}
			offset += len(line)
			s = s[len(line):]
			continue
		}

		end := findQuotedStringEnd(valueRest, quote)
		if end <= 1 {
			offset += len(line)
			s = s[len(line):]
			continue
		}

		start := offset + colon + 1 + lead + 1
		stop := offset + colon + 1 + lead + end
		candidates = append(candidates, markdownSpanCandidate{
			start: start,
			stop:  stop,
			path:  "frontmatter/" + key,
		})
		offset += len(line)
		s = s[len(line):]
	}

	return candidates, offset
}

func collectMarkdownBodyCandidates(content []byte, baseOffset int) []markdownSpanCandidate {
	root := standardMarkdownParser.Parse(content)
	candidates := []markdownSpanCandidate{}
	seen := map[string]struct{}{}
	paths := newMarkdownPaths()

	_ = ast.Walk(root, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}

		switch typed := n.(type) {
		case *extast.Table:
			appendTableCandidates(&candidates, seen, paths, typed, content, baseOffset)
			return ast.WalkSkipChildren, nil
		case *ast.Heading, *ast.Paragraph:
			appendBlockLineCandidates(&candidates, seen, paths, n, baseOffset)
		case *ast.CodeBlock, *ast.HTMLBlock:
			return ast.WalkSkipChildren, nil
		case *extast.Strikethrough:
			// Wraps inline content; walk into children.
		case *extast.DefinitionTerm, *extast.DefinitionDescription:
			appendBlockLineCandidates(&candidates, seen, paths, n, baseOffset)
		case *extast.FootnoteDefinition:
			return ast.WalkSkipChildren, nil
		}

		return ast.WalkContinue, nil
	})

	return candidates
}

func markdownBlockSource(node ast.Node) []textm.Segment {
	block, ok := node.(ast.BlockNode)
	if !ok {
		return nil
	}
	return block.Source()
}

func appendBlockLineCandidates(out *[]markdownSpanCandidate, seen map[string]struct{}, paths markdownPaths, node ast.Node, baseOffset int) {
	segments := markdownBlockSource(node)
	if len(segments) == 0 {
		return
	}

	for i, segment := range segments {
		start := baseOffset + segment.Start
		stop := baseOffset + trimMarkdownSegmentStop(segment)
		appendMarkdownCandidate(out, seen, start, stop, paths.path(node, i))
	}
}

func appendTableCandidates(out *[]markdownSpanCandidate, seen map[string]struct{}, paths markdownPaths, table *extast.Table, content []byte, baseOffset int) {
	rowIndex := 0
	for child := table.FirstChild(); child != nil; child = child.NextSibling() {
		switch typed := child.(type) {
		case *extast.TableHeader:
			if start, stop, ok := markdownTableRowSpan(typed, content, baseOffset); ok {
				appendMarkdownCandidate(out, seen, start, stop, paths.path(typed, 0))
			}
		case *extast.TableBody:
			for row := typed.FirstChild(); row != nil; row = row.NextSibling() {
				tableRow, ok := row.(*extast.TableRow)
				if !ok {
					continue
				}
				if start, stop, ok := markdownTableRowSpan(tableRow, content, baseOffset); ok {
					appendMarkdownCandidate(out, seen, start, stop, paths.path(table, 0)+"/row["+strconv.Itoa(rowIndex)+"]") // BOLT OPTIMIZATION: Use string concatenation and strconv.Itoa instead of fmt.Sprintf
				}
				rowIndex++
			}
		}
	}
}

func markdownTableRowSpan(row ast.Node, content []byte, baseOffset int) (int, int, bool) {
	minStart := -1
	maxStop := -1
	for cell := row.FirstChild(); cell != nil; cell = cell.NextSibling() {
		segments := markdownBlockSource(cell)
		if len(segments) == 0 {
			continue
		}
		for _, segment := range segments {
			if minStart < 0 || segment.Start < minStart {
				minStart = segment.Start
			}
			if segment.Stop > maxStop {
				maxStop = segment.Stop
			}
		}
	}
	if minStart < 0 || maxStop <= minStart {
		return 0, 0, false
	}

	start := findMarkdownLineStart(content, minStart)
	stop := findMarkdownLineStop(content, maxStop)
	return baseOffset + start, baseOffset + stop, true
}

func appendMarkdownCandidate(out *[]markdownSpanCandidate, seen map[string]struct{}, start, stop int, path string) {
	if stop <= start {
		return
	}
	key := strconv.Itoa(start) + ":" + strconv.Itoa(stop) // BOLT OPTIMIZATION: Use string concatenation and strconv.Itoa instead of fmt.Sprintf
	if _, ok := seen[key]; ok {
		return
	}
	seen[key] = struct{}{}
	*out = append(*out, markdownSpanCandidate{start: start, stop: stop, path: path})
}

func trimMarkdownSegmentStop(segment textm.Segment) int {
	stop := segment.Stop
	if stop > segment.Start && segment.Padding > 0 {
		stop -= segment.Padding
	}
	return stop
}

func findMarkdownLineStart(content []byte, idx int) int {
	for idx > 0 && content[idx-1] != '\n' {
		idx--
	}
	return idx
}

func findMarkdownLineStop(content []byte, idx int) int {
	for idx < len(content) && content[idx] != '\n' {
		idx++
	}
	if idx > 0 && content[idx-1] == '\r' {
		return idx - 1
	}
	return idx
}

// markdownPaths builds the paths that key Markdown blocks. It numbers all children of a parent
// at once, so a document with many blocks does not count each block's earlier siblings again.
type markdownPaths struct {
	ordinals map[ast.Node]int
}

func newMarkdownPaths() markdownPaths {
	return markdownPaths{ordinals: map[ast.Node]int{}}
}

func (p markdownPaths) path(node ast.Node, lineIndex int) string {
	// BOLT OPTIMIZATION: Append to slice and reverse to avoid O(N^2) prepending allocations.
	var parts []string
	for current := node; current != nil; current = current.Parent() {
		if current.Kind() == ast.KindDocument {
			break
		}
		// BOLT OPTIMIZATION: Use string concatenation and strconv.Itoa instead of fmt.Sprintf.
		parts = append(parts, current.Kind().String()+"["+strconv.Itoa(p.ordinal(current))+"]")
	}
	slices.Reverse(parts)
	if lineIndex >= 0 {
		parts = append(parts, "line["+strconv.Itoa(lineIndex)+"]")
	}
	return strings.Join(parts, "/")
}

// ordinal is how many earlier siblings have the node's kind.
func (p markdownPaths) ordinal(node ast.Node) int {
	if ordinal, ok := p.ordinals[node]; ok {
		return ordinal
	}
	parent := node.Parent()
	if parent == nil {
		return 0
	}
	byKind := map[ast.NodeKind]int{}
	for sibling := parent.FirstChild(); sibling != nil; sibling = sibling.NextSibling() {
		p.ordinals[sibling] = byKind[sibling.Kind()]
		byKind[sibling.Kind()]++
	}
	return p.ordinals[node]
}

func protectStandardMarkdownInlineSyntax(segment string) (string, map[string]string, string) {
	var rendered strings.Builder
	var plain strings.Builder
	placeholders := map[string]string{}
	placeholderCount := 0

	appendPlaceholder := func(literal string) {
		placeholder := markdownPlaceholderToken(placeholderCount, literal)
		placeholderCount++
		placeholders[placeholder] = literal
		rendered.WriteString(placeholder)
	}

	for idx := 0; idx < len(segment); {
		if idx == 0 {
			if start, end, ok := findMarkdownReferenceDefinitionDestination(segment); ok {
				rendered.WriteString(segment[idx:start])
				plain.WriteString(segment[idx:start])
				appendPlaceholder(segment[start:end])
				idx = end
				continue
			}
		}

		switch {
		case segment[idx] == '!' && idx+1 < len(segment) && startsMarkdownLinkLabel(segment, idx+1):
			// The image marker and opening bracket form one structural opener.
			appendPlaceholder(segment[idx : idx+2])
			idx += 2
		case segment[idx] == '[' && startsMarkdownLinkLabel(segment, idx):
			// Link delimiters are structural syntax, not translatable content.
			appendPlaceholder(segment[idx : idx+1])
			idx++
		case segment[idx] == '`':
			run := 0
			for idx+run < len(segment) && segment[idx+run] == '`' {
				run++
			}
			end := idx + run
			closing := strings.Repeat("`", run)
			found := false
			for end <= len(segment)-run {
				if segment[end:end+run] == closing {
					end += run
					found = true
					break
				}
				end++
			}
			if !found {
				rendered.WriteString(segment[idx : idx+run])
				plain.WriteString(segment[idx : idx+run])
				idx += run
				continue
			}
			appendPlaceholder(segment[idx:end])
			idx = end
		case strings.HasPrefix(segment[idx:], "]("):
			end := findMarkdownLinkDestinationEnd(segment, idx+2)
			appendPlaceholder(segment[idx:end])
			idx = end
		case strings.HasPrefix(segment[idx:], "]["):
			// Reference-style link: [text][id] — protect the [id] part
			closeIdx := strings.IndexByte(segment[idx+2:], ']')
			if closeIdx < 0 {
				rendered.WriteByte(segment[idx])
				plain.WriteByte(segment[idx])
				idx++
				continue
			}
			end := idx + 2 + closeIdx + 1
			appendPlaceholder(segment[idx:end])
			idx = end
		case intercomHeadingIDEnd(segment, idx) > idx:
			end := intercomHeadingIDEnd(segment, idx)
			appendPlaceholder(segment[idx:end])
			idx = end
		case strings.HasPrefix(segment[idx:], "<http://") || strings.HasPrefix(segment[idx:], "<https://") || strings.HasPrefix(segment[idx:], "<mailto:"):
			end := strings.IndexByte(segment[idx:], '>')
			if end < 0 {
				rendered.WriteByte(segment[idx])
				plain.WriteByte(segment[idx])
				idx++
				continue
			}
			end += idx + 1
			appendPlaceholder(segment[idx:end])
			idx = end
		case looksLikeInlineHTMLTag(segment, idx):
			end := findJSXTagEnd(segment, idx)
			if end <= idx {
				rendered.WriteByte(segment[idx])
				plain.WriteByte(segment[idx])
				idx++
				continue
			}
			appendPlaceholder(segment[idx:end])
			idx = end
		case segment[idx] == '<' && idx+1 < len(segment) && segment[idx+1] == '/':
			end := strings.IndexByte(segment[idx:], '>')
			if end < 0 {
				rendered.WriteByte(segment[idx])
				plain.WriteByte(segment[idx])
				idx++
				continue
			}
			end += idx + 1
			appendPlaceholder(segment[idx:end])
			idx = end
		default:
			rendered.WriteByte(segment[idx])
			plain.WriteByte(segment[idx])
			idx++
		}
	}

	if len(placeholders) == 0 {
		return segment, nil, segment
	}
	return rendered.String(), placeholders, plain.String()
}

func looksLikeInlineHTMLTag(segment string, idx int) bool {
	if idx+1 >= len(segment) || segment[idx] != '<' {
		return false
	}
	next := segment[idx+1]
	if next == '/' {
		return idx+2 < len(segment) && isHTMLTagNameChar(segment[idx+2])
	}
	return isHTMLTagNameChar(next)
}

func isHTMLTagNameChar(ch byte) bool {
	return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')
}

func markdownPlaceholderToken(idx int, literal string) string {
	// BOLT OPTIMIZATION: Reduce allocations by using a stack buffer for hashing
	// and manual hex encoding to avoid hex.EncodeToString and strings.ToUpper.
	sum := markdownPlaceholderHash(idx, literal)

	var sb strings.Builder
	sb.Grow(32)
	sb.WriteString("\x1eHLMDPH_")
	for i := 0; i < 6; i++ {
		b := sum[i]
		sb.WriteByte(hexDigits[b>>4])
		sb.WriteByte(hexDigits[b&0x0f])
	}
	sb.WriteByte('_')
	sb.WriteString(strconv.Itoa(idx))
	sb.WriteByte('\x1f')
	return sb.String()
}

func isIntercomCalloutFence(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	return trimmed == ":::" || strings.HasPrefix(trimmed, ":::callout")
}

func intercomHeadingIDEnd(segment string, idx int) int {
	if idx+3 >= len(segment) || !strings.HasPrefix(segment[idx:], "{#") {
		return -1
	}
	if !isIntercomHeadingIDStart(segment[idx+2]) {
		return -1
	}
	end := idx + 3
	for end < len(segment) && isIntercomHeadingIDChar(segment[end]) {
		end++
	}
	if end < len(segment) && segment[end] == '}' {
		return end + 1
	}
	return -1
}

func isIntercomHeadingIDStart(ch byte) bool {
	return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')
}

func isIntercomHeadingIDChar(ch byte) bool {
	return isIntercomHeadingIDStart(ch) || (ch >= '0' && ch <= '9') || ch == '_' || ch == '-' || ch == ':'
}

func markdownPlaceholderHash(idx int, literal string) [32]byte {
	// BOLT OPTIMIZATION: Reduce allocations by using a stack buffer for hashing.
	var buf [128]byte
	hInput := strconv.AppendInt(buf[:0], int64(idx), 10)
	hInput = append(hInput, ':')
	hInput = append(hInput, literal...)
	return sha256.Sum256(hInput)
}
