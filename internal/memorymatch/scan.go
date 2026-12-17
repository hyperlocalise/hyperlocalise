package memorymatch

import (
	"sort"
	"sync"
	"unicode/utf8"
)

// Scan gives the same scores as Index without building it: each query reads every entry once.
// Cheaper when only a few strings are scored, since building the index costs several such reads.
// It is MemorySourceScan in the web app.
type Scan struct {
	entries    []string
	lengths    []int32
	gramCounts []int32
	exact      map[string]struct{}
	scratch    sync.Pool
}

// NewScan prepares the source texts for scanning.
func NewScan(sourceTexts []string) *Scan {
	scan := &Scan{exact: map[string]struct{}{}}
	seen := map[string]struct{}{}
	var points []rune
	var keys []uint64
	for _, text := range sourceTexts {
		scan.exact[text] = struct{}{}
		normalized := NormalizeSourceText(text)
		if _, ok := seen[normalized]; ok {
			continue
		}
		seen[normalized] = struct{}{}
		points = appendRunes(points, normalized)
		keys = sortedDistinct(allBigrams(points, keys))
		scan.entries = append(scan.entries, normalized)
		scan.lengths = append(scan.lengths, int32(len(points)))
		scan.gramCounts = append(scan.gramCounts, int32(len(keys)))
	}
	scan.scratch.New = func() any { return &scratch{} }
	return scan
}

// BestScore is the best match score for the query, 0 to 100; see MemoryMatchScore.
func (scan *Scan) BestScore(sourceText string) int {
	return scan.BestMatch(sourceText).Score
}

// BestMatches matches each query on up to workers goroutines (GOMAXPROCS when workers < 1).
func (scan *Scan) BestMatches(queries []string, workers int) []Match {
	return parallelMatches(queries, workers, scan.BestMatch)
}

// BestMatch is the best match for the query and the normalized entry text it came from. It is safe
// for concurrent use.
func (scan *Scan) BestMatch(sourceText string) Match {
	query := NormalizeSourceText(sourceText)
	if _, ok := scan.exact[sourceText]; ok {
		return Match{Score: exactScore, NormalizedText: query, HasText: true}
	}
	s := scan.scratch.Get().(*scratch)
	defer scan.scratch.Put(s)
	queryPoints := []rune(query)
	queryLength := len(queryPoints)
	queryKeys := sortedDistinct(allBigrams(queryPoints, nil))
	lastSeen := make([]int, len(queryKeys))
	for i := range lastSeen {
		lastSeen[i] = -1
	}
	slotOf := func(key uint64) int {
		slot := sort.Search(len(queryKeys), func(i int) bool { return queryKeys[i] >= key })
		if slot < len(queryKeys) && queryKeys[slot] == key {
			return slot
		}
		return -1
	}
	candidates := s.candidates[:0]
	for id, text := range scan.entries {
		length := int(scan.lengths[id])
		if !withinLengthRatio(length, queryLength) {
			continue
		}
		shared := 0
		if length == 1 {
			r, _ := utf8.DecodeRuneInString(text)
			if slotOf(singleGram|uint64(r)) >= 0 {
				shared = 1
			}
		} else {
			previous := rune(-1)
			for _, point := range text {
				if previous >= 0 {
					if slot := slotOf(bigramKey(previous, point)); slot >= 0 && lastSeen[slot] != id {
						lastSeen[slot] = id
						shared++
					}
				}
				previous = point
			}
		}
		if shared > 0 {
			candidates = append(candidates, candidate{text: text, length: length, grams: int(scan.gramCounts[id]), shared: shared})
		}
	}
	match := bestCandidate(queryPoints, len(queryKeys), candidates, &s.heap)
	s.candidates = candidates[:0]
	return cappedBelowExact(shortQueryMatch(queryPoints, match, scan.entries, scan.lengths, 0, len(scan.entries), s))
}
