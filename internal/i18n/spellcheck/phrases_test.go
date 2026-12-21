package spellcheck

import (
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestUnacceptedWordsMatchesPhrases(t *testing.T) {
	for _, tc := range []struct {
		name     string
		accepted []string
		in       string
		want     []string
	}{
		{"phrase", []string{"Hyper Localise"}, "Try Hyper Localise today", []string{"Try", "today"}},
		{"phrase ignores case", []string{"Hyper Localise"}, "HYPER localise", nil},
		{"part of a phrase alone", []string{"Hyper Localise"}, "Hyper fast, Localise", []string{"Hyper", "fast", "Localise"}},
		{"longer last word", []string{"Hyper Localise"}, "Hyper Localised", []string{"Hyper", "Localised"}},
		{"several spaces", []string{"Hyper Localise"}, "Hyper \n Localise", nil},
		{"non-breaking space", []string{"Hyper Localise"}, "Hyper\u00a0Localise Hyper&nbsp;Localise", nil},
		{"punctuation between", []string{"Hyper Localise"}, "Hyper, Localise", []string{"Hyper", "Localise"}},
		{"tag between", []string{"Hyper Localise"}, "<b>Hyper</b> Localise", nil},
		{"placeholder between", []string{"Hyper Localise"}, "Hyper {name} Localise", []string{"Hyper", "Localise"}},
		{"interpolation between", []string{"Hyper Localise"}, "Hyper {{name}} Localise", []string{"Hyper", "Localise"}},
		{"printf between", []string{"Hyper Localise"}, "Hyper %s Localise", []string{"Hyper", "Localise"}},
		{"code between", []string{"Hyper Localise"}, "Hyper `x` Localise", []string{"Hyper", "Localise"}},
		{"plural branches", []string{"Hyper Localise"}, "{n, plural, one {Hyper} other {Localise}}", []string{"Hyper", "Localise"}},
		{"inside a plural branch", []string{"Hyper Localise"}, "{n, plural, one {Hyper Localise} other {files}}", []string{"files"}},
		{"overlapping phrases", []string{"Alfa Bravo", "Bravo Charlie"}, "Alfa Bravo Charlie", nil},
		{"longer phrase", []string{"Acme", "Acme Cloud Pro"}, "Acme Cloud Pro, Acme Cloud", []string{"Cloud"}},

		{"dot", []string{"Node.js"}, "Use Node.js.", []string{"Use"}},
		{"dot without the rest", []string{"Node.js"}, "Node. js", []string{"Node", "js"}},
		{"leading dot", []string{".NET"}, "Use .NET or NET", []string{"Use", "or", "NET"}},
		{"trailing dot", []string{"Inc."}, "Acme Inc. Inc", []string{"Acme", "Inc"}},
		{"not inside a hyphenated word", []string{"Node.js"}, "semi-Node.js Node.js-based", []string{"semi-Node", "js", "Node", "js-based"}},
		{"ampersand", []string{"AT&T"}, "Call AT&T", []string{"Call"}},
		{"ampersand entity", []string{"AT&T"}, "AT&amp;T AT&#38;T", nil},
		{"longer ampersand word", []string{"AT&T"}, "AT&Two", []string{"AT", "Two"}},

		{"tag inside a dotted name", []string{"Node.js"}, "Node.<b>js</b> <i>Node</i>.js Node<b>.js</b>", nil},
		{"tag inside an ampersand name", []string{"AT&T"}, "AT&<b>T</b> <b>AT</b>&amp;T A<b>T&T</b>", nil},
		{"custom tag inside a name", []string{"Node.js"}, "Node.<link href=\"/a>b\">js</link>", nil},
		{"tags instead of a space", []string{"Hyper Localise"}, "<b>Hyper</b><i>Localise</i> Hyper<br>Localise", nil},
		{"block tag inside a name", []string{"Node.js"}, "<p>Node.</p><p>js</p>", []string{"Node", "js"}},
		{"object inside a name", []string{"Node.js"}, "Node.<icon/>js", []string{"Node", "js"}},
		{"tag before a longer word", []string{"AT&T"}, "AT&<b>T</b>wo", []string{"AT", "T", "wo"}},

		{"digits", []string{"Windows 11", "3M Pro", "Product-1"}, "Windows 11, 3M Pro, Product-1", nil},
		{"longer number", []string{"Windows 11"}, "Windows 110", []string{"Windows"}},
		{"typographic apostrophe", []string{"Levi's Store"}, "Levi\u2019s Store", nil},
		{"decomposed text", []string{"Café Olé"}, "Cafe\u0301 Ole\u0301", nil},
		{"soft hyphen", []string{"Hyper Localise"}, "Hy\u00adper Loca\u00adlise", nil},
		{"single words still match", []string{"Hyper Localise", "AuthKit"}, "authkit", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, UnacceptedWords(tc.in, NewAcceptedWords(tc.accepted)))
		})
	}
}

func TestNewPolicyWordsKeepsEveryEntry(t *testing.T) {
	long := strings.Repeat("a", MaxWordLength+1)
	words := []string{"می\u200cخواهم", "क्\u200dष", long, "Hyper  Localise", " "}
	for i := range MaxResolvedWords {
		words = append(words, "w"+strconv.Itoa(i))
	}
	accepted := NewPolicyWords(words, nil)

	require.Equal(t, MaxResolvedWords+4, accepted.Len())
	require.Empty(t, UnacceptedWords("می\u200cخواهم क्\u200dष "+long+" Hyper Localise", accepted))
}

func FuzzUnacceptedWords(f *testing.F) {
	f.Add("Node.<b>js</b> A<i>T</i>&T", "AT&T")
	f.Add("Hyper&nbsp;Localise Node.js AT&amp;T \xff .NET", "Hyper Localise")
	f.Fuzz(func(t *testing.T, text, entry string) {
		// Accepting entries only ever removes words from what Tokenize returns.
		words := Tokenize(text)
		for _, word := range UnacceptedWords(text, NewAcceptedWords([]string{entry, "Node.js", ".NET"})) {
			for len(words) > 0 && words[0] != word {
				words = words[1:]
			}
			require.NotEmpty(t, words)
			words = words[1:]
		}
	})
}
