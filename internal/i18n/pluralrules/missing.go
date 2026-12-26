package pluralrules

import (
	"strconv"
	"strings"

	"golang.org/x/text/feature/plural"
	"golang.org/x/text/language"
)

// Missing returns, in CLDR order, the plural categories locale selects that options has
// no case for. A category counts as covered by exact cases such as "=1" when those are
// the only numbers it selects, as English "one" is for "=1". An empty or unparsable
// locale produces no findings.
func Missing(locale, pluralType string, options []string) []string {
	required := Categories(locale, pluralType)
	if len(required) == 0 {
		return nil
	}
	have := map[string]struct{}{}
	exact := map[int]struct{}{}
	for _, option := range options {
		have[option] = struct{}{}
		if n, err := strconv.Atoi(strings.TrimPrefix(option, "=")); err == nil && strings.HasPrefix(option, "=") {
			exact[n] = struct{}{}
		}
	}
	var out []string
	for _, category := range []string{CategoryZero, CategoryOne, CategoryTwo, CategoryFew, CategoryMany} {
		if _, ok := required[category]; !ok {
			continue
		}
		if _, ok := have[category]; ok {
			continue
		}
		if len(exact) > 0 && coveredByExact(locale, pluralType, category, exact) {
			continue
		}
		out = append(out, category)
	}
	return out
}

// coveredByExact reports whether every probed number locale maps to category is one of
// the exact integers, and no fraction maps to it.
func coveredByExact(locale, pluralType, category string, exact map[int]struct{}) bool {
	tag, err := language.Parse(locale)
	if err != nil {
		return false
	}
	rules := plural.Cardinal
	if pluralType == "selectordinal" {
		rules = plural.Ordinal
	}
	for _, n := range probeIntegers {
		if formName(rules.MatchPlural(tag, n, 0, 0, 0, 0)) != category {
			continue
		}
		if _, ok := exact[n]; !ok {
			return false
		}
	}
	if pluralType != "selectordinal" {
		for _, n := range []int{0, 1, 2} {
			if formName(rules.MatchPlural(tag, n, 1, 1, 1, 0)) == category {
				return false
			}
		}
	}
	return true
}
