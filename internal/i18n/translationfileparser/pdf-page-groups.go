package translationfileparser

import (
	"bytes"
	"crypto/sha256"
	"strconv"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/references"
	"github.com/klippa-app/go-pdfium/requests"
)

// pdfPagesPerGroup is how many pages of a long PDF are translated at a time. PDFium looks
// through every object of a file for each page it writes, so one long file takes time with the
// square of its length.
const pdfPagesPerGroup = 32

// marshalPDFInGroups translates a long PDF through small files that hold only some of its
// pages, and puts the new page contents back into the original. Links, bookmarks, form fields
// and tags stay in the original, so they are kept. It returns errPDFStructure for a file it
// cannot take apart, such as an encrypted one.
func marshalPDFInGroups(instance pdfium.Pdfium, doc references.FPDF_DOCUMENT, pageCount int, values map[string]string) ([]byte, []string, error) {
	saved, err := savePDF(instance, doc)
	if err != nil {
		return nil, nil, err
	}
	file, err := parsePDFFile(saved)
	if err != nil {
		return nil, nil, err
	}
	trailer, err := parsePDFDict(file.trailer)
	if err != nil {
		return nil, nil, err
	}
	pages, err := file.pages()
	if err != nil {
		return nil, nil, err
	}
	if len(pages) != pageCount || trailer.get("Encrypt") != nil {
		return nil, nil, errPDFStructure
	}

	merger := newPDFMerger(file)
	var overflow []string
	for first := 0; first < len(pages); first += pdfPagesPerGroup {
		group := pages[first:min(first+pdfPagesPerGroup, len(pages))]
		groupOverflow, err := translatePDFGroup(instance, merger, group, first, values)
		if err != nil {
			return nil, nil, err
		}
		overflow = append(overflow, groupOverflow...)
	}

	out, err := file.bytes()
	if err != nil {
		return nil, nil, err
	}
	written, err := openPDFDocument(instance, out)
	if err != nil {
		return nil, nil, errPDFStructure
	}
	defer closePDFDocument(instance, written)
	count, err := instance.FPDF_GetPageCount(&requests.FPDF_GetPageCount{Document: written})
	if err != nil || count.PageCount != pageCount {
		return nil, nil, errPDFStructure
	}
	return out, overflow, nil
}

func translatePDFGroup(instance pdfium.Pdfium, merger *pdfMerger, group []pdfPage, first int, values map[string]string) ([]string, error) {
	content, err := pdfGroupFile(merger.original, group)
	if err != nil {
		return nil, err
	}
	doc, err := openPDFDocument(instance, content)
	if err != nil {
		return nil, errPDFStructure
	}
	defer closePDFDocument(instance, doc)

	changed, overflow, err := translatePDFPages(instance, doc, len(group), first, values)
	if err != nil || len(changed) == 0 {
		return overflow, err
	}
	saved, err := savePDF(instance, doc)
	if err != nil {
		return nil, err
	}
	return overflow, merger.takePages(saved, group, changed)
}

// pdfGroupFile writes a file with only the given pages and what they show. Objects keep their
// numbers, so what PDFium leaves alone is easy to recognise afterwards.
func pdfGroupFile(original *pdfFile, group []pdfPage) ([]byte, error) {
	catalog := original.maxNumber() + 1
	tree := catalog + 1
	file := &pdfFile{
		header:  original.header,
		objects: map[int][]byte{},
		trailer: []byte("<</Root " + strconv.Itoa(catalog) + " 0 R>>"),
	}
	var kids bytes.Buffer
	var shown [][]byte
	for _, page := range group {
		kids.WriteString(strconv.Itoa(page.number) + " 0 R ")
		dict := &pdfDict{values: map[string][]byte{}}
		for _, key := range []string{"Type", "Contents", "Resources", "MediaBox", "CropBox", "Rotate", "UserUnit", "Group"} {
			if value := page.dict.get(key); value != nil {
				dict.set(key, value)
				shown = append(shown, value)
			}
		}
		dict.set("Parent", []byte(strconv.Itoa(tree)+" 0 R"))
		file.objects[page.number] = dict.bytes()
	}
	for number := range original.reachable(shown...) {
		// Something shown that leads back to a page would bring the whole file along.
		if dict, err := parsePDFDict(original.objects[number]); err == nil {
			if kind := string(dict.get("Type")); kind == "/Page" || kind == "/Pages" {
				return nil, errPDFStructure
			}
		}
		file.objects[number] = original.objects[number]
	}
	file.objects[catalog] = []byte("<</Type/Catalog/Pages " + strconv.Itoa(tree) + " 0 R>>")
	file.objects[tree] = []byte("<</Type/Pages/Count " + strconv.Itoa(len(group)) + "/Kids[" + kids.String() + "]>>")
	return file.bytes()
}

