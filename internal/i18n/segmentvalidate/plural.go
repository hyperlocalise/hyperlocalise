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

// EmptyPluralCases returns the plural or selectordinal categories, `other` included, that an
// ICU block in message has a case for but whose text is blank, such as
// `{count, plural, one {Ein Element} other {}}`. A form the locale selects shows nothing when
// its case is blank, so approval needs text in each. Exact cases such as `=0 {}` may be blank
// on purpose and are left alone, as are categories the locale never selects.
func EmptyPluralCases(locale, message string) []string {
	if strings.TrimSpace(locale) == "" || !strings.ContainsAny(message, "{") {
		return nil
	}
	elements, err := icuparser.Parse(message, nil)
	if err != nil {
		return nil
	}
	var out []string
	seen := map[string]struct{}{}
	var walk func([]icuparser.Element)
	walk = func(elements []icuparser.Element) {
		for _, element := range elements {
			switch element := element.(type) {
			case icuparser.PluralElement:
				pluralType := string(element.Type())
				required := pluralrules.Categories(locale, pluralType)
				for _, option := range element.Options {
					walk(option.Value)
					_, used := required[option.Selector]
					if option.Selector != "other" && !used {
						continue
					}
					if !blankElements(option.Value) {
						continue
					}
					if _, ok := seen[option.Selector]; ok {
						continue
					}
					seen[option.Selector] = struct{}{}
					out = append(out, option.Selector)
				}
			case icuparser.SelectElement:
				for _, option := range element.Options {
					walk(option.Value)
				}
			case icuparser.TagElement:
				walk(element.Children)
			}
		}
	}
	walk(elements)
	return out
}

// blankElements reports whether a case's text is only whitespace.
func blankElements(elements []icuparser.Element) bool {
	for _, element := range elements {
		literal, ok := element.(icuparser.LiteralElement)
		if !ok || strings.TrimSpace(literal.Value) != "" {
			return false
		}
	}
	return true
}

func EmptyPluralMessage(locale string, cases []string) string {
	if len(cases) == 1 {
		return fmt.Sprintf("Locale %s needs text in plural case %q.", locale, cases[0])
	}
	quoted := make([]string, len(cases))
	for i, category := range cases {
		quoted[i] = fmt.Sprintf("%q", category)
	}
	return fmt.Sprintf("Locale %s needs text in plural cases %s.", locale, strings.Join(quoted, ", "))
}
