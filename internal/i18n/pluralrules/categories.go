package pluralrules

import (
	"sync"

	"golang.org/x/text/feature/plural"
	"golang.org/x/text/language"
)

const (
	CategoryZero = "zero"
	CategoryOne  = "one"
	CategoryTwo  = "two"
	CategoryFew  = "few"
	CategoryMany = "many"
)

var cldrCategories = map[string]struct{}{
	CategoryZero: {},
	CategoryOne:  {},
	CategoryTwo:  {},
	CategoryFew:  {},
	CategoryMany: {},
}

var (
	cardinalCache sync.Map
	ordinalCache  sync.Map
)

var probeIntegers = []int{
	0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
	20, 21, 22, 24, 25, 100, 101, 102, 111, 1000, 10000, 100000, 1000000, 2000000,
}

// millionsManyLanguages select "many" for whole millions, as French does in "1 000 000 de
// fichiers". CLDR added the rule in version 38; golang.org/x/text has older data. The category is
// left out of Categories because files in these languages usually have only "one" and "other", and
// Missing must not ask for it.
var millionsManyLanguages = map[string]struct{}{
	"ca": {}, "es": {}, "fr": {}, "it": {}, "lld": {}, "pt": {}, "scn": {}, "vec": {},
}

// Selects reports whether locale selects category for any number. Unlike Categories, it includes
// the "many" of millionsManyLanguages. An unparsable locale selects nothing.
func Selects(locale, pluralType, category string) bool {
	if _, ok := Categories(locale, pluralType)[category]; ok {
		return true
	}
	if category != CategoryMany || pluralType == "selectordinal" {
		return false
	}
	tag, err := language.Parse(locale)
	if err != nil {
		return false
	}
	base, _ := tag.Base()
	_, ok := millionsManyLanguages[base.String()]
	return ok
}

// Unreachable returns CLDR plural categories in options that locale never selects.
// Exact matches such as "=0" and the required "other" case are ignored.
// An empty or unparsable locale produces no findings.
func Unreachable(locale, pluralType string, options []string) []string {
	if Categories(locale, pluralType) == nil {
		return nil
	}
	var out []string
	seen := map[string]struct{}{}
	for _, option := range options {
		if _, ok := cldrCategories[option]; !ok {
			continue
		}
		if Selects(locale, pluralType, option) {
			continue
		}
		if _, ok := seen[option]; ok {
			continue
		}
		seen[option] = struct{}{}
		out = append(out, option)
	}
	return out
}

// Categories returns the CLDR category set for locale, not including "other". These are the forms a
// translation needs: see Selects for the optional "many" of French and similar languages.
func Categories(locale, pluralType string) map[string]struct{} {
	tag, err := language.Parse(locale)
	if err != nil {
		return nil
	}
	base, confidence := tag.Base()
	if confidence == language.No {
		return nil
	}
	cacheKey := base.String()
	cache := &cardinalCache
	rules := plural.Cardinal
	if pluralType == "selectordinal" {
		cache = &ordinalCache
		rules = plural.Ordinal
	}
	if cached, ok := cache.Load(cacheKey); ok {
		return cached.(map[string]struct{})
	}
	found := probeCategories(rules, tag)
	actual, _ := cache.LoadOrStore(cacheKey, found)
	return actual.(map[string]struct{})
}

func probeCategories(rules *plural.Rules, tag language.Tag) map[string]struct{} {
	found := map[string]struct{}{}
	for _, n := range probeIntegers {
		if name := formName(rules.MatchPlural(tag, n, 0, 0, 0, 0)); name != "" {
			found[name] = struct{}{}
		}
	}
	for _, n := range []int{0, 1, 2} {
		if name := formName(rules.MatchPlural(tag, n, 1, 1, 1, 0)); name != "" {
			found[name] = struct{}{}
		}
	}
	return found
}

func formName(form plural.Form) string {
	switch form {
	case plural.Zero:
		return CategoryZero
	case plural.One:
		return CategoryOne
	case plural.Two:
		return CategoryTwo
	case plural.Few:
		return CategoryFew
	case plural.Many:
		return CategoryMany
	default:
		return ""
	}
}
