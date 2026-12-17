package main

import (
	"context"
	"encoding/json"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qaenforce"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// A translation revision records the QA checks go-svc ran on its text when it was written, so
// the editor's QA history can say whether a version passed or was saved past its issues. The
// shape matches TranslationRevisionQaCheck in apps/hyperlocalise-web/src/lib/qa/revision-qa-check.ts.
//
// The server re-runs only the deterministic checks it can run in process: format, placeholders,
// length and the policy's segment QA modes. Spelling, glossary and guideline checks run in the
// editor; whatever of those the editor saw failing it may report, and they are stored apart as
// editorReported. The check never blocks the save: the editor's save gate decides that.

const (
	revisionQaCheckVersion = 1
	// Bounds what one revision stores, whatever the editor sends.
	maxRevisionQaFailures   = 40
	maxRevisionQaFieldRunes = 64
)

type revisionQaFailure struct {
	ID       string `json:"id"`
	Status   string `json:"status"`
	Category string `json:"category,omitempty"`
}

type revisionQaCheck struct {
	Version   int    `json:"version"`
	CheckedBy string `json:"checkedBy"`
	// Trigger is what wrote the revision: editor_save, editor_approve, editor_status or
	// editor_replace.
	Trigger string `json:"trigger"`
	// Modes are the optional segment QA modes that ran; format and length always run.
	Modes  []string            `json:"modes"`
	Failed []revisionQaFailure `json:"failed"`
	// Overridden is set when the editor reported that the person chose to save anyway.
	Overridden     bool                `json:"overridden"`
	EditorReported []revisionQaFailure `json:"editorReported,omitempty"`
}

// editorCatQaReport is what the editor may send with a save: whether the person saved past
// warnings, and the failing checks it ran that the server cannot re-run.
type editorCatQaReport struct {
	Overridden bool                `json:"overridden"`
	Failed     []revisionQaFailure `json:"failed"`
}

// defaultEditorCatQaModes matches DEFAULT_QA_POLICY in apps/hyperlocalise-web/src/lib/qa/qa-policy.ts.
var defaultEditorCatQaModes = map[string]bool{
	segmentvalidate.QAModeNotLocalized:      true,
	segmentvalidate.QAModeWhitespaceOnly:    true,
	segmentvalidate.QAModeSameAsSource:      true,
	segmentvalidate.QAModeEscapedChar:       true,
	segmentvalidate.QAModeNumbers:           false,
	segmentvalidate.QAModePunctuation:       false,
	segmentvalidate.QAModeCharacterCase:     false,
	segmentvalidate.QAModeUnreachablePlural: true,
}

// editorCatQaModes is the segment QA modes the project's policy enables for a locale.
func editorCatQaModes(policy []byte, targetLocale string) []string {
	checks := map[string]qaCheckSetting{}
	if len(policy) > 0 {
		_ = json.Unmarshal(policy, &checks)
	}
	modes := []string{}
	for _, mode := range segmentvalidate.KnownQAModes() {
		enabled := defaultEditorCatQaModes[mode]
		if setting, ok := checks[mode]; ok {
			enabled = setting.forLocale(targetLocale).Enabled
		}
		if enabled {
			modes = append(modes, mode)
		}
	}
	return modes
}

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
	return setting.forLocale(targetLocale).Enabled
}

func loadEditorCatQaPolicy(ctx context.Context, db dictionaryDB, organizationID, projectID string) ([]byte, error) {
	var policy []byte
	err := db.QueryRow(ctx, `select qa_check_policy from projects where id=$1 and organization_id=$2`, projectID, organizationID).Scan(&policy)
	return policy, err
}

func truncateRevisionQaField(value string) string {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) <= maxRevisionQaFieldRunes {
		return value
	}
	return string([]rune(value)[:maxRevisionQaFieldRunes])
}

func sanitizeRevisionQaFailures(failures []revisionQaFailure) []revisionQaFailure {
	out := make([]revisionQaFailure, 0, min(len(failures), maxRevisionQaFailures))
	for _, failure := range failures {
		if len(out) == maxRevisionQaFailures {
			break
		}
		id := truncateRevisionQaField(failure.ID)
		if id == "" || (failure.Status != segmentvalidate.StatusFail && failure.Status != segmentvalidate.StatusWarn) {
			continue
		}
		out = append(out, revisionQaFailure{ID: id, Status: failure.Status, Category: truncateRevisionQaField(failure.Category)})
	}
	return out
}

