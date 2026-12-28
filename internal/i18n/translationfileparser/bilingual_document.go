package translationfileparser

import (
	"bytes"
	"errors"
	"fmt"
	"html"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/language"
)

const (
	sdlXLIFFNamespace   = "http://sdl.com/FileTypes/SdlXliff/1.0"
	memoQXLIFFNamespace = "MQXliff"
)

// ErrBilingualDocumentNotSegmented reports a Trados file whose text was never split into
// segments, such as one from a Studio project's source language folder. Trados keeps a
// translation, its status and its lock on a segment, so there is nowhere to write them.
var ErrBilingualDocumentNotSegmented = errors.New("the file is not split into segments. Use the file from the target language folder of the Trados project")

// BilingualStatus is what a CAT tool says about the translation of one segment.
type BilingualStatus string

const (
	// BilingualUntranslated is a segment without a translation.
	BilingualUntranslated BilingualStatus = "untranslated"
	// BilingualDraft is a translation nobody confirmed yet, or one that a reviewer rejected.
	BilingualDraft BilingualStatus = "draft"
	// BilingualConfirmed is a translation that a translator or reviewer confirmed.
	BilingualConfirmed BilingualStatus = "confirmed"
)

// BilingualSegment is one segment of a Trados or memoQ file. Texts carry the segment's inline
// tags as XML, without comment and tracked change marks.
type BilingualSegment struct {
	Key    string
	Source string
	Target string
	Status BilingualStatus
	Locked bool
}

// BilingualDocument is what a Trados or memoQ file holds.
type BilingualDocument struct {
	SourceLocale string
	TargetLocale string
	Segments     []BilingualSegment
}

// IsBilingualDocumentPath reports whether path names a file of a desktop CAT tool: Trados Studio
// (.sdlxliff) or memoQ (.mqxliff, and the zipped .mqxlz). These are XLIFF 1.2 files that also
// say which segments are confirmed and which are locked.
func IsBilingualDocumentPath(path string) bool {
	switch strings.ToLower(filepath.Ext(strings.TrimSpace(path))) {
	case ".sdlxliff", ".mqxliff", ".mqxlz":
		return true
	}
	return false
}

// BilingualDocumentParser reads the source text of Trados and memoQ files. Unlike XLIFFParser it
// never returns the target, because these files usually hold translations of their own when they
// are first uploaded.
type BilingualDocumentParser struct{}

func (p BilingualDocumentParser) Parse(content []byte) (map[string]string, error) {
	values, _, err := p.ParseWithContext(content)
	return values, err
}

func (p BilingualDocumentParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	entries, err := p.ParseIngestEntries(content)
	if err != nil {
		return nil, nil, err
	}
	values := make(map[string]string, len(entries))
	contextByKey := make(map[string]string)
	for key, entry := range entries {
		values[key] = entry.Text
		if entry.Context != "" {
			contextByKey[key] = entry.Context
		}
	}
	return values, contextByKey, nil
}

// ParseIngestEntries returns the source text of each segment, with its notes, its character
// limit and its place in the file.
func (p BilingualDocumentParser) ParseIngestEntries(content []byte) (map[string]IngestEntry, error) {
	document, _, err := readBilingualArchive(content)
	if err != nil {
		return nil, err
	}
	_, segments, err := readBilingualSegments(document)
	if err != nil {
		return nil, err
	}
	values := make(map[string]string, len(segments))
	contextByKey := make(map[string]string)
	for _, segment := range segments {
		if !segment.hasText {
			continue
		}
		values[segment.key] = bilingualText(document, segment.source)
		if context := xliffNotes(document, segment.unit); context != "" {
			contextByKey[segment.key] = context
		}
	}
	entries := applyContextByKey(IngestEntriesFromStringMap(values), contextByKey)
	if entries == nil {
		entries = map[string]IngestEntry{}
	}
	position := 0
	for _, segment := range segments {
		entry, ok := entries[segment.key]
		if !ok {
			continue
		}
		position++
		entry.Position = position
		entry.MaxLength = xliffMaxLength(segment.unit)
		entries[segment.key] = entry
	}
	return entries, nil
}

