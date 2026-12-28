package main

import (
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/acceptedwords"
)

// dictionaryMaxSharedLocales caps a dictionary's shared locales. There is at
// most one per written language, so real lists are far shorter.
const dictionaryMaxSharedLocales = 200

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
		group, ok := acceptedwords.LocaleGroup(locale)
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
