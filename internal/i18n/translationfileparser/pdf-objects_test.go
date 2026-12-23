package translationfileparser

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPDFReferencesSkipsTextThatLooksLikeOne(t *testing.T) {
	body := `<</A 1 0 R/B[2 0 R 3 0 R]/C(4 0 R \) 5 0 R (6 0 R))/D<37203020>/E 7 0/F/8 0 R% 9 0 R
/G<</H 10 0 R>>>>stream
11 0 R
endstream`
	var numbers []int
	for _, reference := range pdfReferences([]byte(body)) {
		numbers = append(numbers, reference.number)
	}
	require.Equal(t, []int{1, 2, 3, 10}, numbers)

	replaced, err := replacePDFReferences([]byte("[1 0 R/A 22 0 R(1 0 R)]"), func(number int) (int, error) {
		return map[int]int{1: 100, 22: 22}[number], nil
	})
	require.NoError(t, err)
	require.Equal(t, "[100 0 R/A 22 0 R(1 0 R)]", string(replaced))
}

func TestParsePDFDictKeepsValuesAsWritten(t *testing.T) {
	dict, err := parsePDFDict([]byte(`<</Type/Page/Kids[1 0 R[2]]/Title(a \) >> b)/Size 3/Parent 4 0 R/Font<</F1 5 0 R>>>>`))
	require.NoError(t, err)
	require.Equal(t, `<</Type /Page/Kids [1 0 R[2]]/Title (a \) >> b)/Size 3/Parent 4 0 R/Font <</F1 5 0 R>>>>`, string(dict.bytes()))

	for _, body := range []string{"", "[1]", "<</A", "<</A(open>>", "<</A>>", "<<1 2>>", "<</Length 1>>stream\nx\nendstream"} {
		_, err := parsePDFDict([]byte(body))
		require.ErrorIs(t, err, errPDFStructure, body)
	}
}

func TestPDFFileRefusesLoopsInThePageTree(t *testing.T) {
	file, err := parsePDFFile(writeTestPDF([]string{"<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[2 0 R]/Count 1>>"}))
	require.NoError(t, err)
	_, err = file.pages()
	require.ErrorIs(t, err, errPDFStructure)
}

func FuzzPDFFile(f *testing.F) {
	f.Add(linkedPDF(2))
	f.Add(manualPDF(2, 1))
	f.Fuzz(func(t *testing.T, content []byte) {
		file, err := parsePDFFile(content)
		if err != nil {
			return
		}
		_, _ = file.pages()
		out, err := file.bytes()
		if err != nil {
			return
		}
		// What was written must read again with the same objects.
		again, err := parsePDFFile(out)
		require.NoError(t, err)
		for number, body := range again.objects {
			require.Equal(t, string(file.objects[number]), string(body))
		}
	})
}
