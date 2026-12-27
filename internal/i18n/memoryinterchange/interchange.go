package memoryinterchange

import (
	"bytes"
	"encoding/csv"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
)

const FormulaEscapePrefix = "__HYPERLOCALISE_CSV_FORMULA__"

// NormalizeSourceText is the canonical memory-entry source key normalization: NFKC, every
// whitespace run collapsed to one space, and the ends trimmed. Case is kept, so "US" and "us"
// are separate memory units. Keep it in step with normalizeTranslationMemorySourceText in
// apps/hyperlocalise-web/src/lib/translation/normalizeTranslationMemorySourceText.ts and the
// SQL backfill in the web app's memory-entry key migration.
func NormalizeSourceText(sourceText string) string {
	if sourceText == "" {
		return ""
	}
	if isASCII(sourceText) && isNormalizedASCII(sourceText) {
		return sourceText
	}
	if isASCII(sourceText) {
		var builder strings.Builder
		builder.Grow(len(sourceText))
		pendingSpace := false
		hasWritten := false
		for i := 0; i < len(sourceText); i++ {
			character := sourceText[i]
			if isASCIIWhitespace(character) {
				if hasWritten {
					pendingSpace = true
				}
				continue
			}
			if pendingSpace {
				builder.WriteByte(' ')
				pendingSpace = false
			}
			builder.WriteByte(character)
			hasWritten = true
		}
		return builder.String()
	}
	normalized := norm.NFKC.String(sourceText)
	var builder strings.Builder
	builder.Grow(len(normalized))
	pendingSpace := false
	hasWritten := false
	for _, r := range normalized {
		if isSourceWhitespace(r) {
			if hasWritten {
				pendingSpace = true
			}
			continue
		}
		if pendingSpace {
			builder.WriteByte(' ')
			pendingSpace = false
		}
		builder.WriteRune(r)
		hasWritten = true
	}
	return builder.String()
}

// FoldSourceText is NormalizeSourceText with letters lowercased. Project string keys use it for
// their case-insensitive normalized_source_text; memory entries do not. Keep it in step with
// foldTranslationSourceText in the web app.
func FoldSourceText(sourceText string) string {
	return strings.Map(unicode.ToLower, NormalizeSourceText(sourceText))
}

// isSourceWhitespace reports the characters normalization collapses: Unicode white space and
// the byte-order mark, the same set as JavaScript's \s plus U+0085.
func isSourceWhitespace(r rune) bool {
	return unicode.IsSpace(r) || r == '\uFEFF'
}

func isASCII(value string) bool {
	for index := 0; index < len(value); index++ {
		if value[index] >= 0x80 {
			return false
		}
	}
	return true
}

func isASCIIWhitespace(value byte) bool {
	return value == ' ' || value == '\t' || value == '\n' || value == '\r' || value == '\f' || value == '\v'
}

func isNormalizedASCII(value string) bool {
	if len(value) == 0 || isASCIIWhitespace(value[0]) || isASCIIWhitespace(value[len(value)-1]) {
		return false
	}
	inSpace := false
	for index := 0; index < len(value); index++ {
		character := value[index]
		if isASCIIWhitespace(character) {
			if character != ' ' || inSpace {
				return false
			}
			inSpace = true
		} else {
			inSpace = false
		}
	}
	return true
}

type Candidate struct {
	SourceLocale string
	TargetLocale string
	SourceText   string
	TargetText   string
	MatchScore   int
	ExternalKey  *string
	UnitIndex    int
	Tuid         *string
	IsVariant    bool
	// ReviewStatus is the unit's review status: the x-review-status prop on import, the
	// entry's status on export. Empty when a TMX unit has none.
	ReviewStatus string
	// Context is the unit's x-context (or context) prop.
	Context string
	// SegmentKey is the key of the string the unit was translated for (metadata.segmentKey). With
	// Context it makes the entry's context_key.
	SegmentKey string
	// Project names the project the unit came from.
	Project string
	// CreatedAt/ChangedAt and CreatedBy/ChangedBy are the TMX creationdate/changedate and
	// creationid/changeid attributes. Nil or empty when the unit has none.
	CreatedAt *time.Time
	ChangedAt *time.Time
	CreatedBy string
	ChangedBy string
}

