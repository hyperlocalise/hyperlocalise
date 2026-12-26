package translationfileparser

import (
	"html"
	"slices"
	"strconv"
	"strings"
)

// RecoverMarkdownPlaceholdersKeepingOwnLinks is RecoverMarkdownInternalPlaceholders for text that
// a person wrote or imported. A translated page often links to the page in its own language, so
// links and images may lead elsewhere than in the source. Those are returned as written, and all
// other markup gets the source's placeholders. Machine output must use the strict function: an
// address that a model changed is a mistake.
func RecoverMarkdownPlaceholdersKeepingOwnLinks(source, translated string) (string, error) {
	recovered, err := RecoverMarkdownInternalPlaceholders(source, translated)
	if err == nil {
		return recovered, nil
	}
	protected, literals, _ := protectStandardMarkdownInlineSyntax(translated)
	if kept, ok := keepOwnMarkdownLinks(source, protected, literals); ok {
		return kept, nil
	}
	protected, literals, _, malformed := protectMarkdownInlineSyntax(translated)
	if !malformed {
		if kept, ok := keepOwnMarkdownLinks(source, protected, literals); ok {
			return kept, nil
		}
	}
	return "", err
}

// keepOwnMarkdownLinks compares the placeholders of protected, a translation, with the source's by
// position. Each must stand for the same markup, except that a link or image may have an address
// of its own, which is written out. Any other difference returns false.
func keepOwnMarkdownLinks(source, protected string, literals map[string]string) (string, bool) {
	sourceTokens := markdownPlaceholderPattern.FindAllString(source, -1)
	locs := markdownPlaceholderPattern.FindAllStringIndex(protected, -1)
	if len(sourceTokens) == 0 || len(sourceTokens) != len(locs) {
		return "", false
	}
	var out strings.Builder
	written, openLinks := 0, 0
	for i, loc := range locs {
		token := protected[loc[0]:loc[1]]
		literal := literals[token]
		switch {
		case literal == "[" || literal == "![":
			openLinks++
		case strings.HasPrefix(literal, "](") || strings.HasPrefix(literal, "]["):
			if openLinks == 0 {
				return "", false
			}
			openLinks--
		}
		replacement := sourceTokens[i]
		if token != replacement && !standsForMarkdownLiteral(replacement, literal) {
			if !isOwnMarkdownLinkAddress(literal) {
				return "", false
			}
			replacement = literal
		}
		out.WriteString(protected[written:loc[0]])
		out.WriteString(replacement)
		written = loc[1]
	}
	out.WriteString(protected[written:])
	return out.String(), true
}

// standsForMarkdownLiteral reports whether token is the placeholder of literal at token's position.
// The position counts from the start of the block, so a sentence of it can start above zero.
func standsForMarkdownLiteral(token, literal string) bool {
	match := markdownPlaceholderPattern.FindStringSubmatch(token)
	if literal == "" || len(match) != 2 {
		return false
	}
	position, err := strconv.Atoi(match[1])
	return err == nil && token == markdownPlaceholderToken(position, literal)
}

// isOwnMarkdownLinkAddress reports whether literal closes an inline link with an address that a
// translation may bring. An address that runs code when the page is opened is not one.
func isOwnMarkdownLinkAddress(literal string) bool {
	address, ok := strings.CutPrefix(literal, "](")
	if !ok || !strings.HasSuffix(address, ")") {
		return false
	}
	address = strings.TrimSpace(strings.TrimSuffix(address, ")"))
	if address == "" || strings.ContainsAny(address, "\r\n\x1e\x1f") {
		return false
	}
	// Markdown reads entities and escapes in an address, and browsers skip control characters.
	address = strings.ReplaceAll(html.UnescapeString(address), "\\", "")
	address = strings.ToLower(strings.TrimLeft(strings.Map(func(r rune) rune {
		if r <= ' ' {
			return -1
		}
		return r
	}, address), "<"))
	return !slices.ContainsFunc([]string{"javascript:", "vbscript:", "data:"}, func(scheme string) bool {
		return strings.HasPrefix(address, scheme)
	})
}

// NormalizeMarkdownTranslation returns text, a translation of source, in the form to store it in:
// with the source's placeholders when all its markup is the source's, and as plain Markdown when
// it has markup of its own. A placeholder of another document means nothing to this source, so
// literals must hold the markup of the document that text was read from (MarkdownPlaceholderLiterals).
func NormalizeMarkdownTranslation(source, text string, literals map[string]string) string {
	if markdownInternalPlaceholdersMatch(source, text) {
		return text
	}
	expanded := expandMarkdownPlaceholders(text, literals)
	if recovered, err := RecoverMarkdownInternalPlaceholders(source, expanded); err == nil {
		return recovered
	}
	return expanded
}
