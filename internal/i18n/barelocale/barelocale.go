// Package barelocale finds the regional locale behind a bare language ID, such as "fr".
//
// Crowdin and other TMSs name their main languages without a region, while native projects,
// glossaries and memories store locales such as fr-FR. Texts match only when both agree.
package barelocale

import "strings"

// Default is the regional locale a TMS means by a bare language ID.
var Default = map[string]string{
	"ar": "ar-SA",
	"de": "de-DE",
	"en": "en-US",
	"es": "es-ES",
	"fa": "fa-IR",
	"fr": "fr-FR",
	"he": "he-IL",
	"hi": "hi-IN",
	"id": "id-ID",
	"it": "it-IT",
	"ja": "ja-JP",
	"ko": "ko-KR",
	"nl": "nl-NL",
	"pl": "pl-PL",
	"pt": "pt-BR",
	"ro": "ro-RO",
	"ru": "ru-RU",
	"sv": "sv-SE",
	"th": "th-TH",
	"tr": "tr-TR",
	"uk": "uk-UA",
	"vi": "vi-VN",
	"zh": "zh-CN",
}

// Regional returns the locale in use for a bare language: the language itself when it is in use
// without a region, then its only regional locale in use, then the default. A locale that names a
// region or script is explicit and stays as it is, and so does a language without a default.
func Regional(locale string, inUse []string) string {
	if strings.Contains(locale, "-") {
		return locale
	}
	regional := map[string]bool{}
	only := ""
	for _, candidate := range inUse {
		if strings.EqualFold(candidate, locale) {
			return candidate
		}
		if language, _, ok := strings.Cut(candidate, "-"); ok && strings.EqualFold(language, locale) {
			regional[candidate] = true
			only = candidate
		}
	}
	if len(regional) == 1 {
		return only
	}
	if preferred, ok := Default[strings.ToLower(locale)]; ok {
		return preferred
	}
	return locale
}
