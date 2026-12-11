package memorymatch

import (
	"math"
	"runtime"
	"slices"
	"sort"
	"sync"
	"unicode/utf8"
)

// singleGram marks the key of a one-character text's only "bigram", its character.
const singleGram = uint64(1) << 42

func bigramKey(first, second rune) uint64 {
	return uint64(first)<<21 | uint64(second)
}

// appendBigrams appends the text's distinct bigram keys in first-seen order (a one-character
// text has its character as its only gram), as new Set of the TypeScript bigrams does.
func appendBigrams(points []rune, into []uint64) []uint64 {
	into = into[:0]
	if len(points) == 1 {
		return append(into, singleGram|uint64(points[0]))
	}
	// Most texts have few bigrams: a linear check keeps first-seen order without a map.
	var seen map[uint64]struct{}
	if len(points) > linearDistinctLimit {
		seen = make(map[uint64]struct{}, len(points))
	}
	for i := 0; i+1 < len(points); i++ {
		key := bigramKey(points[i], points[i+1])
		if seen != nil {
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
		} else if containsKey(into, key) {
			continue
		}
		into = append(into, key)
	}
	return into
}

// linearDistinctLimit is the longest text whose bigrams are told apart without a map.
const linearDistinctLimit = 64

func containsKey(keys []uint64, key uint64) bool {
	for _, existing := range keys {
		if existing == key {
			return true
		}
	}
	return false
}

// sortedDistinct sorts keys and drops repeats, for building postings where order is not needed.
func sortedDistinct(keys []uint64) []uint64 {
	slices.Sort(keys)
	out := keys[:0]
	for i, key := range keys {
		if i == 0 || key != keys[i-1] {
			out = append(out, key)
		}
	}
	return out
}

// allBigrams appends every bigram key of the text, repeats included.
func allBigrams(points []rune, into []uint64) []uint64 {
	into = into[:0]
	if len(points) == 1 {
		return append(into, singleGram|uint64(points[0]))
	}
	for i := 0; i+1 < len(points); i++ {
		into = append(into, bigramKey(points[i], points[i+1]))
	}
	return into
}

// Index finds the closest of a fixed set of memory source texts to each query. Entries are
// indexed by character bigrams and numbered in length order, so a query counts shared bigrams only
// for the entries of a length that can reach the lowest band, then compares the entries whose
// bigrams overlap its own most. It is MemoryMatchIndex in the web app.
type Index struct {
	// entries holds the normalized texts, shortest first: an entry's position is its id.
	entries    []string
	lengths    []int32
	gramCounts []int32
	// exact holds raw source texts: only an exact copy is a 100% match.
	exact map[string]struct{}
	// gramIDs numbers each bigram; its entries are postings[offsets[id]:offsets[id+1]], ascending.
	gramIDs  map[uint64]int32
	offsets  []int32
	postings []int32
	scratch  sync.Pool
}

// NewIndex indexes the source texts. Every raw text is kept for exact matches.
func NewIndex(sourceTexts []string) *Index {
	return newIndex(sourceTexts, nil)
}

// NewIndexForQueries indexes the source texts for these queries only: it keeps a raw text for
// exact matches only when it is one of the queries, which saves holding every raw text.
func NewIndexForQueries(sourceTexts, queries []string) *Index {
	wanted := make(map[string]struct{}, len(queries))
	for _, query := range queries {
		wanted[query] = struct{}{}
	}
	return newIndex(sourceTexts, wanted)
}

type lengthEntry struct {
	text   string
	length int32
}

// entriesByLength returns the distinct normalized texts, shortest first (stable on first
// appearance), and their lengths, adding raw texts to exact.
func entriesByLength(sourceTexts []string, exact, wanted map[string]struct{}) ([]string, []int32) {
	seen := make(map[string]struct{}, len(sourceTexts))
	byLength := make([]lengthEntry, 0, len(sourceTexts))
	for _, text := range sourceTexts {
		if wanted == nil {
			exact[text] = struct{}{}
		} else if _, ok := wanted[text]; ok {
			exact[text] = struct{}{}
		}
		normalized := NormalizeSourceText(text)
		if _, ok := seen[normalized]; ok {
			continue
		}
		seen[normalized] = struct{}{}
		byLength = append(byLength, lengthEntry{text: normalized, length: int32(utf8.RuneCountInString(normalized))})
	}
	sort.SliceStable(byLength, func(i, j int) bool { return byLength[i].length < byLength[j].length })
	entries := make([]string, len(byLength))
	lengths := make([]int32, len(byLength))
	for i, entry := range byLength {
		entries[i] = entry.text
		lengths[i] = entry.length
	}
	return entries, lengths
}

