package translationfileparser

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	qtLinguistNumerusKeyInfix = "::numerus."
	qtLinguistUnknownContext  = "unknown"
)

var (
	qtLinguistTSRootPattern  = regexp.MustCompile(`(?is)^\s*(?:<\?xml\b[^>]*\?>\s*)?(?:<!--.*?-->\s*)*(?:<!DOCTYPE\s+TS\b[^>]*>\s*)?(?:<!--.*?-->\s*)*<TS\b`)
	qtLinguistByteTagPattern = regexp.MustCompile(`(?i)<byte\b[^>]*(?:/>|>\s*</byte\s*>)`)
)

var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

// QtLinguistParser parses Qt Linguist TS catalogs.
type QtLinguistParser struct{}

// TSFileParser routes .ts files to Qt Linguist or JavaScript/TypeScript locale modules.
type TSFileParser struct{}

func (p TSFileParser) Parse(content []byte) (map[string]string, error) {
	values, _, err := p.ParseWithContext(content)
	return values, err
}

func (p TSFileParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	if LooksLikeQtLinguistTS(content) {
		return QtLinguistParser{}.ParseWithContext(content)
	}
	return JSTSLocaleModuleParser{}.ParseWithContext(content)
}

func (p QtLinguistParser) Parse(content []byte) (map[string]string, error) {
	values, _, err := p.ParseWithContext(content)
	return values, err
}

func (p QtLinguistParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	if !LooksLikeQtLinguistTS(content) {
		return nil, nil, fmt.Errorf("qt linguist: missing <TS> root")
	}
	content = bytes.TrimPrefix(content, utf8BOM)

	capacity := len(content) / 256
	if capacity < 4 {
		capacity = 4
	}
	out := make(map[string]string, capacity)
	contextByKey := make(map[string]string, capacity)

	decoder := xml.NewDecoder(bytes.NewReader(content))
	var (
		contextName   string
		msg           qtLinguistMessage
		inContext     bool
		inMessage     bool
		captureName   string
		captureStart  int
		captureDepth  int
		locationAttrs []xml.Attr
	)

	for {
		tok, err := decoder.Token()
		if err != nil {
			if isEOFError(err) {
				break
			}
			return nil, nil, fmt.Errorf("qt linguist xml decode: %w", err)
		}
		offset := int(decoder.InputOffset())

		switch token := tok.(type) {
		case xml.StartElement:
			if captureName != "" {
				captureDepth++
				continue
			}
			switch token.Name.Local {
			case "context":
				inContext = true
				contextName = ""
			case "message":
				msg = newQtLinguistMessage(token.Attr)
				inMessage = true
			case "name":
				if inContext && !inMessage {
					captureName = "context-name"
					captureStart = offset
					captureDepth = 0
				}
			case "source", "comment", "extracomment", "translation", "numerusform":
				if inMessage {
					if token.Name.Local == "translation" {
						msg.translationType = qtLinguistAttr(token.Attr, "type")
						if msg.numerus {
							continue
						}
					}
					captureName = token.Name.Local
					captureStart = offset
					captureDepth = 0
				}
			case "location":
				if inMessage {
					locationAttrs = token.Attr
				}
			}
		case xml.EndElement:
			if captureName != "" {
				if captureDepth > 0 {
					captureDepth--
					continue
				}
				if token.Name.Local == captureName || (captureName == "context-name" && token.Name.Local == "name") {
					inner := qtLinguistInnerXML(content, captureStart, offset)
					switch captureName {
					case "context-name":
						contextName = strings.TrimSpace(qtLinguistPlainText(inner))
					case "source":
						msg.source = qtLinguistDecodedValue(inner)
					case "comment":
						msg.comment = strings.TrimSpace(qtLinguistPlainText(inner))
					case "extracomment":
						msg.extracomment = strings.TrimSpace(qtLinguistPlainText(inner))
					case "translation":
						if !msg.numerus {
							msg.translation = qtLinguistTranslationValue(inner)
						}
					case "numerusform":
						msg.numerusForms = append(msg.numerusForms, qtLinguistTranslationValue(inner))
					}
					captureName = ""
				}
				continue
			}
			switch token.Name.Local {
			case "location":
				if inMessage {
					msg.locations = append(msg.locations, qtLinguistLocation(locationAttrs))
					locationAttrs = nil
				}
			case "message":
				if inMessage {
					finalizeQtLinguistMessage(out, contextByKey, contextName, msg)
					inMessage = false
				}
			case "context":
				inContext = false
				contextName = ""
			}
		}
	}

	return out, contextByKey, nil
}

