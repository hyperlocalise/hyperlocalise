package translationfileparser

import (
	"cmp"
	"context"
	"maps"
	"math"
	"slices"
	"strings"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/references"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/klippa-app/go-pdfium/structs"
)

const (
	// Sizes of the text written for a scanned page, as parts of the page's shorter side, because
	// scanners give pages very different sizes in points. On US Letter they are 11 and 54 points.
	pdfScanFontShare   = 11.0 / 612
	pdfScanMarginShare = 54.0 / 612
	pdfScanLineHeight  = 1.35
	pdfScanBlockGap    = 0.65
)

// PDFScanEntries keys the text blocks read from each page of a scan the way ReadPDFEntries keys
// the blocks of a page with text.
func PDFScanEntries(pages [][]string) map[string]string {
	entries := map[string]string{}
	for page, blocks := range pages {
		for block, text := range blocks {
			entries[pdfEntryKey(page+1, block+1)] = text
		}
	}
	return entries
}

// ExtractPDFPages returns a PDF with count pages of content, from page first (from zero), and how
// many pages content has. It returns no file when content has no page first.
func ExtractPDFPages(ctx context.Context, content []byte, first, count int) ([]byte, int, error) {
	var out []byte
	total := 0
	err := withPDFiumInstance(ctx, func(instance pdfium.Pdfium) error {
		doc, err := openPDFDocument(instance, content)
		if err != nil {
			return err
		}
		defer closePDFDocument(instance, doc)
		pages, err := instance.FPDF_GetPageCount(&requests.FPDF_GetPageCount{Document: doc})
		if err != nil {
			return ErrPDFMalformed
		}
		total = pages.PageCount
		if first < 0 || first >= total || count <= 0 {
			return nil
		}
		created, err := instance.FPDF_CreateNewDocument(&requests.FPDF_CreateNewDocument{})
		if err != nil {
			return err
		}
		defer closePDFDocument(instance, created.Document)
		for index := range min(count, total-first) {
			if err := importPDFPage(instance, doc, first+index, created.Document, index); err != nil {
				return err
			}
		}
		out, err = savePDF(instance, created.Document)
		return err
	})
	if ctx.Err() != nil {
		return nil, 0, ctx.Err()
	}
	return out, total, err
}

func importPDFPage(instance pdfium.Pdfium, from references.FPDF_DOCUMENT, page int, to references.FPDF_DOCUMENT, index int) error {
	if _, err := instance.FPDF_ImportPagesByIndex(&requests.FPDF_ImportPagesByIndex{
		Source: from, Destination: to, PageIndices: []int{page}, Index: index,
	}); err != nil {
		return ErrPDFMalformed
	}
	return nil
}

// pdfHasText reports whether any page has text of its own. A file without any is a scan.
func pdfHasText(instance pdfium.Pdfium, doc references.FPDF_DOCUMENT, pageCount int) (bool, error) {
	for page := range pageCount {
		blocks, err := readPDFPageBlocks(instance, doc, page)
		if err != nil {
			return false, err
		}
		if len(blocks) > 0 {
			return true, nil
		}
	}
	return false, nil
}

// marshalPDFScan writes the translation of a scan. The words of a scan are part of a picture, so
// they cannot be replaced in place: each page with text becomes plain pages of the same size that
// hold its blocks in reading order. A page without text stays as it is.
//
// sources has the text read from the scan. It stands in for blocks without a translation. When no
// font can write such a block, the page's picture follows its plain page, so the text is not lost.
func marshalPDFScan(instance pdfium.Pdfium, doc references.FPDF_DOCUMENT, pageCount int, values, sources map[string]string) ([]byte, error) {
	written := map[string]string{}
	for _, texts := range []map[string]string{sources, values} {
		for key, text := range texts {
			page, _, ok := parsePDFEntryKey(key)
			if ok && page >= 1 && page <= pageCount && strings.TrimSpace(text) != "" {
				written[key] = strings.TrimSpace(text)
			}
		}
	}
	if len(written) == 0 {
		return savePDF(instance, doc)
	}
	pages := make([][]string, pageCount)
	keepPicture := make([]bool, pageCount)
	for _, key := range slices.SortedFunc(maps.Keys(written), func(a, b string) int {
		_, blockA, _ := parsePDFEntryKey(a)
		_, blockB, _ := parsePDFEntryKey(b)
		return cmp.Compare(blockA, blockB)
	}) {
		page, _, _ := parsePDFEntryKey(key)
		if err := validatePDFTargetScript(pdfOneLine(written[key])); err != nil {
			value := strings.TrimSpace(values[key])
			if value != "" && value != strings.TrimSpace(sources[key]) {
				return nil, err
			}
			keepPicture[page-1] = true
			delete(written, key)
			continue
		}
		pages[page-1] = append(pages[page-1], written[key])
	}

	created, err := instance.FPDF_CreateNewDocument(&requests.FPDF_CreateNewDocument{})
	if err != nil {
		return nil, err
	}
	out := created.Document
	defer closePDFDocument(instance, out)
	writer := pdfPlainWriter{
		instance: instance, doc: out, fonts: newPdfDocFonts(instance, written),
		widths: map[references.FPDF_FONT]map[rune]float64{},
	}
	defer writer.fonts.close()

	for page, blocks := range pages {
		if len(blocks) > 0 {
			size, err := instance.FPDF_GetPageSizeByIndex(&requests.FPDF_GetPageSizeByIndex{Document: doc, Index: page})
			if err != nil {
				return nil, ErrPDFMalformed
			}
			if err := writer.writePages(size.Width, size.Height, blocks); err != nil {
				return nil, err
			}
		}
		if len(blocks) == 0 || keepPicture[page] {
			if err := importPDFPage(instance, doc, page, out, writer.pageCount); err != nil {
				return nil, err
			}
			writer.pageCount++
		}
	}
	return savePDF(instance, out)
}

func pdfOneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

// pdfPlainWriter adds pages of plain text to a document.
type pdfPlainWriter struct {
	instance  pdfium.Pdfium
	doc       references.FPDF_DOCUMENT
	fonts     *pdfDocFonts
	widths    map[references.FPDF_FONT]map[rune]float64
	pageCount int
}

// writePages writes blocks from top to bottom, on as many pages of the given size as they need.
func (w *pdfPlainWriter) writePages(width, height float64, blocks []string) error {
	side := math.Min(width, height)
	fontSize := side * pdfScanFontShare
	margin := side * pdfScanMarginShare
	lineHeight := fontSize * pdfScanLineHeight

	page, err := w.addPage(width, height)
	if err != nil {
		return err
	}
	y := height - margin - fontSize
	for index, block := range blocks {
		if index > 0 {
			y -= fontSize * pdfScanBlockGap
		}
		font, err := pdfBlockWriteFont(w.fonts, w.doc, pdfOneLine(block))
		if err != nil {
			return err
		}
		for _, line := range w.wrap(font, block, (width-2*margin)/fontSize) {
			if y < margin {
				if err := w.finishPage(page); err != nil {
					return err
				}
				if page, err = w.addPage(width, height); err != nil {
					return err
				}
				y = height - margin - fontSize
			}
			if err := w.writeLine(page, font, line, fontSize, margin, y); err != nil {
				return err
			}
			y -= lineHeight
		}
	}
	return w.finishPage(page)
}

func (w *pdfPlainWriter) addPage(width, height float64) (references.FPDF_PAGE, error) {
	page, err := w.instance.FPDFPage_New(&requests.FPDFPage_New{
		Document: w.doc, PageIndex: w.pageCount, Width: width, Height: height,
	})
	if err != nil {
		return "", ErrPDFMalformed
	}
	w.pageCount++
	return page.Page, nil
}

func (w *pdfPlainWriter) finishPage(page references.FPDF_PAGE) error {
	defer func() { _, _ = w.instance.FPDF_ClosePage(&requests.FPDF_ClosePage{Page: page}) }()
	if _, err := w.instance.FPDFPage_GenerateContent(&requests.FPDFPage_GenerateContent{
		Page: requests.Page{ByReference: &page},
	}); err != nil {
		return ErrPDFMalformed
	}
	return nil
}

func (w *pdfPlainWriter) writeLine(page references.FPDF_PAGE, font references.FPDF_FONT, text string, fontSize, x, y float64) error {
	object, err := w.instance.FPDFPageObj_CreateTextObj(&requests.FPDFPageObj_CreateTextObj{
		Document: w.doc, Font: font, FontSize: float32(fontSize),
	})
	if err != nil {
		return ErrPDFMalformed
	}
	if _, err := w.instance.FPDFText_SetText(&requests.FPDFText_SetText{PageObject: object.PageObject, Text: text}); err != nil {
		return ErrPDFMalformed
	}
	if _, err := w.instance.FPDFPageObj_SetMatrix(&requests.FPDFPageObj_SetMatrix{
		PageObject: object.PageObject,
		Transform:  structs.FPDF_FS_MATRIX{A: 1, D: 1, E: float32(x), F: float32(y)},
	}); err != nil {
		return ErrPDFMalformed
	}
	if _, err := w.instance.FPDFPage_InsertObject(&requests.FPDFPage_InsertObject{
		Page: requests.Page{ByReference: &page}, PageObject: object.PageObject,
	}); err != nil {
		return ErrPDFMalformed
	}
	return nil
}

// wrap breaks text into lines of at most maxWidth ems. Line breaks in the text are kept. Text
// without spaces, such as Chinese or a long URL, breaks between characters.
func (w *pdfPlainWriter) wrap(font references.FPDF_FONT, text string, maxWidth float64) []string {
	var lines []string
	space := w.runeWidth(font, ' ')
	for paragraph := range strings.SplitSeq(text, "\n") {
		var line []rune
		width := 0.0
		flush := func() {
			if len(line) > 0 {
				lines = append(lines, string(line))
			}
			line, width = nil, 0
		}
		for word := range strings.FieldsSeq(paragraph) {
			wordWidth := 0.0
			for _, r := range word {
				wordWidth += w.runeWidth(font, r)
			}
			if len(line) > 0 {
				// A word too long for any line starts on this one.
				if width+space+wordWidth > maxWidth && wordWidth <= maxWidth {
					flush()
				} else {
					line = append(line, ' ')
					width += space
				}
			}
			for _, r := range word {
				runeWidth := w.runeWidth(font, r)
				if width+runeWidth > maxWidth && len(line) > 0 && !pdfRuneIsClosingPunct(r) {
					flush()
				}
				line = append(line, r)
				width += runeWidth
			}
		}
		flush()
	}
	return lines
}

// runeWidth is how far r moves the next character, in ems.
func (w *pdfPlainWriter) runeWidth(font references.FPDF_FONT, r rune) float64 {
	widths := w.widths[font]
	if widths == nil {
		widths = map[rune]float64{}
		w.widths[font] = widths
	}
	if width, known := widths[r]; known {
		return width
	}
	width := float64(pdfRuneWidthUnits(r)) * 0.5
	if resp, err := w.instance.FPDFFont_GetGlyphWidth(&requests.FPDFFont_GetGlyphWidth{
		Font: font, Glyph: uint32(r), FontSize: 1,
	}); err == nil && resp.GlyphWidth > 0 {
		width = float64(resp.GlyphWidth)
	}
	widths[r] = width
	return width
}
