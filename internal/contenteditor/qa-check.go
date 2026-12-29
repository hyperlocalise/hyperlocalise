package contenteditor

import (
	"context"
	"encoding/json"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qaenforce"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/straytext"
)

const (
	revisionQaCheckVersion = 1
	// Bounds what one revision stores, whatever the editor sends.
	MaxRevisionQaFailures   = 40
	MaxRevisionQaFieldRunes = 64
)

type RevisionQaFailure struct {
	ID       string `json:"id"`
	Status   string `json:"status"`
	Category string `json:"category,omitempty"`
}

type RevisionQaCheck struct {
	Version   int    `json:"version"`
	CheckedBy string `json:"checkedBy"`
	// Trigger is what wrote the revision: editor_save, editor_approve, editor_status or
	// editor_replace.
	Trigger string `json:"trigger"`
	// Modes are the optional segment QA modes that ran; format and length always run.
	Modes  []string            `json:"modes"`
	Failed []RevisionQaFailure `json:"failed"`
	// Overridden is set when the editor reported that the person chose to save anyway.
	Overridden     bool                `json:"overridden"`
	EditorReported []RevisionQaFailure `json:"editorReported,omitempty"`
}

// QaReport is what the editor may send with a save: whether the person saved past
// warnings, and the failing checks it ran that the server cannot re-run.
type QaReport struct {
	Overridden bool                `json:"overridden"`
	Failed     []RevisionQaFailure `json:"failed"`
}

// defaultEditorCatQaModes matches DEFAULT_QA_POLICY in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
var defaultEditorCatQaModes = map[string]bool{
	segmentvalidate.QAModeNotLocalized:      true,
	segmentvalidate.QAModeWhitespaceOnly:    true,
	segmentvalidate.QAModeSameAsSource:      true,
	segmentvalidate.QAModeEscapedChar:       true,
	segmentvalidate.QAModeNumbers:           false,
	segmentvalidate.QAModePunctuation:       false,
	segmentvalidate.QAModeCharacterCase:     false,
	segmentvalidate.QAModeUnreachablePlural: true,
	segmentvalidate.QAModeStrayText:         true,
	segmentvalidate.QAModeTagSpaces:         true,
}

// QaModes is the segment QA modes the project's policy enables for a locale.
func QaModes(policy []byte, targetLocale string) []string {
	checks := map[string]QaCheckSetting{}
	if len(policy) > 0 {
		_ = json.Unmarshal(policy, &checks)
	}
	modes := []string{}
	for _, mode := range segmentvalidate.KnownQAModes() {
		enabled := defaultEditorCatQaModes[mode]
		if setting, ok := checks[mode]; ok {
			enabled = setting.ForLocale(targetLocale).Enabled
		}
		if enabled {
			modes = append(modes, mode)
		}
	}
	return modes
}

// QaPolicySQL reads a project's QA policy by project and organization.
const QaPolicySQL = `select qa_check_policy from projects where id=$1 and organization_id=$2`

func LoadQaPolicy(ctx context.Context, db DB, organizationID, projectID string) ([]byte, error) {
	var policy []byte
	err := db.QueryRow(ctx, QaPolicySQL, projectID, organizationID).Scan(&policy)
	return policy, err
}

func truncateRevisionQaField(value string) string {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) <= MaxRevisionQaFieldRunes {
		return value
	}
	return string([]rune(value)[:MaxRevisionQaFieldRunes])
}

func SanitizeRevisionQaFailures(failures []RevisionQaFailure) []RevisionQaFailure {
	out := make([]RevisionQaFailure, 0, min(len(failures), MaxRevisionQaFailures))
	for _, failure := range failures {
		if len(out) == MaxRevisionQaFailures {
			break
		}
		id := truncateRevisionQaField(failure.ID)
		if id == "" || (failure.Status != segmentvalidate.StatusFail && failure.Status != segmentvalidate.StatusWarn) {
			continue
		}
		out = append(out, RevisionQaFailure{ID: id, Status: failure.Status, Category: truncateRevisionQaField(failure.Category)})
	}
	return out
}

type QaCheckInput struct {
	Validation ValidationInput
	Policy     []byte
	Trigger    string
	Report     *QaReport
}

