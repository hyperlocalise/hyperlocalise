package promptctx

import (
	"regexp"
	"strings"
	"sync"
)

// Custom placeholders are text a file's custom placeholder patterns match, such as ⟦AMOUNT1⟧.
// Jobs tell the model to copy them, and send back answers and reused translations that drop,
// change or add one (custom-placeholder-protection.ts, placeholder-patterns.ts).

const (
	// MaxPlaceholderPatterns is how many of a file's patterns are used (MAX_PLACEHOLDER_PATTERNS).
	MaxPlaceholderPatterns = 20
	// maxPlaceholderPatternLength is the longest usable pattern, in UTF-16 code units.
	maxPlaceholderPatternLength = 200
	// MaxListedCustomPlaceholders is how many distinct tokens a prompt lists.
	MaxListedCustomPlaceholders = 40
	compiledPatternCacheLimit   = 64
)

// unsupportedPlaceholderSyntax finds lookaround and backreferences, which RE2 lacks.
var unsupportedPlaceholderSyntax = regexp.MustCompile(`(?:^|[^\\])(?:\\\\)*(?:\(\?<?[=!]|\\[1-9]|\\k<)`)

// internalMarkupSentinel matches the ingest sentinels for markup the file writer restores. They
// are removed first, so a broad pattern cannot match inside one.
var internalMarkupSentinel = regexp.MustCompile("\x1eHL(?:MD|HT|LQ|UE|OX|JN)PH_[A-Za-z0-9]+_\\d+\x1f")

var (
	compiledPatternsMu    sync.Mutex
	compiledPatternsCache = map[string][]*regexp.Regexp{}
)

func usablePlaceholderPattern(pattern string) *regexp.Regexp {
	if jsTrim(pattern) == "" || utf16Len(pattern) > maxPlaceholderPatternLength ||
		unsupportedPlaceholderSyntax.MatchString(pattern) {
		return nil
	}
	compiled, err := regexp.Compile(pattern)
	if err != nil || compiled.MatchString("") {
		return nil
	}
	return compiled
}

// CompilePlaceholderPatterns compiles the usable patterns among the first
// MaxPlaceholderPatterns; unusable ones are skipped so one bad pattern cannot break a job
// (compilePlaceholderPatterns).
func CompilePlaceholderPatterns(patterns []string) []*regexp.Regexp {
	if len(patterns) == 0 {
		return nil
	}
	key := strings.Join(patterns, "\x00")
	compiledPatternsMu.Lock()
	cached, ok := compiledPatternsCache[key]
	compiledPatternsMu.Unlock()
	if ok {
		return cached
	}
	var compiled []*regexp.Regexp
	for _, pattern := range patterns[:min(len(patterns), MaxPlaceholderPatterns)] {
		if re := usablePlaceholderPattern(pattern); re != nil {
			compiled = append(compiled, re)
		}
	}
	compiledPatternsMu.Lock()
	if len(compiledPatternsCache) >= compiledPatternCacheLimit {
		clear(compiledPatternsCache)
	}
	compiledPatternsCache[key] = compiled
	compiledPatternsMu.Unlock()
	return compiled
}

// extractCustomPlaceholderLiterals returns the non-overlapping matches in text order. At each
// position the earliest-starting, then longest, match wins (extractCustomPlaceholderSpans).
func extractCustomPlaceholderLiterals(text string, compiled []*regexp.Regexp) []string {
	if len(compiled) == 0 || text == "" {
		return nil
	}
	var out []string
	type cachedMatch struct {
		start, end int
		exhausted  bool
	}
	next := make([]cachedMatch, len(compiled))
	for i := range next {
		next[i].start = -1
	}
	position := 0
	for position < len(text) {
		bestStart, bestEnd := -1, -1
		for i, re := range compiled {
			cached := &next[i]
			if cached.exhausted {
				continue
			}
			if cached.start < position {
				loc := re.FindStringIndex(text[position:])
				if loc == nil {
					cached.exhausted = true
					continue
				}
				if loc[0] == loc[1] {
					// An empty match is never a placeholder; search again from the next position.
					continue
				}
				cached.start, cached.end = position+loc[0], position+loc[1]
			}
			if bestStart < 0 || cached.start < bestStart || (cached.start == bestStart && cached.end > bestEnd) {
				bestStart, bestEnd = cached.start, cached.end
			}
		}
		if bestStart < 0 {
			break
		}
		out = append(out, text[bestStart:bestEnd])
		position = bestEnd
	}
	return out
}

func customPlaceholderLiterals(text string, compiled []*regexp.Regexp) []string {
	return extractCustomPlaceholderLiterals(internalMarkupSentinel.ReplaceAllString(text, ""), compiled)
}

