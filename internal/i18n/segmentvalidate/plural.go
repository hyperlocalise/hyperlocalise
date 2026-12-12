package segmentvalidate

import (
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pluralrules"
)

// UnreachablePluralCases returns CLDR plural or selectordinal categories in
// message that locale never selects.
func UnreachablePluralCases(locale, message string) []string {
	if strings.TrimSpace(locale) == "" || !strings.ContainsAny(message, "{") {
		return nil
	}
	inv, err := icuparser.ParseInvariant(message)
	if err != nil {
		return nil
	}
	var out []string
	seen := map[string]struct{}{}
	for _, block := range inv.ICUBlocks {
		if block.Type != "plural" && block.Type != "selectordinal" {
			continue
		}
		for _, category := range pluralrules.Unreachable(locale, block.Type, block.Options) {
			if _, ok := seen[category]; ok {
				continue
			}
			seen[category] = struct{}{}
			out = append(out, category)
		}
	}
	return out
}

func UnreachablePluralMessage(locale string, cases []string) string {
	if len(cases) == 1 {
		return fmt.Sprintf("Locale %s never selects plural case %q.", locale, cases[0])
	}
	quoted := make([]string, len(cases))
	for i, category := range cases {
		quoted[i] = fmt.Sprintf("%q", category)
	}
	return fmt.Sprintf("Locale %s never selects plural cases %s.", locale, strings.Join(quoted, ", "))
}

// MissingPluralCases returns the plural or selectordinal categories locale selects that
// an ICU block in message has no case for, such as "few" and "many" in a Polish
// translation that kept the English one/other shape.
func MissingPluralCases(locale, message string) []string {
	if strings.TrimSpace(locale) == "" || !strings.ContainsAny(message, "{") {
		return nil
	}
	inv, err := icuparser.ParseInvariant(message)
	if err != nil {
		return nil
	}
	var out []string
	seen := map[string]struct{}{}
	for _, block := range inv.ICUBlocks {
		if block.Type != "plural" && block.Type != "selectordinal" {
			continue
		}
		for _, category := range pluralrules.Missing(locale, block.Type, block.Options) {
			if _, ok := seen[category]; ok {
				continue
			}
			seen[category] = struct{}{}
			out = append(out, category)
		}
	}
	return out
}

func MissingPluralMessage(locale string, cases []string) string {
	if len(cases) == 1 {
		return fmt.Sprintf("Locale %s needs plural case %q.", locale, cases[0])
	}
	quoted := make([]string, len(cases))
	for i, category := range cases {
		quoted[i] = fmt.Sprintf("%q", category)
	}
	return fmt.Sprintf("Locale %s needs plural cases %s.", locale, strings.Join(quoted, ", "))
}

// missingPluralCheck fails a translation whose ICU plural lacks a form the target
// locale selects. The source language's forms are not enough: Polish needs few and
// many where English has only one and other.
func missingPluralCheck(locale, target string) (Check, bool) {
	cases := MissingPluralCases(locale, target)
	if len(cases) == 0 {
		return Check{}, false
	}
	return Check{
		ID:            "format-icu-missing-plural-case",
		Label:         "Plural forms",
		Status:        StatusFail,
		Message:       MissingPluralMessage(locale, cases),
		Category:      "icu",
		RelatedTokens: cases,
	}, true
}
