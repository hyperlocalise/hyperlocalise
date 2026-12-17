package wordbreak

// breakEngine is ICU's LanguageBreakEngine.
type breakEngine interface {
	handles(c int) bool
	// findBreaks is DictionaryBreakEngine::findBreaks: it divides the run of handled characters
	// that starts at start, adds the breaks inside it to breaks, leaves the text after the
	// run, and returns how many breaks it found.
	findBreaks(t *utext, start, end int, breaks *[]int) int
}

// findRun is the part of DictionaryBreakEngine::findBreaks every engine shares: the run of
// characters the engine handles from start, ending no later than end. It leaves the text at
// the run's end.
func findRun(t *utext, start, end int, handles func(int) bool) (int, int) {
	t.setIndex(start)
	rangeStart := t.i
	c := t.current32()
	for t.i < end && handles(c) {
		t.next32()
		c = t.current32()
	}
	return rangeStart, t.i
}

func charRange(lo, hi int) func(int) bool {
	return func(c int) bool { return c >= lo && c <= hi }
}

// southeastAsianEngine ports ThaiBreakEngine, LaoBreakEngine, BurmeseBreakEngine and
// KhmerBreakEngine (dictbe.cpp), which share one algorithm: look ahead up to three dictionary
// words, and resynchronise at a plausible word start when the text is not in the dictionary.
type southeastAsianEngine struct {
	dict      dictionaryMatcher
	wordSet   func(int) bool
	markSet   func(int) bool
	endWord   func(int) bool
	beginWord func(int) bool
	// thai: the Thai engine's minimum-span check and its PAIYANNOI and MAIYAMOK suffixes.
	thai bool
}

const (
	seaLookahead              = 3
	seaRootCombineThreshold   = 3
	seaPrefixCombineThreshold = 3
	seaMinWordSpan            = 4
	thaiPaiyannoi             = 0x0E2F
	thaiMaiyamok              = 0x0E46
	possibleWordListMax       = 20
)

func scriptComplexContext(script uint8) func(int) bool {
	return func(c int) bool {
		p := lookup(c)
		return p.script == script && p.flags&flagComplexContext != 0
	}
}

func scriptComplexContextMark(script uint8) func(int) bool {
	return func(c int) bool {
		if c == 0x0020 {
			return true
		}
		p := lookup(c)
		return p.script == script && p.flags&flagComplexContext != 0 && p.flags&flagMark != 0
	}
}

func newThaiEngine(dict dictionaryMatcher) *southeastAsianEngine {
	wordSet := scriptComplexContext(scriptThai)
	return &southeastAsianEngine{
		dict:    dict,
		wordSet: wordSet,
		markSet: scriptComplexContextMark(scriptThai),
		endWord: func(c int) bool {
			return wordSet(c) && c != 0x0E31 && (c < 0x0E40 || c > 0x0E44)
		},
		beginWord: func(c int) bool {
			return (c >= 0x0E01 && c <= 0x0E2E) || (c >= 0x0E40 && c <= 0x0E44)
		},
		thai: true,
	}
}

func newLaoEngine(dict dictionaryMatcher) *southeastAsianEngine {
	wordSet := scriptComplexContext(scriptLao)
	return &southeastAsianEngine{
		dict:    dict,
		wordSet: wordSet,
		markSet: scriptComplexContextMark(scriptLao),
		endWord: func(c int) bool { return wordSet(c) && (c < 0x0EC0 || c > 0x0EC4) },
		beginWord: func(c int) bool {
			return (c >= 0x0E81 && c <= 0x0EAE) || (c >= 0x0EDC && c <= 0x0EDD) || (c >= 0x0EC0 && c <= 0x0EC4)
		},
	}
}

func newBurmeseEngine(dict dictionaryMatcher) *southeastAsianEngine {
	wordSet := scriptComplexContext(scriptMyanmar)
	return &southeastAsianEngine{
		dict:      dict,
		wordSet:   wordSet,
		markSet:   scriptComplexContextMark(scriptMyanmar),
		endWord:   wordSet,
		beginWord: charRange(0x1000, 0x102A),
	}
}

func newKhmerEngine(dict dictionaryMatcher) *southeastAsianEngine {
	wordSet := scriptComplexContext(scriptKhmer)
	return &southeastAsianEngine{
		dict:      dict,
		wordSet:   wordSet,
		markSet:   scriptComplexContextMark(scriptKhmer),
		endWord:   func(c int) bool { return wordSet(c) && c != 0x17D2 },
		beginWord: charRange(0x1780, 0x17B3),
	}
}

func (e *southeastAsianEngine) handles(c int) bool { return e.wordSet(c) }

func (e *southeastAsianEngine) findBreaks(t *utext, start, end int, breaks *[]int) int {
	rangeStart, rangeEnd := findRun(t, start, end, e.wordSet)
	found := e.divide(t, rangeStart, rangeEnd, breaks)
	t.setIndex(rangeEnd)
	return found
}

// possibleWord is dictbe.cpp's PossibleWord: the dictionary words at one position.
type possibleWord struct {
	count, prefix, offset, mark, current int
	cuLengths, cpLengths                 [possibleWordListMax]int
}

func (w *possibleWord) candidates(t *utext, dict dictionaryMatcher, rangeEnd int) int {
	start := t.i
	if start != w.offset {
		w.offset = start
		w.count, w.prefix = dict.matches(t, rangeEnd-start, possibleWordListMax, w.cuLengths[:], w.cpLengths[:], nil)
		if w.count <= 0 {
			t.setIndex(start)
		}
	}
	if w.count > 0 {
		t.setIndex(start + w.cuLengths[w.count-1])
	}
	w.current = w.count - 1
	w.mark = w.current
	return w.count
}