// LooksLikeQtLinguistTS reports whether content is a Qt Linguist TS catalog.
func LooksLikeQtLinguistTS(content []byte) bool {
	content = bytes.TrimPrefix(bytes.TrimSpace(content), utf8BOM)
	if len(content) == 0 {
		return false
	}
	return qtLinguistTSRootPattern.Match(content)
}

// MarshalQtLinguist rewrites message translations and TS locale attributes.
// Every key in values is treated as staged.
func MarshalQtLinguist(template []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	return MarshalQtLinguistStaged(template, values, nil, sourceLocale, targetLocale)
}

// MarshalQtLinguistStaged rewrites message translations and TS locale attributes.
// Messages absent from staged whose value is only the source fallback keep their
// existing <translation>, including type="unfinished". A nil staged map treats
// every key in values as staged.
func MarshalQtLinguistStaged(template []byte, values, staged map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	if !LooksLikeQtLinguistTS(template) {
		return nil, fmt.Errorf("qt linguist: missing <TS> root")
	}

	// Only the <TS> locale attributes and the translations that change are
	// rewritten; every other byte of the file is copied as it is, so a write
	// keeps lupdate's layout and is cheap.
	var bom []byte
	if bytes.HasPrefix(template, utf8BOM) {
		bom = utf8BOM
		template = template[len(utf8BOM):]
	}
	decoder := xml.NewDecoder(bytes.NewReader(template))
	var edits []qtLinguistEdit
	contextName := ""
	numerusIndex := newQtLinguistNumerusIndex(values, staged)

	for {
		before := int(decoder.InputOffset())
		tok, err := decoder.Token()
		if err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			return nil, fmt.Errorf("qt linguist xml decode: %w", err)
		}
		offset := int(decoder.InputOffset())

		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "TS":
				tag := string(template[before:offset])
				if locale := qtLinguistLocale(targetLocale); locale != "" {
					tag = setXLIFFTagAttr(tag, "language", locale)
				}
				if locale := qtLinguistLocale(sourceLocale); locale != "" {
					tag = setXLIFFTagAttr(tag, "sourcelanguage", locale)
				}
				edits = append(edits, qtLinguistEdit{start: before, end: offset, text: tag})
			case "message":
				msg, err := readQtLinguistMessage(decoder, template, t, before)
				if err != nil {
					return nil, err
				}
				if edit, ok := qtLinguistMessageEdit(template, msg, contextName, values, staged, numerusIndex); ok {
					edits = append(edits, edit)
				}
			case "context":
				contextName = ""
			case "name":
				inner, err := readQtLinguistSimpleElement(decoder, template, "name")
				if err != nil {
					return nil, err
				}
				contextName = strings.TrimSpace(qtLinguistPlainText(inner))
			}
		case xml.EndElement:
			if t.Name.Local == "context" {
				contextName = ""
			}
		}
	}

	var out bytes.Buffer
	out.Grow(len(bom) + len(template) + len(edits)*16)
	out.Write(bom)
	cursor := 0
	for _, edit := range edits {
		out.Write(template[cursor:edit.start])
		out.WriteString(edit.text)
		cursor = edit.end
	}
	out.Write(template[cursor:])
	return out.Bytes(), nil
}

// qtLinguistEdit replaces template[start:end] with text. An insertion has start == end.
type qtLinguistEdit struct {
	start, end int
	text       string
}

