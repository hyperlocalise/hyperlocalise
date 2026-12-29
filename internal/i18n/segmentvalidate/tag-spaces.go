package segmentvalidate

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// spacedTagPattern finds the tags inside a text: the hidden formatting tokens of our parsers, and
// written tags such as <b>, </b>, <br/> and <0>. Placeholders such as {name}, <me@x.com> and
// <https://…> are not tags. It counts the same tags as editorCatInlineTagPattern in go-svc.
var spacedTagPattern = regexp.MustCompile("\x1eHL(?:AD|HT|LQ|MD|OX|UE)PH_[A-Za-z0-9_]+_[0-9]+\x1f" +
	`|</?[A-Za-z][A-Za-z0-9:._-]*(?:[\s=](?:[^<>"']|"[^"]*"|'[^']*')*)?/?>|</?[0-9]+/?>`)

// blockTags are the HTML tags that start a new line or box, so the spaces around them never show.
var blockTags = []string{
	"address", "article", "aside", "blockquote", "br", "center", "dd", "div", "dl", "dt", "figcaption",
	"figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p",
	"pre", "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
}

// suffixLanguages write case endings and particles right after a name, so a letter that touches the
// end of a tag can be right: "<b>Fájl</b>ban", "<b>파일</b>을".
var suffixLanguages = []string{
	"az", "et", "eu", "fi", "hu", "ka", "kk", "kn", "ko", "ky", "ml", "mn", "mr", "ta", "te", "tk", "tr", "tt", "uz",
}

// prefixLanguages write short words such as "in" and "the" right before the next word, so a letter
// that touches the start of a tag can be right.
var prefixLanguages = []string{"ar", "he", "iw", "yi"}

// unspacedScripts have no spaces between words.
var unspacedScripts = []*unicode.RangeTable{
	unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Bopomofo,
	unicode.Thai, unicode.Lao, unicode.Khmer, unicode.Myanmar, unicode.Tibetan,
}

var spaceEntities = strings.NewReplacer("&nbsp;", "\u00a0", "&#160;", "\u00a0", "&#xA0;", "\u00a0", "&#xa0;", "\u00a0")

// tagNeighbor is what stands beside a tag.
type tagNeighbor int

const (
	// neighborEdge is the start or end of the text or of a plural form, a line break or a block tag.
	neighborEdge tagNeighbor = iota
	// neighborWord is a letter or digit of a language with spaces between words, or a placeholder.
	neighborWord
	// neighborUnspaced is a letter of a script without spaces between words.
	neighborUnspaced
	// neighborMark is anything else, such as punctuation. The side's char tells which.
	neighborMark
)

// tagSide is one side of a tag: what stands there, and whether a space comes between them.
type tagSide struct {
	neighbor tagNeighbor
	char     rune
	spaced   bool
	// at is where the neighbor is, so that tags in a row report their shared gap once.
	at int
}

type tagRole int

const (
	// tagAlone is a tag without a partner, or a hidden token, which does not tell what it is.
	tagAlone tagRole = iota
	tagOpens
	tagCloses
)

type spacedTag struct {
	text   string
	key    string
	role   tagRole
	hidden bool
	block  bool
	start  int
	end    int
	before tagSide
	after  tagSide
}

func (t spacedTag) side(after bool) tagSide {
	if after {
		return t.after
	}
	return t.before
}

