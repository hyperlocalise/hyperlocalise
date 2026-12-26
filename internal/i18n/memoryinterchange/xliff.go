package memoryinterchange

import (
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
)

const (
	xliff2Namespace         = "urn:oasis:names:tc:xliff:document:2.0"
	xliff2MetadataNamespace = "urn:oasis:names:tc:xliff:metadata:2.0"
	// xliffMetaCategory marks the XLIFF 2.0 metadata group our exports write.
	xliffMetaCategory = "hyperlocalise"
	xliffContextNote  = "context"
	// maxXLIFFInlineDepth bounds nested inline elements, which are read recursively.
	maxXLIFFInlineDepth = 100

	xliffMetaStringKey    = "string-key"
	xliffMetaProject      = "project"
	xliffMetaReviewStatus = "review-status"
	xliffMetaMatchScore   = "match-score"
	xliffMetaCreatedBy    = "created-by"
	xliffMetaModifiedBy   = "modified-by"
	xliffMetaCreatedAt    = "created-at"
	xliffMetaModifiedAt   = "modified-at"
)

type xliffParser struct {
	decoder     *xml.Decoder
	issues      issueList
	unsupported map[string]bool
	candidates  []Candidate
	// externalKeys are the entry keys the file has used so far.
	externalKeys map[string]struct{}
	unitIndex    int
	source       string
	target       string
}

type xliffSegment struct {
	source, target string
	state          string
}

// ParseXLIFF reads XLIFF 2.x and 1.2. Each translated segment becomes one candidate; segments
// without a translation are reported and left out.
func ParseXLIFF(content string) ([]Candidate, []Issue, *string) {
	parser := &xliffParser{decoder: xml.NewDecoder(strings.NewReader(strings.TrimPrefix(content, "\ufeff"))), unsupported: map[string]bool{}, externalKeys: map[string]struct{}{}}
	parser.decoder.CharsetReader = func(charset string, input io.Reader) (io.Reader, error) {
		// Uploads are converted to UTF-8, but the XML declaration can still name the old encoding.
		if utf8.ValidString(content) {
			return input, nil
		}
		return nil, fmt.Errorf("unsupported encoding %q", charset)
	}
	header, err := parser.parse()
	if err != nil {
		if known, ok := errors.AsType[*xliffError](err); ok {
			return nil, []Issue{{Severity: "error", Code: known.code, Message: known.message}}, nil
		}
		line, _ := parser.decoder.InputPos()
		return nil, []Issue{{Severity: "error", Code: "invalid_xliff", Message: fmt.Sprintf("The file is not valid XLIFF: the XML breaks at line %d. Export it again from the tool that made it.", line)}}, nil
	}
	names := make([]string, 0, len(parser.unsupported))
	for name := range parser.unsupported {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		parser.issues.add("warning", "unsupported_field", fmt.Sprintf("The file has <%s> data, which a translation memory does not store. It was not imported.", name), 0)
	}
	return parser.candidates, parser.issues.result(), header
}

// xliffError is a problem with the whole file.
type xliffError struct{ code, message string }

func (e *xliffError) Error() string { return e.message }

func xmlAttribute(start xml.StartElement, name string) string {
	return strings.TrimSpace(rawXMLAttribute(start, name))
}

func rawXMLAttribute(start xml.StartElement, name string) string {
	for _, attr := range start.Attr {
		if attr.Name.Local == name {
			return attr.Value
		}
	}
	return ""
}