// pdfMerger puts translated pages into the original file.
type pdfMerger struct {
	original   *pdfFile
	nextNumber int
	// added finds an object by its content, so that a font each group loads is stored once.
	added map[[sha256.Size]byte]int
}

func newPDFMerger(original *pdfFile) *pdfMerger {
	return &pdfMerger{original: original, nextNumber: original.maxNumber() + 1, added: map[[sha256.Size]byte]int{}}
}

// takePages copies the contents and resources of the changed pages, given by their index in the
// group. An object that PDFium changed is stored as a new one, because pages outside the group
// may use it as it was.
func (m *pdfMerger) takePages(content []byte, group []pdfPage, changed []int) error {
	file, err := parsePDFFile(content)
	if err != nil {
		return err
	}
	pages, err := file.pages()
	if err != nil {
		return err
	}
	if len(pages) != len(group) {
		return errPDFStructure
	}

	var taken [][]byte
	for _, index := range changed {
		taken = append(taken, pages[index].dict.get("Contents"), pages[index].dict.get("Resources"))
	}
	isNew := m.newObjects(file, file.reachable(taken...))

	const unfinished = 0
	numbers := map[int]int{}
	depth := 0
	var renumber func(number int) (int, error)
	renumber = func(number int) (int, error) {
		if _, replaced := isNew[number]; !replaced {
			return number, nil
		}
		if target, known := numbers[number]; known {
			if target == unfinished {
				return 0, errPDFStructure
			}
			return target, nil
		}
		if depth > maxPDFDepth {
			return 0, errPDFStructure
		}
		numbers[number] = unfinished
		depth++
		body, err := replacePDFReferences(file.objects[number], renumber)
		depth--
		if err != nil {
			return 0, err
		}
		hash := sha256.Sum256(body)
		target, stored := m.added[hash]
		if !stored {
			target = m.nextNumber
			m.nextNumber++
			m.added[hash] = target
			m.original.objects[target] = bytes.Clone(body)
		}
		numbers[number] = target
		return target, nil
	}

	for _, index := range changed {
		number := group[index].number
		page, err := parsePDFDict(m.original.objects[number])
		if err != nil {
			return err
		}
		for _, key := range []string{"Contents", "Resources"} {
			value := pages[index].dict.get(key)
			if value == nil {
				return errPDFStructure
			}
			value, err := replacePDFReferences(value, renumber)
			if err != nil {
				return err
			}
			page.set(key, bytes.Clone(value))
		}
		m.original.objects[number] = page.bytes()
	}
	return nil
}

// newObjects returns which of the used objects differ from the original's object with the same
// number, in themselves or in what they refer to.
func (m *pdfMerger) newObjects(file *pdfFile, used map[int]struct{}) map[int]struct{} {
	isNew := map[int]struct{}{}
	users := map[int][]int{}
	var pending []int
	for number := range used {
		if !bytes.Equal(file.objects[number], m.original.objects[number]) {
			isNew[number] = struct{}{}
			pending = append(pending, number)
		}
		for _, reference := range pdfReferences(file.objects[number]) {
			users[reference.number] = append(users[reference.number], number)
		}
	}
	for len(pending) > 0 {
		number := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		for _, user := range users[number] {
			if _, known := isNew[user]; !known {
				isNew[user] = struct{}{}
				pending = append(pending, user)
			}
		}
	}
	return isNew
}
