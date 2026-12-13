package pathresolver

import "strings"

const (
	tokenSource           = "{{source}}"
	tokenTarget           = "{{target}}"
	tokenLocaleDir        = "{{localeDir}}"
	tokenAndroidCode      = "{{androidCode}}"
	tokenIOSCode          = "{{iosCode}}"
	tokenTwoLetterCode    = "{{twoLetterCode}}"
	tokenUnderscoreLocale = "{{underscoreLocale}}"
	legacyLocale          = "[locale]"
)

func ResolveSourcePath(pattern, sourceLocale string) string {
	return resolve(pattern, sourceLocale, sourceLocale, nil)
}

func ResolveTargetPath(pattern, sourceLocale, targetLocale string) string {
	return resolve(pattern, sourceLocale, targetLocale, nil)
}

// ResolveTargetPathMapped resolves a target pattern, writing the mapped code of the target
// locale for {{target}} and [locale] when mapping has one. {{localeDir}}, {{source}} and the
// derived tokens ({{androidCode}}, {{iosCode}}, {{twoLetterCode}}, {{underscoreLocale}}) are
// computed from the unmapped locales.
func ResolveTargetPathMapped(pattern, sourceLocale, targetLocale string, mapping map[string]string) string {
	return resolve(pattern, sourceLocale, targetLocale, mapping)
}

// MappedLocale returns the code mapping gives locale, or locale itself.
func MappedLocale(locale string, mapping map[string]string) string {
	if code, ok := mapping[locale]; ok && strings.TrimSpace(code) != "" {
		return strings.TrimSpace(code)
	}
	return locale
}

// LocaleDirNames lists locales followed by the mapped codes that differ from them.
func LocaleDirNames(locales []string, mapping map[string]string) []string {
	names := append([]string(nil), locales...)
	for _, locale := range locales {
		if code := MappedLocale(locale, mapping); code != locale {
			names = append(names, code)
		}
	}
	return names
}

func resolve(pattern, sourceLocale, targetLocale string, mapping map[string]string) string {
	mappedTarget := targetLocale
	if sourceLocale != targetLocale {
		mappedTarget = MappedLocale(targetLocale, mapping)
	}
	localeDir := targetLocale
	if sourceLocale == targetLocale {
		localeDir = ""
	}

	path := strings.ReplaceAll(pattern, tokenSource, sourceLocale)
	path = strings.ReplaceAll(path, tokenTarget, mappedTarget)
	path = strings.ReplaceAll(path, tokenLocaleDir, localeDir)
	path = strings.ReplaceAll(path, legacyLocale, mappedTarget)
	path = strings.ReplaceAll(path, tokenAndroidCode, AndroidCode(targetLocale))
	path = strings.ReplaceAll(path, tokenIOSCode, IOSCode(targetLocale))
	path = strings.ReplaceAll(path, tokenTwoLetterCode, TwoLetterCode(targetLocale))
	path = strings.ReplaceAll(path, tokenUnderscoreLocale, UnderscoreLocale(targetLocale))

	for strings.Contains(path, "//") {
		path = strings.ReplaceAll(path, "//", "/")
	}

	// If the original pattern was relative, ensure the resolved path remains relative
	// by trimming any leading slash that might have been introduced by tokens
	// at the start of the pattern resolving to empty strings.
	if !strings.HasPrefix(pattern, "/") && !strings.HasPrefix(pattern, `\`) {
		path = strings.TrimPrefix(path, "/")
	}

	return path
}

func localeSubtags(locale string) []string {
	normalized := strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
	parts := strings.Split(normalized, "-")
	subtags := make([]string, 0, len(parts))
	for _, part := range parts {
		if part != "" {
			subtags = append(subtags, part)
		}
	}
	return subtags
}

func isAlpha(value string) bool {
	for _, r := range value {
		if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') {
			return false
		}
	}
	return value != ""
}

// AndroidCode returns the Android resource qualifier for a BCP-47 locale: `en` → `en`,
// `pt-BR` → `pt-rBR`, and any other shape → `b+` with the subtags joined by `+`
// (`zh-Hans` → `b+zh+Hans`, `es-419` → `b+es+419`).
func AndroidCode(locale string) string {
	subtags := localeSubtags(locale)
	switch {
	case len(subtags) == 0:
		return ""
	case len(subtags) == 1:
		return subtags[0]
	case len(subtags) == 2 && len(subtags[1]) == 2 && isAlpha(subtags[1]):
		return subtags[0] + "-r" + strings.ToUpper(subtags[1])
	default:
		return "b+" + strings.Join(subtags, "+")
	}
}

// iosScriptRegions maps Chinese region locales to the script-based codes Apple uses.
var iosScriptRegions = map[string]string{
	"zh-cn": "zh-Hans",
	"zh-sg": "zh-Hans",
	"zh-tw": "zh-Hant",
	"zh-hk": "zh-Hant-HK",
	"zh-mo": "zh-Hant-MO",
}

// IOSCode returns the locale code iOS and macOS projects use for a BCP-47 locale.
func IOSCode(locale string) string {
	code := strings.Join(localeSubtags(locale), "-")
	if mapped, ok := iosScriptRegions[strings.ToLower(code)]; ok {
		return mapped
	}
	return code
}

// TwoLetterCode returns the language subtag of a locale, lower-cased.
func TwoLetterCode(locale string) string {
	subtags := localeSubtags(locale)
	if len(subtags) == 0 {
		return ""
	}
	return strings.ToLower(subtags[0])
}

// UnderscoreLocale returns the locale with `-` replaced by `_`.
func UnderscoreLocale(locale string) string {
	return strings.ReplaceAll(strings.TrimSpace(locale), "-", "_")
}
