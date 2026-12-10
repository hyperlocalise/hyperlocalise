package translationfileparser

import (
	"archive/zip"
	"bytes"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// docx-repeated-paragraphs.docx is an FAQ whose paragraphs repeat across four sections:
//
//	#1–7    reference copies: a question, three answer paragraphs, three bold-labelled list items
//	#8      an image paragraph, which is not an entry
//	#9–15   the same text split across runs with revision ids
//	#16–22  the same text with invisible run attributes (w:lang, w:noProof, rFonts hint, kern)
//	#23–26  plain copies of the question and answers
//	#27–29  the same labels in italic, as a hyperlink, and in bold red
//	#30–31  an answer as Heading3 and as a fully bold paragraph
const docxRepeatedParagraphsFixture = "docx-repeated-paragraphs.docx"

func readDOCXRepeatedParagraphs(t *testing.T) map[int]OOXMLEntry {
	t.Helper()
	content, err := os.ReadFile(filepath.Join("testdata", "ooxml", docxRepeatedParagraphsFixture))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	entries, err := ReadDOCXEntries(content)
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}
	return docxEntriesByParagraph(t, entries)
}

func docxEntriesByParagraph(t *testing.T, entries []OOXMLEntry) map[int]OOXMLEntry {
	t.Helper()
	byIndex := make(map[int]OOXMLEntry, len(entries))
	for _, entry := range entries {
		part, index, ok := strings.Cut(entry.Key, ooxmlKeySeparator)
		if !ok || part != "word/document.xml" {
			t.Fatalf("unexpected key %q", entry.Key)
		}
		n, err := strconv.Atoi(index)
		if err != nil {
			t.Fatalf("unexpected key %q", entry.Key)
		}
		byIndex[n] = entry
	}
	return byIndex
}

// docxRepetitionIdentity is what makes two Office strings the same repetition: the text with
// its placeholders, and what each placeholder stands for. Placeholders record only their
// position, so a bold label and an italic one share text but not inline tags.
func docxRepetitionIdentity(entry OOXMLEntry) string {
	names := make([]string, 0, len(entry.InlineTags))
	for name := range entry.InlineTags {
		names = append(names, name)
	}
	slices.Sort(names)
	var b strings.Builder
	b.WriteString(entry.Text)
	for _, name := range names {
		b.WriteString("\x1f" + name + "=" + entry.InlineTags[name])
	}
	return b.String()
}

// readableOOXML swaps each placeholder for {o0}, {c0} or {a0}.
func readableOOXML(text string) string {
	return ooxmlTokenPattern.ReplaceAllStringFunc(text, func(raw string) string {
		match := ooxmlTokenPattern.FindStringSubmatch(raw)
		kind, index, ok := decodeOOXMLToken(match[1])
		if !ok {
			return raw
		}
		return "{" + string(kind) + strconv.Itoa(index) + "}"
	})
}

func TestDOCXRepeatedParagraphsSkipImageAndNumbering(t *testing.T) {
	entries := readDOCXRepeatedParagraphs(t)
	if len(entries) != 31 {
		t.Fatalf("got %d entries, want 31", len(entries))
	}
	if entry, ok := entries[8]; ok {
		t.Fatalf("image paragraph became an entry: %q", readableOOXML(entry.Text))
	}
	for index, entry := range entries {
		if strings.HasPrefix(entry.Text, "1.") {
			t.Fatalf("#%d carries list numbering: %q", index, entry.Text)
		}
	}
}

func TestDOCXRepeatedParagraphsWithSameVisibleFormattingRepeat(t *testing.T) {
	entries := readDOCXRepeatedParagraphs(t)
	groups := []struct {
		name    string
		indexes []int
	}{
		{"question", []int{1, 9, 16, 23}},
		{"delay answer", []int{2, 10, 17, 24}},
		// #30 is a Heading3 and #31 is bold throughout: paragraph formatting is not inline.
		{"working days answer", []int{3, 11, 18, 25, 30, 31}},
		{"contact answer", []int{4, 12, 19, 26}},
		{"proof of payment label", []int{5, 13, 20}},
		{"bank statement label", []int{6, 14, 21}},
		{"screen recording label", []int{7, 15, 22}},
	}
	for _, group := range groups {
		t.Run(group.name, func(t *testing.T) {
			first := entries[group.indexes[0]]
			want := docxRepetitionIdentity(first)
			for _, index := range group.indexes[1:] {
				if got := docxRepetitionIdentity(entries[index]); got != want {
					t.Errorf("#%d does not repeat #%d\n got: %q\nwant: %q",
						index, group.indexes[0], readableOOXML(got), readableOOXML(want))
				}
			}
		})
	}
}

