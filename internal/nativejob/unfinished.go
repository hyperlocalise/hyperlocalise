package nativejob

import (
	"encoding/json"
	"slices"
	"strings"
)

// UnfinishedLocales reads which languages a finished job did not translate in full, and the job
// that retries them, from its outcome. The list is empty, never nil, when the outcome names none;
// the retry is nil when there is none. File jobs name the languages in failedLocales. Key jobs
// save a count per language of the strings that failed, or whose source changed during the run.
// The web app's publicJobUnfinishedLocales is the same reading.
func UnfinishedLocales(outcomePayload []byte) (failedLocales []string, followUpJobID *string) {
	failedLocales = []string{}
	var outcome map[string]any
	if err := json.Unmarshal(outcomePayload, &outcome); err != nil {
		return failedLocales, nil
	}
	add := func(locale string) {
		if strings.TrimSpace(locale) != "" && !slices.Contains(failedLocales, locale) {
			failedLocales = append(failedLocales, locale)
		}
	}
	if locales, ok := outcome["failedLocales"].([]any); ok {
		for _, value := range locales {
			if locale, ok := value.(string); ok {
				add(locale)
			}
		}
	}
	if outcome["kind"] == "key_translation_result" {
		for _, field := range []string{"failed", "stale"} {
			counts, _ := outcome[field].(map[string]any)
			for locale, value := range counts {
				if count, ok := value.(float64); ok && count > 0 {
					add(locale)
				}
			}
		}
		slices.Sort(failedLocales)
	}
	if id, ok := outcome["followUpJobId"].(string); ok && strings.TrimSpace(id) != "" {
		id = strings.TrimSpace(id)
		followUpJobID = &id
	}
	return failedLocales, followUpJobID
}