// ReadBilingualDocument returns the segments of a Trados or memoQ file in document order, with
// the translation, status and lock each one has. Segments that hold only tags are left out.
func ReadBilingualDocument(content []byte) (BilingualDocument, error) {
	document, _, err := readBilingualArchive(content)
	if err != nil {
		return BilingualDocument{}, err
	}
	elements, segments, err := readBilingualSegments(document)
	if err != nil {
		return BilingualDocument{}, err
	}
	out := BilingualDocument{Segments: make([]BilingualSegment, 0, len(segments))}
	for _, element := range elements {
		if element.token.Name.Local == "file" && isXLIFFElement(element) {
			out.SourceLocale = attrValue(element.token.Attr, "source-language")
			out.TargetLocale = attrValue(element.token.Attr, "target-language")
			break
		}
	}
	for _, segment := range segments {
		if !segment.hasText {
			continue
		}
		target := bilingualText(document, segment.target)
		if strings.TrimSpace(target) == "" {
			target = ""
		}
		out.Segments = append(out.Segments, BilingualSegment{
			Key:    segment.key,
			Source: bilingualText(document, segment.source),
			Target: target,
			Status: segment.status(target != ""),
			Locked: segment.locked(),
		})
	}
	return out, nil
}

// MarshalBilingualDocument writes translations into a Trados or memoQ file and updates the status
// of the segments it changes. approvedKeys names the values that are approved; the others are
// written as drafts.
//
// A locked segment keeps what the file has. So does a segment whose text is the same, with its
// comments and tracked changes. When the file is in another language than targetLocale, its
// translations, statuses and locks belong to that language and are cleared first.
func MarshalBilingualDocument(content []byte, values map[string]string, approvedKeys map[string]struct{}, targetLocale string) ([]byte, error) {
	document, archive, err := readBilingualArchive(content)
	if err != nil {
		return nil, err
	}
	elements, segments, err := readBilingualSegments(document)
	if err != nil {
		return nil, err
	}

	writer := bilingualWriter{document: document, rebuild: make(map[*xliffElement][]bilingualRebuiltTarget)}
	otherLanguage := make(map[*xliffElement]bool)
	for _, element := range elements {
		if element.token.Name.Local != "file" || !isXLIFFElement(element) || strings.TrimSpace(targetLocale) == "" {
			continue
		}
		fileLocale := attrValue(element.token.Attr, "target-language")
		if fileLocale != "" && sameBilingualLanguage(fileLocale, targetLocale) {
			// The file keeps its own spelling, such as fr-FR, which its project expects back.
			continue
		}
		otherLanguage[element] = fileLocale != ""
		tag := string(document[element.start:element.inner])
		writer.edits = append(writer.edits, xliffEdit{element.start, element.inner, setXLIFFTagAttr(tag, "target-language", targetLocale)})
	}

	for _, segment := range segments {
		value, translated := values[segment.key]
		_, approved := approvedKeys[segment.key]
		translated = translated && segment.hasText && strings.TrimSpace(value) != ""
		if err := writer.write(segment, value, translated, approved, otherLanguage[segment.file]); err != nil {
			return nil, fmt.Errorf("segment %q: %w", segment.key, err)
		}
	}
	if err := writer.rebuildTargets(); err != nil {
		return nil, err
	}
	updated, err := applyXLIFFEdits(document, writer.edits)
	if err != nil {
		return nil, err
	}
	return archive.withDocument(updated)
}

// bilingualSegment is a segment with the elements that hold its texts and its state.
type bilingualSegment struct {
	key  string
	file *xliffElement
	unit *xliffElement
	// source and target hold the segment's texts: the whole element in memoQ files, one marker of
	// it in Trados files. target is nil when the file has none.
	source, target *xliffElement
	// segmentedSource and targetContainer are the elements around the markers of a Trados unit.
	segmentedSource, targetContainer *xliffElement
	mid                              string
	// definition is the sdl:seg of a Trados segment, which holds its status and lock.
	definition *xliffElement
	// hasText is false for a segment that holds only tags or spaces.
	hasText bool
}

