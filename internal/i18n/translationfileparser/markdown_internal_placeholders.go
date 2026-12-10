package translationfileparser

import (
	"fmt"
	"slices"
	"strings"
)

// MarkdownInternalPlaceholderTokens returns sorted internal markdown sentinel tokens
// (\x1eHLMDPH_…\x1f) found in s.
func MarkdownInternalPlaceholderTokens(s string) []string {
	matches := markdownPlaceholderPattern.FindAllString(s, -1)
	slices.Sort(matches)
	return matches
}

func markdownInternalPlaceholderError(source, translated string) error {
	src := MarkdownInternalPlaceholderTokens(source)
	tgt := MarkdownInternalPlaceholderTokens(translated)
	return fmt.Errorf("markdown internal placeholder mismatch: expected %d token(s), got %d (source tokens %v vs candidate %v)", len(src), len(tgt), src, tgt)
}

func markdownInternalPlaceholdersMatch(source, translated string) bool {
	return slices.Equal(MarkdownInternalPlaceholderTokens(source), MarkdownInternalPlaceholderTokens(translated))
}

// RecoverMarkdownInternalPlaceholders re-protects a translation that came back as
// raw markdown (links, Intercom {#heading-id}, :::callout fences) so the HLMDPH
// token multiset matches source. Returns translated unchanged when it already matches.
func RecoverMarkdownInternalPlaceholders(source, translated string) (string, error) {
	if markdownInternalPlaceholdersMatch(source, translated) {
		return translated, nil
	}

	recovered, _, _ := protectStandardMarkdownInlineSyntax(translated)
	if markdownInternalPlaceholdersMatch(source, recovered) {
		return recovered, nil
	}

	recoveredMDX, _, _, malformed := protectMarkdownInlineSyntax(translated)
	if !malformed && markdownInternalPlaceholdersMatch(source, recoveredMDX) {
		return recoveredMDX, nil
	}

	return "", markdownInternalPlaceholderError(source, translated)
}

// ValidateMarkdownInternalPlaceholders returns an error if the multiset of internal
// markdown placeholder tokens in translated differs from source. A candidate that
// dropped HLMDPH tokens but still has the same markdown literals is recovered first.
func ValidateMarkdownInternalPlaceholders(source, translated string) error {
	_, err := RecoverMarkdownInternalPlaceholders(source, translated)
	return err
}

// MarkdownPlaceholderLiterals maps every internal placeholder token of a Markdown or MDX
// document to the markup it stands for. A token names its position and literal, so one map
// serves every segment of the document.
func MarkdownPlaceholderLiterals(content []byte, mdx bool) map[string]string {
	doc, _ := parseMarkdownDocument(stripBOM(content), mdx)
	literals := map[string]string{}
	for _, part := range doc.parts {
		for token, literal := range part.placeholders {
			literals[token] = literal
		}
	}
	return literals
}

// ValidateMarkdownRenderable reports a translation the Markdown renderer would replace with its
// source: it runs the renderer's own checks for the segment (placeholders, link and image
// pairing, orphan link closers, raw HTML, marker bytes). literals maps tokens to markup, from
// MarkdownPlaceholderLiterals; without them the check cannot see the markup and passes.
func ValidateMarkdownRenderable(source, translated string, literals map[string]string) error {
	if len(literals) == 0 {
		return nil
	}
	part := markdownPart{key: "segment", source: source, placeholders: map[string]string{}, sourceSyntaxCount: RawHTMLSyntaxStartCount(source)}
	for _, token := range markdownPlaceholderPattern.FindAllString(source, -1) {
		literal, ok := literals[token]
		if !ok {
			// A token the document does not know: the renderer cannot be reproduced.
			return nil
		}
		part.placeholders[token] = literal
	}
	var diags MarkdownRenderDiagnostics
	renderMarkdownPartWithDiagnostics(part, translated, &diags, false)
	if len(diags.SourceFallbackKeys) > 0 {
		return fmt.Errorf("markdown structure: keep every placeholder, and each link's opening and closing placeholders together and in order, with no stray link syntax")
	}
	return nil
}

// MarkdownLinkRegions returns the byte ranges of text that run from a link or image opener
// placeholder to its closer placeholder ([start, end), outermost links only). Sentence
// segmentation must not break inside one: the renderer rejects a segment that holds only one
// half of a link. literals maps tokens to markup, from MarkdownPlaceholderLiterals; tokens it
// does not know are ignored, and unpaired openers or closers produce no region.
func MarkdownLinkRegions(text string, literals map[string]string) [][2]int {
	if len(literals) == 0 {
		return nil
	}
	var regions [][2]int
	var openerStarts []int
	for _, loc := range markdownPlaceholderPattern.FindAllStringIndex(text, -1) {
		literal, ok := literals[text[loc[0]:loc[1]]]
		if !ok {
			continue
		}
		switch {
		case literal == "[" || literal == "![":
			openerStarts = append(openerStarts, loc[0])
		case strings.HasPrefix(literal, "](") || strings.HasPrefix(literal, "]["):
			if len(openerStarts) == 0 {
				continue
			}
			start := openerStarts[len(openerStarts)-1]
			openerStarts = openerStarts[:len(openerStarts)-1]
			if len(openerStarts) == 0 {
				regions = append(regions, [2]int{start, loc[1]})
			}
		}
	}
	return regions
}