type qtLinguistMessage struct {
	id              string
	comment         string
	extracomment    string
	source          string
	translation     string
	translationType string
	numerus         bool
	numerusForms    []string
	// blankPrimaryVariant is set when a kept <lengthvariant> subtree has a blank first variant.
	blankPrimaryVariant bool
	locations           []string

	// Where the message's own <translation> element sits in the template, or
	// -1 when it has none, and its attributes.
	translationStart       int
	translationStartTagEnd int
	translationEnd         int
	translationAttrs       []xml.Attr
	// endTagStart is where </message> starts, for a translation to insert.
	endTagStart int
	// childIndent is the indentation of the message's <source>, for an inserted
	// translation to line up with it.
	childIndent string
}

func newQtLinguistMessage(attrs []xml.Attr) qtLinguistMessage {
	return qtLinguistMessage{
		id:      qtLinguistAttr(attrs, "id"),
		numerus: strings.EqualFold(qtLinguistAttr(attrs, "numerus"), "yes"),
	}
}

func finalizeQtLinguistMessage(out map[string]string, contextByKey map[string]string, contextName string, msg qtLinguistMessage) {
	if qtLinguistTranslationSkipped(msg.translationType) {
		return
	}
	if !qtLinguistMessageKeyed(msg) {
		return
	}

	key := qtLinguistMessageKey(contextName, msg.source, msg.comment, msg.id)
	entryContext := qtLinguistEntryContext(msg.extracomment, msg.comment, msg.locations)

	if msg.numerus {
		if len(msg.numerusForms) == 0 {
			value := strings.TrimSpace(msg.translation)
			if value == "" {
				value = msg.source
			}
			if value == "" {
				return
			}
			out[key+qtLinguistNumerusKeyInfix+"0"] = value
			if entryContext != "" {
				contextByKey[key+qtLinguistNumerusKeyInfix+"0"] = entryContext
			}
			return
		}
		if strings.TrimSpace(msg.source) == "" && qtLinguistAllBlank(msg.numerusForms) {
			return
		}
		for i, form := range msg.numerusForms {
			value := form
			if strings.TrimSpace(value) == "" {
				value = msg.source
			}
			formKey := key + qtLinguistNumerusKeyInfix + strconv.Itoa(i)
			out[formKey] = value
			if entryContext != "" {
				contextByKey[formKey] = entryContext
			}
		}
		return
	}

	value := msg.translation
	if strings.TrimSpace(value) == "" {
		value = msg.source
	}
	if value == "" {
		return
	}
	out[key] = value
	if entryContext != "" {
		contextByKey[key] = entryContext
	}
}

// qtLinguistMessageKeyed reports whether a message has a source or an explicit id to key it by.
func qtLinguistMessageKeyed(msg qtLinguistMessage) bool {
	return strings.TrimSpace(msg.source) != "" || strings.TrimSpace(msg.id) != ""
}

func qtLinguistAllBlank(values []string) bool {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return false
		}
	}
	return true
}

func qtLinguistMessageKey(contextName, source, comment, id string) string {
	if trimmedID := strings.TrimSpace(id); trimmedID != "" {
		return trimmedID
	}
	contextName = strings.TrimSpace(contextName)
	if contextName == "" {
		contextName = qtLinguistUnknownContext
	}
	key := contextName + "|" + source
	if trimmedComment := strings.TrimSpace(comment); trimmedComment != "" {
		key += "|" + trimmedComment
	}
	return key
}

func qtLinguistEntryContext(extracomment, comment string, locations []string) string {
	parts := make([]string, 0, 3)
	if extracomment = strings.TrimSpace(extracomment); extracomment != "" {
		parts = append(parts, extracomment)
	}
	if comment = strings.TrimSpace(comment); comment != "" {
		parts = append(parts, comment)
	}
	filtered := make([]string, 0, len(locations))
	for _, location := range locations {
		if location = strings.TrimSpace(location); location != "" {
			filtered = append(filtered, location)
		}
	}
	if len(filtered) > 0 {
		parts = append(parts, strings.Join(filtered, ", "))
	}
	return strings.Join(parts, "\n")
}