// readBilingualSegments lists every translatable segment, also those that hold only tags.
func readBilingualSegments(document []byte) ([]*xliffElement, []bilingualSegment, error) {
	elements, err := readXLIFF(document)
	if err != nil {
		return nil, nil, err
	}
	trados := len(elements) > 0 && xliffNamespacePrefix(elements[0], sdlXLIFFNamespace) != ""
	var segments []bilingualSegment
	seen := make(map[string]bool)
	files := 0
	unsegmentedText := false
	var file *xliffElement
	for _, element := range elements {
		if !isXLIFFElement(element) {
			continue
		}
		if element.token.Name.Local == "file" {
			file = element
			files++
			continue
		}
		if element.token.Name.Local != "trans-unit" || !xliffTranslatable(element) {
			continue
		}
		unitKey := resolveXLIFFUnitKey(element.token.Attr)
		if unitKey == "" {
			continue
		}
		if files > 1 {
			// memoQ numbers the units of each document from 1.
			unitKey = "file" + strconv.Itoa(files) + ":" + unitKey
		}
		unitSegments, err := bilingualUnitSegments(document, element, unitKey, trados)
		if err != nil {
			return nil, nil, err
		}
		if unitSegments == nil {
			source := xliffChild(element, "source")
			unsegmentedText = unsegmentedText || (source != nil && bilingualHasText(document, source))
		}
		for _, segment := range unitSegments {
			if seen[segment.key] {
				return nil, nil, fmt.Errorf("ambiguous key %q: duplicate unit or segment identity", segment.key)
			}
			seen[segment.key] = true
			segment.file = file
			segment.hasText = bilingualHasText(document, segment.source)
			segments = append(segments, segment)
		}
	}
	if len(segments) == 0 && unsegmentedText {
		return nil, nil, ErrBilingualDocumentNotSegmented
	}
	return elements, segments, nil
}

// bilingualUnitSegments returns the segments of one trans-unit, or nil for a Trados unit that is
// not segmented. Keys match XLIFFParser's.
func bilingualUnitSegments(document []byte, unit *xliffElement, unitKey string, trados bool) ([]bilingualSegment, error) {
	target := xliffChild(unit, "target")
	segmentedSource := xliffChild(unit, "seg-source")
	if segmentedSource == nil {
		source := xliffChild(unit, "source")
		if trados || source == nil {
			return nil, nil
		}
		return []bilingualSegment{{key: unitKey, unit: unit, source: source, target: target}}, nil
	}

	targets := make(map[string]*xliffElement)
	if target != nil {
		for _, marker := range xliffMarkers(target) {
			mid := attrValue(marker.token.Attr, "mid")
			if targets[mid] != nil {
				return nil, fmt.Errorf("unit %q has two target segments %q", unitKey, mid)
			}
			targets[mid] = marker
		}
	}
	definitions := tradosSegmentDefinitions(unit)
	markers := xliffMarkers(segmentedSource)
	segments := make([]bilingualSegment, 0, len(markers))
	for _, marker := range markers {
		mid := attrValue(marker.token.Attr, "mid")
		if mid == "" {
			return nil, fmt.Errorf("unit %q has a segment without an id", unitKey)
		}
		key := unitKey
		if len(markers) > 1 {
			key += "#segment=" + url.QueryEscape(mid)
		}
		segments = append(segments, bilingualSegment{
			key: key, unit: unit, source: marker, target: targets[mid],
			segmentedSource: segmentedSource, targetContainer: target,
			mid: mid, definition: definitions[tradosSegmentID(mid)],
		})
	}
	return segments, nil
}

func tradosSegmentDefinitions(unit *xliffElement) map[string]*xliffElement {
	definitions := make(map[string]*xliffElement)
	for _, child := range unit.children {
		if child.token.Name.Space != sdlXLIFFNamespace || child.token.Name.Local != "seg-defs" {
			continue
		}
		for _, definition := range child.children {
			if definition.token.Name.Space == sdlXLIFFNamespace && definition.token.Name.Local == "seg" {
				definitions[tradosSegmentID(attrValue(definition.token.Attr, "id"))] = definition
			}
		}
	}
	return definitions
}

var tradosEscapedCharacter = regexp.MustCompile(`_x[0-9A-Fa-f]{4}_`)

// tradosSegmentID undoes the escaping of a segment id. A split segment is "1 a" in one place and
// "1_x0020_a" in the other.
func tradosSegmentID(id string) string {
	return tradosEscapedCharacter.ReplaceAllStringFunc(id, func(escaped string) string {
		code, err := strconv.ParseUint(escaped[2:6], 16, 16)
		if err != nil || !utf8.ValidRune(rune(code)) {
			return escaped
		}
		return string(rune(code))
	})
}

func (s bilingualSegment) memoQAttr(name string) string {
	for _, attr := range s.unit.token.Attr {
		if attr.Name.Space == memoQXLIFFNamespace && attr.Name.Local == name {
			return attr.Value
		}
	}
	return ""
}

