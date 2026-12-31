// Package glossaryexport serializes a glossary's concepts and terms as CSV, TBX-Basic, or XLSX.
// go-svc and the public API share it so both produce the same files.
package glossaryexport

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/csv"
	"encoding/json"
	"encoding/xml"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/xuri/excelize/v2"
)

type Concept struct {
	ID           string
	PrimaryTerm  string
	Subject      string
	Definition   string
	Translatable bool
	Note         string
	URL          *string
	Figure       *string
	// Picture is the file of a figure that is stored with the glossary, once LoadPictures read it.
	Picture   *glossarypicture.Picture
	CreatedAt time.Time
	UpdatedAt time.Time
	Terms     []Term
}

type Term struct {
	ID            string
	ConceptID     string
	Locale        string
	Term          string
	Description   string
	Note          string
	PartOfSpeech  string
	Gender        *string
	TermType      *string
	URL           *string
	Lemma         *string
	Status        string
	CaseSensitive bool
	Forbidden     bool
	Provenance    string
	ReviewStatus  string
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

// LoadPictures reads the files of the concepts' pictures, which only TBX holds. It returns how many
// it left out (glossarypicture.LoadForExport).
func LoadPictures(ctx context.Context, db glossarypicture.DB, objects *objectstore.Registry, organizationID, glossaryID string, concepts []Concept) (int, error) {
	figures := make([]string, 0)
	for _, concept := range concepts {
		if concept.Figure != nil {
			figures = append(figures, *concept.Figure)
		}
	}
	pictures, leftOut, err := glossarypicture.LoadForExport(ctx, db, objects, organizationID, glossaryID, figures)
	if err != nil {
		return 0, err
	}
	for i := range concepts {
		if picture, ok := pictures[stringOrEmpty(concepts[i].Figure)]; ok {
			concepts[i].Picture = &picture
		}
	}
	return leftOut, nil
}

var CSVHeaders = []string{
	"conceptId", "termId", "locale", "term", "primaryTerm", "subject", "definition", "translatable",
	"conceptNote", "conceptUrl", "figure", "description", "termNote", "partOfSpeech", "gender",
	"termType", "termUrl", "lemma", "status", "caseSensitive", "forbidden", "provenance", "reviewStatus",
	"createdAt", "updatedAt",
}

const CSVFormulaEscapePrefix = "__HYPERLOCALISE_CSV_FORMULA__"

func EscapeCSVFormula(value string) string {
	if strings.HasPrefix(value, CSVFormulaEscapePrefix) || csvsafe.HasFormulaTrigger(value) {
		return CSVFormulaEscapePrefix + value
	}
	return value
}

func UnescapeCSVFormula(value string) string {
	if !strings.HasPrefix(value, CSVFormulaEscapePrefix) {
		return value
	}
	escaped := strings.TrimPrefix(value, CSVFormulaEscapePrefix)
	if strings.HasPrefix(escaped, CSVFormulaEscapePrefix) || csvsafe.HasFormulaTrigger(escaped) {
		return escaped
	}
	return value
}

func SerializeCSV(concepts []Concept) ([]byte, error) {
	termCount := 0
	for _, c := range concepts {
		termCount += len(c.Terms)
	}

	var buf bytes.Buffer
	// BOLT OPTIMIZATION: Pre-grow buffer based on estimated CSV size per term.
	buf.Grow(300 + termCount*250)
	buf.WriteString("\ufeff")

	w := csv.NewWriter(&buf)
	w.UseCRLF = true
	if err := w.Write(CSVHeaders); err != nil {
		return nil, err
	}

	// BOLT OPTIMIZATION: Reuse a single 25-element row slice and replace fmt.Sprintf
	// with boolToString to eliminate per-term slice and formatting allocations.
	row := make([]string, 25)
	for _, concept := range concepts {
		translatableStr := boolToString(concept.Translatable)
		conceptID := EscapeCSVFormula(concept.ID)
		primaryTerm := EscapeCSVFormula(concept.PrimaryTerm)
		subject := EscapeCSVFormula(concept.Subject)
		definition := EscapeCSVFormula(concept.Definition)
		conceptNote := EscapeCSVFormula(concept.Note)
		conceptURL := EscapeCSVFormula(stringOrEmpty(concept.URL))
		conceptFigure := EscapeCSVFormula(stringOrEmpty(concept.Figure))

		for _, term := range concept.Terms {
			row[0] = conceptID
			row[1] = EscapeCSVFormula(term.ID)
			row[2] = EscapeCSVFormula(term.Locale)
			row[3] = EscapeCSVFormula(term.Term)
			row[4] = primaryTerm
			row[5] = subject
			row[6] = definition
			row[7] = translatableStr
			row[8] = conceptNote
			row[9] = conceptURL
			row[10] = conceptFigure
			row[11] = EscapeCSVFormula(term.Description)
			row[12] = EscapeCSVFormula(term.Note)
			row[13] = EscapeCSVFormula(term.PartOfSpeech)
			row[14] = EscapeCSVFormula(stringOrEmpty(term.Gender))
			row[15] = EscapeCSVFormula(stringOrEmpty(term.TermType))
			row[16] = EscapeCSVFormula(stringOrEmpty(term.URL))
			row[17] = EscapeCSVFormula(stringOrEmpty(term.Lemma))
			row[18] = EscapeCSVFormula(term.Status)
			row[19] = boolToString(term.CaseSensitive)
			row[20] = boolToString(term.Forbidden)
			row[21] = EscapeCSVFormula(term.Provenance)
			row[22] = EscapeCSVFormula(term.ReviewStatus)
			row[23] = formatTime(term.CreatedAt)
			row[24] = formatTime(term.UpdatedAt)

			if err := w.Write(row); err != nil {
				return nil, err
			}
		}
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

func boolToString(v bool) string {
	if v {
		return "true"
	}
	return "false"
}

func stringOrEmpty(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

// SerializeTBX writes the concepts as TBX-Basic. The pictures that LoadPictures read go inside the
// document, so it needs no other file.
func SerializeTBX(sourceLocale, name string, concepts []Concept) ([]byte, error) {
	termCount := 0
	for _, c := range concepts {
		termCount += len(c.Terms)
	}
	pictureBytes, counted := 0, map[string]bool{}
	for _, concept := range concepts {
		if id := stringOrEmpty(concept.Figure); concept.Picture != nil && !counted[id] {
			counted[id] = true
			pictureBytes += base64.StdEncoding.EncodedLen(len(concept.Picture.Content)) + 250
		}
	}
	var b strings.Builder
	b.Grow(len(concepts)*250 + termCount*150 + pictureBytes + 300)

	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<tbx xmlns="urn:iso:std:iso:30042:ed-2" style="dca" type="TBX-Basic" xml:lang="`)
	b.WriteString(XMLEscape(sourceLocale))
	b.WriteString(`">` + "\n")
	b.WriteString(`  <tbxHeader><fileDesc><titleStmt><title>`)
	b.WriteString(XMLEscape(name))
	b.WriteString(`</title></titleStmt><sourceDesc><p>Exported from Hyperlocalise</p></sourceDesc></fileDesc></tbxHeader>` + "\n")
	b.WriteString(`  <text><body>` + "\n")
	for _, concept := range concepts {
		b.WriteString(`    <conceptEntry id="c-`)
		b.WriteString(XMLEscape(concept.ID))
		b.WriteString(`">` + "\n")
		if concept.Subject != "" {
			b.WriteString(`      <descrip type="subjectField">`)
			b.WriteString(XMLEscape(concept.Subject))
			b.WriteString(`</descrip>` + "\n")
		}
		if concept.Definition != "" {
			b.WriteString(`      <descrip type="definition">`)
			b.WriteString(XMLEscape(concept.Definition))
			b.WriteString(`</descrip>` + "\n")
		}
		if note := strings.TrimSpace(concept.Note); note != "" {
			b.WriteString(`      <note>`)
			b.WriteString(XMLEscape(note))
			b.WriteString(`</note>` + "\n")
		}
		writeTBXFigure(&b, concept)
		byLocale := make(map[string][]Term, len(concept.Terms))
		order := make([]string, 0, len(concept.Terms))
		for _, term := range concept.Terms {
			terms, ok := byLocale[term.Locale]
			if !ok {
				order = append(order, term.Locale)
			}
			byLocale[term.Locale] = append(terms, term)
		}
		for _, locale := range order {
			b.WriteString(`      <langSec xml:lang="`)
			b.WriteString(XMLEscape(locale))
			b.WriteString(`">` + "\n")
			for _, term := range byLocale[locale] {
				b.WriteString(`        <termSec id="t-`)
				b.WriteString(XMLEscape(term.ID))
				b.WriteString(`"><term>`)
				b.WriteString(XMLEscape(term.Term))
				b.WriteString(`</term>`)
				writeTBXTermFields(&b, term)
				b.WriteString(`</termSec>` + "\n")
			}
			b.WriteString(`      </langSec>` + "\n")
		}
		b.WriteString(`    </conceptEntry>` + "\n")
	}
	b.WriteString(`  </body>`)
	if err := writeTBXPictures(&b, concepts); err != nil {
		return nil, err
	}
	b.WriteString(`</text>` + "\n</tbx>\n")
	return []byte(b.String()), nil
}

// writeTBXFigure points a concept to its picture: one of the document's own (writeTBXPictures), or a
// reference to something elsewhere. A stored picture that is not in the document keeps its id, so
// that importing the file back into the same glossary keeps the picture.
func writeTBXFigure(b *strings.Builder, concept Concept) {
	figure := stringOrEmpty(concept.Figure)
	switch {
	case figure == "":
	case glossarypicture.IsFileID(figure):
		name := "picture"
		if concept.Picture != nil {
			name = concept.Picture.Filename
		}
		b.WriteString(`      <descrip type="figure" target="` + XMLEscape(figure) + `">`)
		b.WriteString(XMLEscape(name))
		b.WriteString(`</descrip>` + "\n")
	default:
		b.WriteString(`      <xref type="xGraphic" target="` + XMLEscape(figure) + `">`)
		b.WriteString(XMLEscape(figure))
		b.WriteString(`</xref>` + "\n")
	}
}

// writeTBXPictures writes the pictures after the entries, each once, in the order of the concepts.
func writeTBXPictures(b *strings.Builder, concepts []Concept) error {
	written := map[string]bool{}
	for _, concept := range concepts {
		id, picture := stringOrEmpty(concept.Figure), concept.Picture
		if picture == nil || written[id] {
			continue
		}
		if len(written) == 0 {
			b.WriteString("\n" + `  <back><refObjectSec type="binaryData">` + "\n")
		}
		written[id] = true
		b.WriteString(`    <refObject id="` + XMLEscape(id) + `"><item type="codePage">base64</item><item type="format">`)
		b.WriteString(XMLEscape(picture.ContentType))
		b.WriteString(`</item><item type="data">`)
		encoder := base64.NewEncoder(base64.StdEncoding, b)
		if _, err := encoder.Write(picture.Content); err != nil {
			return err
		}
		if err := encoder.Close(); err != nil {
			return err
		}
		b.WriteString(`</item></refObject>` + "\n")
	}
	if len(written) > 0 {
		b.WriteString(`  </refObjectSec></back>`)
	}
	return nil
}

// TBX-Basic administrativeStatus values (the only ones its DCA schematron allows).
const (
	tbxPreferredTerm  = "preferredTerm-admn-sts"
	tbxAdmittedTerm   = "admittedTerm-admn-sts"
	tbxDeprecatedTerm = "deprecatedTerm-admn-sts"
	tbxSupersededTerm = "supersededTerm-admn-sts"
)

// tbxAdministrativeStatus maps a term's linguistic status to TBX-Basic. Draft and unknown
// statuses have no TBX-Basic value and return "".
func tbxAdministrativeStatus(status string) string {
	switch status {
	case "preferred":
		return tbxPreferredTerm
	case "admitted":
		return tbxAdmittedTerm
	case "not_recommended":
		return tbxDeprecatedTerm
	case "obsolete":
		return tbxSupersededTerm
	default:
		return ""
	}
}

// TBX-Basic picklist values for partOfSpeech, grammaticalGender and termType.
var (
	tbxPartsOfSpeech = map[string]string{
		"adjective": "adjective", "adverb": "adverb", "noun": "noun", "verb": "verb",
		"proper noun": "properNoun", "propernoun": "properNoun",
	}
	tbxGenders   = map[string]string{"masculine": "masculine", "feminine": "feminine", "neuter": "neuter", "other": "other"}
	tbxTermTypes = map[string]string{
		"full form": "fullForm", "fullform": "fullForm", "acronym": "acronym", "abbreviation": "abbreviation",
		"short form": "shortForm", "shortform": "shortForm", "variant": "variant", "phrase": "phrase",
	}
)

// TBX_PICKLIST_OTHER is the TBX-Basic value for a part of speech or gender outside its picklist.
const TBX_PICKLIST_OTHER = "other"

// tbxPicklistValue maps an app value to a TBX-Basic picklist value. exact is false when the
// TBX value loses information, so the caller also keeps the app value in a label.
func tbxPicklistValue(picklist map[string]string, value, fallback string) (tbxValue string, exact bool) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return "", true
	}
	if mapped, ok := picklist[strings.ToLower(trimmed)]; ok {
		return mapped, mapped == trimmed
	}
	return fallback, false
}

// writeTBXTermFields writes a term's TBX-Basic fields: part of speech, grammatical gender, term
// type and administrative status as termNotes, the description as a context descrip, and the
// note.
//
// A forbidden term is written as administrativeStatus deprecatedTerm-admn-sts, the TBX-Basic way
// to say "do not use", so other tools see it. TBX-Basic has no forbidden, draft or approval
// category and only short picklists for part of speech and term type, so exact values it cannot
// carry also go in the note as labels ("[Hyperlocalise::key]::<json>"), the same convention the
// web app's TBX exporter uses. Our TBX importers read those labels back, so export then import
// keeps every value.
func writeTBXTermFields(b *strings.Builder, term Term) {
	labels := make([]string, 0, 6)
	writeTermNote := func(noteType, value string) {
		b.WriteString(`<termNote type="` + noteType + `">`)
		b.WriteString(XMLEscape(value))
		b.WriteString(`</termNote>`)
	}
	if value, exact := tbxPicklistValue(tbxPartsOfSpeech, term.PartOfSpeech, TBX_PICKLIST_OTHER); value != "" {
		writeTermNote("partOfSpeech", value)
		if !exact {
			labels = append(labels, tbxLabel("partOfSpeech", strings.TrimSpace(term.PartOfSpeech)))
		}
	}
	if term.Gender != nil {
		if value, exact := tbxPicklistValue(tbxGenders, *term.Gender, TBX_PICKLIST_OTHER); value != "" {
			writeTermNote("grammaticalGender", value)
			if !exact {
				labels = append(labels, tbxLabel("gender", strings.TrimSpace(*term.Gender)))
			}
		}
	}
	if term.TermType != nil {
		if value, exact := tbxPicklistValue(tbxTermTypes, *term.TermType, ""); value != "" {
			writeTermNote("termType", value)
			if !exact {
				labels = append(labels, tbxLabel("termType", strings.TrimSpace(*term.TermType)))
			}
		} else if strings.TrimSpace(*term.TermType) != "" {
			labels = append(labels, tbxLabel("termType", strings.TrimSpace(*term.TermType)))
		}
	}
	adminStatus := tbxAdministrativeStatus(term.Status)
	if term.Forbidden {
		adminStatus = tbxDeprecatedTerm
	}
	if adminStatus != "" {
		writeTermNote("administrativeStatus", adminStatus)
	}
	if description := strings.TrimSpace(term.Description); description != "" {
		b.WriteString(`<descrip type="context">`)
		b.WriteString(XMLEscape(description))
		b.WriteString(`</descrip>`)
	}
	if term.Status != "" && (adminStatus == "" || tbxAdministrativeStatus(term.Status) != adminStatus) {
		labels = append(labels, tbxLabel("status", term.Status))
	}
	if term.Forbidden {
		labels = append(labels, `[Hyperlocalise::forbidden]::true`)
	}
	if term.ReviewStatus != "" {
		labels = append(labels, tbxLabel("reviewStatus", term.ReviewStatus))
	}
	if term.URL != nil && strings.TrimSpace(*term.URL) != "" {
		labels = append(labels, tbxLabel("url", strings.TrimSpace(*term.URL)))
	}
	if term.Lemma != nil && strings.TrimSpace(*term.Lemma) != "" {
		labels = append(labels, tbxLabel("lemma", strings.TrimSpace(*term.Lemma)))
	}
	lines := labels
	if note := strings.TrimSpace(term.Note); note != "" {
		lines = append([]string{escapeTBXNoteLabels(note)}, labels...)
	}
	if len(lines) == 0 {
		return
	}
	b.WriteString(`<note>`)
	b.WriteString(XMLEscape(strings.Join(lines, "\n")))
	b.WriteString(`</note>`)
}

// escapeTBXNoteLabels prefixes user note lines that look like labels with a backslash, so
// ParseTBXTermNote reads them back as note text.
func escapeTBXNoteLabels(note string) string {
	lines := strings.Split(note, "\n")
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), tbxLabelPrefix) {
			lines[i] = `\` + strings.TrimSpace(line)
		}
	}
	return strings.Join(lines, "\n")
}

func tbxLabel(key, value string) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		encoded = []byte(strconv.Quote(value))
	}
	return "[Hyperlocalise::" + key + "]::" + string(encoded)
}

const tbxLabelPrefix = "[Hyperlocalise::"

// TBXTermLabels holds the term values a TBX note carries as Hyperlocalise labels. A nil field
// means the note had no label for it.
type TBXTermLabels struct {
	Status        *string
	ReviewStatus  *string
	Forbidden     *bool
	CaseSensitive *bool
	// PartOfSpeech, Gender and TermType are the exact values when the TBX-Basic termNote
	// could only approximate them; URL and Lemma have no TBX-Basic field.
	PartOfSpeech *string
	Gender       *string
	TermType     *string
	URL          *string
	Lemma        *string
}

// ParseTBXTermNote splits a TBX term note into its Hyperlocalise labels and the remaining note
// text. Lines escaped with a leading backslash (how the web exporter kept user text that looked
// like a label) are user text. Labels this package does not read are dropped: they are
// Hyperlocalise bookkeeping such as IDs and timestamps, not part of the note.
func ParseTBXTermNote(note string) (TBXTermLabels, string) {
	var labels TBXTermLabels
	if !strings.Contains(note, tbxLabelPrefix) {
		return labels, strings.TrimSpace(note)
	}
	plain := make([]string, 0, 4)
	for line := range strings.SplitSeq(note, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, `\`+tbxLabelPrefix) {
			plain = append(plain, line[1:])
			continue
		}
		key, raw, ok := parseTBXLabel(line)
		if !ok {
			plain = append(plain, line)
			continue
		}
		switch key {
		case "status":
			labels.Status = tbxLabelString(raw)
		case "reviewStatus":
			labels.ReviewStatus = tbxLabelString(raw)
		case "forbidden":
			labels.Forbidden = tbxLabelBool(raw)
		case "caseSensitive":
			labels.CaseSensitive = tbxLabelBool(raw)
		case "partOfSpeech":
			labels.PartOfSpeech = tbxLabelString(raw)
		case "gender":
			labels.Gender = tbxLabelString(raw)
		case "termType":
			labels.TermType = tbxLabelString(raw)
		case "url":
			labels.URL = tbxLabelString(raw)
		case "lemma":
			labels.Lemma = tbxLabelString(raw)
		}
	}
	return labels, strings.Join(plain, "\n")
}

func parseTBXLabel(line string) (key, raw string, ok bool) {
	rest, found := strings.CutPrefix(line, tbxLabelPrefix)
	if !found {
		return "", "", false
	}
	key, raw, found = strings.Cut(rest, "]::")
	if !found || key == "" || strings.Contains(key, "]") {
		return "", "", false
	}
	return key, raw, true
}

func tbxLabelString(raw string) *string {
	var value string
	if err := json.Unmarshal([]byte(raw), &value); err != nil {
		value = raw
	}
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	return &value
}

func tbxLabelBool(raw string) *bool {
	var value bool
	if err := json.Unmarshal([]byte(raw), &value); err != nil {
		return nil
	}
	return &value
}

func XMLEscape(s string) string {
	if isXMLPlainText(s) {
		return s
	}
	var b strings.Builder
	if err := xml.EscapeText(&b, []byte(s)); err != nil {
		return s
	}
	return b.String()
}

// isXMLPlainText reports whether s can be copied into TBX without escaping.
// Markup characters and code points outside the XML 1.0 Char production
// (including invalid UTF-8) take the xml.EscapeText path so illegal
// controls become U+FFFD.
func isXMLPlainText(s string) bool {
	if strings.ContainsAny(s, "<>&'\"\r") {
		return false
	}
	for i := 0; i < len(s); {
		size := xmlCharSize(s, i)
		if size <= 0 {
			return false
		}
		i += size
	}
	return true
}

func xmlCharSize(s string, i int) int {
	c := s[i]
	if c < utf8.RuneSelf {
		if c == '\t' || c == '\n' || c >= 0x20 {
			return 1
		}
		return 0
	}
	r, size := utf8.DecodeRuneInString(s[i:])
	if r == utf8.RuneError && size == 1 {
		return 0
	}
	if !isXMLCharacterRange(r) {
		return 0
	}
	return size
}

func isXMLCharacterRange(r rune) bool {
	return r == 0x09 ||
		r == 0x0A ||
		r == 0x0D ||
		r >= 0x20 && r <= 0xD7FF ||
		r >= 0xE000 && r <= 0xFFFD ||
		r >= 0x10000 && r <= 0x10FFFF
}

func SerializeXLSX(concepts []Concept) ([]byte, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	conceptsSheet := "Concepts"
	termsSheet := "Terms"
	_ = f.SetSheetName("Sheet1", conceptsSheet)
	if _, err := f.NewSheet(termsSheet); err != nil {
		return nil, err
	}

	conceptsWriter, err := f.NewStreamWriter(conceptsSheet)
	if err != nil {
		return nil, err
	}
	termsWriter, err := f.NewStreamWriter(termsSheet)
	if err != nil {
		return nil, err
	}

	conceptHeaders := []any{"conceptId", "primaryTerm", "subject", "definition", "translatable", "note", "url", "figure"}
	termHeaders := []any{"conceptId", "termId", "locale", "term", "description", "note", "partOfSpeech", "gender", "termType", "status", "caseSensitive", "forbidden", "provenance", "reviewStatus"}

	if err := conceptsWriter.SetRow("A1", conceptHeaders); err != nil {
		return nil, err
	}
	if err := termsWriter.SetRow("A1", termHeaders); err != nil {
		return nil, err
	}

	termRow := 2
	for i, concept := range concepts {
		row := i + 2
		conceptCell := "A" + strconv.Itoa(row)
		conceptValues := []any{concept.ID, concept.PrimaryTerm, concept.Subject, concept.Definition, concept.Translatable, concept.Note, stringOrEmpty(concept.URL), stringOrEmpty(concept.Figure)}
		if err := conceptsWriter.SetRow(conceptCell, conceptValues); err != nil {
			return nil, err
		}

		for _, term := range concept.Terms {
			termCell := "A" + strconv.Itoa(termRow)
			termValues := []any{concept.ID, term.ID, term.Locale, term.Term, term.Description, term.Note, term.PartOfSpeech, stringOrEmpty(term.Gender), stringOrEmpty(term.TermType), term.Status, term.CaseSensitive, term.Forbidden, term.Provenance, term.ReviewStatus}
			if err := termsWriter.SetRow(termCell, termValues); err != nil {
				return nil, err
			}
			termRow++
		}
	}

	if err := conceptsWriter.Flush(); err != nil {
		return nil, err
	}
	if err := termsWriter.Flush(); err != nil {
		return nil, err
	}

	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// Slug turns a glossary or memory name into a download file name.
func Slug(name string) string {
	slug := strings.TrimSpace(name)
	var b strings.Builder
	for _, r := range slug {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '.', r == '-':
			b.WriteRune(r)
		case r == ' ':
			b.WriteByte('-')
		default:
			b.WriteByte('-')
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return "glossary"
	}
	return out
}

// formatTime matches go-svc's formatGlossaryTime: microseconds, like PostgreSQL timestamptz.
func formatTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000000Z")
}
