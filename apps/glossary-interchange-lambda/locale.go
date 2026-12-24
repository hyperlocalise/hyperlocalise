package main

import (
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/barelocale"
	"golang.org/x/text/language"
)

func normalizeGlossaryLocale(value string) string {
	return strings.ReplaceAll(strings.TrimSpace(value), "_", "-")
}

func localeKey(value string) string {
	return strings.ToLower(normalizeGlossaryLocale(value))
}

func localeLanguage(value string) string {
	value = localeKey(value)
	if index := strings.IndexByte(value, '-'); index >= 0 {
		return value[:index]
	}
	return value
}

func mappedImportLocale(rawLocale string, configuredLocales []string, explicitMapping map[string]string) (string, bool) {
	rawLocale = normalizeGlossaryLocale(rawLocale)
	if rawLocale == "" {
		return "", false
	}

	configured := make(map[string]string, len(configuredLocales))
	for _, locale := range configuredLocales {
		normalized := normalizeGlossaryLocale(locale)
		if normalized != "" {
			configured[localeKey(normalized)] = normalized
		}
	}

	for key, value := range explicitMapping {
		if localeKey(key) != localeKey(rawLocale) {
			continue
		}
		mapped := normalizeGlossaryLocale(value)
		if configuredLocale, ok := configured[localeKey(mapped)]; ok {
			return configuredLocale, true
		}
		return mapped, true
	}

	if configuredLocale, ok := configured[localeKey(rawLocale)]; ok {
		return configuredLocale, false
	}
	// Regional locale tags are explicit. Do not silently replace a configured
	// locale with another region; automatic fallback is for bare language IDs.
	if strings.Contains(rawLocale, "-") {
		return rawLocale, false
	}

	language := localeLanguage(rawLocale)
	candidates := make([]string, 0, len(configured))
	for _, locale := range configured {
		if localeLanguage(locale) == language {
			candidates = append(candidates, locale)
		}
	}
	if len(candidates) == 1 {
		return candidates[0], true
	}
	if len(candidates) > 1 {
		return rawLocale, false
	}
	// The defaults are only used when no locale of the glossary has this language.
	if preferred, ok := barelocale.Default[language]; ok {
		return preferred, true
	}
	return rawLocale, false
}

func canonicalGlossaryImportLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 35 || strings.Contains(trimmed, " ") {
		return "", false
	}
	normalized := strings.ReplaceAll(trimmed, "_", "-")
	tag, err := language.Parse(normalized)
	if err != nil {
		return "", false
	}
	return tag.String(), true
}

func containsConfiguredLocale(locale string, configuredLocales []string) bool {
	key := localeKey(locale)
	for _, configured := range configuredLocales {
		if localeKey(configured) == key {
			return true
		}
	}
	return false
}