func (s bilingualSegment) locked() bool {
	if s.definition != nil {
		return strings.EqualFold(attrValue(s.definition.token.Attr, "locked"), "true")
	}
	locked := s.memoQAttr("locked")
	return locked != "" && !strings.EqualFold(locked, "false")
}

func (s bilingualSegment) status(translated bool) BilingualStatus {
	if !translated {
		return BilingualUntranslated
	}
	if s.confirmed() {
		return BilingualConfirmed
	}
	return BilingualDraft
}

func (s bilingualSegment) confirmed() bool {
	if s.definition != nil {
		switch attrValue(s.definition.token.Attr, "conf") {
		case "Translated", "ApprovedTranslation", "ApprovedSignOff":
			return true
		}
		return false
	}
	switch s.memoQAttr("status") {
	case "ManuallyConfirmed", "Reviewer1Confirmed", "Proofread":
		return true
	}
	return false
}

type bilingualRebuiltTarget struct {
	segment bilingualSegment
	inner   string
	changed bool
}

type bilingualWriter struct {
	document []byte
	edits    []xliffEdit
	// rebuild holds the segments of Trados units whose target lacks one of the source's
	// segments. Their target is written again from the source's structure.
	rebuild map[*xliffElement][]bilingualRebuiltTarget
}

func (w *bilingualWriter) write(segment bilingualSegment, value string, translated, approved, otherLanguage bool) error {
	target := segment.target
	if otherLanguage {
		target = nil
	}
	current := bilingualText(w.document, target)
	// inner is what the target will hold: what it has now, unless something changes it.
	inner := string(xliffInner(w.document, target))
	changed := false
	switch {
	case segment.locked() && !otherLanguage:
	case translated:
		fragment, err := bilingualReplacement(w.document, segment.source, target, value)
		if err != nil {
			return err
		}
		if strings.TrimSpace(normalizeXLIFFMarkup([]byte(fragment))) == strings.TrimSpace(current) {
			if approved && !segment.confirmed() {
				w.setStatus(segment, BilingualConfirmed, false)
			}
			break
		}
		changed = true
		inner = w.withComments(target, fragment)
		status := BilingualDraft
		if approved {
			status = BilingualConfirmed
		}
		w.setStatus(segment, status, true)
	case otherLanguage:
		w.setStatus(segment, BilingualUntranslated, true)
	}
	if !segment.hasText && (segment.target == nil || otherLanguage) {
		inner = string(bilingualInner(w.document, segment.source))
	}

	if segment.segmentedSource != nil {
		w.rebuild[segment.unit] = append(w.rebuild[segment.unit], bilingualRebuiltTarget{segment, inner, changed})
	}
	if segment.target != nil {
		if changed || otherLanguage {
			w.edits = append(w.edits, xliffContentEdit(w.document, segment.target, inner))
		}
		return nil
	}
	if segment.segmentedSource == nil && inner != "" {
		name := xliffSiblingName(segment.source, "target")
		w.edits = append(w.edits, xliffEdit{segment.source.end, segment.source.end, "<" + name + xliffTargetAttrs(segment.source) + ">" + inner + "</" + name + ">"})
	}
	return nil
}

// rebuildTargets writes the target of Trados units that have none, or whose target lacks a
// segment, as a copy of the source's structure with each segment's own translation in it.
func (w *bilingualWriter) rebuildTargets() error {
	for _, targets := range w.rebuild {
		complete, empty, changed := true, true, false
		for _, target := range targets {
			complete = complete && target.segment.target != nil
			empty = empty && target.inner == ""
			changed = changed || target.changed
		}
		container := targets[0].segment.targetContainer
		if complete || (!changed && (container != nil || empty)) {
			continue
		}
		source := targets[0].segment.segmentedSource
		edits := make([]xliffEdit, len(targets))
		for i, target := range targets {
			edit := xliffContentEdit(w.document, target.segment.source, target.inner)
			edits[i] = xliffEdit{edit.start - source.inner, edit.end - source.inner, edit.value}
		}
		inner, err := applyXLIFFEdits(xliffInner(w.document, source), edits)
		if err != nil {
			return err
		}
		if container == nil {
			name := xliffSiblingName(source, "target")
			w.edits = append(w.edits, xliffEdit{source.end, source.end, "<" + name + xliffTargetAttrs(source) + ">" + string(inner) + "</" + name + ">"})
			continue
		}
		w.edits = slices.DeleteFunc(w.edits, func(edit xliffEdit) bool {
			return edit.start >= container.start && edit.end <= container.end
		})
		w.edits = append(w.edits, xliffContentEdit(w.document, container, string(inner)))
	}
	return nil
}

