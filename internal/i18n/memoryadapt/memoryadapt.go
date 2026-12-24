// Package memoryadapt changes a memory match's translation to fit a string that differs from the
// match only in its numbers, tags, placeholders or links: it swaps the string's own ones in.
//
// The web app's adaptMemoryTranslation (src/lib/translation/adapt-memory-translation.ts) does the
// same. testdata/cases.json is the test of both, so change the two together.
package memoryadapt

import (
	"reflect"
	"regexp"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

type kind int

const (
	kindMarkup kind = iota + 1
	kindTag
	kindPlaceholder
	kindLink
	kindNumber
)

// piecePattern finds the parts of a text that are not words. The groups are, in order, our own
// markup sentinels, tags, placeholders, links and email addresses, and numbers. A number is taken
// apart at every character but a dot or comma, so the parts of a date or time are each a number.
var piecePattern = regexp.MustCompile(
	"(\x1eHL[A-Z]{2}PH_[A-Z0-9]+_[0-9]+\x1f)" +
		`|(</?[A-Za-z0-9][^<>]*>)` +
		`|(\{\{[^{}]*\}\}|[$%#]?\{[^{}]*\}|%\([A-Za-z0-9_]+\)[sdif]|%(?:[0-9]+\$)?[-+0#]*[0-9]*(?:\.[0-9]+)?(?:hh|h|ll|l|q|z|j|t)?[@sdifuxXoeEgGc])` +
		`|(https?://[^\s<>"']*[^\s<>"'.,;:!?)]|[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)` +
		`|([0-9]+(?:[.,][0-9]+)*)`)

// icuPattern finds a message with plural or select branches, whose numbers and braces are syntax.
var icuPattern = regexp.MustCompile(`,\s*(?:plural|select|selectordinal)\s*,`)

// tagPattern takes a tag apart: its closing slash, its name, and the slash of an empty element.
var tagPattern = regexp.MustCompile(`^<(/?)([A-Za-z0-9:_-]+)[^<>]*?(/?)>$`)

var digitsPattern = regexp.MustCompile(`[0-9]+`)

// voidTags are the HTML elements that have no closing tag.
var voidTags = []string{"area", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

type piece struct {
	kind       kind
	text       string
	start, end int
}

// key is what makes two pieces the same one. A number written with other separators in the
// translation, such as 1,234.50 and 1.234,50, is the same number.
func (p piece) key() string {
	if p.kind == kindNumber {
		return strings.Join(digitsPattern.FindAllString(p.text, -1), " ")
	}
	return p.text
}

func piecesOf(text string) []piece {
	found := piecePattern.FindAllStringSubmatchIndex(text, -1)
	pieces := make([]piece, 0, len(found))
	for _, index := range found {
		for group := 1; group < len(index)/2; group++ {
			if index[2*group] >= 0 {
				pieces = append(pieces, piece{kind: kind(group), text: text[index[0]:index[1]], start: index[0], end: index[1]})
				break
			}
		}
	}
	return pieces
}

// words is the text without its pieces, each replaced by a private-use character for its kind.
func words(text string, pieces []piece) string {
	var out strings.Builder
	last := 0
	for _, p := range pieces {
		out.WriteString(text[last:p.start])
		out.WriteRune(rune(0xE000 + int(p.kind)))
		last = p.end
	}
	out.WriteString(text[last:])
	return memoryinterchange.NormalizeSourceText(out.String())
}

// Adapt returns the translation of a memory entry with the numbers, tags, placeholders and links
// of source in place of those of the entry's own source. It reports false, and the translation as
// it is, when nothing had to change or when it cannot be sure: the words differ, the translation
// does not have each changed piece as often as the entry's source does, or a piece would have to
// become two different ones.
func Adapt(source, entrySource, entryTarget string) (string, bool) {
	if source == entrySource || icuPattern.MatchString(source) || icuPattern.MatchString(entrySource) {
		return entryTarget, false
	}
	// Tags around the whole text are swapped as they are, also when only one of the two has them.
	sourceTags, sourceText := unwrap(source)
	entryTags, entryText := unwrap(entrySource)
	targetTags, targetText := unwrap(entryTarget)
	if !slices.Equal(entryTags, targetTags) {
		sourceTags, sourceText = nil, source
		entryText, targetText = entrySource, entryTarget
	}
	replaced, ok := swapPieces(sourceText, entryText, targetText)
	if !ok {
		return entryTarget, false
	}
	adapted := wrap(sourceTags, replaced)
	return adapted, adapted != entryTarget
}

func swapPieces(source, entrySource, entryTarget string) (string, bool) {
	sourcePieces, entryPieces := piecesOf(source), piecesOf(entrySource)
	if len(sourcePieces) != len(entryPieces) || words(source, sourcePieces) != words(entrySource, entryPieces) {
		return "", false
	}
	type pieceKey struct {
		kind kind
		key  string
	}
	swaps := map[pieceKey]string{}
	uses := map[pieceKey]int{}
	for i, entryPiece := range entryPieces {
		key := pieceKey{entryPiece.kind, entryPiece.key()}
		next := sourcePieces[i].text
		if previous, seen := swaps[key]; seen && previous != next {
			return "", false
		}
		if entryPiece.text != next && !swappable(entryPiece, sourcePieces[i]) {
			return "", false
		}
		swaps[key] = next
		uses[key]++
	}
	targetPieces := piecesOf(entryTarget)
	found := map[pieceKey]int{}
	for _, p := range targetPieces {
		found[pieceKey{p.kind, p.key()}]++
	}
	for _, entryPiece := range entryPieces {
		key := pieceKey{entryPiece.kind, entryPiece.key()}
		if swaps[key] != entryPiece.text && found[key] != uses[key] {
			return "", false
		}
	}
	var out strings.Builder
	last := 0
	for _, p := range targetPieces {
		next, swapped := swaps[pieceKey{p.kind, p.key()}]
		if !swapped {
			continue
		}
		out.WriteString(entryTarget[last:p.start])
		out.WriteString(replacement(p, next))
		last = p.end
	}
	out.WriteString(entryTarget[last:])
	return out.String(), true
}

// swappable reports whether one piece can stand where the other does. Two numbers must have their
// dots and commas in the same places, because the translation keeps its own.
func swappable(from, to piece) bool {
	switch from.kind {
	case kindNumber:
		return digitsPattern.ReplaceAllString(from.text, "0") == digitsPattern.ReplaceAllString(to.text, "0")
	case kindMarkup:
		// The family says what the markup stands for: Markdown, HTML and so on.
		return from.text[:len("\x1eHLXXPH")] == to.text[:len("\x1eHLXXPH")]
	case kindTag:
		return tagShape(from.text) == tagShape(to.text)
	default:
		return true
	}
}

// replacement is the new text of a piece of the translation. A number keeps the translation's
// separators and takes only the digits.
func replacement(p piece, next string) string {
	if p.kind != kindNumber {
		return next
	}
	digits := digitsPattern.FindAllString(next, -1)
	i := -1
	return digitsPattern.ReplaceAllStringFunc(p.text, func(string) string {
		i++
		return digits[i]
	})
}

// tagShape is 1 for an opening tag, -1 for a closing one, and 0 for one that stands alone.
func tagShape(tag string) int {
	parts := tagPattern.FindStringSubmatch(tag)
	switch {
	case parts == nil || parts[3] != "":
		return 0
	case parts[1] != "":
		return -1
	case slices.Contains(voidTags, strings.ToLower(parts[2])):
		return 0
	default:
		return 1
	}
}

func tagName(tag string) string {
	parts := tagPattern.FindStringSubmatch(tag)
	if parts == nil {
		return ""
	}
	return strings.ToLower(parts[2])
}

// unwrap takes off the tags that enclose the whole text, outermost first, each with its closing tag.
func unwrap(text string) ([][2]string, string) {
	var tags [][2]string
	for {
		pieces := piecesOf(text)
		if len(pieces) < 2 {
			return tags, text
		}
		first, last := pieces[0], pieces[len(pieces)-1]
		if first.kind != kindTag || last.kind != kindTag || first.start != 0 || last.end != len(text) ||
			tagShape(first.text) != 1 || tagShape(last.text) != -1 || tagName(first.text) != tagName(last.text) {
			return tags, text
		}
		// The first tag encloses the text only when nothing before the last one closes it.
		depth := 0
		for _, p := range pieces[:len(pieces)-1] {
			if p.kind == kindTag {
				depth += tagShape(p.text)
			}
			if depth == 0 {
				return tags, text
			}
		}
		if depth != 1 {
			return tags, text
		}
		tags = append(tags, [2]string{first.text, last.text})
		text = text[first.end:last.start]
	}
}

func wrap(tags [][2]string, text string) string {
	for _, tag := range slices.Backward(tags) {
		text = tag[0] + text + tag[1]
	}
	return text
}

// SameMarkup reports whether an edit of a text kept its placeholders, tags and markup: the same
// ones, written the same, in the same order. For a message with plural or select branches it is the
// message's structure that must stay, because its braces also hold words.
func SameMarkup(before, after string) bool {
	if before == after {
		return true
	}
	if icuPattern.MatchString(before) {
		if invariant, err := icuparser.ParseInvariant(before); err == nil {
			changed, err := icuparser.ParseInvariant(after)
			if err != nil || !reflect.DeepEqual(invariant, changed) {
				return false
			}
			mismatches, err := icuparser.PlaceholderCountMismatches(before, after, icuparser.InvariantOptions{})
			return err == nil && len(mismatches) == 0 && slices.Equal(markupOf(before, false), markupOf(after, false))
		}
	} else if icuPattern.MatchString(after) {
		return false
	}
	return slices.Equal(markupOf(before, true), markupOf(after, true))
}

// markupOf returns a text's tags and markup, and its placeholders when asked to.
func markupOf(text string, placeholders bool) []string {
	var found []string
	for _, p := range piecesOf(text) {
		if p.kind == kindMarkup || p.kind == kindTag || (placeholders && p.kind == kindPlaceholder) {
			found = append(found, p.text)
		}
	}
	return found
}
