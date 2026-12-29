// Package qavalidate applies the cloud QA policy to local source/target segments.
package qavalidate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"golang.org/x/sync/errgroup"
)

const PolicyVersion = 1

var checkTypes = []string{
	"not_localized", "whitespace_only", "same_as_source", "escaped_char_mismatch",
	"length", "placeholder_mismatch", "glossary_violation", "format", "spelling",
	"numbers_mismatch", "punctuation_mismatch", "character_case_mismatch",
	"unreachable_plural_case", "guideline", "whitespace_mismatch", "stray_text", "tag_spaces",
}

const (
	checkUnreachablePlural = "unreachable_plural_case"
	checkGuideline         = "guideline"
	checkWhitespace        = "whitespace_mismatch"
	checkStrayText         = "stray_text"
	checkTagSpaces         = "tag_spaces"
)

type Setting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
}

type GlossaryTerm struct {
	SourceTerm    string `json:"sourceTerm"`
	TargetTerm    string `json:"targetTerm"`
	TargetLocale  string `json:"targetLocale"`
	Forbidden     bool   `json:"forbidden"`
	CaseSensitive bool   `json:"caseSensitive"`
	// ExactFormOnly turns off word forms: only the term as written matches the source text.
	ExactFormOnly bool `json:"exactFormOnly,omitempty"`
	// AcceptedTargetTerms are other target terms that satisfy a preferred term, such as the
	// concept's admitted terms.
	AcceptedTargetTerms []string `json:"acceptedTargetTerms,omitempty"`
	// OverriddenBy are the same source term in glossaries with a higher priority, where it matches
	// less text than this one. The rule does not apply to text that holds one of them.
	OverriddenBy []glossarymatch.SourceTerm `json:"overriddenBy,omitempty"`
}

type Policy struct {
	Version               int                 `json:"version"`
	Checks                map[string]Setting  `json:"checks"`
	GlossaryTerms         []GlossaryTerm      `json:"glossaryTerms,omitempty"`
	AcceptedWordsByLocale map[string][]string `json:"acceptedWordsByLocale,omitempty"`
	// CaseSensitiveWordsByLocale are words accepted only as written. They may
	// also be in AcceptedWordsByLocale; this list wins.
	CaseSensitiveWordsByLocale map[string][]string `json:"caseSensitiveWordsByLocale,omitempty"`
}

