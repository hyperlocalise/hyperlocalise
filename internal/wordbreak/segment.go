// Package wordbreak counts words as JavaScript's Intl.Segmenter does with granularity "word" in
// Node: ICU's word break rules, with the dictionaries that split Chinese, Japanese, Thai, Lao,
// Khmer and Burmese text, which has no spaces between words.
//
// The rules come from github.com/clipperhouse/uax29 (Unicode word boundaries, UAX #29), adjusted
// where ICU's word.txt differs: Han and Hiragana join each other and Katakana, Hangul syllables
// join only each other, and South East Asian letters join like ALetter. Each resulting segment
// that holds such text is then divided as ICU's DictionaryCache does, by ports of ICU 78.3's
// dictionary break engines (dictbe.cpp) reading ICU's own dictionaries.
package wordbreak

import (
	"unicode/utf16"
	"unicode/utf8"

	"github.com/clipperhouse/uax29/v2/words"
)

// Segment is a word segment, as UTF-16 code unit offsets into the text (the offsets
// Intl.Segmenter reports), and whether Intl.Segmenter calls it word-like.
type Segment struct {
	Start, End int
	WordLike   bool
}

// substitute stands in for a character where UAX #29 and ICU's word.txt differ: a South East
// Asian letter becomes an ALetter and Han or Hiragana becomes Katakana, which joins Katakana and
// itself as $KanaKanji does. The splits UAX #29 then misses are made by icuBreakBefore.
func substitute(c rune) rune {
	switch {
	case isComplexContextLetter(int(c)):
		return 'a'
	case isKanaKanji(int(c)) && !hasFlag(int(c), flagWBKatakana) && !isExFm(int(c)):
		return 'ア'
	}
	return c
}

// isHanOrHiragana is $KanaKanji less Word_Break=Katakana: the characters substitute turns into
// Katakana.
func isHanOrHiragana(c rune) bool {
	return isKanaKanji(int(c)) && !hasFlag(int(c), flagWBKatakana) && !isExFm(int(c))
}

// icuBreakBefore reports whether ICU's rules break before runes[i], where UAX #29 on the
// substituted text does not. start is the start of the current segment.
func icuBreakBefore(runes []rune, start, i int) bool {
	c, p := runes[i], runes[i-1]
	// The last character before i that is not Extend, Format or ZWJ.
	base := i - 1
	for base >= start && isExFm(int(runes[base])) {
		base--
	}
	switch {
	// $HangulSyllable $HangulSyllable is the only rule that joins a Hangul syllable.
	case isHangulSyllable(int(c)):
		return !isHangulSyllable(int(p))
	case !isExFm(int(c)) && base >= start && isHangulSyllable(int(runes[base])):
		// $ZWJ $Extended_Pict still joins an emoji to the ZWJ after the syllable.
		return !hasFlag(int(p), flagWBZWJ) || !hasFlag(int(c), flagExtendedPictographic)
	// $KanaKanji $KanaKanji joins only adjacent characters, and ExtendNumLet joins only Katakana.
	case isHanOrHiragana(c):
		return !isKanaKanji(int(p))
	case hasFlag(int(c), flagWBKatakana):
		return base >= start && base < i-1 && isHanOrHiragana(runes[base])
	case hasFlag(int(c), flagWBExtendNumLet):
		return base >= start && isHanOrHiragana(runes[base])
	}
	return false
}

