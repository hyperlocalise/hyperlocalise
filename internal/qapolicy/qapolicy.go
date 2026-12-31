// Package qapolicy validates a project's QA check policy (projects.qa_check_policy) and QA
// scoring policy (projects.qa_scoring_policy). go-svc's QA settings endpoint and project
// templates (internal/projecttemplate) share these rules. The web app mirrors them in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts and qa-scoring.ts.
package qapolicy

import (
	"encoding/json"
	"errors"
	"math"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// CheckTypes are the QA checks a check policy must configure.
var CheckTypes = map[string]struct{}{
	"not_localized": {}, "whitespace_only": {}, "same_as_source": {}, "escaped_char_mismatch": {},
	"length": {}, "placeholder_mismatch": {}, "glossary_violation": {}, "format": {}, "spelling": {},
	"numbers_mismatch": {}, "punctuation_mismatch": {}, "character_case_mismatch": {},
	"unreachable_plural_case": {}, "guideline": {}, "quality_estimate": {}, "whitespace_mismatch": {},
	CustomCheckType: {}, GrammarCheckType: {}, UneditedMatchCheckType: {}, StrayTextCheckType: {},
	TagSpacesCheckType: {},
}

// CustomCheckType is the check that runs the rules a project wrote itself.
const CustomCheckType = "custom_check"

// SpellingCheckType is the check that finds misspelled words.
const SpellingCheckType = "spelling"

// GrammarCheckType is the check that asks a model for grammar mistakes during a project scan.
const GrammarCheckType = "grammar"

// UneditedMatchCheckType is the check that finds a translation that is still the one of a close
// memory match, for another source text. The web app runs it.
const UneditedMatchCheckType = "unedited_match"

// StrayTextCheckType is the check that finds text a translation model left in by mistake: letters
// from another writing system, or its own notes.
const StrayTextCheckType = "stray_text"

// TagSpacesCheckType is the check that compares the spaces around the tags inside a string with
// the source.
const TagSpacesCheckType = "tag_spaces"

// Domains mirrors qaDomains in apps/hyperlocalise-web/src/packages/qa/setting-checks/quality-domains.ts.
var Domains = map[string]struct{}{"general": {}, "medical": {}, "legal": {}, "financial": {}}

// MQMSeverities are the MQM 2.0 severities (see qaMqmWeights in apps/go-svc/qa-report-mqm.go).
var MQMSeverities = map[string]struct{}{"neutral": {}, "minor": {}, "major": {}, "critical": {}}

// MQMDimensions are the MQM 2.0 dimensions (see qaMqmSubcategoriesByDimension in
// apps/go-svc/qa-report-mqm.go).
var MQMDimensions = map[string]struct{}{
	"terminology": {}, "accuracy": {}, "linguistic_conventions": {}, "style": {},
	"locale_conventions": {}, "audience_appropriateness": {}, "design_and_markup": {},
}

const (
	MaxCheckLocaleOverrides    = 200
	MaxLocaleLength            = 35
	MaxDimensionWeight         = 10
	MaxSeverityPoints          = 100
	DefaultScoreThreshold      = 95
	DefaultEstimationThreshold = 70
)

// ErrInvalidCheckPolicy and ErrInvalidScoringPolicy report a policy that fails validation.
var (
	ErrInvalidCheckPolicy   = errors.New("invalid QA check policy")
	ErrInvalidScoringPolicy = errors.New("invalid QA scoring policy")
)

// CheckSetting mirrors QaCheckSetting in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
type CheckSetting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
	// Dismissible is whether a translator may save past, or ignore, a blocking finding. Nil
	// reads as true, as before the field existed.
	Dismissible *bool `json:"dismissible,omitempty"`
	// Locales replaces Enabled and Severity for the target locales it names.
	Locales map[string]CheckLocaleSetting `json:"locales,omitempty"`
	// Rules are the project's own rules. Only custom_check has them.
	Rules []segmentvalidate.CustomCheck `json:"rules,omitempty"`
	// AI is whether a model reads the languages that have no spelling dictionary, such as Chinese
	// and Japanese. Only spelling has it. Nil reads as false: it uses AI credit.
	AI *bool `json:"ai,omitempty"`
}