type Issue struct {
	Severity  string
	Code      string
	Message   string
	UnitIndex *int
	Tuid      *string
	// Units is how many units the issue covers when it stands for several; 0 means one.
	Units int
}

func Parse(format, content string) ([]Candidate, []Issue, *string, error) {
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "csv":
		candidates, issues := ParseCSV(content)
		return candidates, issues, nil, nil
	case "tmx":
		candidates, issues, header := ParseTMX(content)
		return candidates, issues, header, nil
	case FormatXLIFF:
		candidates, issues, header := ParseXLIFF(content)
		return candidates, issues, header, nil
	case FormatXLSX:
		candidates, issues := ParseXLSX(content)
		return candidates, issues, nil, nil
	default:
		return nil, nil, nil, fmt.Errorf("unsupported memory interchange format %q", format)
	}
}

func parseCanonicalMemoryLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 35 || strings.Contains(trimmed, " ") {
		return "", false
	}
	normalized := strings.ReplaceAll(trimmed, "_", "-")
	tag, err := language.Parse(normalized)
	if err != nil {
		return "", false
	}
	return tag.String(), true
}

// CanonicalLocale returns the locale the way imports store it, or false when it is not a language.
func CanonicalLocale(raw string) (string, bool) { return parseCanonicalMemoryLocale(raw) }

func looksLikeBCP47Tag(value string) bool {
	_, ok := parseCanonicalMemoryLocale(value)
	return ok
}

// startsWithLocalePair reports whether a row starts with two locale codes, as a data row and a
// two-locale header do. A row of column names does not.
func startsWithLocalePair(row []string) bool {
	return len(row) >= 2 && looksLikeBCP47Tag(row[0]) && looksLikeBCP47Tag(row[1])
}

func csvHasFourColumnDataRows(rows [][]string, start int) bool {
	for i := start; i < len(rows); i++ {
		if len(rows[i]) >= 4 {
			return true
		}
	}
	return false
}

// parseCSVCrowdinTwoColumn reads rows under a two-locale header. decode undoes the escaping the
// file format adds to a cell.
func parseCSVCrowdinTwoColumn(rows [][]string, decode func(string) string) ([]Candidate, []Issue) {
	if len(rows) < 2 || len(rows[0]) != 2 {
		return nil, nil
	}
	if !startsWithLocalePair(rows[0]) {
		return nil, nil
	}
	sourceLocale, ok := parseCanonicalMemoryLocale(decode(strings.TrimSpace(rows[0][0])))
	if !ok {
		return nil, nil
	}
	targetLocale, ok := parseCanonicalMemoryLocale(decode(strings.TrimSpace(rows[0][1])))
	if !ok {
		return nil, nil
	}
	issues := issueList{}
	candidates := make([]Candidate, 0, len(rows)-1)
	for i := 1; i < len(rows); i++ {
		row := rows[i]
		if isBlankRow(row) {
			continue
		}
		if len(row) < 2 {
			issues.addIssue(missingTextIssue(i + 1))
			continue
		}
		sourceText := decode(row[0])
		targetText := decode(row[1])
		if strings.TrimSpace(sourceText) == "" || strings.TrimSpace(targetText) == "" {
			issues.addIssue(missingTextIssue(i + 1))
			continue
		}
		candidates = append(candidates, Candidate{
			SourceLocale: sourceLocale, TargetLocale: targetLocale,
			SourceText: sourceText, TargetText: targetText, MatchScore: 100, UnitIndex: i + 1,
		})
	}
	return candidates, issues.result()
}

func missingTextIssue(rowNum int) Issue {
	return Issue{
		Severity: "warning", Code: "missing_text",
		Message: fmt.Sprintf("Skipping row %d: the source or target text is empty.", rowNum), UnitIndex: &rowNum,
	}
}

