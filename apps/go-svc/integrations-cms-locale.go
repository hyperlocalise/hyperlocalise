package main

import (
	"slices"
	"strings"

	"golang.org/x/text/language"
)

const cmsFormalGerman = "de-form"

// The tables below mirror apps/hyperlocalise-web/src/lib/intercom/intercom-locale.ts, which
// imports and pushes use. Keep them the same, or a picker accepts a locale the import rejects.

// cmsLocaleToProject maps a provider's language key to the project locale it stands for.
var cmsLocaleToProject = map[string]string{
	"ar": "ar-SA", "bg": "bg", "bs": "bs", "ca": "ca", "cs": "cs-CZ", "da": "da-DK", "de": "de-DE",
	cmsFormalGerman: cmsFormalGerman, "el": "el-GR", "en": "en", "es": "es-ES", "et": "et", "fi": "fi-FI",
	"fr": "fr-FR", "he": "he-IL", "hr": "hr", "hu": "hu-HU", "id": "id-ID", "it": "it-IT", "ja": "ja-JP",
	"ko": "ko-KR", "lt": "lt", "lv": "lv", "mn": "mn", "nb": "nb-NO", "nl": "nl-NL", "pl": "pl-PL",
	"pt": "pt-PT", "pt-BR": "pt-BR", "ro": "ro-RO", "ru": "ru-RU", "sl": "sl", "sr": "sr", "sv": "sv-SE",
	"tr": "tr-TR", "vi": "vi-VN", "zh-CN": "zh-CN", "zh-TW": "zh-TW",
}

// cmsProjectToLocale is the other direction, with the regions that share a language-only key.
var cmsProjectToLocale = func() map[string]string {
	table := map[string]string{"en-US": "en", "en-GB": "en", "en-AU": "en", "en-IN": "en", "es-MX": "es", "fr-CA": "fr"}
	for locale, project := range cmsLocaleToProject {
		table[project] = locale
		table[locale] = locale
	}
	return table
}()

// cmsLockedLocales never stand in for each other, though they share a language.
var cmsLockedLocales = [][2]string{{"pt", "pt-BR"}, {"zh-CN", "zh-TW"}, {"de", cmsFormalGerman}, {"de-DE", cmsFormalGerman}}

func normalizeCMSLocale(locale string) string {
	locale = strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
	if strings.EqualFold(locale, cmsFormalGerman) {
		return cmsFormalGerman
	}
	if tag, err := language.Parse(locale); err == nil && tag != language.Und {
		return tag.String()
	}
	return locale
}

func cmsLocaleParts(locale string) (base, region string) {
	locale = normalizeCMSLocale(locale)
	if locale == cmsFormalGerman {
		return locale, ""
	}
	if tag, err := language.Parse(locale); err == nil {
		rawBase, _, rawRegion := tag.Raw()
		if rawRegion.String() != "ZZ" {
			region = rawRegion.String()
		}
		return rawBase.String(), region
	}
	parts := strings.Split(locale, "-")
	if len(parts) > 1 && len(parts[1]) == 2 {
		region = strings.ToUpper(parts[1])
	}
	return strings.ToLower(parts[0]), region
}

func cmsLocaleKeys(locale string) []string {
	normalized := normalizeCMSLocale(locale)
	keys := []string{normalized}
	for _, table := range []map[string]string{cmsProjectToLocale, cmsLocaleToProject} {
		if key, ok := table[normalized]; ok {
			keys = append(keys, normalizeCMSLocale(key))
		}
	}
	return keys
}

func areCMSLocalesLocked(left, right string) bool {
	leftKeys, rightKeys := cmsLocaleKeys(left), cmsLocaleKeys(right)
	for _, key := range leftKeys {
		if slices.Contains(rightKeys, key) {
			return false
		}
	}
	for _, pair := range cmsLockedLocales {
		if (slices.Contains(leftKeys, pair[0]) && slices.Contains(rightKeys, pair[1])) ||
			(slices.Contains(leftKeys, pair[1]) && slices.Contains(rightKeys, pair[0])) {
			return true
		}
	}
	return false
}

// resolveCMSLocale finds the available locale that stands for preferred: the same tag, then the
// table's key for it, then the plain language. It is empty when none does.
func resolveCMSLocale(preferred string, available []string) string {
	find := func(wanted string) string {
		wanted = normalizeCMSLocale(wanted)
		for _, locale := range available {
			if strings.TrimSpace(locale) != "" && normalizeCMSLocale(locale) == wanted {
				return locale
			}
		}
		return ""
	}
	if match := find(preferred); match != "" {
		return match
	}
	if key, ok := cmsProjectToLocale[normalizeCMSLocale(preferred)]; ok {
		if match := find(key); match != "" {
			return match
		}
	}
	base, region := cmsLocaleParts(preferred)
	sameLanguage := map[string]string{}
	first := ""
	for _, locale := range available {
		candidateBase, candidateRegion := cmsLocaleParts(locale)
		if strings.TrimSpace(locale) == "" || candidateBase != base || areCMSLocalesLocked(preferred, locale) {
			continue
		}
		if candidateRegion == "" {
			return locale
		}
		if first == "" {
			first = locale
		}
		sameLanguage[strings.ToLower(normalizeCMSLocale(locale))] = locale
	}
	if region == "" && len(sameLanguage) == 1 {
		return first
	}
	return ""
}
