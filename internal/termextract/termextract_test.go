package termextract

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func extract(locale string, minOccurrences int, known []string, texts ...string) []Candidate {
	return Extract(texts, Options{Locale: locale, MinOccurrences: minOccurrences, MaxWords: 4, Known: known})
}

func termsOf(candidates []Candidate) []string {
	terms := []string{}
	for _, candidate := range candidates {
		terms = append(terms, candidate.Term)
	}
	return terms
}

func TestExtractCountsPhrases(t *testing.T) {
	found := extract("en-US", 3, nil,
		"Your shopping cart is empty",
		"Add it to the shopping cart, then open the shopping cart again",
		"Shopping carts expire",
		"The courier is late",
	)
	require.Equal(t, []string{"shopping cart"}, termsOf(found), "its own words and the plural are not candidates of their own")
	require.Equal(t, 4, found[0].Occurrences)
	require.Equal(t, 3, found[0].Texts)
	require.Len(t, found[0].Examples, 3)
	require.Equal(t, Example{Text: 0, Start: 5, End: 18}, found[0].Examples[0])
}

func TestExtractKeepsAWordUsedOnItsOwn(t *testing.T) {
	found := extract("en", 2, nil, "Gift card balance", "Buy a gift card", "This card expired", "Another card", "That card")
	require.ElementsMatch(t, []string{"card", "gift card"}, termsOf(found))
}

func TestExtractLeavesOutKnownTerms(t *testing.T) {
	texts := []string{"Parcel locker in Berlin", "Open the parcel locker", "Two parcel lockers", "Courier here", "Courier there"}
	require.ElementsMatch(t, []string{"courier", "parcel locker"}, lower(termsOf(extract("en", 2, nil, texts...))))
	require.Equal(t, []string{"courier"}, lower(termsOf(extract("en", 2, []string{"Parcel Lockers"}, texts...))),
		"a known term hides its plural and the words that are only in it")
}

func lower(terms []string) []string {
	for i := range terms {
		terms[i] = strings.ToLower(terms[i])
	}
	return terms
}

func TestExtractWritesTermsAsTheyAreUsed(t *testing.T) {
	for _, test := range []struct {
		name, want string
		texts      []string
	}{
		{"a capital at the start of a sentence is no name", "courier", []string{"Courier delays", "Courier fees", "Ask the courier"}},
		{"a name keeps its capitals", "Smart Locker", []string{"Smart Locker", "Try Smart Locker", "With Smart Locker"}},
		{"an abbreviation keeps its capitals", "VAT", []string{"VAT", "Without VAT", "Plus VAT"}},
		{"the singular wins", "invoice", []string{"The invoices", "All invoices", "An invoice"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.Equal(t, []string{test.want}, termsOf(extract("en", 3, nil, test.texts...)))
		})
	}
}

func TestExtractReadsOnlyWhatPeopleRead(t *testing.T) {
	for _, text := range []string{
		"{courier} parcel", "{{courier}} parcel", "${courier} parcel", "%{courier} parcel", "%(courier)s parcel",
		`<a class="courier">parcel</a>`, "\x1eHLHTPH_courier_1\x1fparcel", "https://courier.example/courier parcel",
		"help@courier.example parcel", "{courier, date, medium} parcel", "&courier; parcel", "courier_id parcel", "{courier, number} parcel",
	} {
		t.Run(text, func(t *testing.T) {
			require.Equal(t, []string{"parcel"}, termsOf(extract("en", 2, nil, text, text)))
		})
	}
	plural := "{count, plural, one {# parcel locker} other {# parcel lockers}}"
	require.Equal(t, []string{"parcel locker"}, termsOf(extract("en", 2, nil, plural)))
}

func TestExtractDoesNotJoinAcrossPunctuation(t *testing.T) {
	require.ElementsMatch(t, []string{"parcel", "locker"}, lower(termsOf(extract("en", 2, nil, "Parcel. Locker", "Parcel, locker", "Parcel {name} locker"))))
}