func newIndex(sourceTexts []string, wanted map[string]struct{}) *Index {
	index := &Index{exact: map[string]struct{}{}}
	index.entries, index.lengths = entriesByLength(sourceTexts, index.exact, wanted)
	index.gramCounts = make([]int32, len(index.entries))
	index.gramIDs = map[uint64]int32{}
	// First pass: number the bigrams and count each one's entries.
	var counts []int32
	var points []rune
	var keys []uint64
	for id, text := range index.entries {
		points = appendRunes(points, text)
		keys = sortedDistinct(allBigrams(points, keys))
		index.gramCounts[id] = int32(len(keys))
		for _, key := range keys {
			gram, ok := index.gramIDs[key]
			if !ok {
				gram = int32(len(counts))
				index.gramIDs[key] = gram
				counts = append(counts, 0)
			}
			counts[gram]++
		}
	}
	// Second pass: lay the postings out in one array, each bigram's ids ascending.
	index.offsets = make([]int32, len(counts)+1)
	for gram, count := range counts {
		index.offsets[gram+1] = index.offsets[gram] + count
	}
	index.postings = make([]int32, index.offsets[len(counts)])
	next := counts // reused as each bigram's next free slot
	copy(next, index.offsets[:len(counts)])
	for id, text := range index.entries {
		points = appendRunes(points, text)
		keys = sortedDistinct(allBigrams(points, keys))
		for _, key := range keys {
			gram := index.gramIDs[key]
			index.postings[next[gram]] = int32(id)
			next[gram]++
		}
	}
	size := len(index.entries)
	index.scratch.New = func() any {
		return &scratch{sharedCounts: make([]int32, size), counted: make([]int32, size)}
	}
	return index
}

func appendRunes(into []rune, text string) []rune {
	into = into[:0]
	for _, r := range text {
		into = append(into, r)
	}
	return into
}

// Size is the number of distinct normalized entries.
func (index *Index) Size() int {
	return len(index.entries)
}

// BestScore is the best match score for the query, 0 to 100; see MemoryMatchScore.
func (index *Index) BestScore(sourceText string) int {
	return index.BestMatch(sourceText).Score
}

// BestMatch is the best match for the query and the normalized entry text it came from. It is safe
// for concurrent use.
func (index *Index) BestMatch(sourceText string) Match {
	s := index.scratch.Get().(*scratch)
	defer index.scratch.Put(s)
	return index.bestMatch(sourceText, s)
}

// BestMatches matches each query on up to workers goroutines (GOMAXPROCS when workers < 1).
func (index *Index) BestMatches(queries []string, workers int) []Match {
	return parallelMatches(queries, workers, index.BestMatch)
}

func parallelMatches(queries []string, workers int, match func(string) Match) []Match {
	matches := make([]Match, len(queries))
	if workers < 1 {
		workers = runtime.GOMAXPROCS(0)
	}
	workers = min(workers, len(queries))
	if workers <= 1 {
		for i, query := range queries {
			matches[i] = match(query)
		}
		return matches
	}
	var next sync.Mutex
	position := 0
	var group sync.WaitGroup
	for range workers {
		group.Go(func() {
			for {
				next.Lock()
				i := position
				position++
				next.Unlock()
				if i >= len(queries) {
					return
				}
				matches[i] = match(queries[i])
			}
		})
	}
	group.Wait()
	return matches
}

// lowerBound is the first position in sorted, ascending, holding a value of at least value.
func lowerBound(sorted []int32, value int) int {
	return sort.Search(len(sorted), func(i int) bool { return int(sorted[i]) >= value })
}

func (index *Index) bestMatch(sourceText string, s *scratch) Match {
	query := NormalizeSourceText(sourceText)
	if _, ok := index.exact[sourceText]; ok {
		return Match{Score: exactScore, NormalizedText: query, HasText: true}
	}
	queryPoints := []rune(query)
	queryLength := len(queryPoints)
	var gramBuffer [64]uint64
	queryGrams := appendBigrams(queryPoints, gramBuffer[:0])
	// The ids of the entries within the length ratio of the query.
	first := lowerBound(index.lengths, int(math.Ceil(float64(queryLength)*minLengthRatio)))
	end := lowerBound(index.lengths, int(math.Floor(float64(queryLength)/minLengthRatio))+1)
	sharedCounts, counted := s.sharedCounts, s.counted
	countedLength := 0
	for _, key := range queryGrams {
		gram, ok := index.gramIDs[key]
		if !ok {
			continue
		}
		posting := index.postings[index.offsets[gram]:index.offsets[gram+1]]
		for i := lowerBound(posting, first); i < len(posting) && int(posting[i]) < end; i++ {
			id := posting[i]
			if sharedCounts[id] == 0 {
				counted[countedLength] = id
				countedLength++
			}
			sharedCounts[id]++
		}
	}
	// Ranked straight from the counts, in the order bestCandidate would see them.
	heap := &s.heap
	heap.items = heap.items[:0]
	gramCount := len(queryGrams)
	for _, id := range counted[:countedLength] {
		length := int(index.lengths[id])
		shared := sharedCounts[id]
		sharedCounts[id] = 0
		if !withinLengthRatio(length, queryLength) {
			continue
		}
		heap.offer(ranked{
			dice:   float64(2*shared) / float64(gramCount+int(index.gramCounts[id])),
			text:   index.entries[id],
			length: length,
		})
	}
	match := bestOfHeap(queryPoints, heap.items)
	return cappedBelowExact(shortQueryMatch(queryPoints, match, index.entries, index.lengths, first, end, s))
}