func xliffSiblingName(element *xliffElement, name string) string {
	if i := strings.IndexByte(element.name, ':'); i >= 0 {
		return element.name[:i+1] + name
	}
	return name
}

// setStatus records the new status where the tool that made the file keeps it. rewritten says
// that the text changed too, so what the file says about where the old text came from is wrong.
func (w *bilingualWriter) setStatus(segment bilingualSegment, status BilingualStatus, rewritten bool) {
	element := segment.unit
	if segment.definition != nil {
		element = segment.definition
	}
	tag := string(w.document[element.start:element.inner])
	changed := tag
	if segment.definition != nil {
		switch status {
		case BilingualConfirmed:
			changed = setXLIFFTagAttr(changed, "conf", "Translated")
		case BilingualDraft:
			changed = setXLIFFTagAttr(changed, "conf", "Draft")
		default:
			changed = removeXLIFFTagAttrs(changed, "conf")
		}
		if rewritten {
			changed = removeXLIFFTagAttrs(changed, "locked", "percent", "text-match", "struct-match", "origin", "origin-system")
			if status != BilingualUntranslated {
				changed = setXLIFFTagAttr(changed, "origin", "interactive")
			}
		}
	} else if prefix := xliffNamespacePrefix(element, memoQXLIFFNamespace); prefix != "" {
		name := map[BilingualStatus]string{
			BilingualConfirmed:    "ManuallyConfirmed",
			BilingualDraft:        "PartiallyEdited",
			BilingualUntranslated: "NotStarted",
		}[status]
		changed = setXLIFFTagAttr(changed, prefix+":status", name)
		if rewritten {
			changed = removeXLIFFTagAttrs(changed, prefix+":locked")
		}
	}
	if changed != tag {
		w.edits = append(w.edits, xliffEdit{element.start, element.inner, changed})
	}
}

// withComments puts the comments of the text being replaced around the whole new text, since the
// words they were on may be gone.
func (w *bilingualWriter) withComments(target *xliffElement, fragment string) string {
	if target == nil {
		return fragment
	}
	var visit func(*xliffElement)
	visit = func(node *xliffElement) {
		for _, child := range slices.Backward(node.children) {
			visit(child)
			if bilingualMark(child) == bilingualCommentMark && !child.selfClosing {
				fragment = string(w.document[child.start:child.inner]) + fragment + string(w.document[child.close:child.end])
			}
		}
	}
	visit(target)
	return fragment
}

// bilingualReplacement checks that value keeps the inline tags of the source, or those the
// segment's translation already has: a translator may have left some out on purpose.
func bilingualReplacement(document []byte, source, target *xliffElement, value string) (string, error) {
	expected, err := xliffInlineCodes(source, string(bilingualInner(document, source)))
	if err != nil {
		return "", err
	}
	codes, parseErr := xliffInlineCodes(source, value)
	if parseErr != nil {
		if len(expected.codes) > 0 {
			return "", fmt.Errorf("invalid inline XML: %w", parseErr)
		}
		return escapeXLIFFText(value), nil
	}
	if equalXLIFFCodes(expected, codes) {
		return value, nil
	}
	if target != nil {
		current, err := xliffInlineCodes(target, string(bilingualInner(document, target)))
		if err == nil && equalXLIFFCodes(current, codes) {
			return value, nil
		}
	}
	return "", errors.New("inline code identities, attributes, payloads, or native pair opening/closing order differ from source")
}

type bilingualMarkKind int

const (
	bilingualNoMark bilingualMarkKind = iota
	bilingualCommentMark
	bilingualInsertedMark
	bilingualDeletedMark
)

// bilingualMark recognizes the markers Trados puts in a text for a comment or a tracked change.
// They are about the text, not part of it.
func bilingualMark(node *xliffElement) bilingualMarkKind {
	if node.token.Name.Local != "mrk" || !isXLIFFElement(node) {
		return bilingualNoMark
	}
	switch attrValue(node.token.Attr, "mtype") {
	case "x-sdl-comment", "x-sdl-feedback-comment":
		return bilingualCommentMark
	case "x-sdl-added", "x-sdl-feedback-added":
		return bilingualInsertedMark
	case "x-sdl-deleted", "x-sdl-feedback-deleted":
		return bilingualDeletedMark
	}
	return bilingualNoMark
}

