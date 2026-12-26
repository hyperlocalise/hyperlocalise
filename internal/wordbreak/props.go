package wordbreak

import "sort"

// propertyRange is a run of code points with the same flags and Script (see gen.go).
type propertyRange struct {
	lo, hi uint32
	flags  uint16
	script uint8
}

// Property flags, as gen.go sets them.
const (
	flagComplexContext       uint16 = 1 << iota // Line_Break=Complex_Context (SA)
	flagWBExtend                                // Word_Break=Extend
	flagWBFormat                                // Word_Break=Format
	flagWBZWJ                                   // Word_Break=ZWJ
	flagWBKatakana                              // Word_Break=Katakana
	flagWBExtendNumLet                          // Word_Break=ExtendNumLet
	flagGCBControl                              // Grapheme_Cluster_Break=Control
	flagMark                                    // General_Category=Mark
	flagWBNumeric                               // Word_Break=Numeric
	flagWBALetter                               // Word_Break=ALetter
	flagWBHebrewLetter                          // Word_Break=Hebrew_Letter
	flagWBSingleQuote                           // Word_Break=Single_Quote
	flagIdeographic                             // Ideographic
	flagExtendedPictographic                    // Extended_Pictographic
)

// Script IDs gen.go fixes; other scripts get IDs above these.
const (
	scriptUnknown uint8 = iota
	scriptThai
	scriptLao
	scriptMyanmar
	scriptKhmer
	scriptHan
	scriptHiragana
	scriptKatakana
)

func lookup(c int) propertyRange {
	if c < 0 {
		return propertyRange{}
	}
	r := uint32(c)
	i := sort.Search(len(propertyRanges), func(i int) bool { return propertyRanges[i].hi >= r })
	if i < len(propertyRanges) && propertyRanges[i].lo <= r {
		return propertyRanges[i]
	}
	return propertyRange{}
}

func hasFlag(c int, flag uint16) bool { return lookup(c).flags&flag != 0 }

func scriptOf(c int) uint8 { return lookup(c).script }

func isHangulSyllable(c int) bool { return c >= 0xAC00 && c <= 0xD7A3 }

// isExFm is word.txt's $ExFm: Extend (less Han), Format or ZWJ.
func isExFm(c int) bool {
	p := lookup(c)
	return (p.flags&flagWBExtend != 0 && p.script != scriptHan) || p.flags&(flagWBFormat|flagWBZWJ) != 0
}

// isKanaKanji is word.txt's $KanaKanji: Han, Hiragana or Word_Break=Katakana.
func isKanaKanji(c int) bool {
	p := lookup(c)
	return p.script == scriptHan || p.script == scriptHiragana || p.flags&flagWBKatakana != 0
}

// isComplexContextLetter is the part of word.txt's $ALetterPlus that is not ALetter:
// $ComplexContext less $Extend and $Control.
func isComplexContextLetter(c int) bool {
	p := lookup(c)
	return p.flags&flagComplexContext != 0 && p.flags&(flagWBExtend|flagGCBControl) == 0
}

// isALetterPlus is word.txt's $ALetterPlus: ALetter less $dictionaryCJK, and South East Asian
// letters.
func isALetterPlus(c int) bool {
	if isComplexContextLetter(c) {
		return true
	}
	return hasFlag(c, flagWBALetter) && !isKanaKanji(c) && !isHangulSyllable(c)
}

// Rule status values (ubrk.h): a segment is word-like when its status is at least 100.
const (
	statusNone   = 0
	statusNumber = 100
	statusLetter = 200
	statusIdeo   = 400
)

// statusWithExFm is the status of word.txt's rules that take one character and any Extend,
// Format or ZWJ after it: $Numeric, $ALetterPlus, $Hebrew_Letter, $Katakana, $Hiragana and
// $Ideographic.
func statusWithExFm(c int) int {
	p := lookup(c)
	switch {
	case p.flags&flagWBKatakana != 0 || p.script == scriptHiragana || p.flags&flagIdeographic != 0:
		return statusIdeo
	case isALetterPlus(c) || p.flags&flagWBHebrewLetter != 0:
		return statusLetter
	case p.flags&flagWBNumeric != 0:
		return statusNumber
	}
	return statusNone
}

// ruleStatus is the status ICU's word rules give a rule-based segment: the largest status of
// the rules that match up to its end.
func ruleStatus(runes []rune) int {
	last := len(runes) - 1
	base := last
	for base >= 0 && isExFm(int(runes[base])) {
		base--
	}
	if base < 0 {
		return statusNone
	}
	c := int(runes[base])
	status := statusWithExFm(c)
	if base < last {
		// Only the rules above take trailing Extend, Format or ZWJ.
		return status
	}
	if isHangulSyllable(c) {
		status = max(status, statusLetter)
	}
	if base > 0 && isKanaKanji(c) && isKanaKanji(int(runes[base-1])) {
		status = max(status, statusIdeo)
	}
	prev := base - 1
	for prev >= 0 && isExFm(int(runes[prev])) {
		prev--
	}
	if prev < 0 {
		return status
	}
	p := int(runes[prev])
	switch {
	case hasFlag(c, flagWBExtendNumLet):
		switch {
		case hasFlag(p, flagWBKatakana):
			status = max(status, statusIdeo)
		case isALetterPlus(p) || hasFlag(p, flagWBHebrewLetter) || hasFlag(p, flagWBExtendNumLet):
			status = max(status, statusLetter)
		case hasFlag(p, flagWBNumeric):
			status = max(status, statusNumber)
		}
	case hasFlag(c, flagWBSingleQuote) && hasFlag(p, flagWBHebrewLetter):
		status = max(status, statusLetter)
	}
	return status
}

// isDictionary is word.txt's $dictionary: the characters whose rule-based segments the break
// engines subdivide.
func isDictionary(c int) bool {
	return hasFlag(c, flagComplexContext) || isKanaKanji(c) || isHangulSyllable(c)
}
