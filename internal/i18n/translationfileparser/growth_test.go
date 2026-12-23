package translationfileparser

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// Large files must take time in proportion to their size. A parser that looks at every earlier
// string again for each string passes the other tests and then needs a minute on a large file.
func TestLargeFilesTakeTimeInProportionToTheirSize(t *testing.T) {
	markdown := func(blocks int) string {
		var b strings.Builder
		for i := range blocks {
			fmt.Fprintf(&b, "Paragraph %d tells you about the product.\n\n", i)
		}
		return b.String()
	}
	catalog := func(count int) string {
		entries := make([]string, count)
		for i := range entries {
			entries[i] = fmt.Sprintf(`"key.%d":{"localizations":{"en":{"stringUnit":{"state":"translated","value":"Text %d"}},"fr":{"stringUnit":{"state":"translated","value":"Texte %d"}}}}`, i, i, i)
		}
		return `{"sourceLanguage":"en","version":"1.0","strings":{` + strings.Join(entries, ",") + `}}`
	}

	mergedRanges := func(notes int) string { return string(mergedRangesXLSX(t, notes, 9)) }

	for _, tc := range []struct {
		name    string
		size    int
		content func(int) string
		run     func(t *testing.T, content []byte, size int)
	}{
		{"read Markdown", 1000, markdown, func(t *testing.T, content []byte, size int) {
			values, err := MarkdownParser{}.Parse(content)
			require.NoError(t, err)
			require.Len(t, values, size)
		}},
		{"write Markdown", 1000, markdown, func(t *testing.T, content []byte, size int) {
			values, err := MarkdownParser{}.Parse(content)
			require.NoError(t, err)
			for key, value := range values {
				values[key] = strings.Replace(value, "tells you about", "décrit", 1)
			}
			out := MarshalMarkdown(content, values, false)
			require.Equal(t, size, strings.Count(string(out), "décrit"))
		}},
		{"read a language of a string catalog", 1000, catalog, func(t *testing.T, content []byte, size int) {
			values, _, _, err := parseXCStringsCatalog(content, "fr")
			require.NoError(t, err)
			require.Len(t, values, size)
		}},
		{"read Excel with merged ranges", 500, mergedRanges, func(t *testing.T, content []byte, size int) {
			values, err := ParseXLSXLocale(content, "en", "en")
			require.NoError(t, err)
			require.Len(t, values, 2*size)
		}},
		{"write Excel with merged ranges", 500, mergedRanges, func(t *testing.T, content []byte, size int) {
			values := make(map[string]string, size)
			for i := range size {
				values[fmt.Sprintf("title.%d", i)] = "Titre"
			}
			_, err := MarshalXLSX(content, values, "en", "fr")
			require.NoError(t, err)
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fastest := func(size int) time.Duration {
				content := []byte(tc.content(size))
				best := time.Duration(0)
				for range 3 {
					started := time.Now()
					tc.run(t, content, size)
					if elapsed := time.Since(started); best == 0 || elapsed < best {
						best = elapsed
					}
				}
				return best
			}
			small, large := fastest(tc.size), fastest(8*tc.size)
			t.Logf("%d strings: %s, %d strings: %s", tc.size, small, 8*tc.size, large)
			// Eight times the size takes about 8 times as long, or 64 times when every string
			// looks at all the others.
			require.Less(t, large, 24*small)
		})
	}
}
