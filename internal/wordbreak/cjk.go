package wordbreak

import (
	"unicode/utf16"

	"golang.org/x/text/unicode/norm"
)

// cjkEngine ports CjkBreakEngine (dictbe.cpp) for Chinese and Japanese, without phrase breaking:
// the segmentation of least total cost, where each dictionary word costs its dictionary value,
// a character not in the dictionary costs 255, and a run of Katakana costs by its length.
type cjkEngine struct {
	dict dictionaryMatcher
}

const (
	cjkMaxWordSize          = 20
	cjkMaxKatakanaLength    = 8
	cjkMaxKatakanaGroupSize = 20
	cjkMaxSnlp              = 255
	cjkUnreachable          = ^uint32(0)
)

var katakanaCost = [cjkMaxKatakanaLength + 1]uint32{8192, 984, 408, 240, 204, 252, 300, 372, 480}

func getKatakanaCost(length int) uint32 {
	if length > cjkMaxKatakanaLength {
		return 8192
	}
	return katakanaCost[length]
}

func isCJKKatakana(c int) bool {
	return (c >= 0x30A1 && c <= 0x30FE && c != 0x30FB) || (c >= 0xFF66 && c <= 0xFF9F)
}

// handles is [[:Han:][:Hiragana:][:Katakana:]ーｰﾞﾟ].
func (e *cjkEngine) handles(c int) bool {
	switch c {
	case 0x30FC, 0xFF70, 0xFF9E, 0xFF9F:
		return true
	}
	script := scriptOf(c)
	return script == scriptHan || script == scriptHiragana || script == scriptKatakana
}

func (e *cjkEngine) findBreaks(t *utext, start, end int, breaks *[]int) int {
	rangeStart, rangeEnd := findRun(t, start, end, e.handles)
	found := e.divide(t, rangeStart, rangeEnd, breaks)
	t.setIndex(rangeEnd)
	return found
}

// divide is CjkBreakEngine::divideUpDictionaryRange with isPhraseBreaking false.
func (e *cjkEngine) divide(t *utext, rangeStart, rangeEnd int, breaks *[]int) int {
	if rangeStart >= rangeEnd {
		return 0
	}
	in := t.s[rangeStart:rangeEnd]
	// inputMap[i] is the text index of position i of in; nil while that is i+rangeStart.
	var inputMap []int

	if decoded := string(utf16.Decode(in)); !norm.NFKC.IsNormalString(decoded) {
		var normalized []uint16
		var normalizedMap []int
		for srcI := 0; srcI < len(in); {
			fragmentStart := srcI
			var fragment []rune
			c := char32At(in, srcI)
			for {
				fragment = append(fragment, rune(c))
				srcI = moveIndex32(in, srcI, 1)
				if srcI == len(in) {
					break
				}
				c = char32At(in, srcI)
				if norm.NFKC.PropertiesString(string(rune(c))).BoundaryBefore() {
					break
				}
			}
			normalized = append(normalized, utf16.Encode([]rune(norm.NFKC.String(string(fragment))))...)
			for len(normalizedMap) < len(normalized) {
				normalizedMap = append(normalizedMap, fragmentStart+rangeStart)
			}
		}
		normalizedMap = append(normalizedMap, len(in)+rangeStart)
		inputMap = normalizedMap
		in = normalized
	}

	numCodePts := 0
	for i := 0; i < len(in); i = moveIndex32(in, i, 1) {
		numCodePts++
	}
	if numCodePts != len(in) {
		// Supplementary characters: map code point indexes, which the dictionary returns.
		hadMap := inputMap != nil
		cpIdx := 0
		for cuIdx := 0; ; cuIdx = moveIndex32(in, cuIdx, 1) {
			if hadMap {
				inputMap[cpIdx] = inputMap[cuIdx]
			} else {
				inputMap = append(inputMap, cuIdx+rangeStart)
			}
			cpIdx++
			if cuIdx == len(in) {
				break
			}
		}
	}

	bestSnlp := make([]uint32, numCodePts+1)
	prev := make([]int, numCodePts+1)
	for i := range bestSnlp {
		if i > 0 {
			bestSnlp[i] = cjkUnreachable
		}
		prev[i] = -1
	}
	values := make([]int, numCodePts+1)
	lengths := make([]int, numCodePts+1)

	fu := &utext{s: in}
	ix := 0
	isPrevKatakana := false
	for i := 0; i < numCodePts; i, ix = i+1, moveIndex32(in, ix, 1) {
		if bestSnlp[i] == cjkUnreachable {
			continue
		}
		fu.setIndex(ix)
		count, _ := e.dict.matches(fu, cjkMaxWordSize, numCodePts, nil, lengths, values)
		c := char32At(in, ix)
		if (count == 0 || lengths[0] != 1) && !isHangulSyllable(c) {
			values[count] = cjkMaxSnlp
			lengths[count] = 1
			count++
		}
		for j := 0; j < count; j++ {
			newSnlp := bestSnlp[i] + uint32(values[j])
			end := lengths[j] + i
			if newSnlp < bestSnlp[end] {
				bestSnlp[end] = newSnlp
				prev[end] = i
			}
		}

		// Japanese rarely has one-character Katakana words: a run of Katakana is a candidate
		// word with a cost by its length.
		isKatakana := isCJKKatakana(c)
		katakanaRunLength := 1
		if !isPrevKatakana && isKatakana {
			j := moveIndex32(in, ix, 1)
			for j < len(in) && katakanaRunLength < cjkMaxKatakanaGroupSize && isCJKKatakana(char32At(in, j)) {
				j = moveIndex32(in, j, 1)
				katakanaRunLength++
			}
			if katakanaRunLength < cjkMaxKatakanaGroupSize {
				newSnlp := bestSnlp[i] + getKatakanaCost(katakanaRunLength)
				if newSnlp < bestSnlp[i+katakanaRunLength] {
					bestSnlp[i+katakanaRunLength] = newSnlp
					prev[i+katakanaRunLength] = i
				}
			}
		}
		isPrevKatakana = isKatakana
	}

	// The best segmentation's boundaries, last first.
	var tBoundary []int
	if bestSnlp[numCodePts] == cjkUnreachable {
		tBoundary = append(tBoundary, numCodePts)
	} else {
		for i := numCodePts; i > 0; i = prev[i] {
			tBoundary = append(tBoundary, i)
		}
	}
	if n := len(*breaks); n == 0 || (*breaks)[n-1] < rangeStart {
		tBoundary = append(tBoundary, 0)
	}

	correctedNumBreaks := 0
	prevUTextPos := -1
	for i := len(tBoundary) - 1; i >= 0; i-- {
		cpPos := tBoundary[i]
		utextPos := cpPos + rangeStart
		if inputMap != nil {
			utextPos = inputMap[cpPos]
		}
		if utextPos > prevUTextPos && utextPos != rangeStart {
			*breaks = append(*breaks, utextPos)
			correctedNumBreaks++
		}
		prevUTextPos = utextPos
	}

	if n := len(*breaks); n > 0 && (*breaks)[n-1] == rangeEnd {
		*breaks = (*breaks)[:n-1]
		correctedNumBreaks--
	}
	return correctedNumBreaks
}