func (p *xliffParser) parse() (*string, error) {
	version := 0
	var header *string
	for {
		token, err := p.decoder.Token()
		if errors.Is(err, io.EOF) {
			if version == 0 {
				return nil, &xliffError{"invalid_xliff", "The file has no <xliff> element."}
			}
			return header, nil
		}
		if err != nil {
			return nil, err
		}
		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		if version == 0 {
			if start.Name.Local != "xliff" {
				return nil, &xliffError{"invalid_xliff", fmt.Sprintf("The file is not XLIFF: it starts with <%s>.", start.Name.Local)}
			}
			switch raw := xmlAttribute(start, "version"); {
			case strings.HasPrefix(raw, "2."):
				version = 2
				if err := p.setLocales(xmlAttribute(start, "srcLang"), xmlAttribute(start, "trgLang")); err != nil {
					return nil, err
				}
				source := p.source
				header = &source
			case strings.HasPrefix(raw, "1."):
				version = 1
			default:
				return nil, &xliffError{"unsupported_xliff_version", fmt.Sprintf("XLIFF version %q is not supported. Use XLIFF 2.0 or 1.2.", raw)}
			}
			continue
		}
		switch name := start.Name.Local; {
		case name == "file" && version == 1:
			if err := p.setLocales(xmlAttribute(start, "source-language"), xmlAttribute(start, "target-language")); err != nil {
				return nil, err
			}
			if header == nil {
				source := p.source
				header = &source
			}
		case name == "file" || name == "group" || name == "body":
			// Containers: read on into them.
		case name == "unit" && version == 2, name == "trans-unit" && version == 1:
			p.unitIndex++
			if err := p.parseUnit(start, version); err != nil {
				return nil, err
			}
		default:
			if name == "notes" || name == "note" {
				p.unsupported[name] = true
			}
			if err := p.decoder.Skip(); err != nil {
				return nil, err
			}
		}
	}
}

func (p *xliffParser) setLocales(source, target string) error {
	if target == "" {
		return &xliffError{"missing_target_locale", "The file does not name a target language (trgLang in XLIFF 2.0, target-language in 1.2)."}
	}
	var ok bool
	if p.source, ok = parseCanonicalMemoryLocale(source); !ok {
		return &xliffError{"invalid_locale", fmt.Sprintf("The source language %q is not a valid BCP 47 tag.", source)}
	}
	if p.target, ok = parseCanonicalMemoryLocale(target); !ok {
		return &xliffError{"invalid_locale", fmt.Sprintf("The target language %q is not a valid BCP 47 tag.", target)}
	}
	return nil
}

// parseUnit reads a unit through its end tag. In XLIFF 1.2 the unit itself is the one segment.
func (p *xliffParser) parseUnit(unit xml.StartElement, version int) error {
	codes := map[string]string{}
	meta := map[string]string{}
	var context string
	var segments []xliffSegment
	inSegment := version == 1
	if inSegment {
		segments = append(segments, xliffSegment{})
	}
	lostCodes := false
	for {
		token, err := p.decoder.Token()
		if err != nil {
			return err
		}
		if end, ok := token.(xml.EndElement); ok {
			if end.Name.Local == unit.Name.Local {
				break
			}
			if end.Name.Local == "segment" {
				inSegment = false
			}
			continue
		}
		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		switch name := start.Name.Local; {
		case name == "segment" && version == 2:
			inSegment = true
			segments = append(segments, xliffSegment{state: xmlAttribute(start, "state")})
		case (name == "source" || name == "target") && inSegment:
			text, lost, err := p.inlineText(codes, 0)
			if err != nil {
				return err
			}
			lostCodes = lostCodes || lost
			segment := &segments[len(segments)-1]
			if name == "source" {
				segment.source = text
				continue
			}
			segment.target = text
			if version == 1 {
				segment.state = xmlAttribute(start, "state")
			}
		case name == "originalData":
			// The container's <data> children follow.
		case name == "data":
			text, _, err := p.inlineText(nil, 0)
			if err != nil {
				return err
			}
			codes[xmlAttribute(start, "id")] = text
		case name == "notes":
			// The container's <note> children follow.
		case name == "note":
			text, _, err := p.inlineText(nil, 0)
			if err != nil {
				return err
			}
			if version == 2 && context == "" && strings.EqualFold(xmlAttribute(start, "category"), xliffContextNote) {
				context = strings.TrimSpace(text)
			} else {
				p.unsupported["note"] = true
			}
		case name == "metadata" && start.Name.Space == xliff2MetadataNamespace:
			if err := p.readMetadata(meta); err != nil {
				return err
			}
		default:
			if name == "matches" || name == "alt-trans" || name == "glossary" {
				p.unsupported[name] = true
			}
			if err := p.decoder.Skip(); err != nil {
				return err
			}
		}
	}
	if lostCodes {
		p.issues.add("warning", "inline_codes_removed", fmt.Sprintf("Unit %d has formatting codes without readable text. The text was imported without them.", p.unitIndex), p.unitIndex)
	}
	p.addUnit(unit, segments, context, meta)
	return nil
}

