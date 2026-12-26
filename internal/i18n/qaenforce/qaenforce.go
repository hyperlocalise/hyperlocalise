// Package qaenforce refuses translation writes that fail a QA check the project's policy marks
// must fix. The editor's save gate already stops them in the browser; this is the same rule on
// the server, for every client (the editor, the public API, MCP and stale clients).
//
// A check is must fix for a locale when it is on as an error there and the project turned off
// "dismissible" for it (see mustFix in apps/go-svc/qa-report-project.go and isQaCheckMustFix in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts). The character limit (length) is not
// dismissible unless the policy says it is (qapolicy.WithDefaultDismissible). Only the deterministic checks the server can
// run in process are enforced: format, placeholders, length, the segment QA modes and the project's custom checks. Spelling,
// glossary and guideline checks stay with the editor.
package qaenforce

import (
	"encoding/json"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
)

type localeSetting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
}

type checkSetting struct {
	Enabled     bool                     `json:"enabled"`
	Severity    string                   `json:"severity"`
	Dismissible *bool                    `json:"dismissible,omitempty"`
	Locales     map[string]localeSetting `json:"locales,omitempty"`
}

func normalizeLocale(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

func (setting checkSetting) mustFix(checkType, locale string) bool {
	if setting.Dismissible == nil {
		setting.Dismissible = qapolicy.WithDefaultDismissible(checkType, qapolicy.CheckSetting{}).Dismissible
	}
	if setting.Dismissible == nil || *setting.Dismissible {
		return false
	}
	level := localeSetting{Enabled: setting.Enabled, Severity: setting.Severity}
	if override, ok := setting.Locales[normalizeLocale(locale)]; ok {
		level = override
	}
	return level.Enabled && level.Severity == "error"
}

// MustFixTypes is the check types the policy (projects.qa_check_policy) makes must fix for
// one target locale. An unreadable policy has none. A missing policy, or a check it leaves out,
// has the default rule (qapolicy.DefaultCheckPolicy), so the character limit is must fix.
func MustFixTypes(policy []byte, targetLocale string) map[string]bool {
	checks := map[string]checkSetting{}
	if len(policy) > 0 && string(policy) != "null" {
		if err := json.Unmarshal(policy, &checks); err != nil {
			return nil
		}
	}
	for checkType, rule := range qapolicy.DefaultCheckPolicy() {
		if _, ok := checks[checkType]; !ok {
			checks[checkType] = checkSetting{Enabled: rule.Enabled, Severity: rule.Severity, Dismissible: rule.Dismissible}
		}
	}
	types := map[string]bool{}
	for checkType, setting := range checks {
		if setting.mustFix(checkType, targetLocale) {
			types[checkType] = true
		}
	}
	return types
}

// Violation is one must-fix check a translation fails.
type Violation struct {
	CheckType string `json:"checkType"`
	Message   string `json:"message"`
}

// Check runs the must-fix checks on one translation. Empty text is not checked: clearing a
// translation is not a QA failure. It returns nothing when the policy has no must-fix check.
func Check(policy []byte, request segmentvalidate.Request) []Violation {
	if strings.TrimSpace(request.TargetText) == "" {
		return nil
	}
	types := MustFixTypes(policy, request.TargetLocale)
	if len(types) == 0 {
		return nil
	}
	request.Modes = nil
	for _, mode := range segmentvalidate.KnownQAModes() {
		if types[mode] {
			request.Modes = append(request.Modes, mode)
		}
	}
	if types[qapolicy.CustomCheckType] {
		request.CustomChecks = qapolicy.CustomChecks(policy, request.TargetLocale)
	}
	violations := []Violation{}
	for _, check := range segmentvalidate.ValidateSegment(request) {
		if check.Status != segmentvalidate.StatusFail && check.Status != segmentvalidate.StatusWarn {
			continue
		}
		checkType := qavalidate.CheckType(check)
		if !types[checkType] {
			continue
		}
		violations = append(violations, Violation{CheckType: checkType, Message: check.Message})
	}
	return violations
}