func TestExtractLanguages(t *testing.T) {
	for _, test := range []struct {
		locale string
		texts  []string
		want   string
	}{
		{"fr-FR", []string{"Ouvrez l’espace de travail", "L'espace de travail est vide", "Votre espace de travail"}, "espace de travail"},
		{"it-IT", []string{"Apri l'area di lavoro", "Nell'area di lavoro", "La tua area di lavoro"}, "area di lavoro"},
		{"de-DE", []string{"Der Warenkorb ist leer", "In den Warenkorb", "Ihr Warenkorb"}, "Warenkorb"},
		{"ja-JP", []string{"翻訳メモリを開く", "この翻訳メモリは空です", "翻訳メモリの名前"}, "翻訳メモリ"},
		{"zh-CN", []string{"打开术语表", "您的术语表", "这个术语表"}, "术语表"},
		{"ru-RU", []string{"Корзина пуста", "Ваша Корзина", "Корзина"}, "Корзина"},
	} {
		t.Run(test.locale, func(t *testing.T) {
			require.Equal(t, test.want, extract(test.locale, 3, nil, test.texts...)[0].Term)
		})
	}
}

func TestExtractLimits(t *testing.T) {
	texts := []string{"red alpine rescue helicopter", "red alpine rescue helicopter"}
	one := Extract(texts, Options{Locale: "en", MinOccurrences: 2, MaxWords: 1})
	require.Len(t, one, 4)
	require.Equal(t, []string{"red alpine rescue helicopter"}, termsOf(Extract(texts, Options{Locale: "en", MinOccurrences: 2, MaxWords: 99})))
	require.Empty(t, Extract(texts, Options{Locale: "en", MinOccurrences: 3, MaxWords: 4}))
	require.Empty(t, Extract(nil, Options{}))
	require.Empty(t, extract("en", 1, nil, "", "\xff\xfe", "123 456", "\x1e", "'", "- -"))
}

func TestContext(t *testing.T) {
	text := "Open <b>the</b>\nparcel  locker {name}"
	start := strings.Index(text, "parcel")
	before, match, after := Context(text, Example{Start: start, End: start + len("parcel  locker")}, 90)
	require.Equal(t, []string{"Open the ", "parcel locker", " {name}"}, []string{before, match, after})

	text = strings.Repeat("één twee ", 40) + "locker" + strings.Repeat(" größe", 40)
	start = strings.Index(text, "locker")
	before, match, after = Context(text, Example{Start: start, End: start + len("locker")}, 30)
	require.Equal(t, "locker", match)
	require.Regexp(t, `^…(één|twee) .* $`, before)
	require.Regexp(t, `^ größe.*größe…$`, after)
	require.Less(t, len(before)+len(after), 70)
}

func FuzzExtract(f *testing.F) {
	f.Add("Open the parcel locker {name}", "en")
	f.Add("翻訳メモリ<b>を</b>\x1eHLHTPH_a_1\x1f", "ja")
	f.Add("l’\xff'- {a, plural, other {# x}}", "fr")
	f.Fuzz(func(t *testing.T, text, locale string) {
		texts := []string{text, text}
		for _, candidate := range Extract(texts, Options{Locale: locale, MinOccurrences: 2, MaxWords: 3}) {
			require.NotEmpty(t, strings.TrimSpace(candidate.Term))
			for _, example := range candidate.Examples {
				Context(texts[example.Text], example, 20)
			}
		}
	})
}

func BenchmarkExtract(b *testing.B) {
	texts := make([]string, 50_000)
	for i := range texts {
		texts[i] = fmt.Sprintf("Open parcel locker number%d with the pickup code from order group%d", i%5000, i%300)
	}
	for b.Loop() {
		Extract(texts, Options{Locale: "en", MinOccurrences: 3, MaxWords: 4})
	}
}