func (p *xliffParser) addUnit(unit xml.StartElement, segments []xliffSegment, context string, meta map[string]string) {
	id := xmlAttribute(unit, "id")
	var tuid *string
	if id != "" {
		tuid = &id
	}
	score := 100
	if value, err := strconv.Atoi(meta[xliffMetaMatchScore]); err == nil && value >= 0 && value <= 100 {
		score = value
	}
	for _, segment := range segments {
		if strings.TrimSpace(segment.source) == "" || strings.TrimSpace(segment.target) == "" {
			p.issues.add("warning", "missing_text", fmt.Sprintf("Skipping unit %d: a segment has no source text or no translation.", p.unitIndex), p.unitIndex)
			continue
		}
		candidate := Candidate{
			SourceLocale: p.source, TargetLocale: p.target, SourceText: segment.source, TargetText: segment.target,
			MatchScore: score, UnitIndex: p.unitIndex, Tuid: tuid,
			ReviewStatus: ParseTMXReviewStatus(meta[xliffMetaReviewStatus]),
			SegmentKey:   meta[xliffMetaStringKey], Context: context, Project: meta[xliffMetaProject],
			CreatedBy: meta[xliffMetaCreatedBy], ChangedBy: meta[xliffMetaModifiedBy],
			CreatedAt: parseTMXDate(meta[xliffMetaCreatedAt]), ChangedAt: parseTMXDate(meta[xliffMetaModifiedAt]),
		}
		if candidate.ReviewStatus == "" && (xliffStateNeedsReview(segment.state) || xmlAttribute(unit, "approved") == "no") {
			candidate.ReviewStatus = REVIEW_STATUS_PENDING
		}
		// Unit ids and names are unique per file, not per memory, so only a name in a file our own
		// export wrote identifies an entry. Our metadata group always has a review status.
		if key := rawXMLAttribute(unit, "name"); strings.TrimSpace(key) != "" && len(segments) == 1 && meta[xliffMetaReviewStatus] != "" {
			if _, taken := p.externalKeys[key]; taken {
				p.issues.add("warning", "duplicate_external_key", fmt.Sprintf("Unit %d repeats external key %q, so it was imported without the key.", p.unitIndex, key), p.unitIndex)
			} else {
				p.externalKeys[key] = struct{}{}
				candidate.ExternalKey = &key
			}
		}
		p.candidates = append(p.candidates, candidate)
	}
}

// xliffStateNeedsReview reports the XLIFF states that say a translation is not finished.
func xliffStateNeedsReview(state string) bool {
	return state == "initial" || state == "new" || strings.HasPrefix(state, "needs-")
}

// readMetadata reads the values our exports write, through the end of <mda:metadata>.
func (p *xliffParser) readMetadata(meta map[string]string) error {
	ours := false
	for {
		token, err := p.decoder.Token()
		if err != nil {
			return err
		}
		switch value := token.(type) {
		case xml.EndElement:
			if value.Name.Local == "metadata" {
				return nil
			}
		case xml.StartElement:
			if value.Name.Local == "metaGroup" {
				ours = xmlAttribute(value, "category") == xliffMetaCategory
				continue
			}
			text, _, err := p.inlineText(nil, 0)
			if err != nil {
				return err
			}
			if ours && value.Name.Local == "meta" {
				meta[xmlAttribute(value, "type")] = strings.TrimSpace(text)
			} else {
				p.unsupported["metadata"] = true
			}
		}
	}
}

