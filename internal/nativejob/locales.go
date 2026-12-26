package nativejob

import (
	"slices"
	"strings"

	"golang.org/x/text/language"
)

const maxLocaleLength = 64

// LocaleScope is the languages a project accepts.
type LocaleScope struct {
	// Source is native or external_tms.
	Source        string
	SourceLocale  *string
	TargetLocales []string
}

// LocaleError is a locale the project does not accept, with the platform's code and message.
type LocaleError struct {
	Code    string
	Message string
}

func (e LocaleError) Error() string { return e.Message }

// ValidateLocales ports validateJobLocalesAgainstProject: external TMS projects take the
// provider's exact locale IDs; native projects take canonical tags the project enables.
func ValidateLocales(scope LocaleScope, sourceLocale string, targetLocales []string) error {
	duplicate := LocaleError{Code: "duplicate_job_target_locales", Message: "Target locales must be unique"}
	if scope.Source == "external_tms" {
		if scope.SourceLocale != nil && sourceLocale != *scope.SourceLocale {
			return LocaleError{Code: "job_source_locale_not_in_project", Message: "Source locale must match the synced TMS project source locale"}
		}
		if len(scope.TargetLocales) > 0 {
			var invalid []string
			for _, locale := range targetLocales {
				if !slices.Contains(scope.TargetLocales, locale) {
					invalid = append(invalid, locale)
				}
			}
			if len(invalid) > 0 {
				return LocaleError{Code: "job_target_locale_not_in_project", Message: "Target locales must be configured on the project: " + strings.Join(invalid, ", ")}
			}
		}
		unique := map[string]struct{}{}
		for _, locale := range targetLocales {
			unique[locale] = struct{}{}
		}
		if len(unique) != len(targetLocales) {
			return duplicate
		}
		return nil
	}
	source, ok := CanonicalLocale(sourceLocale)
	if !ok {
		return LocaleError{Code: "invalid_job_source_locale", Message: "Invalid source locale"}
	}
	if scope.SourceLocale != nil && !strings.EqualFold(strings.TrimSpace(*scope.SourceLocale), source) {
		return LocaleError{Code: "job_source_locale_not_in_project", Message: "Source locale must match the project source locale"}
	}
	seen := map[string]struct{}{}
	for _, raw := range targetLocales {
		target, ok := CanonicalLocale(raw)
		if !ok {
			return LocaleError{Code: "invalid_job_target_locale", Message: "Invalid target locale: " + raw}
		}
		if len(scope.TargetLocales) > 0 {
			enabled := false
			for _, entry := range scope.TargetLocales {
				if strings.EqualFold(strings.TrimSpace(entry), target) {
					enabled = true
					break
				}
			}
			if !enabled {
				return LocaleError{Code: "job_target_locale_not_in_project", Message: "Target locale is not enabled on this project: " + target}
			}
		}
		if strings.EqualFold(target, source) {
			return LocaleError{Code: "job_source_in_targets", Message: "Source locale cannot appear in target locales"}
		}
		key := strings.ToLower(target)
		if _, dup := seen[key]; dup {
			return duplicate
		}
		seen[key] = struct{}{}
	}
	return nil
}

// CanonicalLocale follows canonicalizeLocale in the web app, which uses
// Intl.getCanonicalLocales: "en-us" becomes "en-US" and "iw" becomes "he".
func CanonicalLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	// Intl rejects underscores and private-use-only tags; x/text accepts them.
	if trimmed == "" || strings.Contains(trimmed, "_") || len(trimmed) > maxLocaleLength {
		return "", false
	}
	tag, err := language.Parse(trimmed)
	if err != nil || tag == language.Und {
		return "", false
	}
	return tag.String(), true
}
