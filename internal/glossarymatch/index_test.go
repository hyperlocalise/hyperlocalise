package glossarymatch

import (
	"math/rand/v2"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestTermIndexCandidatesInTheOrderAdded(t *testing.T) {
	index := NewTermIndex()
	for _, term := range []string{"Shopping cart", "refund", "", "booking", "決済", "C++", "refunds", "parcel"} {
		index.Add(term)
	}
	require.Equal(t, []int{1, 6}, index.Candidates("Two REFUNDS"))
	require.Equal(t, []int{0, 3}, index.Candidates("Book a shopping cart"))
	require.Equal(t, []int{4}, index.Candidates("今すぐ決済する"))
	require.Equal(t, []int{5}, index.Candidates("Learn C++"))
	require.Empty(t, index.Candidates("Hello"))
	require.Empty(t, index.Candidates(""))
}

// The index may offer too many terms, but never miss one that matches.
func TestTermIndexNeverMissesAMatch(t *testing.T) {
	pieces := []string{
		"book", "Booking", "bookings", "refund", "refunds", "news", "new", "Pay", "paying", "PayPal", "ing", "s", "x",
		"決", "決済", "カード", "ราคา", "İstanbul", "Straße", "ÉTÉ", "été", "C++", "++", "#", "a-b", "a_b", "é", "42", "\xff",
	}
	separators := []string{" ", " ", " ", "", "-", ", ", ".", "\n"}
	random := rand.New(rand.NewPCG(1, 2))
	phrase := func(most int) string {
		var b strings.Builder
		for i := range 1 + random.IntN(most) {
			if i > 0 {
				b.WriteString(separators[random.IntN(len(separators))])
			}
			b.WriteString(pieces[random.IntN(len(pieces))])
		}
		return b.String()
	}

	terms := make([]string, 400)
	index := NewTermIndex()
	for i := range terms {
		terms[i] = phrase(3)
		index.Add(terms[i])
	}
	matches := 0
	for range 1500 {
		text := phrase(8)
		candidates := map[int]bool{}
		for _, i := range index.Candidates(text) {
			candidates[i] = true
		}
		for i, term := range terms {
			for _, caseSensitive := range []bool{false, true} {
				if ContainsTerm(text, term, caseSensitive) || ContainsTermExact(text, term, caseSensitive) {
					matches++
					require.True(t, candidates[i], "text %q holds term %q", text, term)
				}
			}
		}
	}
	require.Greater(t, matches, 10_000)
}
