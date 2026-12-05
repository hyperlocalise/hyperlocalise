// Package spellcheck extracts user-visible words from translated segments.
package spellcheck

// Tokenize returns user-visible words in source order, preserving their
// rendered spelling. Recognized escapes and entities are decoded.
// Callers are responsible for deduplication.
func Tokenize(s string) []string {
	return scanWords(stripPlaceholders(stripMarkup(s)), nil)
}
