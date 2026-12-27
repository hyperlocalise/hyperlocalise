package memorymatch

import (
	"fmt"
	"math"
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
			shares := make([]float64, len(tc.words))
			for i := range tc.commonCount {
				shares[i] = commonWordShare
			}
			closest, search, rank := wordQueries(tc.source, tc.words, shares, 100*manyMatches)
			require.Equal(t, tc.closest, closest)
			require.Equal(t, tc.search, search)
			require.Equal(t, tc.rank, rank)
		})
	}
}

// A string asks for two words only when many entries are expected to match one of those it searches.
// Neither a large memory nor frequent words are enough on their own.
func TestWordQueriesAskForTwoWordsOnlyWhenManyEntriesMatch(t *testing.T) {
	words := []string{"the", "a", "b", "c", "d"}
	for _, tc := range []struct {
		name    string
		shares  []float64
		entries float64
		want    bool
	}{
		{"a small memory of repeated words", []float64{0.9, 0.5, 0.25, 0.25, 0}, manyMatches, true},
		{"just too few matches", []float64{0.9, 0.5, 0.25, 0.125, 0}, manyMatches, false},
		{"a large memory of rare words", []float64{0.001, 0, 0, 0, 0}, 100 * manyMatches, false},
		{"a word left out does not count", []float64{0.9, 0, 0, 0, 0}, 100 * manyMatches, false},
		{"no statistics", []float64{0, 0, 0, 0, 0}, 0, false},
		{"an unknown number of entries", []float64{0, 0, 0, 0, 0}, math.Inf(1), true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			closest, search, _ := wordQueries("the a b c d", words, tc.shares, tc.entries)
			require.Equal(t, tc.want, closest != "")
			require.NotEmpty(t, search)
		})
	}
}

// Asking for every two words of a long text would make a query too large to run.
func TestWordQueriesOfALongTextStaySmall(t *testing.T) {
	words := make([]string, 10_000)
	for i := range words {
		words[i] = fmt.Sprintf("word%d", i)
	}
	shares := make([]float64, len(words))
	shares[0] = commonWordShare / 2
	closest, search, rank := wordQueries(strings.Join(words, " "), words, shares, 1_000*manyMatches)
	require.NotEmpty(t, closest)
	require.Less(t, len(closest), 10_000)
	require.Equal(t, rank, search)
}