func qtLinguistLocation(attrs []xml.Attr) string {
	filename := qtLinguistAttr(attrs, "filename")
	line := qtLinguistAttr(attrs, "line")
	switch {
	case filename != "" && line != "":
		return filename + ":" + line
	case filename != "":
		return filename
	default:
		return ""
	}
}

func qtLinguistTranslationSkipped(translationType string) bool {
	switch strings.ToLower(strings.TrimSpace(translationType)) {
	case "obsolete", "vanished":
		return true
	default:
		return false
	}
}

func qtLinguistAttr(attrs []xml.Attr, name string) string {
	for _, attr := range attrs {
		if attr.Name.Local == name {
			return strings.TrimSpace(attr.Value)
		}
	}
	return ""
}

func qtLinguistInnerXML(content []byte, captureStart, offset int) string {
	if captureStart < 0 || offset > len(content) || captureStart > offset {
		return ""
	}
	inner := content[captureStart:offset]
	closeStart := bytes.LastIndex(inner, []byte("</"))
	if closeStart < 0 {
		return ""
	}
	return string(inner[:closeStart])
}

func qtLinguistPlainText(inner string) string {
	if strings.ContainsAny(inner, "<>") {
		return strings.TrimSpace(inner)
	}
	return html.UnescapeString(inner)
}

func qtLinguistCanonicalByteTag(raw string) string {
	start, ok := qtLinguistParseByteElement(raw)
	if !ok {
		return raw
	}
	var b strings.Builder
	b.WriteString("<byte")
	for _, attr := range start.Attr {
		b.WriteByte(' ')
		if attr.Name.Space != "" {
			b.WriteString(attr.Name.Space)
			b.WriteByte(':')
		}
		b.WriteString(attr.Name.Local)
		b.WriteString(`="`)
		b.WriteString(html.EscapeString(attr.Value))
		b.WriteByte('"')
	}
	b.WriteString("/>")
	return b.String()
}

func qtLinguistDecodedValue(inner string) string {
	if !strings.Contains(inner, "<") {
		return html.UnescapeString(inner)
	}
	locs := qtLinguistByteTagPattern.FindAllStringIndex(inner, -1)
	if len(locs) == 0 {
		return html.UnescapeString(inner)
	}
	var b strings.Builder
	last := 0
	for _, loc := range locs {
		if loc[0] > last {
			b.WriteString(html.UnescapeString(inner[last:loc[0]]))
		}
		b.WriteString(qtLinguistCanonicalByteTag(inner[loc[0]:loc[1]]))
		last = loc[1]
	}
	if last < len(inner) {
		b.WriteString(html.UnescapeString(inner[last:]))
	}
	return b.String()
}

// qtLinguistTranslationValue returns the primary (longest) length variant when
// the translation holds <lengthvariant> children. Blank leading variants are
// skipped so a later filled variant is not treated as untranslated.
func qtLinguistTranslationValue(inner string) string {
	value, _ := qtLinguistTranslationValueWithBlankPrimary(inner)
	return value
}

// qtLinguistTranslationValueWithBlankPrimary also reports whether the first
// <lengthvariant> is blank, so writeback can keep type="unfinished".
func qtLinguistTranslationValueWithBlankPrimary(inner string) (string, bool) {
	if !strings.Contains(inner, "<lengthvariant") {
		return qtLinguistDecodedValue(inner), false
	}
	variant, ok, blankPrimary := qtLinguistPrimaryLengthVariant(inner)
	if ok {
		return variant, blankPrimary
	}
	return qtLinguistDecodedValue(inner), blankPrimary
}

