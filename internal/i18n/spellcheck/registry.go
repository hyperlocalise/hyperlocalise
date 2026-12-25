package spellcheck

import (
	"errors"
	"fmt"
	"sort"
)

type DictionaryFiles struct {
	AffFile string
	DicFile string
}

var ErrUnsupportedLocale = errors.New("spellcheck: locale is not supported")

var supportedDictionaries = map[string]DictionaryFiles{
	"ar-SA":      {AffFile: "ar.aff", DicFile: "ar.dic"},
	"bg-BG":      {AffFile: "bg_BG.aff", DicFile: "bg_BG.dic"},
	"ca-ES":      {AffFile: "ca.aff", DicFile: "ca.dic"},
	"cs-CZ":      {AffFile: "cs_CZ.aff", DicFile: "cs_CZ.dic"},
	"da-DK":      {AffFile: "da_DK.aff", DicFile: "da_DK.dic"},
	"de-DE":      {AffFile: "de_DE_frami.aff", DicFile: "de_DE_frami.dic"},
	"el-GR":      {AffFile: "el_GR.aff", DicFile: "el_GR.dic"},
	"en-AU":      {AffFile: "en_AU.aff", DicFile: "en_AU.dic"},
	"en-GB":      {AffFile: "en_GB.aff", DicFile: "en_GB.dic"},
	"en-US":      {AffFile: "en_US.aff", DicFile: "en_US.dic"},
	"es-AR":      {AffFile: "es_AR.aff", DicFile: "es_AR.dic"},
	"es-ES":      {AffFile: "es_ES.aff", DicFile: "es_ES.dic"},
	"es-MX":      {AffFile: "es_MX.aff", DicFile: "es_MX.dic"},
	"et-EE":      {AffFile: "et_EE.aff", DicFile: "et_EE.dic"},
	"fa-IR":      {AffFile: "fa-IR.aff", DicFile: "fa-IR.dic"},
	"fr-FR":      {AffFile: "fr.aff", DicFile: "fr.dic"},
	"hi-IN":      {AffFile: "hi_IN.aff", DicFile: "hi_IN.dic"},
	"hr-HR":      {AffFile: "hr_HR.aff", DicFile: "hr_HR.dic"},
	"hu-HU":      {AffFile: "hu_HU.aff", DicFile: "hu_HU.dic"},
	"id-ID":      {AffFile: "id_ID.aff", DicFile: "id_ID.dic"},
	"it-IT":      {AffFile: "it_IT.aff", DicFile: "it_IT.dic"},
	"ko-KR":      {AffFile: "ko_KR.aff", DicFile: "ko_KR.dic"},
	"lt-LT":      {AffFile: "lt.aff", DicFile: "lt.dic"},
	"lv-LV":      {AffFile: "lv_LV.aff", DicFile: "lv_LV.dic"},
	"ms-MY":      {AffFile: "ms_MY.aff", DicFile: "ms_MY.dic"},
	"nb-NO":      {AffFile: "nb_NO.aff", DicFile: "nb_NO.dic"},
	"nl-NL":      {AffFile: "nl_NL.aff", DicFile: "nl_NL.dic"},
	"pl-PL":      {AffFile: "pl_PL.aff", DicFile: "pl_PL.dic"},
	"pt-BR":      {AffFile: "pt_BR.aff", DicFile: "pt_BR.dic"},
	"pt-PT":      {AffFile: "pt_PT.aff", DicFile: "pt_PT.dic"},
	"ro-RO":      {AffFile: "ro_RO.aff", DicFile: "ro_RO.dic"},
	"ru-RU":      {AffFile: "ru_RU.aff", DicFile: "ru_RU.dic"},
	"sk-SK":      {AffFile: "sk_SK.aff", DicFile: "sk_SK.dic"},
	"sl-SI":      {AffFile: "sl_SI.aff", DicFile: "sl_SI.dic"},
	"sr-Latn-RS": {AffFile: "sr-Latn.aff", DicFile: "sr-Latn.dic"},
	"sr-RS":      {AffFile: "sr.aff", DicFile: "sr.dic"},
	"sv-SE":      {AffFile: "sv_SE.aff", DicFile: "sv_SE.dic"},
	"tr-TR":      {AffFile: "tr_TR.aff", DicFile: "tr_TR.dic"},
	"uk-UA":      {AffFile: "uk_UA.aff", DicFile: "uk_UA.dic"},
	"vi-VN":      {AffFile: "vi_VN.aff", DicFile: "vi_VN.dic"},
}

// borrowedDictionaries maps a locale without a dictionary of its own to the one
// whose dictionary it uses. Words that only the borrower has go in its own file
// in words/.
var borrowedDictionaries = map[string]string{
	"bg":     "bg-BG",
	"ca":     "ca-ES",
	"en":     "en-US",
	"en-IN":  "en-GB",
	"es-419": "es-MX",
	"et":     "et-EE",
	"fr-CA":  "fr-FR",
	"hr":     "hr-HR",
	"lt":     "lt-LT",
	"lv":     "lv-LV",
	"sk":     "sk-SK",
	"sl":     "sl-SI",
	"sr":     "sr-RS",
}

type Registry struct {
	dictionaries map[string]DictionaryFiles
	// borrowed holds the locales that use the dictionary of another one.
	borrowed map[string]string
}

func NewRegistry(dictionaries map[string]DictionaryFiles) *Registry {
	copied := make(map[string]DictionaryFiles, len(dictionaries))
	for locale, files := range dictionaries {
		copied[locale] = files
	}
	return &Registry{dictionaries: copied}
}

func LoadRegistry() *Registry {
	registry := NewRegistry(supportedDictionaries)
	registry.borrowed = borrowedDictionaries
	for locale, owner := range borrowedDictionaries {
		registry.dictionaries[locale] = supportedDictionaries[owner]
	}
	return registry
}

func (r *Registry) Resolve(locale string) (DictionaryFiles, error) {
	files, ok := r.dictionaries[locale]
	if !ok {
		return DictionaryFiles{}, fmt.Errorf("%w: %q", ErrUnsupportedLocale, locale)
	}
	return files, nil
}

func (r *Registry) SupportedLocales() []string {
	locales := make([]string, 0, len(r.dictionaries))
	for locale := range r.dictionaries {
		locales = append(locales, locale)
	}
	sort.Strings(locales)
	return locales
}