// tagSpacesCheck compares the spaces beside each tag with the source. It reports a space that is
// missing, so that two words touch, and one that was added inside a tag or before punctuation.
// Word order and punctuation change in a translation, so it stays quiet when what stands beside the
// tag changed in a way that explains the space.
func tagSpacesCheck(req Request) (Check, bool) {
	// Most strings have no tags.
	if !strings.ContainsAny(req.SourceText, "<\x1e") || !strings.ContainsAny(req.TargetText, "<\x1e") {
		return Check{}, false
	}
	language, _, _ := strings.Cut(strings.ToLower(strings.ReplaceAll(req.TargetLocale, "_", "-")), "-")
	var problems, tokens []string
	for _, pair := range joinedParts(req.SourceText, req.TargetText) {
		source := map[string][]spacedTag{}
		for _, tag := range spacedTags(pair[0]) {
			source[tag.key] = append(source[tag.key], tag)
		}
		type gap struct {
			at    int
			after bool
		}
		reported := map[gap]bool{}
		for _, tag := range spacedTags(pair[1]) {
			originals := source[tag.key]
			if len(originals) == 0 || tag.block {
				continue
			}
			for _, after := range []bool{false, true} {
				problem := ""
				if tag.side(after).spaced {
					if addsTagSpace(originals, tag, after, language) {
						problem = "extra space "
					}
				} else if dropsTagSpace(originals, tag, after, language) {
					problem = "missing space "
				}
				place := gap{tag.side(after).at, after}
				if problem == "" || reported[place] {
					continue
				}
				reported[place] = true
				if after {
					problem += "after "
				} else {
					problem += "before "
				}
				if tag.hidden {
					problem += "a tag"
				} else {
					problem += tag.text
					if !slices.Contains(tokens, tag.text) {
						tokens = append(tokens, tag.text)
					}
				}
				if !slices.Contains(problems, problem) {
					problems = append(problems, problem)
				}
			}
		}
	}
	if len(problems) == 0 {
		return Check{}, false
	}
	return Check{
		ID:            "qa-tag-spaces",
		Label:         "Spaces around tags",
		Status:        StatusWarn,
		Message:       "The spaces around tags differ from the source: " + strings.Join(problems, ", ") + ".",
		Category:      "qa",
		RelatedTokens: tokens,
	}, true
}

// dropsTagSpace reports whether the translation has no space on this side of the tag where it
// needs one.
func dropsTagSpace(originals []spacedTag, tag spacedTag, after bool, language string) bool {
	side, other := tag.side(after), tag.side(!after)
	// A space on the tag's other side keeps the words apart too, unless the tag stands for
	// something people see, such as <icon/>.
	standsAlone := tag.role == tagAlone && !tag.hidden
	if other.spaced && !standsAlone || other.neighbor == neighborUnspaced {
		return false
	}
	switch side.neighbor {
	case neighborMark:
		// Nothing puts a space before a full stop or after an opening bracket.
		if isApostrophe(side.char) || (after && closesPhrase(side.char)) || (!after && opensPhrase(side.char)) {
			return false
		}
		return anySide(originals, after, func(s tagSide) bool { return s.char == side.char && s.spaced }) &&
			!anySide(originals, after, func(s tagSide) bool { return s.char == side.char && !s.spaced })
	case neighborWord:
		if after && slices.Contains(suffixLanguages, language) || !after && slices.Contains(prefixLanguages, language) {
			return false
		}
		// The source joins a word to this tag too, as in "<b>W</b>ord" or "<b>Slack</b>'s".
		if anySide(originals, after, func(s tagSide) bool {
			return !s.spaced && (s.neighbor == neighborWord || s.neighbor == neighborMark && !closesPhrase(s.char) && !opensPhrase(s.char))
		}) {
			return false
		}
		// Outside a pair, two words must not touch, also where the source had nothing.
		outside := after && tag.role == tagCloses || !after && tag.role == tagOpens
		return outside || anySide(originals, after, func(s tagSide) bool { return s.spaced })
	default:
		return false
	}
}

// addsTagSpace reports whether the translation has a space on this side of the tag that the source
// does not have, and that nothing explains.
func addsTagSpace(originals []spacedTag, tag spacedTag, after bool, language string) bool {
	side, other := tag.side(after), tag.side(!after)
	if side.neighbor == neighborEdge || anySide(originals, after, func(s tagSide) bool { return s.spaced }) {
		return false
	}
	// French puts a space before these marks.
	if language == "fr" && (after && strings.ContainsRune("!?:;»…%", side.char) || !after && side.char == '«') {
		return false
	}
	if side.neighbor == neighborMark && (after && closesPhrase(side.char) || !after && opensPhrase(side.char)) &&
		anySide(originals, after, func(s tagSide) bool { return s.char == side.char }) {
		return true
	}
	// A tag inside a word of the source says nothing about where words end in the translation.
	if slices.ContainsFunc(originals, func(o spacedTag) bool {
		return o.before.joinsWord() && o.after.joinsWord()
	}) {
		return false
	}
	if tag.role == tagAlone {
		// The space only moved to the tag's other side.
		if !other.spaced && slices.ContainsFunc(originals, func(o spacedTag) bool { return o.side(!after).spaced }) {
			return false
		}
		return side.neighbor != neighborMark &&
			!slices.ContainsFunc(originals, func(o spacedTag) bool { return !o.side(after).joinsWord() })
	}
	inside := after == (tag.role == tagOpens)
	return inside && !anySide(originals, after, func(s tagSide) bool { return s.neighbor == neighborEdge })
}