type Segment struct {
	ID           string `json:"id"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	SourcePath   string `json:"sourcePath,omitempty"`
	TargetLocale string `json:"targetLocale"`
	MaxLength    int    `json:"maxLength,omitempty"`
	// MessageFormat is auto, icu, or i18next. Empty means auto.
	MessageFormat string `json:"messageFormat,omitempty"`
	// PlaceholderPatterns are the file's custom placeholder regular expressions.
	PlaceholderPatterns []string `json:"placeholderPatterns,omitempty"`
}

type Finding struct {
	CheckType     string   `json:"checkType"`
	Severity      string   `json:"severity"`
	Category      string   `json:"category"`
	Message       string   `json:"message"`
	RelatedTokens []string `json:"relatedTokens"`
}

type Result struct {
	ID            string    `json:"id"`
	Checks        []Finding `json:"checks"`
	SkippedChecks []string  `json:"skippedChecks,omitempty"`
}

type Report struct {
	Results []Result `json:"results"`
}

func DefaultPolicy() Policy {
	checks := map[string]Setting{
		"not_localized":           {true, "error"},
		"whitespace_only":         {true, "warning"},
		"same_as_source":          {true, "warning"},
		"escaped_char_mismatch":   {true, "warning"},
		"length":                  {true, "error"},
		"placeholder_mismatch":    {true, "error"},
		"glossary_violation":      {true, "warning"},
		"format":                  {true, "error"},
		"spelling":                {true, "warning"},
		"numbers_mismatch":        {false, "warning"},
		"punctuation_mismatch":    {true, "warning"},
		"character_case_mismatch": {false, "warning"},
		// ICU never selects an unreachable category, so the extra case is harmless.
		checkUnreachablePlural: {true, "warning"},
		// The editor runs this check. Validate accepts the key and emits no findings.
		checkGuideline: {false, "warning"},
		// Leading, trailing and non-breaking space differences. A warning: format stays for
		// broken ICU, tags and escapes.
		checkWhitespace: {true, "warning"},
		// What a translation model left in by mistake: another writing system, or its own notes.
		checkStrayText: {true, "warning"},
		checkTagSpaces: {true, "warning"},
	}
	return Policy{Version: PolicyVersion, Checks: checks}
}

func (p *Policy) applyDefaults() {
	if p.Checks == nil {
		p.Checks = map[string]Setting{}
	}
	if _, ok := p.Checks[checkUnreachablePlural]; !ok {
		p.Checks[checkUnreachablePlural] = Setting{true, "warning"}
	}
	if _, ok := p.Checks[checkStrayText]; !ok {
		p.Checks[checkStrayText] = Setting{true, "warning"}
	}
	if _, ok := p.Checks[checkTagSpaces]; !ok {
		p.Checks[checkTagSpaces] = Setting{true, "warning"}
	}
	if _, ok := p.Checks[checkGuideline]; !ok {
		p.Checks[checkGuideline] = Setting{false, "warning"}
	}
	// A policy from before whitespace had its own check keeps format on or off for it, as a
	// warning (qapolicy.WhitespaceFromFormat).
	if _, ok := p.Checks[checkWhitespace]; !ok {
		enabled := true
		if format, ok := p.Checks["format"]; ok {
			enabled = format.Enabled
		}
		p.Checks[checkWhitespace] = Setting{enabled, "warning"}
	}
}

func (p Policy) Validate() error {
	if p.Version != PolicyVersion {
		return fmt.Errorf("unsupported QA policy version %d", p.Version)
	}
	known := make(map[string]struct{}, len(checkTypes))
	for _, name := range checkTypes {
		known[name] = struct{}{}
	}
	for name := range p.Checks {
		if _, ok := known[name]; !ok {
			return fmt.Errorf("unknown QA check %s", name)
		}
	}
	for _, name := range checkTypes {
		setting, ok := p.Checks[name]
		if !ok {
			return fmt.Errorf("QA policy is missing %s", name)
		}
		if setting.Severity != "error" && setting.Severity != "warning" {
			return fmt.Errorf("invalid severity for %s", name)
		}
	}
	return nil
}

// Reconcile fits a policy from a caller of another version to the checks this version has. It drops
// checks this version does not know and turns off the ones the caller did not send. It returns the
// names of both.
func (p *Policy) Reconcile() (unknown, missing []string) {
	if p.Checks == nil {
		p.Checks = map[string]Setting{}
	}
	for name := range p.Checks {
		if !slices.Contains(checkTypes, name) {
			unknown = append(unknown, name)
			delete(p.Checks, name)
		}
	}
	for _, name := range checkTypes {
		if _, ok := p.Checks[name]; !ok {
			missing = append(missing, name)
			p.Checks[name] = Setting{Enabled: false, Severity: "warning"}
		}
	}
	slices.Sort(unknown)
	return unknown, missing
}

func LoadPolicy(path string) (Policy, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Policy{}, err
	}
	var policy Policy
	decoder := json.NewDecoder(strings.NewReader(string(data)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&policy); err != nil {
		return Policy{}, fmt.Errorf("decode QA policy: %w", err)
	}
	policy.applyDefaults()
	if err := policy.Validate(); err != nil {
		return Policy{}, err
	}
	return policy, nil
}

// ValidateBatch checks the segments. Spelling runs the hunspell command, and is reported as skipped
// where the command or a dictionary is missing.
func ValidateBatch(ctx context.Context, segments []Segment, policy Policy) (Report, error) {
	return validateBatch(ctx, segments, policy, newCommandSpelling())
}

// ValidateBatchWithSpeller is ValidateBatch with dictionaries that are already loaded in this
// process. It gives the same findings.
func ValidateBatchWithSpeller(ctx context.Context, segments []Segment, policy Policy, speller Speller) (Report, error) {
	return validateBatch(ctx, segments, policy, spellerSpelling{speller: speller, registry: spellcheck.LoadRegistry()})
}

// CheckSegments reports input that ValidateBatch cannot give clear results for.
func CheckSegments(segments []Segment) error {
	if len(segments) == 0 {
		return errors.New("validation input has no segments")
	}
	seen := make(map[string]bool, len(segments))
	for _, segment := range segments {
		if segment.ID == "" || segment.TargetLocale == "" || segment.MaxLength < 0 {
			return errors.New("each segment needs id and targetLocale and a nonnegative maxLength")
		}
		if seen[segment.ID] {
			return fmt.Errorf("duplicate segment id %q", segment.ID)
		}
		seen[segment.ID] = true
	}
	return nil
}

func validateBatch(ctx context.Context, segments []Segment, policy Policy, engine spelling) (Report, error) {
	policy.applyDefaults()
	if err := policy.Validate(); err != nil {
		return Report{}, err
	}
	accepted := acceptedWordsByLocale(policy)
	spelling, skipped, err := collectSpelling(ctx, segments, policy, accepted, engine)
	if err != nil {
		return Report{}, err
	}
	modes := make([]string, 0, 8)
	for _, mode := range segmentvalidate.KnownQAModes() {
		if policy.Checks[mode].Enabled {
			modes = append(modes, mode)
		}
	}
	glossary := newGlossaryMatcher(policy)
	allowedTerms := targetTermsByLocale(policy)
	report := Report{Results: make([]Result, 0, len(segments))}
	for _, segment := range segments {
		if segment.TargetLocale == "" {
			return Report{}, errors.New("targetLocale is required")
		}
		checks := segmentvalidate.ValidateSegment(segmentvalidate.Request{
			SourceText: segment.SourceText, TargetText: segment.TargetText,
			SourcePath: segment.SourcePath, TargetLocale: segment.TargetLocale,
			MaxLength: segment.MaxLength, Modes: modes,
			MessageFormat:       segmentvalidate.ParseMessageFormat(segment.MessageFormat),
			PlaceholderPatterns: segment.PlaceholderPatterns,
			AllowedTerms:        allowedTerms.forLocale(segment.TargetLocale),
		})
		result := Result{ID: segment.ID, Checks: []Finding{}}
		for _, check := range checks {
			if check.Status == segmentvalidate.StatusPass {
				continue
			}
			checkType := typeForCheck(check)
			setting := policy.Checks[checkType]
			if !setting.Enabled {
				continue
			}
			result.Checks = append(result.Checks, Finding{
				CheckType: checkType, Severity: setting.Severity, Category: categoryForCheck(check),
				Message: check.Message, RelatedTokens: nonNil(check.RelatedTokens),
			})
		}
		result.Checks = append(result.Checks, glossary.findings(segment)...)
		if policy.Checks["spelling"].Enabled {
			if skipped[segment.TargetLocale] {
				result.SkippedChecks = []string{"spelling"}
			} else {
				seen := map[spellcheck.Word]bool{}
				spellingCount := 0
				for _, found := range spellcheck.WordsToCheck(segment.TargetText, segment.SourceText, accepted[acceptedLocaleKey(segment.TargetLocale)]) {
					word, key := found.Text, spellingKey(found)
					if seen[key] {
						continue
					}
					seen[key] = true
					if issue, ok := spelling[segment.TargetLocale][key]; ok {
						result.Checks = append(result.Checks, Finding{
							CheckType: "spelling", Severity: policy.Checks["spelling"].Severity,
							Category: "spelling", Message: spellingMessage(word, issue),
							RelatedTokens: append([]string{word}, issue...),
						})
						spellingCount++
						if spellingCount >= maxSpellingFindingsPerSegment {
							break
						}
					}
				}
			}
		}
		report.Results = append(report.Results, result)
	}
	return report, nil
}

// CheckType is the QA policy check type a segment check belongs to.
func CheckType(check segmentvalidate.Check) string {
	return typeForCheck(check)
}

func typeForCheck(check segmentvalidate.Check) string {
	if strings.HasPrefix(check.ID, segmentvalidate.CustomCheckIDPrefix) {
		return "custom_check"
	}
	switch check.ID {
	case "qa-not-localized":
		return "not_localized"
	case "qa-whitespace-only":
		return "whitespace_only"
	case "qa-same-as-source":
		return "same_as_source"
	case "qa-escaped-char-mismatch":
		return "escaped_char_mismatch"
	case "qa-numbers-mismatch":
		return "numbers_mismatch"
	case "qa-punctuation-mismatch":
		return "punctuation_mismatch"
	case "qa-character-case-mismatch":
		return "character_case_mismatch"
	case "qa-unreachable-plural-case":
		return checkUnreachablePlural
	case "qa-stray-text":
		return checkStrayText
	case "qa-tag-spaces":
		return checkTagSpaces
	case "format-whitespace-profile":
		return checkWhitespace
	case "length":
		return "length"
	}
	if check.Category == "placeholder" {
		return "placeholder_mismatch"
	}
	return "format"
}

func categoryForCheck(check segmentvalidate.Check) string {
	switch check.Category {
	case "qa", "length", "placeholder":
		return check.Category
	default:
		return "syntax"
	}
}

// maxSpellingFindingsPerSegment caps spelling findings so one garbled segment cannot flood a report.
const maxSpellingFindingsPerSegment = 5

// glossaryMatcher holds the policy's glossary terms grouped by normalized locale. Terms match on
// token boundaries (glossarymatch), and a segment's locale falls back from its region to its
// language when the policy has no terms for it ("fr" terms for "fr-FR").
type glossaryMatcher struct {
	enabled  bool
	severity string
	byLocale map[string]*localeGlossary
}

// localeGlossary is one locale's terms, with an index of their source terms.
type localeGlossary struct {
	terms []GlossaryTerm
	index *glossarymatch.TermIndex
}

func newGlossaryMatcher(policy Policy) glossaryMatcher {
	setting := policy.Checks["glossary_violation"]
	matcher := glossaryMatcher{enabled: setting.Enabled, severity: setting.Severity, byLocale: map[string]*localeGlossary{}}
	if !setting.Enabled {
		return matcher
	}
	for _, term := range policy.GlossaryTerms {
		if term.SourceTerm == "" || term.TargetTerm == "" {
			continue
		}
		locale := glossarymatch.NormalizeLocale(term.TargetLocale)
		glossary := matcher.byLocale[locale]
		if glossary == nil {
			glossary = &localeGlossary{index: glossarymatch.NewTermIndex()}
			matcher.byLocale[locale] = glossary
		}
		glossary.terms = append(glossary.terms, term)
		glossary.index.Add(term.SourceTerm)
	}
	return matcher
}

// targetTerms are a glossary's target terms by locale, the forbidden ones left out.
type targetTerms map[string][]string

func targetTermsByLocale(policy Policy) targetTerms {
	terms := targetTerms{}
	if !policy.Checks[segmentvalidate.QAModeStrayText].Enabled {
		return terms
	}
	for _, term := range policy.GlossaryTerms {
		if term.Forbidden {
			continue
		}
		locale := glossarymatch.NormalizeLocale(term.TargetLocale)
		for _, text := range append([]string{term.TargetTerm}, term.AcceptedTargetTerms...) {
			if text != "" {
				terms[locale] = append(terms[locale], text)
			}
		}
	}
	return terms
}

// forLocale returns the terms for a locale, or for its language when it has none.
func (t targetTerms) forLocale(locale string) []string {
	if terms := t[glossarymatch.NormalizeLocale(locale)]; terms != nil {
		return terms
	}
	return t[glossarymatch.Language(locale)]
}

// glossaryFor returns the glossary for a locale, or for its language when it has none.
func (m glossaryMatcher) glossaryFor(locale string) *localeGlossary {
	normalized := glossarymatch.NormalizeLocale(locale)
	if glossary := m.byLocale[normalized]; glossary != nil {
		return glossary
	}
	if language := glossarymatch.Language(locale); language != normalized {
		return m.byLocale[language]
	}
	return nil
}

func (m glossaryMatcher) findings(segment Segment) []Finding {
	if !m.enabled || strings.TrimSpace(segment.TargetText) == "" {
		return nil
	}
	findings := []Finding{}
	glossary := m.glossaryFor(segment.TargetLocale)
	if glossary == nil {
		return findings
	}
	for _, i := range glossary.index.Candidates(segment.SourceText) {
		term := glossary.terms[i]
		source := glossarymatch.SourceTerm{SourceTerm: term.SourceTerm, CaseSensitive: term.CaseSensitive, ExactFormOnly: term.ExactFormOnly}
		if !source.AppliesTo(segment.SourceText, term.OverriddenBy) {
			continue
		}
		contains := glossarymatch.ContainsTermExact(segment.TargetText, term.TargetTerm, term.CaseSensitive)
		if term.Forbidden {
			if !contains {
				continue
			}
		} else if contains || containsAny(segment.TargetText, term.AcceptedTargetTerms, term.CaseSensitive) {
			continue
		}
		message := fmt.Sprintf("Glossary term %q requires %q.", term.SourceTerm, term.TargetTerm)
		if term.Forbidden {
			message = fmt.Sprintf("Forbidden term %q appears in the target.", term.TargetTerm)
		}
		findings = append(findings, Finding{
			"glossary_violation", m.severity,
			"glossary", message,
			[]string{term.TargetTerm},
		})
	}
	return findings
}

func containsAny(text string, terms []string, caseSensitive bool) bool {
	for _, term := range terms {
		if term != "" && glossarymatch.ContainsTermExact(text, term, caseSensitive) {
			return true
		}
	}
	return false
}

func nonNil(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func spellingMessage(word string, suggestions []string) string {
	if len(suggestions) == 0 {
		return fmt.Sprintf("%q may be misspelled.", word)
	}
	return fmt.Sprintf("%q may be misspelled. Suggestions: %s.", word, strings.Join(suggestions, ", "))
}

func acceptedLocaleKey(locale string) string {
	return strings.ToLower(strings.ReplaceAll(locale, "_", "-"))
}

// acceptedWordsByLocale indexes the policy's accepted words by acceptedLocaleKey.
func acceptedWordsByLocale(policy Policy) map[string]spellcheck.AcceptedWords {
	words := make(map[string][]string, len(policy.AcceptedWordsByLocale))
	for locale, entries := range policy.AcceptedWordsByLocale {
		key := acceptedLocaleKey(locale)
		words[key] = append(words[key], entries...)
	}
	caseSensitive := make(map[string][]string, len(policy.CaseSensitiveWordsByLocale))
	for locale, entries := range policy.CaseSensitiveWordsByLocale {
		key := acceptedLocaleKey(locale)
		caseSensitive[key] = append(caseSensitive[key], entries...)
		if _, ok := words[key]; !ok {
			words[key] = nil
		}
	}
	accepted := make(map[string]spellcheck.AcceptedWords, len(words))
	for key, entries := range words {
		accepted[key] = spellcheck.NewPolicyWords(entries, caseSensitive[key])
	}
	return accepted
}

// spellingIssues holds the suggestions for each misspelled word, by locale and spellingKey.
type spellingIssues map[string]map[spellcheck.Word][]string

// spellingKey is the word in the form findings are deduplicated by.
func spellingKey(word spellcheck.Word) spellcheck.Word {
	word.Text = spellcheck.FoldWord(word.Text)
	return word
}

func collectSpelling(ctx context.Context, segments []Segment, policy Policy, accepted map[string]spellcheck.AcceptedWords, engine spelling) (spellingIssues, map[string]bool, error) {
	issues := spellingIssues{}
	skipped := map[string]bool{}
	if !policy.Checks["spelling"].Enabled {
		return issues, skipped, nil
	}
	wordsByLocale := map[string]map[spellcheck.Word]spellcheck.Word{}
	for _, segment := range segments {
		locale := segment.TargetLocale
		if wordsByLocale[locale] == nil {
			wordsByLocale[locale] = map[spellcheck.Word]spellcheck.Word{}
		}
		for _, word := range spellcheck.WordsToCheck(segment.TargetText, segment.SourceText, accepted[acceptedLocaleKey(locale)]) {
			key := spellingKey(word)
			if _, exists := wordsByLocale[locale][key]; !exists {
				wordsByLocale[locale][key] = word
			}
		}
	}
	var mu sync.Mutex
	group, groupCtx := errgroup.WithContext(ctx)
	// Hunspell uses one core, and a page of a scan can have 30 languages.
	group.SetLimit(runtime.GOMAXPROCS(0))
	for locale, words := range wordsByLocale {
		if !engine.supports(locale) {
			mu.Lock()
			skipped[locale] = true
			mu.Unlock()
			continue
		}
		if len(words) == 0 {
			continue
		}
		group.Go(func() error {
			suggestions, err := engine.misspelled(groupCtx, locale, words)
			if groupCtx.Err() != nil {
				return groupCtx.Err()
			}
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				skipped[locale] = true
			} else if suggestions != nil {
				issues[locale] = suggestions
			}
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return nil, nil, err
	}
	return issues, skipped, nil
}

// hunspellDictionary returns the path of a locale's dictionary without its
// extension. It reports false when the locale has none, or it is not installed.