// Segments splits text into word segments as Intl.Segmenter does.
func Segments(text string) []Segment {
	runes := []rune(text)
	if len(runes) == 0 {
		return nil
	}

	// UTF-16 offset of each rune, and the substituted text with each rune's byte offset.
	utf16At := make([]int, len(runes)+1)
	subRunes := make([]rune, len(runes))
	byteAt := make([]int, len(runes)+1)
	needsICU := false
	for i, c := range runes {
		utf16At[i+1] = utf16At[i] + utf16.RuneLen(c)
		if utf16.RuneLen(c) < 0 {
			utf16At[i+1] = utf16At[i] + 1
		}
		subRunes[i] = substitute(c)
		byteAt[i+1] = byteAt[i] + utf8.RuneLen(subRunes[i])
		if isDictionary(int(c)) {
			needsICU = true
		}
	}
	sub := string(subRunes)
	runeAtByte := make(map[int]int, len(runes)+1)
	for i := range byteAt {
		runeAtByte[byteAt[i]] = i
	}

	var t *utext
	state := &engineState{engines: loadEngines()}
	if needsICU {
		t = &utext{s: utf16.Encode(runes)}
	}

	// firstSegment is the end of the first UAX #29 segment of the substituted text from start,
	// with the text taken to end at limit.
	firstSegment := func(start, limit int) int {
		iter := words.FromString(sub[byteAt[start]:byteAt[limit]])
		iter.Next()
		end, ok := runeAtByte[byteAt[start]+iter.End()]
		if !ok || end <= start {
			return start + 1
		}
		return end
	}

	var segments []Segment
	for start := 0; start < len(runes); {
		end := firstSegment(start, len(runes))
		if needsICU {
			for i := start + 1; i < end; i++ {
				if icuBreakBefore(runes, start, i) {
					// ICU's rules see no character past the break, so a rule that looks
					// ahead across it (a'b) does not join: segment again up to the break.
					end = firstSegment(start, i)
					break
				}
			}
		}
		like := ruleStatus(runes[start:end]) >= statusNumber
		from, to := utf16At[start], utf16At[end]
		var inner []int
		if needsICU {
			inner = state.populateDictionary(t, from, to, runes[start:end])
		}
		for _, b := range inner {
			segments = append(segments, Segment{Start: from, End: b, WordLike: like})
			from = b
		}
		segments = append(segments, Segment{Start: from, End: to, WordLike: like})
		start = end
	}
	return segments
}

// CountWords is the number of word-like segments in text, as
// Array.from(new Intl.Segmenter(locale, { granularity: "word" }).segment(text))
// .filter((part) => part.isWordLike).length counts them in Node.
func CountWords(text string) int {
	count := 0
	for _, segment := range Segments(text) {
		if segment.WordLike {
			count++
		}
	}
	return count
}

// engineState is the break engines one segmentation has used, as RuleBasedBreakIterator keeps
// them, and the scripts its UnhandledEngine has taken.
type engineState struct {
	engines   []breakEngine
	stack     []breakEngine
	unhandled map[uint8]bool
}

// engineFor is RuleBasedBreakIterator::getLanguageBreakEngine, with every dictionary engine
// already loaded, as in a process that has segmented such text before.
func (s *engineState) engineFor(c int) breakEngine {
	for i := len(s.stack) - 1; i >= 0; i-- {
		if s.stack[i].handles(c) {
			return s.stack[i]
		}
	}
	if s.unhandled != nil && s.unhandled[scriptOf(c)] {
		return unhandledEngine{s}
	}
	for _, engine := range s.engines {
		if engine.handles(c) {
			s.stack = append(s.stack, engine)
			return engine
		}
	}
	if s.unhandled == nil {
		s.unhandled = map[uint8]bool{}
	}
	s.unhandled[scriptOf(c)] = true
	return unhandledEngine{s}
}

// unhandledEngine is ICU's UnhandledEngine: it skips the run of characters in the scripts it
// has been given, finding no breaks.
type unhandledEngine struct{ state *engineState }

func (e unhandledEngine) handles(c int) bool { return e.state.unhandled[scriptOf(c)] }

func (e unhandledEngine) findBreaks(t *utext, start, end int, _ *[]int) int {
	findRun(t, start, end, e.handles)
	return 0
}

// populateDictionary is DictionaryCache::populateDictionary for the rule-based segment
// [start, end): the boundaries the break engines place inside it, in order.
func (s *engineState) populateDictionary(t *utext, start, end int, runes []rune) []int {
	if end-start <= 1 {
		return nil
	}
	hasDictionary := false
	for _, c := range runes {
		if isDictionary(int(c)) {
			hasDictionary = true
			break
		}
	}
	if !hasDictionary {
		return nil
	}

	var breaks []int
	found := 0
	t.setIndex(start)
	c := t.current32()
	for {
		for t.i < end && !isDictionary(c) {
			t.next32()
			c = t.current32()
		}
		if t.i >= end {
			break
		}
		before := t.i
		found += s.engineFor(c).findBreaks(t, t.i, end, &breaks)
		if t.i <= before {
			// Every engine handles the character it was chosen for; stop rather than loop.
			break
		}
		c = t.current32()
	}
	if found <= 0 {
		return nil
	}
	var inner []int
	for _, b := range breaks {
		if b > start && b < end && (len(inner) == 0 || b > inner[len(inner)-1]) {
			inner = append(inner, b)
		}
	}
	return inner
}
