package translationfileparser

import (
	"bytes"
	"fmt"
	"strings"
	"testing"
)

// manualPDF writes an uncompressed PDF with lines of text on each page.
func manualPDF(pages, lines int) []byte {
	const (
		lineHeight = 14
		margin     = 40
	)
	height := lines*lineHeight + 2*margin
	var objects []string
	object := func(content string) { objects = append(objects, content) }
	// Objects 1 to 3 are the catalog, the page list and the font. Each page is two more.
	var kids strings.Builder
	for page := range pages {
		fmt.Fprintf(&kids, "%d 0 R ", 4+page*2)
	}
	object("<</Type/Catalog/Pages 2 0 R>>")
	object(fmt.Sprintf("<</Type/Pages/Count %d/Kids[%s]>>", pages, kids.String()))
	object("<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>")
	for page := range pages {
		object(fmt.Sprintf("<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 %d]/Resources<</Font<</F1 3 0 R>>>>/Contents %d 0 R>>", height, 5+page*2))
		var text strings.Builder
		for line := range lines {
			fmt.Fprintf(&text, "BT /F1 10 Tf 72 %d Td (Page %d, line %d of the manual) Tj ET\n", height-margin-line*lineHeight, page+1, line+1)
		}
		object(fmt.Sprintf("<</Length %d>>stream\n%s\nendstream", text.Len(), text.String()))
	}
	return writeTestPDF(objects)
}

// writeTestPDF writes objects numbered from 1. The first one is the catalog.
func writeTestPDF(objects []string) []byte {
	var out bytes.Buffer
	out.WriteString("%PDF-1.4\n")
	offsets := make([]int, len(objects))
	for i, content := range objects {
		offsets[i] = out.Len()
		fmt.Fprintf(&out, "%d 0 obj\n%s\nendobj\n", i+1, content)
	}
	xref := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(objects)+1)
	for _, offset := range offsets {
		fmt.Fprintf(&out, "%010d 00000 n \n", offset)
	}
	fmt.Fprintf(&out, "trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF", len(objects)+1, xref)
	return out.Bytes()
}

// Eight times the pages must take about eight times as long. PDFium looks through the whole
// file for each page it writes, so long files are translated in groups of pages.
func BenchmarkPDF(b *testing.B) {
	for _, pages := range []int{40, 320} {
		content := manualPDF(pages, 45)
		entries, err := ReadPDFEntries(content)
		if err != nil {
			b.Fatal(err)
		}
		values := make(map[string]string, len(entries))
		for _, entry := range entries {
			values[entry.Key] = "Traduit : " + entry.Text
		}
		b.Run(fmt.Sprintf("read/%d-pages", pages), func(b *testing.B) {
			for b.Loop() {
				if _, err := ReadPDFEntries(content); err != nil {
					b.Fatal(err)
				}
			}
		})
		b.Run(fmt.Sprintf("write/%d-pages", pages), func(b *testing.B) {
			for b.Loop() {
				if _, _, err := MarshalPDF(content, values); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