func csvInvalidLocaleIssue(rowNum int, field, raw string) Issue {
	unitIndex := rowNum
	message := fmt.Sprintf("Skipping row %d: %s is not a valid BCP 47 locale.", rowNum, field)
	if trimmed := strings.TrimSpace(raw); trimmed != "" {
		message = fmt.Sprintf("Skipping row %d: %s locale %q is not a valid BCP 47 tag.", rowNum, field, trimmed)
	}
	return Issue{Severity: "warning", Code: "invalid_locale", Message: message, UnitIndex: &unitIndex}
}

// ParseCSV reads rows by column name when the header has every required column. A two-locale header
// or a file without our column names is read by position.
func ParseCSV(content string) ([]Candidate, []Issue) {
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(content, "\ufeff")))
	reader.FieldsPerRecord = -1
	rows, err := reader.ReadAll()
	if err != nil {
		message := "The file is not valid CSV."
		if parseErr, ok := errors.AsType[*csv.ParseError](err); ok {
			message = fmt.Sprintf("The file is not valid CSV: line %d has a misplaced or unclosed quote.", parseErr.Line)
		}
		return nil, []Issue{{Severity: "error", Code: "invalid_csv", Message: message}}
	}
	if len(rows) == 0 {
		return nil, nil
	}
	if index, ok := namedTableColumns(rows[0]); ok {
		return parseNamedTable(rows, index, unescapeFormula)
	}
	if isIncompleteTableHeader(rows[0]) {
		return nil, []Issue{missingColumnsIssue()}
	}
	start := 0
	if len(rows[0]) >= 2 && !startsWithLocalePair(rows[0]) {
		joined := strings.ToLower(strings.Join(rows[0], " "))
		if strings.Contains(joined, "source") || strings.Contains(joined, "locale") {
			start = 1
		}
	}
	if !csvHasFourColumnDataRows(rows, start) {
		if crowdin, skipped := parseCSVCrowdinTwoColumn(rows, unescapeFormula); len(crowdin) > 0 {
			return crowdin, skipped
		}
		if len(rows[0]) != 2 || !startsWithLocalePair(rows[0]) {
			return nil, []Issue{missingColumnsIssue()}
		}
	}
	candidates := make([]Candidate, 0, len(rows)-start)
	issues := issueList{}
	for i := start; i < len(rows); i++ {
		row := rows[i]
		rowNum := i + 1
		if len(row) < 4 {
			if len(row) == 3 && startsWithLocalePair(row) {
				issues.addIssue(missingTextIssue(rowNum))
			}
			continue
		}
		if isBlankRow(row) {
			continue
		}
		score := 100
		if len(row) > 4 {
			if n, parseErr := strconv.Atoi(strings.TrimSpace(row[4])); parseErr == nil {
				score = n
			}
		}
		sourceLocale, ok := parseCanonicalMemoryLocale(unescapeFormula(strings.TrimSpace(row[0])))
		if !ok {
			issues.addIssue(csvInvalidLocaleIssue(rowNum, "source", row[0]))
			continue
		}
		targetLocale, ok := parseCanonicalMemoryLocale(unescapeFormula(strings.TrimSpace(row[1])))
		if !ok {
			issues.addIssue(csvInvalidLocaleIssue(rowNum, "target", row[1]))
			continue
		}
		sourceText := unescapeFormula(row[2])
		targetText := unescapeFormula(row[3])
		if strings.TrimSpace(sourceText) == "" || strings.TrimSpace(targetText) == "" {
			issues.addIssue(missingTextIssue(rowNum))
			continue
		}
		candidates = append(candidates, Candidate{SourceLocale: sourceLocale, TargetLocale: targetLocale, SourceText: sourceText, TargetText: targetText, MatchScore: score, UnitIndex: rowNum})
	}
	return candidates, issues.result()
}