func TestDOCXRepeatedParagraphsWithDifferentInlineFormattingStayApart(t *testing.T) {
	entries := readDOCXRepeatedParagraphs(t)
	pairs := []struct {
		name          string
		bold, variant int
		tag           string
	}{
		{"italic label", 5, 27, "<i>"},
		{"hyperlinked label", 6, 28, "<a rStyle=Hyperlink>"},
		{"red bold label", 7, 29, "<b color=C00000>"},
	}
	for _, pair := range pairs {
		t.Run(pair.name, func(t *testing.T) {
			if entries[pair.bold].Text != entries[pair.variant].Text {
				t.Fatalf("#%d and #%d should share text", pair.variant, pair.bold)
			}
			if docxRepetitionIdentity(entries[pair.bold]) == docxRepetitionIdentity(entries[pair.variant]) {
				t.Errorf("#%d repeats bold #%d: %q", pair.variant, pair.bold, readableOOXML(entries[pair.variant].Text))
			}
			if got := entries[pair.variant].InlineTags["HLOXPH_6F30_0"]; got != pair.tag {
				t.Errorf("#%d opening tag = %q, want %q", pair.variant, got, pair.tag)
			}
			if got := entries[pair.bold].InlineTags["HLOXPH_6F30_0"]; got != "<b>" {
				t.Errorf("#%d opening tag = %q, want <b>", pair.bold, got)
			}
		})
	}
}

func TestDOCXRepeatedParagraphsKeepLabelsAsTags(t *testing.T) {
	entries := readDOCXRepeatedParagraphs(t)
	labels := map[int]string{
		5: "Proof of payment:", 13: "Proof of payment:", 20: "Proof of payment:", 27: "Proof of payment:",
		6: "Bank statement:", 14: "Bank statement:", 21: "Bank statement:", 28: "Bank statement:",
		7: "Screen recording:", 15: "Screen recording:", 22: "Screen recording:", 29: "Screen recording:",
	}
	for index, label := range labels {
		got := readableOOXML(entries[index].Text)
		if !strings.HasPrefix(got, "{o0}"+label+"{c0} ") || strings.Count(got, "{") != 2 {
			t.Errorf("#%d label is not one tag pair: %q", index, got)
		}
	}
}

// A translation saved once and written to every copy must come back with the same text and
// the label formatting each copy had.
func TestDOCXRepeatedParagraphsRoundTripEveryCopy(t *testing.T) {
	content, err := os.ReadFile(filepath.Join("testdata", "ooxml", docxRepeatedParagraphsFixture))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	source := readDOCXRepeatedParagraphs(t)
	translations := map[string]string{
		"{o0}Proof of payment:{c0} A screenshot or receipt confirming a successful transfer.": "{o0}Preuve de paiement :{c0} Une capture d'écran ou un reçu confirmant le virement.",
		"{o0}Bank statement:{c0} A PDF statement showing the transfer.":                       "{o0}Relevé bancaire :{c0} Un relevé PDF montrant le virement.",
	}
	values := map[string]string{}
	for _, entry := range source {
		if template, ok := translations[readableOOXML(entry.Text)]; ok {
			values[entry.Key] = expandOOXMLTemplate(t, entry.Text, template)
		}
	}
	out, err := MarshalDOCX(content, values)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	written, err := ReadDOCXEntries(out)
	if err != nil {
		t.Fatalf("read written entries: %v", err)
	}
	got := docxEntriesByParagraph(t, written)
	for index, want := range map[int]string{
		5:  "{o0}Preuve de paiement :{c0} Une capture d'écran ou un reçu confirmant le virement.",
		13: "{o0}Preuve de paiement :{c0} Une capture d'écran ou un reçu confirmant le virement.",
		20: "{o0}Preuve de paiement :{c0} Une capture d'écran ou un reçu confirmant le virement.",
		27: "{o0}Preuve de paiement :{c0} Une capture d'écran ou un reçu confirmant le virement.",
		6:  "{o0}Relevé bancaire :{c0} Un relevé PDF montrant le virement.",
		28: "{o0}Relevé bancaire :{c0} Un relevé PDF montrant le virement.",
	} {
		if text := readableOOXML(got[index].Text); text != want {
			t.Errorf("#%d after round trip\n got: %q\nwant: %q", index, text, want)
		}
	}
	// The italic copy (#27) and the hyperlinked copy (#28) got the bold copies' translation:
	// their own formatting must survive it.
	document := string(readDOCXPart(t, out, "word/document.xml"))
	for _, marker := range []string{`<w:i/>`, `r:id="rId11"`} {
		if !strings.Contains(document, marker) {
			t.Errorf("written document lost %s", marker)
		}
	}
}

func readDOCXPart(t *testing.T, content []byte, name string) []byte {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(content), int64(len(content)))
	if err != nil {
		t.Fatalf("open package: %v", err)
	}
	file, err := archive.Open(name)
	if err != nil {
		t.Fatalf("open %s: %v", name, err)
	}
	defer func() { _ = file.Close() }()
	data, err := io.ReadAll(file)
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	return data
}