type editorCatQaCheckInput struct {
	validation editorCatValidationInput
	policy     []byte
	trigger    string
	report     *editorCatQaReport
}

// runEditorCatQaCheck validates the saved text in process and returns the revision's record.
func runEditorCatQaCheck(input editorCatQaCheckInput) revisionQaCheck {
	modes := editorCatQaModes(input.policy, input.validation.targetLocale)
	limit := 0
	if input.validation.maxLength != nil && *input.validation.maxLength > 0 {
		limit = *input.validation.maxLength
	}
	failed := []revisionQaFailure{}
	for _, check := range segmentvalidate.ValidateSegment(segmentvalidate.Request{
		SourceText:          input.validation.sourceText,
		TargetText:          input.validation.targetText,
		SourcePath:          input.validation.sourcePath,
		MaxLength:           limit,
		TargetLocale:        input.validation.targetLocale,
		MessageFormat:       segmentvalidate.ParseMessageFormat(input.validation.messageFormat),
		PlaceholderPatterns: input.validation.placeholderPatterns,
		Modes:               modes,
	}) {
		if check.Status == segmentvalidate.StatusFail || check.Status == segmentvalidate.StatusWarn {
			failed = append(failed, revisionQaFailure{ID: check.ID, Status: check.Status, Category: check.Category})
		}
	}
	record := revisionQaCheck{
		Version:   revisionQaCheckVersion,
		CheckedBy: "server",
		Trigger:   input.trigger,
		Modes:     modes,
		Failed:    sanitizeRevisionQaFailures(failed),
	}
	if input.report != nil {
		record.EditorReported = sanitizeRevisionQaFailures(input.report.Failed)
		// Saving anyway only means something when there was an issue to save past.
		record.Overridden = input.report.Overridden && (len(record.Failed) > 0 || len(record.EditorReported) > 0)
	}
	return record
}

// encodeRevisionQaCheck returns the jsonb value for project_translation_revisions.qa_check.
func encodeRevisionQaCheck(record revisionQaCheck) []byte {
	encoded, err := json.Marshal(record)
	if err != nil {
		return nil
	}
	return encoded
}

// qaActivityFields are the summary fields added to string_segment_translation_updated.
func (record revisionQaCheck) qaActivityFields(payload map[string]any) {
	payload["qaFailedCount"] = len(record.Failed) + len(record.EditorReported)
	if record.Overridden {
		payload["qaOverridden"] = true
	}
}

// editorCatRejectMustFix refuses a translation that fails a check the project's QA policy makes
// must fix. The editor stops these before saving; this holds every other client to the same rule.
func editorCatRejectMustFix(policy []byte, input editorCatValidationInput) error {
	limit := 0
	if input.maxLength != nil && *input.maxLength > 0 {
		limit = *input.maxLength
	}
	violations := qaenforce.Check(policy, segmentvalidate.Request{
		SourceText:          input.sourceText,
		TargetText:          input.targetText,
		SourcePath:          input.sourcePath,
		MaxLength:           limit,
		TargetLocale:        input.targetLocale,
		MessageFormat:       segmentvalidate.ParseMessageFormat(input.messageFormat),
		PlaceholderPatterns: input.placeholderPatterns,
	})
	if len(violations) == 0 {
		return nil
	}
	return editorCatFailure(422, "qa_must_fix_failed", input.sourcePath+": "+violations[0].Message)
}

// loadEditorCatValidationInput reads the key's source text and its file's validation settings.
func loadEditorCatValidationInput(ctx context.Context, db dictionaryDB, organizationID, projectID, keyID, fallbackSourcePath, targetText, targetLocale string) (editorCatValidationInput, error) {
	input := editorCatValidationInput{targetText: targetText, targetLocale: targetLocale}
	err := db.QueryRow(ctx, `
        select k.source_text, coalesce(f.source_path, $4), k.max_length, coalesce(f.message_format, 'auto'), `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`
        from project_translation_keys k
        left join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=$3`,
		organizationID, projectID, keyID, fallbackSourcePath,
	).Scan(&input.sourceText, &input.sourcePath, &input.maxLength, &input.messageFormat, &input.placeholderPatterns)
	return input, err
}
