package translationfileparser

import (
	"html"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// HTMLEntryKeysInOrder lists the native HTML segment keys of content in document
// order: each segment, then the translatable attributes of the tags inside it.
func HTMLEntryKeysInOrder(content []byte) []string {
	doc, _, err := parseHTMLDocument(content)
	if err != nil {
		return nil
	}
	var keys []string
	for _, part := range doc.parts {
		if part.key != "" {
			keys = append(keys, part.key)
		}
		for _, slot := range part.attrs {
			keys = append(keys, slot.key)
		}
	}
	return keys
}

// htmlTemplateTokenPattern matches a token that a sending tool fills in: ${name},
// <%link%>, {{user.name}}, {name}, %{name}, %name%, %%name%% or *|NAME|*. It holds a
// name only: {{name | default: "friend"}} and a plural have words to translate.
// Matches HTML_TEMPLATE_TOKEN in the web app's html-copy-source.ts.
var htmlTemplateTokenPattern = regexp.MustCompile(
	`\$\{[A-Za-z_][\w.-]*\}|` +
		`<%[=-]?[ \t]*[A-Za-z_][\w.-]*[ \t]*%>|` +
		`\{\{\{?[ \t]*[A-Za-z_][\w.-]*[ \t]*\}?\}\}|` +
		`%?\{[A-Za-z_][\w.-]*\}|` +
		`%%[A-Za-z_][\w.-]*%%|` +
		`%[A-Za-z_][\w.-]*%|` +
		`\*\|[A-Za-z_][\w.:-]*\|\*`,
)

// HTMLSegmentHasNothingToTranslate reports whether an HTML segment, as the parser
// writes it, has no letters once its inline-tag placeholders and its tokens, such as
// ${name}, are removed: years, prices, symbols and punctuation. Such a segment
// translates to itself.
func HTMLSegmentHasNothingToTranslate(segment string) bool {
	plain := html.UnescapeString(replaceHTMLPlaceholderTokens(segment, func(string) string { return "" }))
	if strings.TrimSpace(plain) == "" {
		return false
	}
	for _, r := range htmlTemplateTokenPattern.ReplaceAllLiteralString(plain, "") {
		if unicode.IsLetter(r) {
			return false
		}
	}
	return true
}

// HTMLValuesForSentenceKeys converts translations stored for an HTML source in
// an older key layout onto the native sentence keys that the parser writes now:
//
//   - CLI 1.13.4–1.15.x split every sentence at its inline tags (html.p,
//     html.p.strong, html.p.2). A sentence is rebuilt from its pieces only when
//     every piece has a value; a sentence missing one is left out rather than
//     half translated, and its pieces count as unused.
//   - CLI 1.13.3 hashed segments (html.<16 hex>). A hash is moved onto its
//     sentence key unless that key already has a value.
//
// Values already in sentence layout come back unchanged. sources maps each key
// of the result to the keys of values it was built from, so a caller can tell
// which stored translations went unused.
func HTMLValuesForSentenceKeys(template []byte, values map[string]string) (converted map[string]string, sources map[string][]string) {
	converted = make(map[string]string, len(values))
	sources = make(map[string][]string, len(values))
	if len(values) == 0 {
		return converted, sources
	}
	sentenceDoc, _, err := parseHTMLDocument(template)
	if err != nil {
		return htmlValuesAsIs(values)
	}
	if htmlLayoutForValues(template, values).sentences {
		converted, sources = htmlValuesAsIs(values)
		occurrences := make(map[string]int)
		for _, part := range sentenceDoc.parts {
			// CLI 1.13.3 never hashed head segments, so they must not shift the count.
			if part.key == "" || strings.HasPrefix(part.key, "html.head.") {
				continue
			}
			legacy := htmlSegmentKey(part.hashSource(), occurrences)
			value, ok := values[legacy]
			if !ok {
				continue
			}
			if _, taken := values[part.key]; taken {
				continue
			}
			converted[part.key] = value
			sources[part.key] = []string{legacy}
		}
		return converted, sources
	}
	return htmlSplitValuesForSentenceKeys(template, sentenceDoc, values)
}

func htmlValuesAsIs(values map[string]string) (map[string]string, map[string][]string) {
	converted := make(map[string]string, len(values))
	sources := make(map[string][]string, len(values))
	for key, value := range values {
		converted[key] = value
		sources[key] = []string{key}
	}
	return converted, sources
}

// htmlPieceMarker wraps a split piece's index so it can be found in the
// sentence it lands in. Private-use runes never occur in parsed source text.
const (
	htmlPieceMarkerOpen  = ""
	htmlPieceMarkerClose = ""
)

var htmlPieceMarker = regexp.MustCompile(htmlPieceMarkerOpen + `(\d+)` + htmlPieceMarkerClose)

// htmlSplitValuesForSentenceKeys rebuilds sentences from split-layout values.
// The split template is rendered twice and each result read back in sentence
// layout: once with every piece tagged by a marker, which shows which pieces make
// up each sentence, and once with the stored values, which gives the sentence
// text. Split rendering keeps every tag where the source has it, so the i-th
// inline tag of a rebuilt sentence is the i-th of its source.
func htmlSplitValuesForSentenceKeys(template []byte, sentenceDoc htmlDocument, values map[string]string) (map[string]string, map[string][]string) {
	splitDoc, _, err := parseHTMLDocumentSplittingInline(template)
	if err != nil {
		return htmlValuesAsIs(values)
	}

	var pieceKeys []string
	splitKeys := make(map[string]bool)
	marked := make(map[string]string)
	addPiece := func(key, source string) {
		if splitKeys[key] {
			return
		}
		splitKeys[key] = true
		marked[key] = htmlPieceMarkerOpen + strconv.Itoa(len(pieceKeys)) + htmlPieceMarkerClose + source
		pieceKeys = append(pieceKeys, key)
	}
	for _, part := range splitDoc.parts {
		if part.key != "" {
			addPiece(part.key, part.source)
		}
		for _, slot := range part.attrs {
			addPiece(slot.key, slot.source)
		}
	}

	markedPage, _ := splitDoc.render(marked)
	_, markedSentences, err := parseHTMLDocument(markedPage)
	if err != nil {
		return htmlValuesAsIs(values)
	}
	translatedPage, translatedDiags := splitDoc.render(values)
	fellBack := make(map[string]bool, len(translatedDiags.SourceFallbackKeys))
	for _, key := range translatedDiags.SourceFallbackKeys {
		fellBack[key] = true
	}
	_, translatedSentences, err := parseHTMLDocument(translatedPage)
	if err != nil {
		return htmlValuesAsIs(values)
	}

	converted := make(map[string]string, len(values))
	sources := make(map[string][]string, len(values))
	// Head segments and attributes the split layout never had keep their keys.
	for key, value := range values {
		if !splitKeys[key] {
			converted[key] = value
			sources[key] = []string{key}
		}
	}
	rebuild := func(key, source string) {
		var pieces []string
		for _, match := range htmlPieceMarker.FindAllStringSubmatch(markedSentences[key], -1) {
			index, convErr := strconv.Atoi(match[1])
			if convErr != nil || index >= len(pieceKeys) {
				return
			}
			pieces = append(pieces, pieceKeys[index])
		}
		if len(pieces) == 0 {
			return
		}
		for _, piece := range pieces {
			// A piece the split render wrote as source would come back as source text.
			if strings.TrimSpace(values[piece]) == "" || fellBack[piece] {
				return
			}
		}
		value, ok := translatedSentences[key]
		if !ok {
			return
		}
		value = htmlPlaceholdersInSourceOrder(source, value)
		if ValidateHTMLInternalPlaceholders(source, value) != nil {
			return
		}
		converted[key] = value
		sources[key] = pieces
	}
	for _, part := range sentenceDoc.parts {
		if part.key != "" {
			rebuild(part.key, part.source)
		}
		for _, slot := range part.attrs {
			rebuild(slot.key, slot.source)
		}
	}
	return converted, sources
}

var htmlPlaceholderIndex = regexp.MustCompile("\x1eHLHTPH_[0-9A-F]{12}_(\\d+)\x1f")

// htmlPlaceholdersInSourceOrder renames the placeholders of value, a sentence read
// back from rendered HTML, to the placeholders of source with the same position.
// A translated attribute changes its tag's bytes and so its token, not its place.
func htmlPlaceholdersInSourceOrder(source, value string) string {
	byIndex := make(map[string]string)
	for _, match := range htmlPlaceholderIndex.FindAllStringSubmatch(source, -1) {
		byIndex[match[1]] = match[0]
	}
	if len(byIndex) == 0 {
		return value
	}
	return htmlPlaceholderIndex.ReplaceAllStringFunc(value, func(token string) string {
		match := htmlPlaceholderIndex.FindStringSubmatch(token)
		if renamed, ok := byIndex[match[1]]; ok {
			return renamed
		}
		return token
	})
}