// bilingualInner is xliffInner without comment and tracked change marks: their text stays,
// except deleted text.
func bilingualInner(document []byte, node *xliffElement) []byte {
	if node == nil || node.selfClosing {
		return nil
	}
	if len(node.children) == 0 {
		return document[node.inner:node.close]
	}
	var out bytes.Buffer
	cursor := node.inner
	for _, child := range node.children {
		out.Write(document[cursor:child.start])
		cursor = child.end
		switch bilingualMark(child) {
		case bilingualDeletedMark:
		case bilingualNoMark:
			if child.selfClosing {
				out.Write(document[child.start:child.end])
				continue
			}
			out.Write(document[child.start:child.inner])
			out.Write(bilingualInner(document, child))
			out.Write(document[child.close:child.end])
		default:
			out.Write(bilingualInner(document, child))
		}
	}
	out.Write(document[cursor:node.close])
	return out.Bytes()
}

func bilingualText(document []byte, node *xliffElement) string {
	return normalizeXLIFFMarkup(bilingualInner(document, node))
}

// bilingualHasText reports whether node holds anything to translate besides tags and spaces.
func bilingualHasText(document []byte, node *xliffElement) bool {
	if node.selfClosing {
		return false
	}
	hasText := func(raw []byte) bool {
		return strings.TrimSpace(html.UnescapeString(string(raw))) != ""
	}
	cursor := node.inner
	for _, child := range node.children {
		if hasText(document[cursor:child.start]) {
			return true
		}
		cursor = child.end
		switch child.token.Name.Local {
		case "ph", "bpt", "ept", "it", "x", "bx", "ex":
			continue
		}
		if bilingualMark(child) != bilingualDeletedMark && bilingualHasText(document, child) {
			return true
		}
	}
	return hasText(document[cursor:node.close])
}

// xliffNamespacePrefix returns the prefix that names namespace at node, or "".
func xliffNamespacePrefix(node *xliffElement, namespace string) string {
	for ; node != nil; node = node.parent {
		for _, attr := range node.token.Attr {
			if attr.Name.Space == "xmlns" && attr.Value == namespace {
				return attr.Name.Local
			}
		}
	}
	return ""
}

// removeXLIFFTagAttrs drops attributes from a start tag and keeps every other byte. The tag has
// already been XML-validated.
func removeXLIFFTagAttrs(tag string, names ...string) string {
	var out strings.Builder
	i := strings.IndexAny(tag, " \t\r\n/>")
	out.WriteString(tag[:i])
	for i < len(tag) {
		start := i
		for i < len(tag) && isXLIFFWhitespace(tag[i]) {
			i++
		}
		if i >= len(tag) || tag[i] == '/' || tag[i] == '>' {
			out.WriteString(tag[start:])
			break
		}
		nameStart := i
		for i < len(tag) && tag[i] != '=' && !isXLIFFWhitespace(tag[i]) {
			i++
		}
		name := tag[nameStart:i]
		open := i + strings.IndexAny(tag[i:], `"'`)
		i = open + 1 + strings.IndexByte(tag[open+1:], tag[open]) + 1
		if !slices.Contains(names, name) {
			out.WriteString(tag[start:i])
		}
	}
	return out.String()
}

// sameBilingualLanguage reports whether two locale codes name the same language for a file:
// fr and fr-FR do, fr-FR and fr-CA do not.
func sameBilingualLanguage(a, b string) bool {
	parse := func(locale string) (language.Tag, bool) {
		tag, err := language.Parse(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
		return tag, err == nil
	}
	tagA, okA := parse(a)
	tagB, okB := parse(b)
	if !okA || !okB {
		return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
	}
	baseA, _ := tagA.Base()
	baseB, _ := tagB.Base()
	scriptA, _ := tagA.Script()
	scriptB, _ := tagB.Script()
	if baseA != baseB || scriptA != scriptB {
		return false
	}
	regionA, confidenceA := tagA.Region()
	regionB, confidenceB := tagB.Region()
	return regionA == regionB || confidenceA != language.Exact || confidenceB != language.Exact
}
