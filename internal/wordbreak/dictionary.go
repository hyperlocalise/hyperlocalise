package wordbreak

import (
	"embed"
	"encoding/binary"
	"fmt"
	"sync"
)

// The ICU 78.3 break dictionaries, as Node bundles them (icudt78l/brkitr/*.dict). See
// data/LICENSE.
//
//go:embed data/*.dict
var dictionaryFiles embed.FS

// Dictionary file layout (dictionarydata.h).
const (
	ixStringTrieOffset = 0
	ixTotalSize        = 3
	ixTrieType         = 4
	ixTransform        = 5
	ixCount            = 8

	trieTypeBytes  = 0
	trieTypeUChars = 1
	trieTypeMask   = 7

	transformTypeOffset = 0x1000000
	transformTypeMask   = 0x7f000000
	transformOffsetMask = 0x1fffff
)

// dictionaryMatcher is ICU's DictionaryMatcher.
type dictionaryMatcher interface {
	// matches finds the dictionary words that start at the text's index, as
	// DictionaryMatcher::matches: their lengths in code units and code points and their
	// values, at most limit of them, and how many code points share a prefix with a word.
	// The text is left after the last code point read.
	matches(t *utext, maxLength, limit int, lengths, cpLengths, values []int) (count, prefix int)
}

type ucharsMatcher struct{ data []uint16 }

func (m *ucharsMatcher) matches(t *utext, maxLength, limit int, lengths, cpLengths, values []int) (int, int) {
	trie := ucharsTrie{data: m.data, remaining: -1}
	start := t.i
	wordCount := 0
	codePointsMatched := 0
	for c := t.next32(); c >= 0; c = t.next32() {
		var result trieResult
		if codePointsMatched == 0 {
			result = trie.first(c)
		} else {
			result = trie.next(c)
		}
		lengthMatched := t.i - start
		codePointsMatched++
		if result.hasValue() {
			if wordCount < limit {
				if values != nil {
					values[wordCount] = trie.value()
				}
				if lengths != nil {
					lengths[wordCount] = lengthMatched
				}
				if cpLengths != nil {
					cpLengths[wordCount] = codePointsMatched
				}
				wordCount++
			}
			if result == trieFinalValue {
				break
			}
		} else if result == trieNoMatch {
			break
		}
		if lengthMatched >= maxLength {
			break
		}
	}
	return wordCount, codePointsMatched
}

type bytesMatcher struct {
	data      []byte
	transform int
}

// transformChar is BytesDictionaryMatcher::transform: a code point as the byte the trie stores,
// -1 when it has none.
func (m *bytesMatcher) transformChar(c int) int {
	if m.transform&transformTypeMask == transformTypeOffset {
		switch c {
		case 0x200D:
			return 0xFF
		case 0x200C:
			return 0xFE
		}
		delta := c - (m.transform & transformOffsetMask)
		if delta < 0 || delta > 0xFD {
			return -1
		}
		return delta
	}
	return c
}

func (m *bytesMatcher) matches(t *utext, maxLength, limit int, lengths, cpLengths, values []int) (int, int) {
	trie := bytesTrie{data: m.data, remaining: -1}
	start := t.i
	wordCount := 0
	codePointsMatched := 0
	for c := t.next32(); c >= 0; c = t.next32() {
		var result trieResult
		if codePointsMatched == 0 {
			result = trie.first(m.transformChar(c))
		} else {
			result = trie.next(m.transformChar(c))
		}
		lengthMatched := t.i - start
		codePointsMatched++
		if result.hasValue() {
			if wordCount < limit {
				if values != nil {
					values[wordCount] = trie.value()
				}
				if lengths != nil {
					lengths[wordCount] = lengthMatched
				}
				if cpLengths != nil {
					cpLengths[wordCount] = codePointsMatched
				}
				wordCount++
			}
			if result == trieFinalValue {
				break
			}
		} else if result == trieNoMatch {
			break
		}
		if lengthMatched >= maxLength {
			break
		}
	}
	return wordCount, codePointsMatched
}

// loadDictionary reads a .dict file: an ICU DataHeader, then the indexes and the trie.
func loadDictionary(name string) (dictionaryMatcher, error) {
	raw, err := dictionaryFiles.ReadFile("data/" + name + ".dict")
	if err != nil {
		return nil, err
	}
	if len(raw) < 4 || raw[2] != 0xda || raw[3] != 0x27 {
		return nil, fmt.Errorf("wordbreak: %s is not ICU data", name)
	}
	headerSize := int(binary.LittleEndian.Uint16(raw))
	body := raw[headerSize:]
	if len(body) < ixCount*4 {
		return nil, fmt.Errorf("wordbreak: %s is truncated", name)
	}
	var indexes [ixCount]int
	for i := range indexes {
		indexes[i] = int(int32(binary.LittleEndian.Uint32(body[i*4:])))
	}
	offset, total := indexes[ixStringTrieOffset], indexes[ixTotalSize]
	if offset < ixCount*4 || total > len(body) || offset > total {
		return nil, fmt.Errorf("wordbreak: %s has bad indexes", name)
	}
	trie := body[offset:total]
	switch indexes[ixTrieType] & trieTypeMask {
	case trieTypeBytes:
		return &bytesMatcher{data: trie, transform: indexes[ixTransform]}, nil
	case trieTypeUChars:
		units := make([]uint16, len(trie)/2)
		for i := range units {
			units[i] = binary.LittleEndian.Uint16(trie[i*2:])
		}
		return &ucharsMatcher{data: units}, nil
	}
	return nil, fmt.Errorf("wordbreak: %s has an unknown trie type", name)
}

var (
	enginesOnce sync.Once
	engines     []breakEngine
)

// loadEngines builds the dictionary break engines once: Thai, Lao, Burmese, Khmer, and Chinese
// and Japanese. The dictionaries are compiled in, so failing to read one is a build fault.
func loadEngines() []breakEngine {
	enginesOnce.Do(func() {
		load := func(name string) dictionaryMatcher {
			matcher, err := loadDictionary(name)
			if err != nil {
				panic(err)
			}
			return matcher
		}
		engines = []breakEngine{
			newThaiEngine(load("thaidict")),
			newLaoEngine(load("laodict")),
			newBurmeseEngine(load("burmesedict")),
			newKhmerEngine(load("khmerdict")),
			&cjkEngine{dict: load("cjdict")},
		}
	})
	return engines
}
