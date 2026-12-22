package main

import (
	"encoding/json"
)

// A translation revision records the QA checks go-svc ran on its text when it was written, so
// the editor's QA history can say whether a version passed or was saved past its issues. The
// shape matches TranslationRevisionQaCheck in apps/hyperlocalise-web/src/lib/qa/revision-qa-check.ts.
//
// The server re-runs only the deterministic checks it can run in process: format, placeholders,
// length and the policy's segment QA modes. Spelling, glossary and guideline checks run in the
// editor; whatever of those the editor saw failing it may report, and they are stored apart as
// editorReported. The check never blocks the save: the editor's save gate decides that.

// editorCatSpellingEnabled reports whether the project's QA policy enables spelling checks for
// targetLocale. Defaults to true to match DEFAULT_QA_POLICY.
func editorCatSpellingEnabled(policy []byte, targetLocale string) bool {
	if len(policy) == 0 {
		return true
	}
	checks := map[string]qaCheckSetting{}
	if err := json.Unmarshal(policy, &checks); err != nil {
		return true
	}
	setting, ok := checks[QA_MODE_SPELLING]
	if !ok {
		return true
	}
	return setting.ForLocale(targetLocale).Enabled
}