// tmxUnitAttributes holds the <tu> attributes ParseTMX keeps.
type tmxUnitAttributes struct {
	tuid      *string
	srclang   string
	createdAt *time.Time
	changedAt *time.Time
	createdBy string
	changedBy string
}

func readTMXUnitAttributes(start xml.StartElement) tmxUnitAttributes {
	var attrs tmxUnitAttributes
	for _, attr := range start.Attr {
		value := strings.TrimSpace(attr.Value)
		switch attr.Name.Local {
		case "tuid":
			if attr.Value != "" {
				tuid := attr.Value
				attrs.tuid = &tuid
			}
		case "srclang":
			if locale, ok := parseCanonicalMemoryLocale(value); ok {
				attrs.srclang = locale
			}
		case "creationdate":
			attrs.createdAt = parseTMXDate(value)
		case "changedate":
			attrs.changedAt = parseTMXDate(value)
		case "creationid":
			attrs.createdBy = value
		case "changeid":
			attrs.changedBy = value
		}
	}
	return attrs
}

// parseTMXDate reads a TMX date (YYYYMMDDThhmmssZ). Tools also write RFC 3339, so that is
// accepted too. Anything else is dropped.
func parseTMXDate(value string) *time.Time {
	if value == "" {
		return nil
	}
	for _, layout := range []string{editor_export.TMX_DATE_LAYOUT, time.RFC3339} {
		if parsed, err := time.Parse(layout, value); err == nil {
			utc := parsed.UTC()
			return &utc
		}
	}
	return nil
}

// ParseTMXReviewStatus maps an x-review-status prop to a memory entry review status. Unknown
// values return "" so the import's own status applies.
func ParseTMXReviewStatus(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case REVIEW_STATUS_APPROVED:
		return REVIEW_STATUS_APPROVED
	case REVIEW_STATUS_PENDING, "needs_review", "draft":
		return REVIEW_STATUS_PENDING
	case REVIEW_STATUS_REJECTED:
		return REVIEW_STATUS_REJECTED
	default:
		return ""
	}
}

func isTMXContextProp(propType string) bool {
	switch strings.ToLower(strings.TrimSpace(propType)) {
	case editor_export.TMX_CONTEXT_PROP_TYPE, "context":
		return true
	default:
		return false
	}
}