// PlaceholderMismatch lists the custom placeholders a target drops or adds.
type PlaceholderMismatch struct {
	Missing []string `json:"missing"`
	Extra   []string `json:"extra"`
}

func multisetDifference(left, right []string) []string {
	remaining := make(map[string]int, len(right))
	for _, value := range right {
		remaining[value]++
	}
	out := []string{}
	for _, value := range left {
		if remaining[value] > 0 {
			remaining[value]--
		} else {
			out = append(out, value)
		}
	}
	return out
}

// FindCustomPlaceholderMismatch returns the custom placeholders the target drops or adds, or nil
// when they match: same tokens, same counts, in any order (findCustomPlaceholderMismatch).
func FindCustomPlaceholderMismatch(sourceText, targetText string, patterns []string) *PlaceholderMismatch {
	compiled := CompilePlaceholderPatterns(patterns)
	if len(compiled) == 0 {
		return nil
	}
	expected := customPlaceholderLiterals(sourceText, compiled)
	actual := customPlaceholderLiterals(targetText, compiled)
	if len(expected) == 0 && len(actual) == 0 {
		return nil
	}
	missing, extra := multisetDifference(expected, actual), multisetDifference(actual, expected)
	if len(missing) == 0 && len(extra) == 0 {
		return nil
	}
	return &PlaceholderMismatch{Missing: missing, Extra: extra}
}

// FindJobCustomPlaceholderMismatch is FindCustomPlaceholderMismatch for a job's result, except
// that an approved translation kept unchanged passes (findJobCustomPlaceholderMismatch).
// approvedText is nil when the string has no approved translation.
func FindJobCustomPlaceholderMismatch(sourceText, translatedText string, patterns []string, approvedText *string) *PlaceholderMismatch {
	if approvedText != nil && *approvedText == translatedText {
		return nil
	}
	return FindCustomPlaceholderMismatch(sourceText, translatedText, patterns)
}

// CustomPlaceholderFeedback is the retry line for an answer that broke custom placeholders. It
// lists tokens, not customer text (customPlaceholderFeedback).
func CustomPlaceholderFeedback(mismatch PlaceholderMismatch) string {
	var parts []string
	if len(mismatch.Missing) > 0 {
		parts = append(parts, "keep these placeholders exactly as written: "+strings.Join(mismatch.Missing, ", "))
	}
	if len(mismatch.Extra) > 0 {
		parts = append(parts, "do not add placeholders the source does not have: "+strings.Join(mismatch.Extra, ", "))
	}
	return "Placeholders: " + strings.Join(parts, "; ") + "."
}

// CustomPlaceholderInstructions tells the model which tokens are placeholders, listing up to
// MaxListedCustomPlaceholders distinct tokens in first-seen order; "" when the source texts hold
// none (customPlaceholderInstructions).
func CustomPlaceholderInstructions(sourceTexts []string, patterns []string) string {
	compiled := CompilePlaceholderPatterns(patterns)
	if len(compiled) == 0 {
		return ""
	}
	seen := map[string]struct{}{}
	var listed []string
	truncated := false
	for _, text := range sourceTexts {
		for _, literal := range customPlaceholderLiterals(text, compiled) {
			if _, ok := seen[literal]; ok {
				continue
			}
			if len(listed) == MaxListedCustomPlaceholders {
				truncated = true
				break
			}
			seen[literal] = struct{}{}
			listed = append(listed, literal)
		}
		if truncated {
			break
		}
	}
	if len(listed) == 0 {
		return ""
	}
	more := ""
	if truncated {
		more = " (and others like them)"
	}
	return "Placeholders: the source contains protected placeholder tokens such as " +
		strings.Join(listed, ", ") + more + ". " +
		"Copy every placeholder token into the translation exactly as written: do not translate, " +
		"respace, escape, reformat or drop it, and do not add tokens the source does not have. " +
		"Move a token only where the target language's word order requires it."
}

// PartitionPrefillsByCustomPlaceholders splits reused translations into those that keep the
// source's custom placeholders and the keys of those that do not, in prefill key order
// (partitionPrefillsByCustomPlaceholders). keys gives the order: Go maps have none.
func PartitionPrefillsByCustomPlaceholders(sourceEntries, prefills map[string]string, keys []string, patterns []string) (kept map[string]string, rejectedKeys []string) {
	kept = make(map[string]string, len(prefills))
	rejectedKeys = []string{}
	usable := len(CompilePlaceholderPatterns(patterns)) > 0
	for _, key := range keys {
		value, ok := prefills[key]
		if !ok {
			continue
		}
		if usable {
			if sourceText, ok := sourceEntries[key]; ok && FindCustomPlaceholderMismatch(sourceText, value, patterns) != nil {
				rejectedKeys = append(rejectedKeys, key)
				continue
			}
		}
		kept[key] = value
	}
	return kept, rejectedKeys
}
