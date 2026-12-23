// Package qavalidate applies the cloud QA policy to local source/target segments.
package qavalidate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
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
	"unreachable_plural_case", "guideline", "whitespace_mismatch",
}

const (
	checkUnreachablePlural = "unreachable_plural_case"
	checkGuideline         = "guideline"
	checkWhitespace        = "whitespace_mismatch"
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

func ValidateBatch(ctx context.Context, segments []Segment, policy Policy) (Report, error) {
	policy.applyDefaults()
	if err := policy.Validate(); err != nil {
		return Report{}, err
	}
	accepted := acceptedWordsByLocale(policy)
	spelling, skipped, err := collectSpelling(ctx, segments, policy, accepted)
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

func collectSpelling(ctx context.Context, segments []Segment, policy Policy, accepted map[string]spellcheck.AcceptedWords) (spellingIssues, map[string]bool, error) {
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
	binary, binaryErr := exec.LookPath("hunspell")
	registry := spellcheck.LoadRegistry()
	var mu sync.Mutex
	group, groupCtx := errgroup.WithContext(ctx)
	// Hunspell uses one core, and a page of a scan can have 30 languages.
	group.SetLimit(runtime.GOMAXPROCS(0))
	for locale, words := range wordsByLocale {
		dictionary, ok := hunspellDictionary(registry, locale)
		if binaryErr != nil || !ok {
			mu.Lock()
			skipped[locale] = true
			mu.Unlock()
			continue
		}
		if len(words) == 0 {
			continue
		}
		group.Go(func() error {
			var suggestions map[spellcheck.Word][]string
			misspelled, err := misspelledWords(groupCtx, binary, registry, locale, words)
			if err == nil && len(misspelled) > 0 {
				suggestions, err = suggestSpellings(groupCtx, binary, dictionary, misspelled)
			}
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
func hunspellDictionary(registry *spellcheck.Registry, locale string) (string, bool) {
	files, err := registry.Resolve(locale)
	if err != nil {
		return "", false
	}
	dictionaryDir := os.Getenv("DICPATH")
	if dictionaryDir == "" {
		dictionaryDir = "/usr/share/hunspell"
	}
	dictionary := filepath.Join(dictionaryDir, strings.TrimSuffix(files.AffFile, filepath.Ext(files.AffFile)))
	if _, err := os.Stat(dictionary + ".aff"); err != nil {
		return "", false
	}
	return dictionary, true
}

// misspelledWords returns the words that spellcheck.IsCorrect refuses. It
// collects everything IsCorrect looks up first, so Hunspell runs once for each
// dictionary.
func misspelledWords(ctx context.Context, binary string, registry *spellcheck.Registry, locale string, words map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word]spellcheck.Word, error) {
	var siblings []string
	for _, sibling := range registry.Siblings(locale) {
		if _, ok := hunspellDictionary(registry, sibling); ok {
			siblings = append(siblings, sibling)
		}
	}

	lookups := map[string]map[string]struct{}{}
	for _, word := range words {
		_, err := spellcheck.IsCorrect(locale, siblings, word, func(dictionary, text string) (bool, error) {
			if lookups[dictionary] == nil {
				lookups[dictionary] = map[string]struct{}{}
			}
			lookups[dictionary][text] = struct{}{}
			return false, nil
		})
		if err != nil {
			return nil, err
		}
	}

	unknown := make(map[string]map[string]struct{}, len(lookups))
	for lookupLocale, texts := range lookups {
		dictionary, ok := hunspellDictionary(registry, lookupLocale)
		if !ok {
			unknown[lookupLocale] = texts
			continue
		}
		found, err := listUnknownWords(ctx, binary, dictionary, slices.Sorted(maps.Keys(texts)))
		if err != nil {
			return nil, err
		}
		unknown[lookupLocale] = found
	}

	misspelled := map[spellcheck.Word]spellcheck.Word{}
	for key, word := range words {
		correct, err := spellcheck.IsCorrect(locale, siblings, word, func(dictionary, text string) (bool, error) {
			_, isUnknown := unknown[dictionary][text]
			return !isUnknown, nil
		})
		if err != nil {
			return nil, err
		}
		if !correct {
			misspelled[key] = word
		}
	}
	return misspelled, nil
}

// listUnknownWords returns the words Hunspell does not have. It makes no
// suggestions, which take most of Hunspell's time.
func listUnknownWords(ctx context.Context, binary, dictionary string, words []string) (map[string]struct{}, error) {
	output, err := hunspellCommand(ctx, binary, "-l", dictionary, words).Output()
	if err != nil {
		return nil, err
	}
	unknown := map[string]struct{}{}
	for line := range strings.Lines(string(output)) {
		unknown[strings.TrimSpace(line)] = struct{}{}
	}
	return unknown, nil
}

// hunspellCommand checks each word whole. By default Hunspell splits words at
// characters the dictionary does not list, so Italian "dell'area" would be
// "dell" and "area". With -1 it takes the text before the first tab as one word.
func hunspellCommand(ctx context.Context, binary, mode, dictionary string, words []string) *exec.Cmd {
	command := exec.CommandContext(ctx, binary, mode, "-1", "-i", "UTF-8", "-d", dictionary)
	command.Stdin = strings.NewReader(strings.Join(words, "\t\n") + "\t\n")
	return command
}

func suggestSpellings(ctx context.Context, binary, dictionary string, misspelled map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word][]string, error) {
	unique := make(map[string]struct{}, len(misspelled))
	for _, word := range misspelled {
		unique[word.Text] = struct{}{}
	}
	output, err := runHunspell(ctx, binary, dictionary, slices.Sorted(maps.Keys(unique)))
	if err != nil {
		return nil, err
	}
	issues := make(map[spellcheck.Word][]string, len(misspelled))
	for key, word := range misspelled {
		if suggestions, ok := output[word.Text]; ok {
			issues[key] = suggestions
		}
	}
	return issues, nil
}

func runHunspell(ctx context.Context, binary, dictionary string, words []string) (map[string][]string, error) {
	output, err := hunspellCommand(ctx, binary, "-a", dictionary, words).Output()
	if err != nil {
		return nil, err
	}
	lines := strings.Split(strings.ReplaceAll(string(output), "\r\n", "\n"), "\n")
	if len(lines) == 0 {
		return nil, errors.New("empty hunspell output")
	}
	result := map[string][]string{}
	index := 0
	for _, line := range lines[1:] {
		line = strings.TrimSpace(line)
		if line == "" {
			if index < len(words) {
				index++
			}
			continue
		}
		if index >= len(words) {
			break
		}
		if strings.HasPrefix(line, "# ") {
			result[words[index]] = []string{}
			continue
		}
		if strings.HasPrefix(line, "& ") {
			parts := strings.SplitN(line, ": ", 2)
			suggestions := []string{}
			if len(parts) == 2 {
				suggestions = strings.Split(parts[1], ", ")
			}
			if len(suggestions) > 3 {
				suggestions = suggestions[:3]
			}
			result[words[index]] = suggestions
		}
	}
	return result, nil
}