// ParseTMX reads TMX 1.4 translation units. A <tu> srclang overrides the header srclang
// (which may be *all*). Unit dates, authors, context and review-status props are kept on
// each candidate.
func ParseTMX(content string) ([]Candidate, []Issue, *string) {
	issues := issueList{}
	var headerSrclang *string
	candidates := []Candidate{}
	decoder := xml.NewDecoder(strings.NewReader(content))
	unitIndex := 0
	for {
		tok, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, []Issue{{Severity: "error", Code: "invalid_tmx", Message: "Unable to parse TMX content"}}, nil
		}
		start, ok := tok.(xml.StartElement)
		if !ok {
			continue
		}
		switch start.Name.Local {
		case "header":
			for _, attr := range start.Attr {
				if attr.Name.Local == "srclang" && attr.Value != "" {
					if value, ok := parseCanonicalMemoryLocale(attr.Value); ok {
						headerSrclang = &value
					}
				}
			}
		case "tu":
			unitIndex++
			unit := readTMXUnitAttributes(start)
			tuid := unit.tuid
			type tuv struct{ locale, text string }
			tuvs := []tuv{}
			depth := 1
			var currentLocale string
			var collecting bool
			var segment strings.Builder
			var propType string
			var collectingProp bool
			var prop strings.Builder
			var unitContext, unitReviewStatus, unitSegmentKey, unitProject string
			for depth > 0 {
				inner, innerErr := decoder.Token()
				if innerErr != nil {
					break
				}
				switch value := inner.(type) {
				case xml.StartElement:
					if collecting {
						if marker, ok := editor_export.InternalPlaceholderMarker(value); ok {
							// An inline tag from a Hyperlocalise export: keep its marker, not its display text.
							if decoder.Skip() != nil {
								depth = 0
								break
							}
							segment.WriteString(marker)
							continue
						}
					}
					depth++
					switch value.Name.Local {
					case "tuv":
						currentLocale = ""
						for _, attr := range value.Attr {
							if attr.Name.Local == "lang" {
								if locale, ok := parseCanonicalMemoryLocale(attr.Value); ok {
									currentLocale = locale
								}
							}
						}
					case "seg":
						collecting = true
						segment.Reset()
					case "prop":
						if !collecting {
							collectingProp = true
							propType = ""
							prop.Reset()
							for _, attr := range value.Attr {
								if attr.Name.Local == "type" {
									propType = attr.Value
								}
							}
						}
					}
				case xml.EndElement:
					if value.Name.Local == "seg" && collecting {
						tuvs = append(tuvs, tuv{locale: currentLocale, text: segment.String()})
						collecting = false
					}
					if value.Name.Local == "prop" && collectingProp {
						collectingProp = false
						text := strings.TrimSpace(prop.String())
						switch {
						case isTMXContextProp(propType) && unitContext == "":
							unitContext = text
						case strings.EqualFold(strings.TrimSpace(propType), editor_export.TMX_REVIEW_STATUS_PROP_TYPE):
							unitReviewStatus = ParseTMXReviewStatus(text)
						case strings.EqualFold(strings.TrimSpace(propType), editor_export.TMXStringKeyPropType):
							unitSegmentKey = text
						case strings.EqualFold(strings.TrimSpace(propType), editor_export.TMXProjectPropType):
							unitProject = text
						}
					}
					depth--
				case xml.CharData:
					if collecting {
						segment.Write(value)
					} else if collectingProp {
						prop.Write(value)
					}
				}
			}
			if len(tuvs) < 2 {
				idx := unitIndex
				issues.issues = append(issues.issues, Issue{Severity: "error", Code: "invalid_tu", Message: "Translation unit requires at least two tuv segments", UnitIndex: &idx, Tuid: tuid})
				continue
			}
			unitSrclang := unit.srclang
			if unitSrclang == "" && headerSrclang != nil {
				unitSrclang = *headerSrclang
			}
			source := tuvs[0]
			if unitSrclang != "" {
				for _, candidate := range tuvs {
					if strings.EqualFold(candidate.locale, unitSrclang) {
						source = candidate
						break
					}
				}
			}
			for _, target := range tuvs {
				if target.locale == source.locale && target.text == source.text {
					continue
				}
				if target.locale == "" || source.locale == "" {
					unit := unitIndex
					issues.addIssue(Issue{
						Severity: "warning", Code: "invalid_locale", UnitIndex: &unit, Tuid: tuid,
						Message: fmt.Sprintf("Skipping a translation of unit %d: its source or target does not name a valid language.", unitIndex),
					})
					continue
				}
				if strings.TrimSpace(target.text) == "" || strings.TrimSpace(source.text) == "" {
					unit := unitIndex
					issues.addIssue(Issue{
						Severity: "warning", Code: "missing_text", UnitIndex: &unit, Tuid: tuid,
						Message: fmt.Sprintf("Skipping the %s translation of unit %d: the source or target text is empty.", target.locale, unitIndex),
					})
					continue
				}
				var externalKey *string
				if tuid != nil {
					key := "tmx:" + *tuid + ":" + target.locale
					externalKey = &key
				}
				candidates = append(candidates, Candidate{
					SourceLocale: source.locale, TargetLocale: target.locale, SourceText: source.text, TargetText: target.text,
					MatchScore: 100, ExternalKey: externalKey, UnitIndex: unitIndex, Tuid: tuid,
					ReviewStatus: unitReviewStatus, Context: unitContext, SegmentKey: unitSegmentKey, Project: unitProject,
					CreatedAt: unit.createdAt, ChangedAt: unit.changedAt, CreatedBy: unit.createdBy, ChangedBy: unit.changedBy,
				})
			}
		}
	}
	return candidates, issues.result(), headerSrclang
}

