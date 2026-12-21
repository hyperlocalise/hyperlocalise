package main

import (
	"slices"

	"golang.org/x/text/language"
)

// dictionaryMaxSharedLocales caps a dictionary's shared locales. There is at
// most one per written language, so real lists are far shorter.
const dictionaryMaxSharedLocales = 200

// dictionaryLocaleGroup identifies the written language of a locale: its
// language and script. Locales of one group are regional variants of each
// other, such as en-US and en-GB. zh-CN and zh-TW are not, because they use
// different scripts. Keep it in step with spellcheckLocaleGroup in the web app.
func dictionaryLocaleGroup(locale string) (string, bool) {
	tag, err := language.Parse(locale)
	if err != nil {
		return "", false
	}
	base, _ := tag.Base()
	script, _ := tag.Script()
	return base.String() + "-" + script.String(), true
}

// normalizeSharedLocales returns the locales canonical, sorted and without
// repeats. It reports false for an unknown locale, or for two locales of one
// group: a variant takes words from a single base locale.
func normalizeSharedLocales(raw []string) ([]string, bool) {
	if len(raw) > dictionaryMaxSharedLocales {
		return nil, false
	}
	locales := []string{}
	byGroup := map[string]string{}
	for _, value := range raw {
		locale, ok := parseCanonicalLocale(value)
		if !ok {
			return nil, false
		}
		group, ok := dictionaryLocaleGroup(locale)
		if !ok {
			return nil, false
		}
		if existing, taken := byGroup[group]; taken {
			if existing != locale {
				return nil, false
			}
			continue
		}
		byGroup[group] = locale
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	return locales, true
}

// dictionaryRowsForLocale keeps the words that apply to locale: its own, and
// those a dictionary shares from another locale of the same group. A
// dictionary's own entry for the locale replaces the shared one, so a variant
// can set its own casing and Match case.
func dictionaryRowsForLocale(rows []dictionaryResolvedWord, locale string) []dictionaryResolvedWord {
	type entry struct{ dictionaryID, folded string }
	own := map[entry]struct{}{}
	for _, row := range rows {
		if row.locale == locale {
			own[entry{row.dictionaryID, row.folded}] = struct{}{}
		}
	}
	group, known := dictionaryLocaleGroup(locale)
	inherits := map[string]bool{}
	result := make([]dictionaryResolvedWord, 0, len(rows))
	for _, row := range rows {
		if row.locale != locale {
			applies, checked := inherits[row.locale]
			if !checked {
				rowGroup, ok := dictionaryLocaleGroup(row.locale)
				applies = known && ok && rowGroup == group
				inherits[row.locale] = applies
			}
			if !applies {
				continue
			}
			if _, replaced := own[entry{row.dictionaryID, row.folded}]; replaced {
				continue
			}
		}
		result = append(result, row)
	}
	return result
}