func qtLinguistPrimaryLengthVariant(inner string) (string, bool, bool) {
	wrapped := []byte("<x>" + inner + "</x>")
	decoder := xml.NewDecoder(bytes.NewReader(wrapped))
	depth := 0
	captureStart := -1
	foundAny := false
	blankPrimary := false
	for {
		tok, err := decoder.Token()
		if err != nil {
			return "", foundAny, blankPrimary
		}
		switch t := tok.(type) {
		case xml.StartElement:
			depth++
			if depth == 2 && t.Name.Local == "lengthvariant" && captureStart < 0 {
				captureStart = int(decoder.InputOffset())
			}
		case xml.EndElement:
			if depth == 2 && captureStart >= 0 {
				variant := qtLinguistDecodedValue(qtLinguistInnerXML(wrapped, captureStart, int(decoder.InputOffset())))
				blank := strings.TrimSpace(variant) == ""
				if !foundAny {
					blankPrimary = blank
				}
				foundAny = true
				if !blank {
					return variant, true, blankPrimary
				}
				captureStart = -1
			}
			depth--
			if depth == 0 {
				return "", foundAny, blankPrimary
			}
		}
	}
}

func qtLinguistLocale(locale string) string {
	return strings.ReplaceAll(strings.TrimSpace(locale), "-", "_")
}

func readQtLinguistSimpleElement(decoder *xml.Decoder, template []byte, name string) (string, error) {
	captureStart := int(decoder.InputOffset())
	depth := 1
	for depth > 0 {
		tok, err := decoder.Token()
		if err != nil {
			return "", fmt.Errorf("qt linguist xml decode %s: %w", name, err)
		}
		switch tok.(type) {
		case xml.StartElement:
			depth++
		case xml.EndElement:
			depth--
		}
	}
	return qtLinguistInnerXML(template, captureStart, int(decoder.InputOffset())), nil
}

func readQtLinguistMessage(decoder *xml.Decoder, template []byte, start xml.StartElement, startOffset int) (qtLinguistMessage, error) {
	msg := newQtLinguistMessage(start.Attr)
	msg.translationStart, msg.translationStartTagEnd, msg.translationEnd = -1, -1, -1
	depth := 1
	var (
		captureName  string
		captureStart int
		captureDepth int
	)

	for depth > 0 {
		before := int(decoder.InputOffset())
		tok, err := decoder.Token()
		if err != nil {
			return msg, fmt.Errorf("qt linguist xml decode message: %w", err)
		}
		offset := int(decoder.InputOffset())
		switch t := tok.(type) {
		case xml.StartElement:
			depth++
			if captureName != "" {
				captureDepth++
				continue
			}
			if depth == 2 && t.Name.Local == "source" && msg.childIndent == "" {
				msg.childIndent = qtLinguistIndentBefore(template, before, startOffset)
			}
			if depth == 2 && t.Name.Local == "translation" && msg.translationStart < 0 {
				msg.translationStart, msg.translationStartTagEnd = before, offset
				msg.translationAttrs = slices.Clone(t.Attr)
			}
			if t.Name.Local == "source" || t.Name.Local == "comment" || t.Name.Local == "translation" || t.Name.Local == "numerusform" {
				if t.Name.Local == "translation" {
					msg.translationType = qtLinguistAttr(t.Attr, "type")
					if msg.numerus {
						continue
					}
				}
				captureName = t.Name.Local
				captureStart = offset
				captureDepth = 0
			}
		case xml.EndElement:
			depth--
			if depth == 1 && t.Name.Local == "translation" && msg.translationStart >= 0 && msg.translationEnd < 0 {
				msg.translationEnd = offset
			}
			if depth == 0 {
				msg.endTagStart = before
			}
			if captureName != "" {
				if captureDepth > 0 {
					captureDepth--
					continue
				}
				if t.Name.Local == captureName {
					inner := qtLinguistInnerXML(template, captureStart, offset)
					switch captureName {
					case "source":
						msg.source = qtLinguistDecodedValue(inner)
					case "comment":
						msg.comment = strings.TrimSpace(qtLinguistPlainText(inner))
					case "translation":
						if !msg.numerus {
							value, blankPrimary := qtLinguistTranslationValueWithBlankPrimary(inner)
							msg.translation = value
							msg.blankPrimaryVariant = msg.blankPrimaryVariant || blankPrimary
						}
					case "numerusform":
						value, blankPrimary := qtLinguistTranslationValueWithBlankPrimary(inner)
						msg.numerusForms = append(msg.numerusForms, value)
						msg.blankPrimaryVariant = msg.blankPrimaryVariant || blankPrimary
					}
					captureName = ""
				}
			}
		}
	}
	return msg, nil
}