// inlineText reads an element's text through its end tag. Inline codes are replaced by the
// original code or its text equivalent; lost reports codes that have neither.
func (p *xliffParser) inlineText(codes map[string]string, depth int) (text string, lost bool, err error) {
	if depth > maxXLIFFInlineDepth {
		return "", false, &xliffError{"invalid_xliff", "The file nests inline elements too deeply."}
	}
	var builder strings.Builder
	for {
		token, err := p.decoder.Token()
		if err != nil {
			return "", false, err
		}
		switch value := token.(type) {
		case xml.EndElement:
			return builder.String(), lost, nil
		case xml.CharData:
			builder.Write(value)
		case xml.StartElement:
			if marker, ok := editor_export.InternalPlaceholderMarker(value); ok {
				if err := p.decoder.Skip(); err != nil {
					return "", false, err
				}
				builder.WriteString(marker)
				continue
			}
			inner, innerLost, err := p.inlineText(codes, depth+1)
			if err != nil {
				return "", false, err
			}
			lost = lost || innerLost
			switch value.Name.Local {
			case "cp":
				if char, err := strconv.ParseInt(xmlAttribute(value, "hex"), 16, 32); err == nil && char > 0 && utf8.ValidRune(rune(char)) {
					builder.WriteRune(rune(char))
				}
			case "ph", "x", "bx", "ex", "bpt", "ept", "it", "sc", "ec":
				if inner == "" {
					inner = firstNonEmpty(codes[xmlAttribute(value, "dataRef")], xmlAttribute(value, "equiv"), xmlAttribute(value, "equiv-text"), xmlAttribute(value, "disp"))
				}
				lost = lost || inner == ""
				builder.WriteString(inner)
			case "pc", "g":
				open := firstNonEmpty(codes[xmlAttribute(value, "dataRefStart")], xmlAttribute(value, "equivStart"))
				lost = lost || open == ""
				builder.WriteString(open + inner + firstNonEmpty(codes[xmlAttribute(value, "dataRefEnd")], xmlAttribute(value, "equivEnd")))
			default:
				builder.WriteString(inner)
			}
		}
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}

func xliffStateFor(reviewStatus string) string {
	switch reviewStatus {
	case REVIEW_STATUS_PENDING:
		return "translated"
	case REVIEW_STATUS_REJECTED:
		return "initial"
	default:
		return "final"
	}
}

// serializeXLIFF writes an XLIFF 2.0 document. The format names one source and one target
// language per document, so every row must share its locale pair.
func serializeXLIFF(rows []Candidate) ([]byte, error) {
	if len(rows) == 0 {
		return nil, &ExportError{Code: "xliff_no_entries", Message: "No entries match this export, and an XLIFF file needs at least one."}
	}
	source, target := rows[0].SourceLocale, rows[0].TargetLocale
	var doc strings.Builder
	doc.Grow(editor_export.XMLDocumentOverheadBytes + len(rows)*2*editor_export.XMLTranslationUnitBytes)
	escape := editor_export.EscapeXMLText
	doc.WriteString("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
	doc.WriteString(`<xliff xmlns="` + xliff2Namespace + `" xmlns:mda="` + xliff2MetadataNamespace + `" version="2.0" srcLang="` + escape(source) + `" trgLang="` + escape(target) + "\">\n")
	doc.WriteString("  <file id=\"f1\" xml:space=\"preserve\">\n")
	for index, row := range rows {
		if row.SourceLocale != source || row.TargetLocale != target {
			return nil, ErrXLIFFLocalePairRequired
		}
		doc.WriteString(`    <unit id="u` + strconv.Itoa(index+1) + `"`)
		if row.ExternalKey != nil && *row.ExternalKey != "" {
			doc.WriteString(` name="` + escape(*row.ExternalKey) + `"`)
		}
		doc.WriteString(">\n      <mda:metadata><mda:metaGroup category=\"" + xliffMetaCategory + "\">")
		reviewStatus := row.ReviewStatus
		if reviewStatus == "" {
			reviewStatus = REVIEW_STATUS_APPROVED
		}
		for _, item := range [][2]string{
			{xliffMetaReviewStatus, reviewStatus},
			{xliffMetaMatchScore, strconv.Itoa(row.MatchScore)},
			{xliffMetaStringKey, row.SegmentKey},
			{xliffMetaProject, row.Project},
			{xliffMetaCreatedBy, row.CreatedBy},
			{xliffMetaModifiedBy, row.ChangedBy},
			{xliffMetaCreatedAt, formatTableDate(row.CreatedAt)},
			{xliffMetaModifiedAt, formatTableDate(row.ChangedAt)},
		} {
			if item[1] != "" {
				doc.WriteString(`<mda:meta type="` + item[0] + `">` + escape(item[1]) + `</mda:meta>`)
			}
		}
		doc.WriteString("</mda:metaGroup></mda:metadata>\n")
		if row.Context != "" {
			doc.WriteString(`      <notes><note category="` + xliffContextNote + `">` + escape(row.Context) + "</note></notes>\n")
		}
		doc.WriteString(`      <segment state="` + xliffStateFor(reviewStatus) + `"><source>` + editor_export.EscapeXLIFF2Inline(row.SourceText) +
			"</source><target>" + editor_export.EscapeXLIFF2Inline(row.TargetText) + "</target></segment>\n    </unit>\n")
	}
	doc.WriteString("  </file>\n</xliff>\n")
	return []byte(doc.String()), nil
}