func (s tagSide) joinsWord() bool {
	return !s.spaced && s.neighbor == neighborWord
}

func anySide(tags []spacedTag, after bool, matches func(tagSide) bool) bool {
	return slices.ContainsFunc(tags, func(tag spacedTag) bool { return matches(tag.side(after)) })
}

func isApostrophe(r rune) bool {
	return strings.ContainsRune("'’ʼ`´", r)
}

func closesPhrase(r rune) bool {
	return strings.ContainsRune(".,;:!?…)]»”%", r)
}

func opensPhrase(r rune) bool {
	return strings.ContainsRune("([«“„¿¡", r)
}

// spacedTags finds the tags of a text and what stands beside each.
func spacedTags(text string) []spacedTag {
	text = spaceEntities.Replace(text)
	matches := spacedTagPattern.FindAllStringIndex(text, -1)
	tags := make([]spacedTag, 0, len(matches))
	names := map[string]bool{}
	for _, match := range matches {
		tag := spacedTag{text: text[match[0]:match[1]], start: match[0], end: match[1]}
		if tag.text[0] == '\x1e' {
			tag.key, tag.hidden = tag.text, true
		} else {
			// Links can have another address in the translation, so only the name counts.
			tag.key = strings.ToLower(strings.TrimRight(tag.text, "/>"))
			if end := strings.IndexFunc(tag.key, func(r rune) bool { return r == '=' || unicode.IsSpace(r) }); end > 0 {
				tag.key = tag.key[:end]
			}
			tag.block = slices.Contains(blockTags, strings.TrimLeft(tag.key, "</"))
		}
		names[tag.key] = true
		tags = append(tags, tag)
	}
	for i := range tags {
		tag := &tags[i]
		if name, closes := strings.CutPrefix(tag.key, "</"); closes && names["<"+name] {
			tag.role = tagCloses
		} else if !closes && !tag.hidden && !strings.HasSuffix(tag.text, "/>") && names["</"+tag.key[1:]] {
			tag.role = tagOpens
		}
		tag.before = sideBefore(text, tags, i)
		tag.after = sideAfter(text, tags, i)
	}
	return tags
}

// sideBefore reads back from a tag to the first character that is not a space or another tag.
func sideBefore(text string, tags []spacedTag, i int) tagSide {
	var side tagSide
	at := tags[i].start
	for at > 0 {
		if i > 0 && tags[i-1].end == at {
			i--
			if at = tags[i].start; tags[i].block {
				break
			}
			continue
		}
		r, size := utf8.DecodeLastRuneInString(text[:at])
		if side.read(r, true) {
			break
		}
		at -= size
	}
	side.at = at
	return side
}

// sideAfter reads on from a tag to the first character that is not a space or another tag.
func sideAfter(text string, tags []spacedTag, i int) tagSide {
	var side tagSide
	at := tags[i].end
	for at < len(text) {
		if i+1 < len(tags) && tags[i+1].start == at {
			i++
			if at = tags[i].end; tags[i].block {
				break
			}
			continue
		}
		r, size := utf8.DecodeRuneInString(text[at:])
		if side.read(r, false) {
			break
		}
		at += size
	}
	side.at = at
	return side
}

// read adds the next character away from the tag, and reports whether it is the neighbor.
func (s *tagSide) read(r rune, before bool) bool {
	switch {
	case r == '\n' || r == '\r':
		return true
	case unicode.IsSpace(r) || r == '\u200b':
		s.spaced = true
		return false
	case unicode.Is(unicode.Cf, r):
		return false
	case r == '{' && before || r == '}' && !before:
		// The start or end of a plural form.
		return true
	case r == '{' || r == '}':
		s.neighbor = neighborWord
	case unicode.In(r, unspacedScripts...):
		s.neighbor = neighborUnspaced
	case unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsMark(r):
		s.neighbor = neighborWord
	default:
		s.neighbor = neighborMark
	}
	s.char = r
	return true
}