// CheckLocaleSetting is a check's level for one target locale.
type CheckLocaleSetting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
}

// ScoringSetting mirrors QaScoringPolicy in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-scoring.ts.
type ScoringSetting struct {
	Enabled             bool              `json:"enabled"`
	PassThreshold       float64           `json:"passThreshold"`
	Penalties           map[string]string `json:"penalties"`
	EstimationThreshold float64           `json:"estimationThreshold"`
	Domain              string            `json:"domain"`
	// DimensionWeights multiply the points of a dimension's errors; a dimension left out
	// weighs 1.
	DimensionWeights map[string]float64 `json:"dimensionWeights"`
	// SeverityPoints replace the MQM default points of the severities it names.
	SeverityPoints map[string]float64 `json:"severityPoints"`
}

// UnmarshalJSON fills a field the JSON leaves out with its default, so a stored policy or
// request from before the field existed reads as the default rather than zero.
func (setting *ScoringSetting) UnmarshalJSON(data []byte) error {
	type plain ScoringSetting
	value := plain{
		PassThreshold:       DefaultScoreThreshold,
		EstimationThreshold: DefaultEstimationThreshold,
		Domain:              "general",
	}
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	*setting = ScoringSetting(value)
	return nil
}

// NormalizeLocale matches normalizeQaLocale in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
func NormalizeLocale(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

// DefaultCheckPolicy is the policy of a project that has none. It matches DEFAULT_QA_POLICY in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
func DefaultCheckPolicy() map[string]CheckSetting {
	return map[string]CheckSetting{
		"not_localized":           {Enabled: true, Severity: "error"},
		"whitespace_only":         {Enabled: true, Severity: "warning"},
		"same_as_source":          {Enabled: true, Severity: "warning"},
		"escaped_char_mismatch":   {Enabled: true, Severity: "warning"},
		"length":                  {Enabled: true, Severity: "error", Dismissible: notDismissible()},
		"placeholder_mismatch":    {Enabled: true, Severity: "error"},
		"glossary_violation":      {Enabled: true, Severity: "warning"},
		"format":                  {Enabled: true, Severity: "error"},
		"spelling":                {Enabled: true, Severity: "warning"},
		"numbers_mismatch":        {Enabled: false, Severity: "warning"},
		"punctuation_mismatch":    {Enabled: true, Severity: "warning"},
		"character_case_mismatch": {Enabled: false, Severity: "warning"},
		"unreachable_plural_case": {Enabled: true, Severity: "warning"},
		"guideline":               {Enabled: false, Severity: "warning"},
		"quality_estimate":        {Enabled: false, Severity: "warning"},
		"whitespace_mismatch":     {Enabled: true, Severity: "warning"},
		CustomCheckType:           {Enabled: true, Severity: "warning"},
		GrammarCheckType:          {Enabled: false, Severity: "warning"},
		UneditedMatchCheckType:    {Enabled: false, Severity: "warning"},
		StrayTextCheckType:        {Enabled: true, Severity: "warning"},
		TagSpacesCheckType:        {Enabled: true, Severity: "warning"},
	}
}

// WhitespaceFromFormat is the whitespace_mismatch setting of a policy saved before the check
// existed, when leading, trailing and non-breaking space differences were part of format. It
// keeps format on or off, per locale too, but as a warning: a project that turned format off
// sees no whitespace findings, and one that kept format blocking does not have whitespace block.
// It matches whitespaceFromFormat in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
func WhitespaceFromFormat(format CheckSetting, hasFormat bool) CheckSetting {
	if !hasFormat {
		return CheckSetting{Enabled: true, Severity: "warning"}
	}
	setting := CheckSetting{Enabled: format.Enabled, Severity: "warning"}
	if len(format.Locales) > 0 {
		setting.Locales = make(map[string]CheckLocaleSetting, len(format.Locales))
		for locale, level := range format.Locales {
			setting.Locales[locale] = CheckLocaleSetting{Enabled: level.Enabled, Severity: "warning"}
		}
	}
	return setting
}

// mustFixByDefault are the checks whose Dismissible reads as false when the stored rule leaves it
// out: a translation over its character limit is refused unless the project lets translators
// save past it. It matches MUST_FIX_BY_DEFAULT in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
var mustFixByDefault = map[string]struct{}{"length": {}}

// WithDefaultDismissible fills a rule's missing Dismissible with its check's default. Read every
// stored rule through it before calling MustFix: a policy saved before a check became must fix by
// default has no Dismissible for it, and an admin's explicit choice stays as it is.
func WithDefaultDismissible(checkType string, setting CheckSetting) CheckSetting {
	if setting.Dismissible != nil {
		return setting
	}
	if _, ok := mustFixByDefault[checkType]; ok {
		setting.Dismissible = notDismissible()
	}
	return setting
}

func notDismissible() *bool {
	dismissible := false
	return &dismissible
}

// MustFix reports whether an open finding of this check stops a task in locale from being marked
// done: the check is on, blocking, and not dismissible. It matches isQaCheckMustFix in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts. A nil Dismissible reads as true here, so pass
// the rule through WithDefaultDismissible first.
func (setting CheckSetting) MustFix(locale string) bool {
	if setting.Dismissible == nil || *setting.Dismissible {
		return false
	}
	enabled, severity := setting.Enabled, setting.Severity
	if override, ok := setting.Locales[NormalizeLocale(locale)]; ok {
		enabled, severity = override.Enabled, override.Severity
	}
	return enabled && severity == "error"
}

func validSeverity(severity string) bool {
	return severity == "error" || severity == "warning"
}

// ValidCheckPolicy reports whether checks is a complete check policy. It fills the checks
// added after policies were first stored and normalizes locale overrides, in place.
func ValidCheckPolicy(checks map[string]CheckSetting) bool {
	if checks == nil {
		return false
	}
	if _, ok := checks["unreachable_plural_case"]; !ok {
		checks["unreachable_plural_case"] = CheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks["guideline"]; !ok {
		checks["guideline"] = CheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["quality_estimate"]; !ok {
		checks["quality_estimate"] = CheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["whitespace_mismatch"]; !ok {
		format, hasFormat := checks["format"]
		checks["whitespace_mismatch"] = WhitespaceFromFormat(format, hasFormat)
	}
	if _, ok := checks[CustomCheckType]; !ok {
		checks[CustomCheckType] = CheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks[GrammarCheckType]; !ok {
		checks[GrammarCheckType] = CheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks[UneditedMatchCheckType]; !ok {
		checks[UneditedMatchCheckType] = CheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks[StrayTextCheckType]; !ok {
		checks[StrayTextCheckType] = CheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks[TagSpacesCheckType]; !ok {
		checks[TagSpacesCheckType] = CheckSetting{Enabled: true, Severity: "warning"}
	}
	if len(checks) != len(CheckTypes) {
		return false
	}
	for key, rule := range checks {
		if _, ok := CheckTypes[key]; !ok || !validSeverity(rule.Severity) {
			return false
		}
		if len(rule.Rules) > 0 {
			rules, err := segmentvalidate.NormalizeCustomChecks(rule.Rules)
			if err != nil || key != CustomCheckType {
				return false
			}
			rule.Rules = rules
		}
		if rule.AI != nil && key != SpellingCheckType {
			return false
		}
		if len(rule.Locales) > MaxCheckLocaleOverrides {
			return false
		}
		if len(rule.Locales) > 0 {
			locales := make(map[string]CheckLocaleSetting, len(rule.Locales))
			for locale, level := range rule.Locales {
				normalized := NormalizeLocale(locale)
				if normalized == "" || len(normalized) > MaxLocaleLength || !validSeverity(level.Severity) {
					return false
				}
				locales[normalized] = level
			}
			rule.Locales = locales
		} else {
			rule.Locales = nil
		}
		checks[key] = rule
	}
	return true
}

// CustomChecks is the project's own rules of a stored check policy, ready to run on strings in
// locale. It has none when the policy is missing or unreadable, or turns the check off there.
func CustomChecks(policy []byte, locale string) []segmentvalidate.CompiledCustomCheck {
	var stored struct {
		Custom CheckSetting `json:"custom_check"`
	}
	if len(policy) == 0 || json.Unmarshal(policy, &stored) != nil || len(stored.Custom.Rules) == 0 {
		return nil
	}
	enabled := stored.Custom.Enabled
	if override, ok := stored.Custom.Locales[NormalizeLocale(locale)]; ok {
		enabled = override.Enabled
	}
	if !enabled {
		return nil
	}
	return segmentvalidate.CompileCustomChecks(stored.Custom.Rules)
}

// ValidScoring reports whether setting is a valid scoring policy, filling empty maps and the
// default domain in place.
func ValidScoring(setting *ScoringSetting) bool {
	if setting == nil {
		return false
	}
	if setting.PassThreshold < 0 || setting.PassThreshold > 100 ||
		setting.EstimationThreshold < 0 || setting.EstimationThreshold > 100 {
		return false
	}
	if setting.Domain == "" {
		setting.Domain = "general"
	}
	if _, ok := Domains[setting.Domain]; !ok {
		return false
	}
	if setting.Penalties == nil {
		setting.Penalties = map[string]string{}
	}
	for check, severity := range setting.Penalties {
		if _, ok := CheckTypes[check]; !ok {
			return false
		}
		if _, ok := MQMSeverities[severity]; !ok {
			return false
		}
	}
	if setting.DimensionWeights == nil {
		setting.DimensionWeights = map[string]float64{}
	}
	for dimension, weight := range setting.DimensionWeights {
		if _, ok := MQMDimensions[dimension]; !ok || math.IsNaN(weight) || weight < 0 || weight > MaxDimensionWeight {
			return false
		}
	}
	if setting.SeverityPoints == nil {
		setting.SeverityPoints = map[string]float64{}
	}
	for severity, value := range setting.SeverityPoints {
		if _, ok := MQMSeverities[severity]; !ok || math.IsNaN(value) || value < 0 || value > MaxSeverityPoints {
			return false
		}
	}
	return true
}

// NormalizeCheckPolicyJSON validates a stored or requested check policy and returns it
// normalized. Empty input or JSON null returns nil, meaning "no policy".
func NormalizeCheckPolicyJSON(raw json.RawMessage) (json.RawMessage, error) {
	if isNullJSON(raw) {
		return nil, nil
	}
	checks := map[string]CheckSetting{}
	if err := json.Unmarshal(raw, &checks); err != nil || !ValidCheckPolicy(checks) {
		return nil, ErrInvalidCheckPolicy
	}
	encoded, err := json.Marshal(checks)
	if err != nil {
		return nil, err
	}
	return encoded, nil
}

// NormalizeScoringPolicyJSON validates a stored or requested scoring policy and returns it
// normalized. Empty input or JSON null returns nil, meaning "no policy".
func NormalizeScoringPolicyJSON(raw json.RawMessage) (json.RawMessage, error) {
	if isNullJSON(raw) {
		return nil, nil
	}
	var setting ScoringSetting
	if err := json.Unmarshal(raw, &setting); err != nil || !ValidScoring(&setting) {
		return nil, ErrInvalidScoringPolicy
	}
	encoded, err := json.Marshal(setting)
	if err != nil {
		return nil, err
	}
	return encoded, nil
}

func isNullJSON(raw json.RawMessage) bool {
	trimmed := strings.TrimSpace(string(raw))
	return trimmed == "" || trimmed == "null"
}
