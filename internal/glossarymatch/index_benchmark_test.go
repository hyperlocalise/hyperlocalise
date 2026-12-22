package glossarymatch

import (
	"fmt"
	"strings"
	"testing"
)

// Long texts that repeat the words many terms share, the worst case for memory.
func BenchmarkCandidatesRepeatedText(b *testing.B) {
	for _, test := range []struct{ name, term, text string }{
		{"unspaced", "用户%d", "用户"},
		{"words", "customers %d", "customers "},
	} {
		index := NewTermIndex()
		for i := range 1_000 {
			index.Add(fmt.Sprintf(test.term, i))
		}
		text := strings.Repeat(test.text, 1_000)
		b.Run(test.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				if len(index.Candidates(text)) != 1_000 {
					b.Fatal("expected every term once")
				}
			}
		})
	}
}