// qtLinguistIndentBefore is the run of spaces and tabs before offset on its
// line, or "" when other text shares the line.
func qtLinguistIndentBefore(template []byte, offset, floor int) string {
	i := offset
	for i > floor && (template[i-1] == ' ' || template[i-1] == '\t') {
		i--
	}
	if i > floor && template[i-1] == '\n' {
		return string(template[i:offset])
	}
	return ""
}

// qtLinguistMessageEdit is the change one message needs, if any: its
// translation rewritten, its type="unfinished" dropped, or a translation added.
func qtLinguistMessageEdit(template []byte, msg qtLinguistMessage, contextName string, values, staged map[string]string, index qtLinguistNumerusIndex) (qtLinguistEdit, bool) {
	if qtLinguistTranslationSkipped(msg.translationType) || !qtLinguistMessageKeyed(msg) {
		return qtLinguistEdit{}, false
	}
	key := qtLinguistMessageKey(contextName, msg.source, msg.comment, msg.id)
	replacements := qtLinguistReplacements(key, msg, values, index)
	if replacements != nil && !qtLinguistMessageStaged(key, staged, index) && qtLinguistOnlySourceFallback(replacements, msg.source) {
		replacements = nil
	}
	if replacements == nil {
		return qtLinguistEdit{}, false
	}

	if msg.translationStart >= 0 && msg.translationEnd >= 0 {
		if qtLinguistReplacementsUnchanged(msg, replacements) {
			// Keep the original subtree so length variants and markup survive;
			// only a finished translation loses type="unfinished".
			if msg.blankPrimaryVariant {
				return qtLinguistEdit{}, false
			}
			attrs := qtLinguistTranslationAttrs(msg.translationAttrs, replacements)
			if len(attrs) == len(msg.translationAttrs) {
				return qtLinguistEdit{}, false
			}
			tag := string(template[msg.translationStart:msg.translationStartTagEnd])
			return qtLinguistEdit{
				start: msg.translationStart,
				end:   msg.translationStartTagEnd,
				text:  renderQtLinguistStartTag("translation", attrs, strings.HasSuffix(tag, "/>")),
			}, true
		}
		return qtLinguistEdit{
			start: msg.translationStart,
			end:   msg.translationEnd,
			text:  renderQtLinguistTranslation(msg.translationAttrs, replacements, msg.numerus),
		}, true
	}

	// No <translation>: add one after the last child, on its own line when the
	// message is laid out one child per line.
	translation := renderQtLinguistTranslation(nil, replacements, msg.numerus)
	at := msg.endTagStart
	for at > 0 && isXLIFFWhitespace(template[at-1]) {
		at--
	}
	if at < msg.endTagStart && msg.childIndent != "" {
		return qtLinguistEdit{start: at, end: at, text: "\n" + msg.childIndent + translation}, true
	}
	return qtLinguistEdit{start: msg.endTagStart, end: msg.endTagStart, text: translation}, true
}

// qtLinguistNumerusIndex answers, without a scan per message, which plural
// forms values holds for a message key and which keys staged touches.
type qtLinguistNumerusIndex struct {
	// maxForm is the highest "<key>::numerus.<n>" index values holds per key.
	maxForm map[string]int
	// stagedBases holds every key some staged key starts with "<key>::numerus.".
	stagedBases map[string]struct{}
}

