package memorymatch

import (
	"math/rand/v2"
	"strings"
	"testing"
)

func TestLessUTF16OrdersAstralBeforeHighBMP(t *testing.T) {
	cases := []struct {
		left, right string
		want        bool
	}{
		{"a", "b", true},
		{"ab", "a", false},
		{"a", "ab", true},
		{"x😀", "x", true}, // U+1F600 is D83D DE00 in UTF-16, below U+E000
		{"x", "x😀", false},
		{"x퟿", "x😀", true},
		{"é", "😀", true},
		{"same", "same", false},
	}
	for _, c := range cases {
		if got := lessUTF16(c.left, c.right); got != c.want {
			t.Errorf("lessUTF16(%q, %q) = %v, want %v", c.left, c.right, got, c.want)
		}
	}
}

func TestASCIIFastPathMatchesGeneralNormalization(t *testing.T) {
	random := rand.New(rand.NewPCG(1, 2))
	alphabet := "aB c\t\n\r\v\fZ.  9"
	for range 2000 {
		var builder strings.Builder
		for range random.IntN(12) {
			builder.WriteByte(alphabet[random.IntN(len(alphabet))])
		}
		text := builder.String()
		fast, ok := normalizeASCII(text)
		if !ok {
			t.Fatalf("%q not treated as ASCII", text)
		}
		// A trailing non-ASCII space forces the general path; trimming removes it again.
		if general := NormalizeSourceText(text + "　"); fast != general {
			t.Fatalf("normalize %q: fast %q, general %q", text, fast, general)
		}
	}
}

// The index only narrows which entries are compared, so it must agree with comparing them all.
func TestIndexAgreesWithScan(t *testing.T) {
	random := rand.New(rand.NewPCG(3, 4))
	words := []string{"save", "file", "the", "Project", "memory", "is", "not", "ready", "設定", "保存"}
	sentence := func() string {
		parts := make([]string, 1+random.IntN(8))
		for i := range parts {
			parts[i] = words[random.IntN(len(words))]
		}
		return strings.Join(parts, " ")
	}
	sources := make([]string, 2000)
	for i := range sources {
		sources[i] = sentence()
	}
	index := NewIndex(sources)
	scan := NewScan(sources)
	for range 300 {
		query := sentence()
		if got, want := index.BestScore(query), scan.BestScore(query); got != want {
			t.Fatalf("%q: index %d, scan %d", query, got, want)
		}
	}
}

func TestEmptyIndex(t *testing.T) {
	index := NewIndex(nil)
	if match := index.BestMatch("anything"); match.Score != 0 || match.HasText {
		t.Fatalf("empty index matched %+v", match)
	}
	if NewIndex([]string{""}).BestScore("") != exactScore {
		t.Fatal("an empty source is an exact copy of an empty query")
	}
}

func TestBestMatchesParallelMatchesSerial(t *testing.T) {
	sources := []string{"Save changes", "Delete file", "Open project", "Yes"}
	queries := []string{"save change", "Delete files", "Yas", "Open the project", "zzz"}
	index := NewIndex(sources)
	parallel := index.BestMatches(queries, 3)
	for i, query := range queries {
		if parallel[i] != index.BestMatch(query) {
			t.Fatalf("%q: parallel %+v, serial %+v", query, parallel[i], index.BestMatch(query))
		}
	}
}
