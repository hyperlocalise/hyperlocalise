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

// IncompleteFile is the file of a language where only a few strings failed. Those strings hold
// their source text or are empty, so the language is also among the unfinished ones.
type IncompleteFile struct {
	FileID      string `json:"fileId"`
	Locale      string `json:"locale"`
	Filename    string `json:"filename"`
	FailedCount int    `json:"failedCount"`
	TotalCount  int    `json:"totalCount"`
}

// IncompleteFiles reads the incomplete files from a finished job's outcome. The list is empty,
// never nil, when there are none, and leaves out a malformed entry. The web app's
// readIncompleteFiles is the same reading.
func IncompleteFiles(outcomePayload []byte) []IncompleteFile {
	files := []IncompleteFile{}
	var outcome struct {
		IncompleteFiles []json.RawMessage `json:"incompleteFiles"`
	}
	if err := json.Unmarshal(outcomePayload, &outcome); err != nil {
		return files
	}
	for _, raw := range outcome.IncompleteFiles {
		var file IncompleteFile
		if err := json.Unmarshal(raw, &file); err != nil || strings.TrimSpace(file.FileID) == "" ||
			strings.TrimSpace(file.Locale) == "" || strings.TrimSpace(file.Filename) == "" {
			continue
		}
		files = append(files, file)
	}
	return files
}