// SerializeCSV writes the fixed CSV layout of the API exports. The status and context are last, so
// a script that reads the first five columns by position keeps working. Without them, an import
// could approve drafts and merge entries that differ only by context.
func SerializeCSV(rows []Candidate) ([]byte, error) {
	body, err := csvRecords(rows)
	if err != nil {
		return nil, err
	}
	return append([]byte(csvHeader), body...), nil
}

// csvHeader is the first line of SerializeCSV's layout, after a byte order mark.
const csvHeader = "\ufeffsource_locale,target_locale,source_text,target_text,match_score,review_status,context\r\n"

func csvRecords(rows []Candidate) ([]byte, error) {
	var buffer bytes.Buffer
	writer := csv.NewWriter(&buffer)
	writer.UseCRLF = true
	for _, row := range rows {
		if err := writer.Write([]string{escapeFormula(row.SourceLocale), escapeFormula(row.TargetLocale), escapeFormula(row.SourceText), escapeFormula(row.TargetText), strconv.Itoa(row.MatchScore), row.ReviewStatus, escapeFormula(row.Context)}); err != nil {
			return nil, err
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, err
	}
	return buffer.Bytes(), nil
}

// SerializeTMX writes TMX with the fields exports had before the metadata option: no string key or
// project.
func SerializeTMX(rows []Candidate) []byte {
	return serializeTMXWithMetadata(withoutStringMetadata(rows))
}

func withoutStringMetadata(rows []Candidate) []Candidate {
	plain := make([]Candidate, len(rows))
	for index, row := range rows {
		row.SegmentKey, row.Project = "", ""
		plain[index] = row
	}
	return plain
}

// serializeTMXWithMetadata writes the rows as they are. A row without an external key gets no
// tuid: a made-up one would match unrelated entries when the file is imported again.
func serializeTMXWithMetadata(rows []Candidate) []byte {
	return editor_export.SerializeTMX(tmxRows(rows))
}

func tmxRows(rows []Candidate) []editor_export.Row {
	exportRows := make([]editor_export.Row, 0, len(rows))
	for _, row := range rows {
		key := ""
		if row.ExternalKey != nil {
			key = *row.ExternalKey
		}
		exportRows = append(exportRows, editor_export.Row{
			Key: key, SourceLocale: row.SourceLocale, TargetLocale: row.TargetLocale,
			SourceText: row.SourceText, TargetText: row.TargetText, TMX: tmxUnitMetadata(row),
		})
	}
	return exportRows
}

// tmxUnitMetadata is the TMX metadata written for an exported entry. Approved is the default
// status, so only other statuses are written as a prop.
func tmxUnitMetadata(row Candidate) *editor_export.TMXUnitMetadata {
	meta := &editor_export.TMXUnitMetadata{
		CreatedBy: row.CreatedBy, ChangedBy: row.ChangedBy, Context: row.Context,
		StringKey: row.SegmentKey, Project: row.Project,
	}
	if row.CreatedAt != nil {
		meta.CreatedAt = *row.CreatedAt
	}
	if row.ChangedAt != nil {
		meta.ChangedAt = *row.ChangedAt
	}
	if row.ReviewStatus != "" && row.ReviewStatus != REVIEW_STATUS_APPROVED {
		meta.ReviewStatus = row.ReviewStatus
	}
	return meta
}

func escapeFormula(value string) string {
	if strings.HasPrefix(value, FormulaEscapePrefix) || csvsafe.HasFormulaTrigger(value) {
		return FormulaEscapePrefix + value
	}
	return value
}

func unescapeFormula(value string) string {
	if !strings.HasPrefix(value, FormulaEscapePrefix) {
		return value
	}
	rest := strings.TrimPrefix(value, FormulaEscapePrefix)
	if strings.HasPrefix(rest, FormulaEscapePrefix) || csvsafe.HasFormulaTrigger(rest) {
		return rest
	}
	return value
}
