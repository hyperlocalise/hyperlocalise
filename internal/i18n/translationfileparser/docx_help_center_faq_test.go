package translationfileparser

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// docx-help-center-faq.{zh,en}.docx is a 54-paragraph help-center FAQ with numbered lists, an
// image, and the same paragraphs repeated under several questions. It was written in Chinese
// (zh) and translated into English (en); the reviewed English is the source for the other
// languages. The English file keeps what a Chinese-origin document carries: East Asian font
// hints, East Asian proofing language, and runs split at punctuation, unevenly across copies.
//
//	#0       title
//	#1–7     question 1: answer, "wait 3 working days", "contact support", three documents
//	(#8)     the image
//	#9–15    question 2: the same wait, contact and documents
//	#16–22   question 3: the same wait, contact and documents
//	#23–28   question 4: the same contact and documents
//	#29–31   question 5: the same wait
//	#32–53   questions 6–10, a numbered list of steps, a numbered list of limits, the closing line
var docxHelpCenterFAQ = []struct {
	locale      string
	answerLabel string
	docLabels   []string
}{
	{"zh", "答：", []string{"支付凭证：", "银行对账单：", "转账录屏："}},
	{"en", "A:", []string{"Proof of payment:", "Bank statement:", "Screen recording:"}},
}

// Paragraphs that repeat, by entry index: wait, contact, and the three documents.
var docxHelpCenterFAQRepeats = [][]int{
	{3, 11, 18, 31},
	{4, 12, 19, 25},
	{5, 13, 20, 26},
	{6, 14, 21, 27},
	{7, 15, 22, 28},
}

var docxHelpCenterFAQAnswers = []int{2, 10, 17, 24, 30, 33, 39, 43, 48, 50}

func readDOCXHelpCenterFAQ(t *testing.T, locale string) ([]byte, map[int]OOXMLEntry) {
	t.Helper()
	content, err := os.ReadFile(filepath.Join("testdata", "ooxml", "docx-help-center-faq."+locale+".docx"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	entries, err := ReadDOCXEntries(content)
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}
	return content, docxEntriesByParagraph(t, entries)
}

func TestDOCXHelpCenterFAQKeepsStructureOutOfStrings(t *testing.T) {
	for _, fixture := range docxHelpCenterFAQ {
		t.Run(fixture.locale, func(t *testing.T) {
			content, entries := readDOCXHelpCenterFAQ(t, fixture.locale)
			document := string(readDOCXPart(t, content, "word/document.xml"))
			if got := strings.Count(document, "<w:p>") + strings.Count(document, "<w:p "); got != 54 {
				t.Fatalf("fixture has %d paragraphs, want 54", got)
			}
			if len(entries) != 53 {
				t.Fatalf("got %d entries, want 53 (every paragraph but the image)", len(entries))
			}
			if entry, ok := entries[8]; ok {
				t.Fatalf("image paragraph became an entry: %q", readableOOXML(entry.Text))
			}
			for index, entry := range entries {
				if strings.HasPrefix(entry.Text, "1.") || strings.Contains(entry.Text, "%1") {
					t.Errorf("#%d carries list numbering: %q", index, entry.Text)
				}
				for _, tag := range entry.InlineTags {
					if strings.Contains(tag, "lang") || strings.Contains(tag, "hint") || strings.Contains(tag, "noProof") {
						t.Errorf("#%d has a tag for invisible formatting: %q", index, tag)
					}
				}
			}
		})
	}
}

func TestDOCXHelpCenterFAQMarksRepeatedParagraphs(t *testing.T) {
	for _, fixture := range docxHelpCenterFAQ {
		t.Run(fixture.locale, func(t *testing.T) {
			_, entries := readDOCXHelpCenterFAQ(t, fixture.locale)
			groups := map[string][]int{}
			for index, entry := range entries {
				identity := docxRepetitionIdentity(entry)
				groups[identity] = append(groups[identity], index)
			}
			var repeated [][]int
			for _, indexes := range groups {
				if len(indexes) > 1 {
					slices.Sort(indexes)
					repeated = append(repeated, indexes)
				}
			}
			slices.SortFunc(repeated, func(a, b []int) int { return a[0] - b[0] })
			if !slices.EqualFunc(repeated, docxHelpCenterFAQRepeats, slices.Equal[[]int]) {
				t.Fatalf("repeated paragraphs = %v, want %v", repeated, docxHelpCenterFAQRepeats)
			}
		})
	}
}

func TestDOCXHelpCenterFAQKeepsBoldLabelsAsTags(t *testing.T) {
	for _, fixture := range docxHelpCenterFAQ {
		t.Run(fixture.locale, func(t *testing.T) {
			_, entries := readDOCXHelpCenterFAQ(t, fixture.locale)
			labels := map[int]string{}
			for _, index := range docxHelpCenterFAQAnswers {
				labels[index] = fixture.answerLabel
			}
			for doc, repeat := range docxHelpCenterFAQRepeats[2:] {
				for _, index := range repeat {
					labels[index] = fixture.docLabels[doc]
				}
			}
			for index, label := range labels {
				entry := entries[index]
				got := readableOOXML(entry.Text)
				if !strings.HasPrefix(got, "{o0}"+label+"{c0}") || strings.Count(got, "{") != 2 {
					t.Errorf("#%d label is not one tag pair: %q", index, got)
				}
				if entry.InlineTags["HLOXPH_6F30_0"] != "<b>" || entry.InlineTags["HLOXPH_6330_1"] != "</b>" {
					t.Errorf("#%d tags = %v, want <b> and </b>", index, entry.InlineTags)
				}
			}
		})
	}
}

// One translation per repeated paragraph, written to every copy, must come back the same in
// each copy with the document's bold labels, list numbering and image intact.
func TestDOCXHelpCenterFAQTranslatesRepeatsOnce(t *testing.T) {
	for _, fixture := range docxHelpCenterFAQ {
		t.Run(fixture.locale, func(t *testing.T) {
			content, entries := readDOCXHelpCenterFAQ(t, fixture.locale)
			translations := map[string]string{}
			values := map[string]string{}
			for _, entry := range entries {
				identity := docxRepetitionIdentity(entry)
				if _, ok := translations[identity]; !ok {
					translations[identity] = "[fr] " + entry.Text
				}
				values[entry.Key] = translations[identity]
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
			if len(got) != len(entries) {
				t.Fatalf("written document has %d entries, want %d", len(got), len(entries))
			}
			for _, repeat := range docxHelpCenterFAQRepeats {
				want := docxRepetitionIdentity(got[repeat[0]])
				if !strings.HasPrefix(got[repeat[0]].Text, "[fr] ") {
					t.Fatalf("#%d was not translated: %q", repeat[0], got[repeat[0]].Text)
				}
				for _, index := range repeat[1:] {
					if docxRepetitionIdentity(got[index]) != want {
						t.Errorf("#%d reads differently from #%d after translation", index, repeat[0])
					}
				}
			}
			source := string(readDOCXPart(t, content, "word/document.xml"))
			document := string(readDOCXPart(t, out, "word/document.xml"))
			for _, marker := range []string{"<w:numPr>", "<w:drawing>", `w:val="Heading2"`} {
				if a, b := strings.Count(source, marker), strings.Count(document, marker); a != b {
					t.Errorf("%s: source has %d, written document has %d", marker, a, b)
				}
			}
			labels := len(docxHelpCenterFAQAnswers) + 3*len(docxHelpCenterFAQRepeats[2])
			if bold := strings.Count(document, "<w:b/>"); bold < labels {
				t.Errorf("written document has %d bold runs, want at least the %d labels", bold, labels)
			}
		})
	}
}
