package memorymatch

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWordQueries(t *testing.T) {
	for _, tc := range []struct {
		name                  string
		source                string
		words                 []string
		commonCount           int
		closest, search, rank string
	}{
		{
			name:   "a short string asks for one word",
			source: "save the file", words: []string{"the", "file", "save"}, commonCount: 1,
			search: "'file' | 'save'", rank: "'the' | 'file' | 'save'",
		},
		{
			name:   "a common word needs another beside it",
			source: "a b c d e", words: []string{"a", "b", "c", "d", "e"}, commonCount: 3,
			closest: "'b' & ('c' | 'd' | 'e') | 'c' & ('d' | 'e') | 'd' & ('e')",
			search:  "'b' & ('a' | 'c') | 'c' & ('a' | 'b') | 'd' | 'e'",
			rank:    "'a' | 'b' | 'c' | 'd' | 'e'",
		},
		{
			name:   "a word that is most of the string is enough",
			source: "a internationalization b c d", words: []string{"a", "internationalization", "b", "c", "d"}, commonCount: 2,
			closest: "'internationalization' & ('b' | 'c' | 'd') | 'b' & ('c' | 'd') | 'c' & ('d')",
			search:  "'internationalization' | 'b' | 'c' | 'd'",
			rank:    "'a' | 'internationalization' | 'b' | 'c' | 'd'",
		},
		{
			name:   "quotes and backslashes are escaped",
			source: `it's c:\x`, words: []string{"it's", `c:\x`},
			search: `'it''s' | 'c:\\x'`, rank: `'it''s' | 'c:\\x'`,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			common := make([]bool, len(tc.words))
			for i := range tc.commonCount {
				common[i] = true
			}
			closest, search, rank := wordQueries(tc.source, tc.words, common)
			require.Equal(t, tc.closest, closest)
			require.Equal(t, tc.search, search)
			require.Equal(t, tc.rank, rank)
		})
	}
}

// Asking for every two words of a long text would make a query too large to run.
func TestWordQueriesOfALongTextStaySmall(t *testing.T) {
	words := make([]string, 10_000)
	for i := range words {
		words[i] = fmt.Sprintf("word%d", i)
	}
	closest, search, rank := wordQueries(strings.Join(words, " "), words, make([]bool, len(words)))
	require.Less(t, len(closest), 10_000)
	require.Equal(t, rank, search)
}
