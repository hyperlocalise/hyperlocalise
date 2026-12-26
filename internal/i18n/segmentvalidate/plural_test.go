package segmentvalidate

import (
	"slices"
	"testing"
)

func TestUnreachablePluralCases(t *testing.T) {
	got := UnreachablePluralCases("ja", "{count, plural, one {# file} other {# files}}")
	if !slices.Equal(got, []string{"one"}) {
		t.Fatalf("got %v, want [one]", got)
	}
	if got := UnreachablePluralCases("ja", "{count, plural, other {# files}}"); len(got) != 0 {
		t.Fatalf("other-only = %v", got)
	}
	if got := UnreachablePluralCases("en-US", "{count, plural, one {# file} other {# files}}"); len(got) != 0 {
		t.Fatalf("english = %v", got)
	}
}

func TestUnreachablePluralCheck(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText:   "{count, plural, one {# file} other {# files}}",
		TargetText:   "{count, plural, one {# 件} other {# 件}}",
		SourcePath:   "messages/ja.json",
		TargetLocale: "ja",
		Modes:        []string{QAModeUnreachablePlural},
	})
	var found Check
	for _, check := range checks {
		if check.ID == "qa-unreachable-plural-case" {
			found = check
		}
	}
	if found.ID == "" || found.Status != StatusWarn {
		t.Fatalf("expected unreachable plural warning, got %+v", checks)
	}
	if !slices.Equal(found.RelatedTokens, []string{"one"}) {
		t.Fatalf("tokens = %v", found.RelatedTokens)
	}
}

func TestUnreachablePluralCheckKeepsSourceCategoriesValid(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText:   "{count, plural, one {# file} other {# files}}",
		TargetText:   "{count, plural, one {# tệp} other {# tệp}}",
		SourcePath:   "messages/vi.json",
		TargetLocale: "vi",
		Modes:        []string{QAModeUnreachablePlural},
	})
	for _, check := range checks {
		if check.Status == StatusFail {
			t.Fatalf("source plural categories must not fail ICU parity, got %+v", checks)
		}
	}
}

func TestICUParityAllowsLocaleSpecificPluralCategories(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText:   "{count, plural, one {# file} other {# files}}",
		TargetText:   "{count, plural, other {# 件}}",
		SourcePath:   "messages/ja.json",
		TargetLocale: "ja",
	})
	if len(checks) != 1 || checks[0].Status != StatusPass {
		t.Fatalf("expected format pass for ja other-only, got %+v", checks)
	}
}

func TestMissingPluralCheckFailsWhenTheTargetKeepsTheSourceForms(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText:   "{count, plural, one {# file} other {# files}}",
		TargetText:   "{count, plural, one {# plik} other {# pliku}}",
		SourcePath:   "messages/en.json",
		TargetLocale: "pl",
	})
	var found Check
	for _, check := range checks {
		if check.ID == "format-icu-missing-plural-case" {
			found = check
		}
	}
	if found.Status != StatusFail {
		t.Fatalf("expected missing plural failure, got %+v", checks)
	}
	if !slices.Equal(found.RelatedTokens, []string{"few", "many"}) {
		t.Fatalf("tokens = %v", found.RelatedTokens)
	}
}

func TestMissingPluralCheckPassesTargetOnlyForms(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText:   "{count, plural, one {# file} other {# files}}",
		TargetText:   "{count, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}",
		SourcePath:   "messages/en.json",
		TargetLocale: "pl",
	})
	for _, check := range checks {
		if check.Status == StatusFail {
			t.Fatalf("unexpected failure %+v", check)
		}
	}
}

func TestMissingPluralCheckNeedsATargetLocale(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "{count, plural, one {# file} other {# files}}",
		TargetText: "{count, plural, one {# plik} other {# pliku}}",
		SourcePath: "messages/en.json",
	})
	for _, check := range checks {
		if check.ID == "format-icu-missing-plural-case" {
			t.Fatalf("unexpected check without a locale: %+v", check)
		}
	}
}

func TestEmptyPluralCases(t *testing.T) {
	cases := []struct {
		name    string
		locale  string
		message string
		want    []string
	}{
		{"blank other", "de-DE", "{count, plural, one {Ein Element} other {}}", []string{"other"}},
		{"whitespace few", "pl-PL", "{count, plural, one {# plik} few {  } many {# plików} other {# pliku}}", []string{"few"}},
		{"pound only is text", "en-US", "{count, plural, one {#} other {#}}", nil},
		{"blank exact case is allowed", "en-US", "{count, plural, =0 {} one {# file} other {# files}}", nil},
		{"unused category is not asked for", "ja", "{count, plural, one {} other {# 件}}", nil},
		{"blank many for millions", "fr-FR", "{count, plural, one {# fichier} many {} other {# fichiers}}", []string{"many"}},
		{"no many for millions", "fr-FR", "{count, plural, one {# fichier} other {# fichiers}}", nil},
		{"nested in a tag", "en-US", "<b>{count, plural, one {# file} other {}}</b>", []string{"other"}},
		{"filled", "en-US", "{count, plural, one {# file} other {# files}}", nil},
		{"not ICU", "en-US", "plain text", nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := EmptyPluralCases(tc.locale, tc.message); !slices.Equal(got, tc.want) {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}