func newQtLinguistNumerusIndex(values, staged map[string]string) qtLinguistNumerusIndex {
	index := qtLinguistNumerusIndex{maxForm: map[string]int{}, stagedBases: map[string]struct{}{}}
	for key := range values {
		at := strings.LastIndex(key, qtLinguistNumerusKeyInfix)
		if at < 0 {
			continue
		}
		form, err := strconv.Atoi(key[at+len(qtLinguistNumerusKeyInfix):])
		if err != nil || form < 0 {
			continue
		}
		base := key[:at]
		if current, ok := index.maxForm[base]; !ok || form > current {
			index.maxForm[base] = form
		}
	}
	for key := range staged {
		for from := 0; ; {
			at := strings.Index(key[from:], qtLinguistNumerusKeyInfix)
			if at < 0 {
				break
			}
			index.stagedBases[key[:from+at]] = struct{}{}
			from += at + 1
		}
	}
	return index
}

func qtLinguistReplacements(key string, msg qtLinguistMessage, values map[string]string, index qtLinguistNumerusIndex) []string {
	if msg.numerus {
		maxIndex := len(msg.numerusForms) - 1
		if form, ok := index.maxForm[key]; ok && form > maxIndex {
			maxIndex = form
		}
		if maxIndex < 0 {
			if value, ok := values[key]; ok {
				return []string{value}
			}
			return nil
		}
		forms := make([]string, maxIndex+1)
		missing := true
		for i := 0; i <= maxIndex; i++ {
			formKey := key + qtLinguistNumerusKeyInfix + strconv.Itoa(i)
			if value, ok := values[formKey]; ok {
				forms[i] = value
				missing = false
				continue
			}
			if i < len(msg.numerusForms) && strings.TrimSpace(msg.numerusForms[i]) != "" {
				forms[i] = msg.numerusForms[i]
				continue
			}
			if value, ok := values[key]; ok && i == 0 {
				forms[i] = value
				missing = false
			}
		}
		if missing {
			if value, ok := values[key]; ok {
				return []string{value}
			}
			return nil
		}
		return forms
	}
	if value, ok := values[key]; ok {
		return []string{value}
	}
	return nil
}

func qtLinguistMessageStaged(key string, staged map[string]string, index qtLinguistNumerusIndex) bool {
	if staged == nil {
		return true
	}
	if _, ok := staged[key]; ok {
		return true
	}
	_, ok := index.stagedBases[key]
	return ok
}

func qtLinguistOnlySourceFallback(replacements []string, source string) bool {
	for _, value := range replacements {
		if value != source && strings.TrimSpace(value) != "" {
			return false
		}
	}
	return true
}

func qtLinguistReplacementsUnchanged(msg qtLinguistMessage, replacements []string) bool {
	if msg.numerus {
		if len(msg.numerusForms) != len(replacements) {
			return false
		}
		for i, form := range msg.numerusForms {
			if form != replacements[i] {
				return false
			}
		}
		return true
	}
	return len(replacements) == 1 && replacements[0] == msg.translation
}

// qtLinguistTranslationAttrs drops type="unfinished" only when every form has a translation.
func qtLinguistTranslationAttrs(attrs []xml.Attr, replacements []string) []xml.Attr {
	if len(replacements) == 0 || !qtLinguistAllFilled(replacements) {
		return attrs
	}
	return qtLinguistTranslationAttrsWithoutUnfinished(attrs)
}

func qtLinguistAllFilled(values []string) bool {
	for _, value := range values {
		if strings.TrimSpace(value) == "" {
			return false
		}
	}
	return true
}

func renderQtLinguistTranslation(attrs []xml.Attr, replacements []string, numerus bool) string {
	attrs = qtLinguistTranslationAttrs(attrs, replacements)
	if !qtLinguistAllFilled(replacements) && qtLinguistAttr(attrs, "type") == "" {
		attrs = append(slices.Clip(attrs), xml.Attr{Name: xml.Name{Local: "type"}, Value: "unfinished"})
	}
	attrs = qtLinguistAttrsWithout(attrs, "variants")
	var b strings.Builder
	b.WriteString(renderQtLinguistStartTag("translation", attrs, false))
	if numerus || len(replacements) > 1 {
		for _, form := range replacements {
			b.WriteString("<numerusform>")
			if strings.TrimSpace(form) != "" {
				writeQtLinguistFragment(&b, form)
			}
			b.WriteString("</numerusform>")
		}
	} else if len(replacements) == 1 && strings.TrimSpace(replacements[0]) != "" {
		writeQtLinguistFragment(&b, replacements[0])
	}
	b.WriteString("</translation>")
	return b.String()
}

