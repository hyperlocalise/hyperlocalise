package segmentvalidate

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf16"
)

// MaxCustomPlaceholderPatternLength caps one stored placeholder pattern, in UTF-16 units, as
// MAX_PLACEHOLDER_PATTERN_LENGTH in apps/hyperlocalise-web/src/lib/i18n/placeholder-patterns.ts.
const MaxCustomPlaceholderPatternLength = 200

// ErrInvalidPlaceholderPatterns reports a placeholder pattern list that cannot be stored.
var ErrInvalidPlaceholderPatterns = errors.New("invalid placeholder patterns")

// NormalizePlaceholderPatterns validates a custom placeholder pattern list for storage, as
// placeholderPatternsSchema in apps/hyperlocalise-web/src/lib/i18n/placeholder-patterns.ts
// does: at most 20 patterns, blank ones dropped, repeats dropped, and each a valid RE2
// expression of at most 200 characters that does not match empty text.
func NormalizePlaceholderPatterns(patterns []string) ([]string, error) {
	if len(patterns) > MaxCustomPlaceholderPatterns {
		return nil, fmt.Errorf("%w: at most %d patterns", ErrInvalidPlaceholderPatterns, MaxCustomPlaceholderPatterns)
	}
	out := make([]string, 0, len(patterns))
	seen := map[string]struct{}{}
	for _, pattern := range patterns {
		if strings.TrimSpace(pattern) == "" {
			continue
		}
		if _, dup := seen[pattern]; dup {
			continue
		}
		seen[pattern] = struct{}{}
		if len(utf16.Encode([]rune(pattern))) > MaxCustomPlaceholderPatternLength {
			return nil, fmt.Errorf("%w: a pattern exceeds %d characters", ErrInvalidPlaceholderPatterns, MaxCustomPlaceholderPatternLength)
		}
		re, err := regexp.Compile(pattern)
		if err != nil {
			return nil, fmt.Errorf("%w: a pattern is not a valid regular expression (lookaround and backreferences are not supported)", ErrInvalidPlaceholderPatterns)
		}
		if re.MatchString("") {
			return nil, fmt.Errorf("%w: a pattern must not match empty text", ErrInvalidPlaceholderPatterns)
		}
		out = append(out, pattern)
	}
	return out, nil
}
