package segmentvalidate

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

// CustomCheck is one QA rule a project wrote itself: text a translation must not have, or must
// have. It mirrors QaCustomCheck in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
type CustomCheck struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Kind is CustomCheckForbidden or CustomCheckRequired.
	Kind string `json:"kind"`
	// Pattern is what the translation must not, or must, contain.
	Pattern string `json:"pattern"`
	// SourcePattern limits the rule to strings whose source text contains it. Empty means all.
	SourcePattern string `json:"sourcePattern,omitempty"`
	// Regex reads both patterns as RE2 regular expressions instead of plain text.
	Regex bool `json:"regex,omitempty"`
	// MatchCase makes both patterns case-sensitive.
	MatchCase bool `json:"matchCase,omitempty"`
	// Locales limits the rule to these target locales. Empty means all.
	Locales []string `json:"locales,omitempty"`
	// Message tells the translator what to do. Empty means a standard sentence.
	Message string `json:"message,omitempty"`
}

const (
	CustomCheckForbidden = "forbidden"
	CustomCheckRequired  = "required"

	// CustomCheckIDPrefix starts the ID of every Check a custom check reports.
	CustomCheckIDPrefix = "qa-custom-check:"

	// Limits of a stored rule, as in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
	MaxCustomChecks             = 50
	maxCustomCheckIDLength      = 40
	maxCustomCheckNameLength    = 80
	maxCustomCheckPatternLength = 300
	maxCustomCheckMessageLength = 300
	maxCustomCheckLocales       = 200
	maxCustomCheckLocaleLength  = 35
	maxCustomCheckTokens        = 5
)

// ErrInvalidCustomChecks reports a list of custom checks that cannot be stored.
var ErrInvalidCustomChecks = errors.New("invalid custom checks")

func normalizeCheckLocale(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

func (check CustomCheck) compile(pattern string) (*regexp.Regexp, error) {
	if !check.Regex {
		pattern = regexp.QuoteMeta(pattern)
	}
	if !check.MatchCase {
		pattern = "(?i:" + pattern + ")"
	}
	return regexp.Compile(pattern)
}

// NormalizeCustomChecks validates custom checks for storage and returns them trimmed.
func NormalizeCustomChecks(checks []CustomCheck) ([]CustomCheck, error) {
	if len(checks) > MaxCustomChecks {
		return nil, fmt.Errorf("%w: at most %d checks", ErrInvalidCustomChecks, MaxCustomChecks)
	}
	out := make([]CustomCheck, 0, len(checks))
	ids := map[string]struct{}{}
	for _, check := range checks {
		check.ID, check.Name, check.Message = strings.TrimSpace(check.ID), strings.TrimSpace(check.Name), strings.TrimSpace(check.Message)
		if check.ID == "" || utf8.RuneCountInString(check.ID) > maxCustomCheckIDLength {
			return nil, fmt.Errorf("%w: an ID is missing or too long", ErrInvalidCustomChecks)
		}
		if _, dup := ids[check.ID]; dup {
			return nil, fmt.Errorf("%w: two checks have the same ID", ErrInvalidCustomChecks)
		}
		ids[check.ID] = struct{}{}
		if check.Name == "" || utf8.RuneCountInString(check.Name) > maxCustomCheckNameLength {
			return nil, fmt.Errorf("%w: a name is missing or too long", ErrInvalidCustomChecks)
		}
		if check.Kind != CustomCheckForbidden && check.Kind != CustomCheckRequired {
			return nil, fmt.Errorf("%w: unknown kind", ErrInvalidCustomChecks)
		}
		if check.Pattern == "" || utf8.RuneCountInString(check.Pattern) > maxCustomCheckPatternLength ||
			utf8.RuneCountInString(check.SourcePattern) > maxCustomCheckPatternLength ||
			utf8.RuneCountInString(check.Message) > maxCustomCheckMessageLength ||
			len(check.Locales) > maxCustomCheckLocales {
			return nil, fmt.Errorf("%w: %q has a missing or too long value", ErrInvalidCustomChecks, check.Name)
		}
		pattern, err := check.compile(check.Pattern)
		if err != nil {
			return nil, fmt.Errorf("%w: %q is not a valid regular expression", ErrInvalidCustomChecks, check.Name)
		}
		if check.Kind == CustomCheckForbidden && pattern.MatchString("") {
			return nil, fmt.Errorf("%w: %q matches empty text", ErrInvalidCustomChecks, check.Name)
		}
		if _, err := check.compile(check.SourcePattern); err != nil {
			return nil, fmt.Errorf("%w: %q has an invalid source expression", ErrInvalidCustomChecks, check.Name)
		}
		var locales []string
		for _, locale := range check.Locales {
			normalized := normalizeCheckLocale(locale)
			if normalized == "" || len(normalized) > maxCustomCheckLocaleLength {
				return nil, fmt.Errorf("%w: %q names an invalid language", ErrInvalidCustomChecks, check.Name)
			}
			if !slices.Contains(locales, normalized) {
				locales = append(locales, normalized)
			}
		}
		check.Locales = locales
		out = append(out, check)
	}
	return out, nil
}

// CompiledCustomCheck is a custom check ready to run on many strings.
type CompiledCustomCheck struct {
	check  CustomCheck
	target *regexp.Regexp
	source *regexp.Regexp
}

// CompileCustomChecks prepares custom checks to run. It leaves out a rule that cannot be stored,
// so one bad rule cannot stop the others.
func CompileCustomChecks(checks []CustomCheck) []CompiledCustomCheck {
	var out []CompiledCustomCheck
	for _, check := range checks[:min(len(checks), MaxCustomChecks)] {
		valid, err := NormalizeCustomChecks([]CustomCheck{check})
		if err != nil {
			continue
		}
		compiled := CompiledCustomCheck{check: valid[0]}
		if compiled.target, err = compiled.check.compile(check.Pattern); err != nil {
			continue
		}
		if check.SourcePattern != "" {
			if compiled.source, err = compiled.check.compile(check.SourcePattern); err != nil {
				continue
			}
		}
		out = append(out, compiled)
	}
	return out
}

// RunCustomChecks reports each custom check a translation fails. A translation with no text
// fails none: the missing translation is reported on its own.
func RunCustomChecks(checks []CompiledCustomCheck, source, target, targetLocale string) []Check {
	if len(checks) == 0 || strings.TrimSpace(target) == "" {
		return nil
	}
	locale := normalizeCheckLocale(targetLocale)
	var failed []Check
	for _, compiled := range checks {
		rule := compiled.check
		if len(rule.Locales) > 0 && !slices.Contains(rule.Locales, locale) {
			continue
		}
		if compiled.source != nil && !compiled.source.MatchString(source) {
			continue
		}
		var tokens []string
		message := rule.Message
		if rule.Kind == CustomCheckRequired {
			if compiled.target.MatchString(target) {
				continue
			}
			if message == "" {
				message = "Required text is missing."
			}
		} else {
			for _, match := range compiled.target.FindAllString(target, maxCustomCheckTokens) {
				if match != "" && !slices.Contains(tokens, match) {
					tokens = append(tokens, match)
				}
			}
			if len(tokens) == 0 {
				continue
			}
			if message == "" {
				message = "Text that is not allowed: " + strings.Join(tokens, ", ")
			}
		}
		failed = append(failed, Check{
			ID:       CustomCheckIDPrefix + rule.ID,
			Label:    rule.Name,
			Status:   StatusWarn,
			Category: "qa",
			// The name tells the findings of two rules on one string apart.
			Message:       rule.Name + ": " + message,
			RelatedTokens: tokens,
		})
	}
	return failed
}
