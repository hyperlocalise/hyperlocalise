package segmentvalidate

import (
	"fmt"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
)

func validateICUInvariantWithTokens(format MessageFormat, source, translated string) (bool, error) {
	if !format.parsesICU() {
		return false, nil
	}
	opts := icuparser.InvariantOptions{StrictICU: format == MessageFormatICU}

	// BOLT OPTIMIZATION: Fast-path for plain text without any potential ICU structures or HTML tags.
	// If neither the source nor the translated text contains '{' or '<', neither can contain any ICU
	// blocks, placeholders, or tags. We can immediately return nil, skipping space trimming and the
	// expensive ICU AST parser for both.
	if !strings.ContainsAny(source, "{<") && !strings.ContainsAny(translated, "{<") {
		return false, nil
	}

	// BOLT OPTIMIZATION: If source and translated are identical, we only parse the source itself.
	// This avoids duplicate AST construction and verification of the translated string entirely.
	if source == translated {
		trimmed := trimSpace(source)
		srcInv, srcErr := icuparser.ParseInvariantWithOptions(trimmed, opts)
		if srcErr != nil {
			return false, nil //nolint:nilerr // text that does not parse has no tokens to compare
		}
		hasTokens := len(srcInv.Placeholders) > 0 || len(srcInv.ICUBlocks) > 0
		if !hasTokens {
			return false, nil
		}
		if icuparser.HasDuplicatePounds(srcInv.ICUBlocks) {
			return hasTokens, fmt.Errorf(
				"translation invariant violation: duplicate # tokens in ICU plural/selectordinal branch (got %s) | %s",
				icuparser.FormatICUBlocks(srcInv.ICUBlocks),
				formatInvariantDebugContext(source, translated),
			)
		}
		return hasTokens, nil
	}

	source = trimSpace(source)
	translated = trimSpace(translated)

	srcInv, srcErr := icuparser.ParseInvariantWithOptions(source, opts)
	if srcErr != nil {
		return false, nil //nolint:nilerr // text that does not parse has no tokens to compare
	}
	hasTokens := len(srcInv.Placeholders) > 0 || len(srcInv.ICUBlocks) > 0
	if !hasTokens {
		return false, nil
	}

	translatedInv, translatedErr := icuparser.ParseInvariantWithOptions(translated, opts)
	if translatedErr != nil {
		return hasTokens, fmt.Errorf(
			"translation invariant violation: invalid ICU/braces structure | %s",
			formatInvariantDebugContext(source, translated),
		)
	}
	if !icuparser.SamePlaceholderSet(srcInv.Placeholders, translatedInv.Placeholders) {
		return hasTokens, fmt.Errorf(
			"translation invariant violation: placeholder parity mismatch (expected %q, got %q) | %s",
			srcInv.Placeholders,
			translatedInv.Placeholders,
			formatInvariantDebugContext(source, translated),
		)
	}
	if !icuparser.SameICUBlocks(srcInv.ICUBlocks, translatedInv.ICUBlocks) {
		return hasTokens, fmt.Errorf(
			"translation invariant violation: ICU parity mismatch (expected %s, got %s) | %s",
			icuparser.FormatICUBlocks(srcInv.ICUBlocks),
			icuparser.FormatICUBlocks(translatedInv.ICUBlocks),
			formatInvariantDebugContext(source, translated),
		)
	}
	if err := validatePlaceholderCounts(source, translated, opts); err != nil {
		return hasTokens, err
	}
	if icuparser.HasDuplicatePounds(translatedInv.ICUBlocks) {
		return hasTokens, fmt.Errorf(
			"translation invariant violation: duplicate # tokens in ICU plural/selectordinal branch (got %s) | %s",
			icuparser.FormatICUBlocks(translatedInv.ICUBlocks),
			formatInvariantDebugContext(source, translated),
		)
	}
	return hasTokens, nil
}

// PLACEHOLDER_COUNT_HINT tells the translator what to fix without the debug context.
const PLACEHOLDER_COUNT_HINT = "use each placeholder and tag as many times as the source does"

// placeholderCountError reports ICU placeholders or tags that a translation
// repeats or drops in some part of the message. It keeps the tokens so the
// editor can highlight them.
type placeholderCountError struct {
	message string
	tokens  []string
}

func (e *placeholderCountError) Error() string { return e.message }

// validatePlaceholderCounts reports ICU placeholders and tags used more or fewer
// times than in the source, compared branch by branch (see
// icuparser.PlaceholderCountMismatches).
func validatePlaceholderCounts(source, translated string, opts icuparser.InvariantOptions) error {
	mismatches, err := icuparser.PlaceholderCountMismatches(source, translated, opts)
	if err != nil || len(mismatches) == 0 {
		return nil //nolint:nilerr // text that does not parse has no tokens to compare
	}
	parts := make([]string, 0, len(mismatches))
	var tokens []string
	for _, mismatch := range mismatches {
		parts = append(parts, mismatch.String())
		if !slices.Contains(tokens, mismatch.Token) {
			tokens = append(tokens, mismatch.Token)
		}
	}
	slices.Sort(tokens)
	return &placeholderCountError{
		message: fmt.Sprintf(
			"translation invariant violation: placeholder count mismatch (%s; %s) | %s",
			strings.Join(parts, "; "),
			PLACEHOLDER_COUNT_HINT,
			formatInvariantDebugContext(source, translated),
		),
		tokens: tokens,
	}
}
