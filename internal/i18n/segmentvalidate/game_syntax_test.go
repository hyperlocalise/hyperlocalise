package segmentvalidate

import (
	"testing"

	"github.com/stretchr/testify/require"
)

const (
	unityItems  = "{0:plural:{} item|{} items}"
	unrealItems = "{Count} {Count}|plural(one=item,other=items)"
)

func TestGameSyntaxKept(t *testing.T) {
	for _, test := range []struct{ name, source, target string }{
		{"unity plural", unityItems, "{0:plural:{} élément|{} éléments}"},
		{"unity plural with more forms", unityItems, "{0:plural:{} przedmiot|{} przedmioty|{} przedmiotów}"},
		{"unity plural in a language with one form", unityItems, "アイテム{0}個"},
		{"unity plural without its name", "{0:item|items}", "{0:élément|éléments}"},
		{"unity plural with an empty form", "{0} item{0:plural:|s}", "{0} élément{0:plural:|s}"},
		{"unity argument inside the forms", "{0:plural:{} item in {bag}|{} items in {bag}}", "{bag}にアイテム{0}個"},
		{"unity choose", "{g:choose(male|female):He|She} left {place}", "{g:choose(male|female):Il|Elle} a quitté {place}"},
		{"number format", "{player.name} has {price:N2}", "{player.name} a {price:N2}"},
		{"date format of the language", "Ends {date:MMM d}", "Endet am {date:d. MMM}"},
		{"unreal plural", unrealItems, "{Count} {Count}|plural(one=élément,other=éléments)"},
		{"unreal argument inside more forms", "{N}|plural(one={N} item,other={N} items)", "{N}|plural(one={N} przedmiot,few={N} przedmioty,many={N} przedmiotów,other={N} przedmiotu)"},
		{"unreal quoted text", `{N}|plural(one="a, b",other="c)")`, `{N}|plural(one="d, e",other="f)")`},
		{"unreal korean particle", "{Name} joined {Count}|plural(one=team,other=teams)", "{Name}|hpp(이,가) {Count} 팀에 들어왔습니다"},
		{"prose in braces", "Name {note: optional}", "Nom {remarque : facultatif}"},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.NoError(t, FirstValidationError("Shop.csv", test.source, test.target))
		})
	}
}

func TestGameSyntaxBroken(t *testing.T) {
	for _, test := range []struct{ name, source, target, check string }{
		{"unity number lost", unityItems, "éléments", "format-missing-token"},
		{"unity argument renamed", "{count:plural:item|items}", "{nombre:plural:élément|éléments}", "format-missing-token"},
		{"unity brace lost", unityItems, "{0:plural:{} élément|{} éléments", "format-parse-error"},
		{"unity choice translated", "{g:choose(male|female):He|She}", "{g:choose(homme|femme):Il|Elle}", "format-icu-mismatch"},
		{"unity choice text lost", "{g:choose(male|female):He|She}", "{g:choose(male|female):Il}", "format-icu-mismatch"},
		{"unity argument inside the forms lost", "{0:plural:{} item in {bag}|{} items in {bag}}", "{0:plural:{} élément|{} éléments}", "format-missing-token"},
		{"formatted number lost", "{name} has {price:N2}", "{name} a", "format-missing-token"},
		{"plain argument next to a plural lost", "{name}: {0:plural:item|items}", "{0:plural:élément|éléments}", "format-missing-token"},
		{"unreal form translated", unrealItems, "{Count} {Count}|plural(un=élément,autre=éléments)", "format-parse-error"},
		{"unreal bracket lost", unrealItems, "{Count} {Count}|plural(one=élément,other=éléments", "format-parse-error"},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.Error(t, FirstValidationError("Shop.csv", test.source, test.target))
			checks := ValidateSegment(Request{SourceText: test.source, TargetText: test.target, SourcePath: "Shop.csv", TargetLocale: "fr"})
			require.Equal(t, test.check, checks[0].ID, checks[0].Message)
		})
	}
}

func TestGamePluralForms(t *testing.T) {
	const missing = "format-icu-missing-plural-case"
	for _, test := range []struct {
		name, locale, source, target string
		fails                        bool
	}{
		{"unreal plural lost", "de", unrealItems, "{Count} Gegenstände", true},
		{"unity plural lost", "de", unityItems, "{0} Gegenstände", true},
		{"unreal plural not needed", "ja", unrealItems, "アイテム{Count}個", false},
		{"unity plural not needed", "ja", unityItems, "アイテム{0}個", false},
		{"unreal polish forms missing", "pl", unrealItems, "{Count} {Count}|plural(one=przedmiot,other=przedmiotów)", true},
		{"unreal polish forms", "pl", unrealItems, "{Count} {Count}|plural(one=przedmiot,few=przedmioty,many=przedmiotów,other=przedmiotu)", false},
		{"unity form missing in polish", "pl-PL", unityItems, "{0:plural:{} przedmiot|{} przedmioty}", true},
		{"unity polish forms", "pl", unityItems, "{0:plural:{} przedmiot|{} przedmioty|{} przedmiotów}", false},
		{"unity plural not needed in hungarian", "hu", unityItems, "{0} tárgy", false},
		{"unity kept", "de", unityItems, "{0:plural:{} Gegenstand|{} Gegenstände}", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			var found bool
			for _, check := range ValidateSegment(Request{SourceText: test.source, TargetText: test.target, SourcePath: "Game.po", TargetLocale: test.locale}) {
				found = found || check.ID == missing
				if !test.fails {
					require.NotEqual(t, StatusFail, check.Status, check.Message)
				}
			}
			require.Equal(t, test.fails, found)
		})
	}
}

func TestGameSyntaxLeavesOtherMessagesAlone(t *testing.T) {
	for _, message := range []string{
		"Hello {name}", "{count, plural, one {# item} other {# items}}", "{{name}}: hi", "Note: a } b", "{note: optional}", "a|b {x} | plural(one=1)",
	} {
		require.False(t, usesGameSyntax(message), message)
	}
}
