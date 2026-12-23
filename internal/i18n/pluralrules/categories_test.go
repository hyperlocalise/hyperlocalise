package pluralrules

import (
	"slices"
	"testing"
)

func TestUnreachableJapaneseCardinalOne(t *testing.T) {
	got := Unreachable("ja", "plural", []string{"one", "other"})
	if !slices.Equal(got, []string{"one"}) {
		t.Fatalf("ja unreachable = %v, want [one]", got)
	}
}

func TestUnreachableJapaneseOtherOnly(t *testing.T) {
	if got := Unreachable("ja-JP", "plural", []string{"other"}); len(got) != 0 {
		t.Fatalf("ja-JP other-only = %v", got)
	}
}

func TestUnreachableEnglishAllowsOne(t *testing.T) {
	if got := Unreachable("en-US", "plural", []string{"one", "other"}); len(got) != 0 {
		t.Fatalf("en-US one/other = %v", got)
	}
}

func TestUnreachableIgnoresExactMatches(t *testing.T) {
	if got := Unreachable("ja", "plural", []string{"=0", "other"}); len(got) != 0 {
		t.Fatalf("exact zero = %v", got)
	}
}

func TestUnreachableUnknownLocale(t *testing.T) {
	if got := Unreachable("", "plural", []string{"one", "other"}); got != nil {
		t.Fatalf("empty locale = %v", got)
	}
	if got := Unreachable("!!!", "plural", []string{"one", "other"}); got != nil {
		t.Fatalf("invalid locale = %v", got)
	}
}

func TestUnreachableSelectOrdinalUsesOrdinalRules(t *testing.T) {
	got := Unreachable("ja", "selectordinal", []string{"one", "other"})
	if !slices.Equal(got, []string{"one"}) {
		t.Fatalf("ja ordinal unreachable = %v, want [one]", got)
	}
}

func TestUnreachableAllowsManyForMillions(t *testing.T) {
	options := []string{"one", "many", "other"}
	for _, locale := range []string{"fr", "fr-FR", "es-419", "it", "pt-BR", "pt-PT", "ca"} {
		if got := Unreachable(locale, "plural", options); len(got) != 0 {
			t.Errorf("%s unreachable = %v, want none", locale, got)
		}
		// The form is optional: most files have only one and other.
		if got := Missing(locale, "plural", []string{"one", "other"}); len(got) != 0 {
			t.Errorf("%s missing = %v, want none", locale, got)
		}
	}
	for locale, pluralType := range map[string]string{"en": "plural", "de": "plural", "fr": "selectordinal"} {
		if got := Unreachable(locale, pluralType, options); !slices.Contains(got, "many") {
			t.Errorf("%s %s unreachable = %v, want many in it", locale, pluralType, got)
		}
	}
	if got := Unreachable("fr", "plural", []string{"one", "few", "many", "other"}); !slices.Equal(got, []string{"few"}) {
		t.Errorf("fr unreachable = %v, want [few]", got)
	}
}