func (w *possibleWord) acceptMarked(t *utext) int {
	t.setIndex(w.offset + w.cuLengths[w.mark])
	return w.cuLengths[w.mark]
}

func (w *possibleWord) backUp(t *utext) bool {
	if w.current > 0 {
		w.current--
		t.setIndex(w.offset + w.cuLengths[w.current])
		return true
	}
	return false
}

func (w *possibleWord) markCurrent() { w.mark = w.current }

func (w *possibleWord) markedCPLength() int { return w.cpLengths[w.mark] }

// divide is divideUpDictionaryRange.
func (e *southeastAsianEngine) divide(t *utext, rangeStart, rangeEnd int, breaks *[]int) int {
	if e.thai {
		t.setIndex(rangeStart)
		t.moveIndex32(seaMinWordSpan)
		if t.i >= rangeEnd {
			return 0
		}
	} else if rangeEnd-rangeStart < seaMinWordSpan {
		return 0
	}
	t.setIndex(rangeStart)

	wordsFound := 0
	var words [seaLookahead]possibleWord
	for i := range words {
		words[i].offset = -1
	}
	word := func(n int) *possibleWord { return &words[n%seaLookahead] }

	for t.i < rangeEnd {
		current := t.i
		cpWordLength := 0
		cuWordLength := 0

		candidates := word(wordsFound).candidates(t, e.dict, rangeEnd)
		if candidates == 1 {
			cuWordLength = word(wordsFound).acceptMarked(t)
			cpWordLength = word(wordsFound).markedCPLength()
			wordsFound++
		} else if candidates > 1 {
			e.pickBest(t, word, wordsFound, rangeEnd)
			cuWordLength = word(wordsFound).acceptMarked(t)
			cpWordLength = word(wordsFound).markedCPLength()
			wordsFound++
		}

		// A short word followed by text not in the dictionary takes that text, up to a
		// plausible word start.
		uc := 0
		if t.i < rangeEnd && cpWordLength < seaRootCombineThreshold {
			if word(wordsFound).candidates(t, e.dict, rangeEnd) <= 0 &&
				(cuWordLength == 0 || word(wordsFound).prefix < seaPrefixCombineThreshold) {
				remaining := rangeEnd - (current + cuWordLength)
				chars := 0
				for {
					pcIndex := t.i
					pc := t.next32()
					pcSize := t.i - pcIndex
					chars += pcSize
					remaining -= pcSize
					if remaining <= 0 {
						break
					}
					uc = t.current32()
					if e.endWord(pc) && e.beginWord(uc) {
						numCandidates := word(wordsFound+1).candidates(t, e.dict, rangeEnd)
						t.setIndex(current + cuWordLength + chars)
						if numCandidates > 0 {
							break
						}
					}
				}
				if cuWordLength <= 0 {
					wordsFound++
				}
				cuWordLength += chars
			} else {
				t.setIndex(current + cuWordLength)
			}
		}

		// Never stop before a combining mark.
		for t.i < rangeEnd && e.markSet(t.current32()) {
			currPos := t.i
			t.next32()
			cuWordLength += t.i - currPos
		}

		// Thai: take PAIYANNOI or MAIYAMOK when no dictionary word follows.
		if e.thai && t.i < rangeEnd && cuWordLength > 0 {
			if word(wordsFound).candidates(t, e.dict, rangeEnd) <= 0 && isThaiSuffix(func() int { uc = t.current32(); return uc }()) {
				if uc == thaiPaiyannoi {
					if !isThaiSuffix(t.previous32()) {
						t.next32()
						paiyannoiIndex := t.i
						t.next32()
						cuWordLength += t.i - paiyannoiIndex
						uc = t.current32()
					} else {
						t.next32()
					}
				}
				if uc == thaiMaiyamok {
					if t.previous32() != thaiMaiyamok {
						t.next32()
						maiyamokIndex := t.i
						t.next32()
						cuWordLength += t.i - maiyamokIndex
					} else {
						t.next32()
					}
				}
			} else {
				t.setIndex(current + cuWordLength)
			}
		}

		if cuWordLength > 0 {
			*breaks = append(*breaks, current+cuWordLength)
		}
		if t.i <= current {
			// ICU always advances here; stop rather than loop if a malformed text does not.
			break
		}
	}

	// No break at the end of the range.
	if n := len(*breaks); n > 0 && (*breaks)[n-1] >= rangeEnd {
		*breaks = (*breaks)[:n-1]
		wordsFound--
	}
	return wordsFound
}

func isThaiSuffix(c int) bool { return c == thaiPaiyannoi || c == thaiMaiyamok }

// pickBest is the lookahead of divideUpDictionaryRange: of the candidate words at the text's
// position, it marks the longest one followed by two more dictionary words, else by one more.
func (e *southeastAsianEngine) pickBest(t *utext, word func(int) *possibleWord, wordsFound, rangeEnd int) {
	if t.i >= rangeEnd {
		return
	}
	for {
		if word(wordsFound+1).candidates(t, e.dict, rangeEnd) > 0 {
			word(wordsFound).markCurrent()
			if t.i >= rangeEnd {
				return
			}
			for {
				if word(wordsFound+2).candidates(t, e.dict, rangeEnd) != 0 {
					word(wordsFound).markCurrent()
					return
				}
				if !word(wordsFound + 1).backUp(t) {
					break
				}
			}
		}
		if !word(wordsFound).backUp(t) {
			return
		}
	}
}
