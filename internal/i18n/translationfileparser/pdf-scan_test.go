package translationfileparser

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/requests"
)

func buildScannedPDF(t *testing.T, sizes ...[2]float64) []byte {
	t.Helper()
	out, err := buildScannedTestPDF(sizes)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func letterPages(count int) [][2]float64 {
	return slices.Repeat([][2]float64{{612, 792}}, count)
}

// pdfPageTexts returns the text of each page with every run of spaces as one space.
func pdfPageTexts(t *testing.T, content []byte) []string {
	t.Helper()
	var texts []string
	err := withPDFiumInstance(t.Context(), func(instance pdfium.Pdfium) error {
		doc, err := openPDFDocument(instance, content)
		if err != nil {
			return err
		}
		defer closePDFDocument(instance, doc)
		count, err := instance.FPDF_GetPageCount(&requests.FPDF_GetPageCount{Document: doc})
		if err != nil {
			return err
		}
		for index := range count.PageCount {
			page, err := instance.GetPageText(&requests.GetPageText{
				Page: requests.Page{ByIndex: &requests.PageByIndex{Document: doc, Index: index}},
			})
			if err != nil {
				return err
			}
			texts = append(texts, pdfOneLine(page.Text))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return texts
}

func TestScanTranslationIsWrittenAsPlainPages(t *testing.T) {
	scan := buildScannedPDF(t, letterPages(3)...)
	if _, err := ReadPDFEntries(scan); !errors.Is(err, ErrPDFNoTextLayer) {
		t.Fatalf("err = %v, want ErrPDFNoTextLayer", err)
	}
	read := PDFScanEntries([][]string{{"Rental agreement", "The tenant pays on time."}, {}, {"Signed in Sydney"}})
	values := map[string]string{"page-1#1": "Contrat de location", "page-3#1": "Signé à Sydney", "page-9#1": "no such page"}
	out, overflow, err := MarshalPDFWithScanText(scan, values, read)
	if err != nil || len(overflow) > 0 {
		t.Fatalf("overflow %v, err %v", overflow, err)
	}
	// The block without a translation keeps the text that was read, and the picture stays.
	want := []string{"Contrat de location The tenant pays on time.", "", "Signé à Sydney"}
	if got := pdfPageTexts(t, out); !slices.Equal(got, want) {
		t.Fatalf("pages = %q, want %q", got, want)
	}
}

func TestScanTranslationKeepsBlocksInOrder(t *testing.T) {
	values := map[string]string{"page-1#10": "ten", "page-1#2": "two", "page-1#1": "one"}
	out, _, err := MarshalPDF(buildScannedPDF(t, letterPages(1)...), values)
	if err != nil {
		t.Fatal(err)
	}
	if got := pdfPageTexts(t, out); !slices.Equal(got, []string{"one two ten"}) {
		t.Fatalf("pages = %q", got)
	}
}

func TestScanWithoutTextToWriteStaysAsItIs(t *testing.T) {
	out, _, err := MarshalPDF(buildScannedPDF(t, letterPages(2)...), map[string]string{"greeting": "Bonjour"})
	if err != nil {
		t.Fatal(err)
	}
	if got := pdfPageTexts(t, out); !slices.Equal(got, []string{"", ""}) {
		t.Fatalf("pages = %q", got)
	}
}

func TestLongScanTranslationContinuesOnMorePages(t *testing.T) {
	texts := map[string]string{
		"capitals": strings.TrimSpace(strings.Repeat("WIDE CAPITAL WORDS MATTER ", 400)),
		"chinese":  strings.Repeat("租客应当按时支付租金。", 400),
		"no space": strings.Repeat("https://example.com/a/", 300),
	}
	for name, text := range texts {
		t.Run(name, func(t *testing.T) {
			sizes := [][2]float64{{612, 792}, {2480, 3508}, {842, 595}}
			if name == "chinese" {
				sizes = sizes[:1] // Each file embeds a large font, which takes seconds.
			}
			for _, size := range sizes {
				scan := buildScannedPDF(t, size, size)
				out, _, err := MarshalPDF(scan, map[string]string{"page-1#1": text, "page-2#1": "End"})
				if err != nil {
					t.Fatal(err)
				}
				pages := pdfPageTexts(t, out)
				if len(pages) < 3 || pages[len(pages)-1] != "End" {
					t.Fatalf("got %d pages, the last %q", len(pages), pages[len(pages)-1])
				}
				all := strings.Join(pages[:len(pages)-1], "")
				if strings.ReplaceAll(all, " ", "") != strings.ReplaceAll(text, " ", "") {
					t.Fatal("the pages do not hold the whole text")
				}
				requireTextInsidePages(t, out, size)
			}
		})
	}
}

func requireTextInsidePages(t *testing.T, content []byte, size [2]float64) {
	t.Helper()
	err := withPDFiumInstance(t.Context(), func(instance pdfium.Pdfium) error {
		doc, err := openPDFDocument(instance, content)
		if err != nil {
			return err
		}
		defer closePDFDocument(instance, doc)
		blocks, err := readPDFPageBlocks(instance, doc, 0)
		if err != nil {
			return err
		}
		for _, block := range blocks {
			if block.left < 0 || block.right > size[0] || block.bottom < 0 || block.top > size[1] {
				t.Errorf("block %v to %v, %v to %v is outside %v", block.left, block.right, block.bottom, block.top, size)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestScanTranslationReportsAnUnsupportedScript(t *testing.T) {
	_, _, err := MarshalPDF(buildScannedPDF(t, letterPages(1)...), map[string]string{"page-1#1": "مرحبا"})
	if !errors.Is(err, ErrPDFScriptUnsupported) {
		t.Fatalf("err = %v, want ErrPDFScriptUnsupported", err)
	}
}

func TestScanKeepsThePictureOfTextItCannotWrite(t *testing.T) {
	read := PDFScanEntries([][]string{{"عقد إيجار", "توقيع"}, {"مرحبا"}, {"Page 3"}})
	out, _, err := MarshalPDFWithScanText(buildScannedPDF(t, letterPages(3)...), map[string]string{"page-1#1": "Rental agreement", "page-2#1": "مرحبا"}, read)
	if err != nil {
		t.Fatal(err)
	}
	// Page 1 has its translation and then its picture, and page 2 only its picture.
	if got := pdfPageTexts(t, out); !slices.Equal(got, []string{"Rental agreement", "", "", "Page 3"}) {
		t.Fatalf("pages = %q", got)
	}
}

func TestScanTextIsNotWrittenIntoAPDFWithText(t *testing.T) {
	template, err := FixtureSingleBlockPDF()
	if err != nil {
		t.Fatal(err)
	}
	out, _, err := MarshalPDFWithScanText(template, nil, map[string]string{"page-1#1": "read from a scan"})
	if err != nil {
		t.Fatal(err)
	}
	if got := pdfPageTexts(t, out); !slices.Equal(got, []string{"Fixture PDF block"}) {
		t.Fatalf("pages = %q", got)
	}
}

func TestExtractPDFPages(t *testing.T) {
	scan := buildScannedPDF(t, letterPages(7)...)
	for _, tc := range []struct{ first, count, want int }{{0, 5, 5}, {5, 5, 2}, {7, 5, 0}, {-1, 5, 0}, {0, 0, 0}} {
		out, total, err := ExtractPDFPages(t.Context(), scan, tc.first, tc.count)
		if err != nil || total != 7 {
			t.Fatalf("total %d, err %v", total, err)
		}
		if tc.want == 0 {
			if out != nil {
				t.Fatalf("pages from %d returned a file", tc.first)
			}
			continue
		}
		if got := len(pdfPageTexts(t, out)); got != tc.want {
			t.Fatalf("pages from %d: got %d, want %d", tc.first, got, tc.want)
		}
	}
	if _, _, err := ExtractPDFPages(t.Context(), []byte("not a PDF"), 0, 1); !errors.Is(err, ErrPDFMalformed) {
		t.Fatalf("err = %v, want ErrPDFMalformed", err)
	}
	cancelled, cancel := context.WithCancel(t.Context())
	cancel()
	if _, _, err := ExtractPDFPages(cancelled, scan, 0, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
	}
}
