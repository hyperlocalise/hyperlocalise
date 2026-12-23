package translationfileparser

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"strings"
	"testing"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/stretchr/testify/require"
)

// linkedPDF has pages that inherit their size and fonts, a link from each page to the next, a
// bookmark, and a content stream that the first and last page share.
func linkedPDF(pages int) []byte {
	const firstPage = 6
	page := func(index int) int { return firstPage + index*3 }
	var kids strings.Builder
	for index := range pages {
		fmt.Fprintf(&kids, "%d 0 R ", page(index))
	}
	objects := []string{
		"<</Type/Catalog/Pages 2 0 R/Outlines 4 0 R>>",
		fmt.Sprintf("<</Type/Pages/Count %d/Kids[%s]/MediaBox[0 0 612 792]/Resources 3 0 R>>", pages, kids.String()),
		"<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>/F2<</Type/Font/Subtype/Type1/BaseFont/Times-Roman>>>>>>",
		"<</Type/Outlines/First 5 0 R/Last 5 0 R/Count 1>>",
		fmt.Sprintf("<</Title(Last \\(page\\) 7 0 R)/Parent 4 0 R/Dest[%d 0 R/Fit]>>", page(pages-1)),
	}
	for index := range pages {
		contents := page(index) + 1
		if index == pages-1 {
			contents = page(0) + 1
		}
		text := fmt.Sprintf("BT /F%d 12 Tf 72 700 Td (Page %d of the long manual) Tj ET\nBT /F1 10 Tf 72 600 Td (A second paragraph) Tj ET", index%2+1, index+1)
		objects = append(
			objects,
			fmt.Sprintf("<</Type/Page/Parent 2 0 R/Contents %d 0 R/Annots[%d 0 R]>>", contents, page(index)+2),
			fmt.Sprintf("<</Length %d>>stream\n%s\nendstream", len(text), text),
			fmt.Sprintf("<</Type/Annot/Subtype/Link/Rect[72 690 300 712]/Dest[%d 0 R/Fit]>>", page((index+1)%pages)),
		)
	}
	return writeTestPDF(objects)
}

func TestMarshalPDFInGroupsMatchesTheWholeFile(t *testing.T) {
	const pages = pdfPagesPerGroup + 5
	template := linkedPDF(pages)
	entries, err := ReadPDFEntries(template)
	require.NoError(t, err)
	require.Len(t, entries, 2*pages)

	values := map[string]string{}
	for index, entry := range entries {
		switch index % 5 {
		case 0:
			values[entry.Key] = "Traduit : " + entry.Text
		case 1:
			values[entry.Key] = "翻訳 " + entry.Text
		}
	}
	// The last page shares its contents with the first, which is translated.
	delete(values, entries[len(entries)-1].Key)
	delete(values, entries[len(entries)-2].Key)

	var grouped []byte
	require.NoError(t, withPDFiumInstance(context.Background(), func(instance pdfium.Pdfium) error {
		doc, err := openPDFDocument(instance, template)
		require.NoError(t, err)
		defer closePDFDocument(instance, doc)
		var overflow []string
		grouped, overflow, err = marshalPDFInGroups(instance, doc, pages, values)
		require.NoError(t, err)

		whole, wholeOverflow, err := marshalPDFAtOnce(instance, doc, pages, values)
		require.NoError(t, err)
		require.Equal(t, wholeOverflow, overflow)
		require.LessOrEqual(t, len(grouped), len(whole)*11/10, "groups must share what they add")

		groupedDoc, err := openPDFDocument(instance, grouped)
		require.NoError(t, err)
		defer closePDFDocument(instance, groupedDoc)
		wholeDoc, err := openPDFDocument(instance, whole)
		require.NoError(t, err)
		defer closePDFDocument(instance, wholeDoc)
		for index := range pages {
			render := func(page requests.Page) []byte {
				rendered, err := instance.RenderPageInDPI(&requests.RenderPageInDPI{DPI: 40, Page: page})
				require.NoError(t, err)
				// PDFium reuses the memory of the picture after Cleanup.
				defer rendered.Cleanup()
				picture, ok := rendered.Result.RenderedImage.(*image.RGBA)
				require.True(t, ok)
				return bytes.Clone(picture.Pix)
			}
			got := render(requests.Page{ByIndex: &requests.PageByIndex{Document: groupedDoc, Index: index}})
			want := render(requests.Page{ByIndex: &requests.PageByIndex{Document: wholeDoc, Index: index}})
			require.Equal(t, want, got, "page %d looks different", index+1)
		}
		return nil
	}))

	written, err := ReadPDFEntries(grouped)
	require.NoError(t, err)
	require.Len(t, written, len(entries))
	require.Equal(t, entries[len(entries)-2:], written[len(written)-2:], "the untranslated page must keep its text")

	file, err := parsePDFFile(grouped)
	require.NoError(t, err)
	writtenPages, err := file.pages()
	require.NoError(t, err)
	require.Len(t, writtenPages, pages)
	for index, page := range writtenPages {
		annotations := page.dict.get("Annots")
		link := pdfReferences(annotations)[0]
		require.Contains(t, string(file.objects[link.number]), fmt.Sprintf("%d 0 R", writtenPages[(index+1)%pages].number), "link on page %d", index+1)
	}
	require.Contains(t, string(grouped), "/Outlines")
	require.Contains(t, string(grouped), fmt.Sprintf("/Dest[ %d 0 R", writtenPages[pages-1].number))
}

func TestMarshalPDFWithOnePageListedTwiceUsesTheWholeFile(t *testing.T) {
	template := linkedPDF(pdfPagesPerGroup + 2)
	// The second page's place in the page tree now holds the first page again.
	template = []byte(strings.Replace(string(template), "/Kids[6 0 R 9 0 R ", "/Kids[6 0 R 6 0 R ", 1))
	entries, err := ReadPDFEntries(template)
	require.NoError(t, err)
	last := entries[len(entries)-3]

	out, _, err := MarshalPDF(template, map[string]string{last.Key: "Traduit"})
	require.NoError(t, err)
	written, err := ReadPDFEntries(out)
	require.NoError(t, err)
	require.Equal(t, "Traduit", written[len(written)-3].Text)
}

func TestMarshalPDFInGroupsReportsAnUnsupportedScript(t *testing.T) {
	template := linkedPDF(pdfPagesPerGroup + 2)
	key := pdfEntryKey(pdfPagesPerGroup+1, 1)
	_, _, err := MarshalPDF(template, map[string]string{key: "مرحبا"})
	require.ErrorIs(t, err, ErrPDFScriptUnsupported)
}