func renderQtLinguistStartTag(name string, attrs []xml.Attr, selfClosing bool) string {
	var b strings.Builder
	b.WriteByte('<')
	b.WriteString(name)
	for _, attr := range attrs {
		b.WriteByte(' ')
		if attr.Name.Space != "" {
			b.WriteString(attr.Name.Space)
			b.WriteByte(':')
		}
		b.WriteString(attr.Name.Local)
		b.WriteString(`="`)
		b.WriteString(escapeXLIFFAttrValue(attr.Value))
		b.WriteByte('"')
	}
	if selfClosing {
		b.WriteString("/>")
	} else {
		b.WriteByte('>')
	}
	return b.String()
}

func qtLinguistAttrsWithout(attrs []xml.Attr, name string) []xml.Attr {
	out := attrs[:0:0]
	for _, attr := range attrs {
		if attr.Name.Local != name {
			out = append(out, attr)
		}
	}
	return out
}

func qtLinguistTranslationAttrsWithoutUnfinished(attrs []xml.Attr) []xml.Attr {
	if len(attrs) == 0 {
		return nil
	}
	out := make([]xml.Attr, 0, len(attrs))
	for _, attr := range attrs {
		if attr.Name.Local == "type" && strings.EqualFold(strings.TrimSpace(attr.Value), "unfinished") {
			continue
		}
		out = append(out, attr)
	}
	return out
}

func qtLinguistParseByteElement(raw string) (xml.StartElement, bool) {
	decoder := xml.NewDecoder(strings.NewReader(raw))
	tok, err := decoder.Token()
	if err != nil {
		return xml.StartElement{}, false
	}
	start, ok := tok.(xml.StartElement)
	if !ok || !strings.EqualFold(start.Name.Local, "byte") {
		return xml.StartElement{}, false
	}
	return start, true
}

// writeQtLinguistFragment writes a translation as XML text. Qt's <byte/>
// elements, which stand for characters XML cannot hold, stay elements.
func writeQtLinguistFragment(b *strings.Builder, value string) {
	if !strings.Contains(value, "<") {
		writeQtLinguistText(b, value)
		return
	}
	last := 0
	for _, loc := range qtLinguistByteTagPattern.FindAllStringIndex(value, -1) {
		writeQtLinguistText(b, value[last:loc[0]])
		raw := value[loc[0]:loc[1]]
		if start, ok := qtLinguistParseByteElement(raw); ok {
			b.WriteString(renderQtLinguistStartTag(start.Name.Local, start.Attr, true))
		} else {
			writeQtLinguistText(b, raw)
		}
		last = loc[1]
	}
	writeQtLinguistText(b, value[last:])
}

// writeQtLinguistText escapes text as lupdate does: markup characters become
// entities, line breaks stay as they are, and characters XML cannot hold become
// U+FFFD.
func writeQtLinguistText(b *strings.Builder, text string) {
	for _, r := range text {
		switch {
		case r == '&':
			b.WriteString("&amp;")
		case r == '<':
			b.WriteString("&lt;")
		case r == '>':
			b.WriteString("&gt;")
		case r == '\r':
			b.WriteString("&#xD;")
		case r == '\n' || r == '\t' || (r >= 0x20 && r <= 0xD7FF) || (r >= 0xE000 && r <= 0xFFFD) || (r >= 0x10000 && r <= 0x10FFFF):
			b.WriteRune(r)
		default:
			b.WriteRune('\uFFFD')
		}
	}
}