// RunQaCheck validates the saved text in process and returns the revision's record.
func RunQaCheck(input QaCheckInput) RevisionQaCheck {
	modes := QaModes(input.Policy, input.Validation.TargetLocale)
	limit := 0
	if input.Validation.MaxLength != nil && *input.Validation.MaxLength > 0 {
		limit = *input.Validation.MaxLength
	}
	failed := []RevisionQaFailure{}
	for _, check := range segmentvalidate.ValidateSegment(segmentvalidate.Request{
		SourceText:          input.Validation.SourceText,
		TargetText:          input.Validation.TargetText,
		SourcePath:          input.Validation.SourcePath,
		MaxLength:           limit,
		TargetLocale:        input.Validation.TargetLocale,
		MessageFormat:       segmentvalidate.ParseMessageFormat(input.Validation.MessageFormat),
		PlaceholderPatterns: input.Validation.PlaceholderPatterns,
		AllowedTerms:        input.Validation.Allowed.Terms,
		Instructions:        input.Validation.Allowed.Instructions,
		Modes:               modes,
		CustomChecks:        qapolicy.CustomChecks(input.Policy, input.Validation.TargetLocale),
	}) {
		if check.Status == segmentvalidate.StatusFail || check.Status == segmentvalidate.StatusWarn {
			failed = append(failed, RevisionQaFailure{ID: check.ID, Status: check.Status, Category: check.Category})
		}
	}
	record := RevisionQaCheck{
		Version:   revisionQaCheckVersion,
		CheckedBy: "server",
		Trigger:   input.Trigger,
		Modes:     modes,
		Failed:    SanitizeRevisionQaFailures(failed),
	}
	if input.Report != nil {
		record.EditorReported = SanitizeRevisionQaFailures(input.Report.Failed)
		// Saving anyway only means something when there was an issue to save past.
		record.Overridden = input.Report.Overridden && (len(record.Failed) > 0 || len(record.EditorReported) > 0)
	}
	return record
}

// EncodeRevisionQaCheck returns the jsonb value for project_translation_revisions.qa_check.
func EncodeRevisionQaCheck(record RevisionQaCheck) []byte {
	encoded, err := json.Marshal(record)
	if err != nil {
		return nil
	}
	return encoded
}

// QaActivityFields are the summary fields added to string_segment_translation_updated.
func (record RevisionQaCheck) QaActivityFields(payload map[string]any) {
	payload["qaFailedCount"] = len(record.Failed) + len(record.EditorReported)
	if record.Overridden {
		payload["qaOverridden"] = true
	}
}

// RejectMustFix refuses a translation that fails a check the project's QA policy makes
// must fix. The editor stops these before saving; this holds every other client to the same rule.
func RejectMustFix(policy []byte, input ValidationInput) error {
	limit := 0
	if input.MaxLength != nil && *input.MaxLength > 0 {
		limit = *input.MaxLength
	}
	violations := qaenforce.Check(policy, segmentvalidate.Request{
		SourceText:          input.SourceText,
		TargetText:          input.TargetText,
		SourcePath:          input.SourcePath,
		MaxLength:           limit,
		TargetLocale:        input.TargetLocale,
		MessageFormat:       segmentvalidate.ParseMessageFormat(input.MessageFormat),
		PlaceholderPatterns: input.PlaceholderPatterns,
		AllowedTerms:        input.Allowed.Terms,
		Instructions:        input.Allowed.Instructions,
	})
	if len(violations) == 0 {
		return nil
	}
	return Failure(422, "qa_must_fix_failed", input.SourcePath+": "+violations[0].Message)
}

// loadEditorCatValidationInput reads the key's source text and its file's validation settings.
func loadEditorCatValidationInput(ctx context.Context, db DB, organizationID, projectID, keyID, fallbackSourcePath, targetText, targetLocale string) (ValidationInput, error) {
	input := ValidationInput{TargetText: targetText, TargetLocale: targetLocale}
	err := db.QueryRow(ctx, `
        select k.source_text, coalesce(f.source_path, $4), k.max_length, coalesce(f.message_format, 'auto'), `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`
        from project_translation_keys k
        left join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=$3`,
		organizationID, projectID, keyID, fallbackSourcePath,
	).Scan(&input.SourceText, &input.SourcePath, &input.MaxLength, &input.MessageFormat, &input.PlaceholderPatterns)
	if err != nil {
		return input, err
	}
	input.Allowed, err = straytext.ForProject(db, organizationID, projectID).For(ctx, targetLocale, input.SourceText, targetText)
	return input, err
}
