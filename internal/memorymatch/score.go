package memorymatch

import (
	"math"
	"sort"
)

const (
	// CandidateLimit is at most how many of the entries overlapping a query's bigrams most are
	// compared by edit distance.
	CandidateLimit = 64
	// minLengthRatio: a candidate must be at least this fraction of the query's length to reach
	// a 50% score.
	minLengthRatio = 0.5
	// LowestBandScore is the lowest score Reports puts in a match band rather than "new".
	LowestBandScore = 50
	// shortQueryLength: queries up to this many characters can reach the lowest band without
	// sharing a bigram with the entry ("Yes" and "Yas"), so below that band they are also compared
	// by shared characters.
	shortQueryLength = 8
	// exactScore is only given to an exact copy of the raw source text.
	exactScore = 100
	// bestInexactScore is the most any other text scores.
	bestInexactScore = 99
)

// Match is the best score for a query and the normalized entry text that reached it.
// NormalizedText is empty, with HasText false, when no entry reached a score above 0.
type Match struct {
	Score          int
	NormalizedText string
	HasText        bool
}

// SourceSimilarity is the character edit similarity of two normalized texts, 0 to 100; 100 only
// for identical strings.
func SourceSimilarity(left, right string) int {
	return similarityIfAbove([]rune(left), []rune(right), -1)
}

// MemoryMatchScore is the match score Reports records. 100 means the memory holds exactly this
// source text; anything else, including text that differs only in case or spacing, scores at
// most 99.
func MemoryMatchScore(sourceText, entrySourceText string) int {
	if sourceText == entrySourceText {
		return exactScore
	}
	return min(bestInexactScore, SourceSimilarity(NormalizeSourceText(sourceText), NormalizeSourceText(entrySourceText)))
}

// similarityOf is the score an edit distance gives when the longer text has longest characters.
func similarityOf(distance, longest int) int {
	return int(math.Floor(100 * (1 - float64(distance)/float64(longest))))
}

// similarityIfAbove is SourceSimilarity of two texts' code points, or 0 as soon as it is known to
// be no higher than floor.
func similarityIfAbove(a, b []rune, floor int) int {
	if len(a) == 0 && len(b) == 0 {
		return exactScore
	}
	if len(a) == 0 || len(b) == 0 {
		return 0
	}
	longest := max(len(a), len(b))
	// A shared start and end do not change the edit distance.
	start := 0
	for start < len(a) && start < len(b) && a[start] == b[start] {
		start++
	}
	aEnd, bEnd := len(a), len(b)
	for aEnd > start && bEnd > start && a[aEnd-1] == b[bEnd-1] {
		aEnd--
		bEnd--
	}
	rows := aEnd - start
	columns := bEnd - start
	row := make([]int32, columns+1)
	for j := range row {
		row[j] = int32(j)
	}
	bTail := b[start:bEnd]
	for i := 1; i <= rows; i++ {
		diagonal := row[0]
		row[0] = int32(i)
		rowLowest := int32(i)
		point := a[start+i-1]
		for j := 1; j <= columns; j++ {
			above := row[j]
			value := min(row[j-1]+1, above+1)
			substitute := diagonal
			if point != bTail[j-1] {
				substitute++
			}
			value = min(value, substitute)
			diagonal = above
			row[j] = value
			if value < rowLowest {
				rowLowest = value
			}
		}
		// Every alignment passes through this row, so the distance is at least its lowest value.
		if similarityOf(int(rowLowest), longest) <= floor {
			return 0
		}
	}
	return similarityOf(int(row[columns]), longest)
}

// candidate is an entry that shares at least one bigram (or character) with the query.
type candidate struct {
	text   string
	length int
	// grams is the number of distinct bigrams in the entry.
	grams int
	// shared is the number of distinct bigrams shared with the query.
	shared int
}

type ranked struct {
	dice   float64
	text   string
	length int
}

// rankAbove ranks candidates by bigram overlap relative to both texts' size (Dice), then by text.
func rankAbove(left, right *ranked) bool {
	return left.dice > right.dice || (left.dice == right.dice && lessUTF16(left.text, right.text))
}

func withinLengthRatio(length, queryLength int) bool {
	return float64(min(length, queryLength)) >= minLengthRatio*float64(max(length, queryLength))
}

// candidateHeap keeps the CandidateLimit best candidates, its root the weakest of them. It sifts
// exactly as the TypeScript heap does, so ties in score resolve to the same text.
type candidateHeap struct {
	items []ranked
}

func (h *candidateHeap) weaker(i, j int) bool {
	return rankAbove(&h.items[j], &h.items[i])
}

func (h *candidateHeap) offer(entry ranked) {
	items := h.items
	if len(items) == CandidateLimit {
		if !rankAbove(&entry, &items[0]) {
			return
		}
		items[0] = entry
		for i := 0; ; {
			left := 2*i + 1
			right := left + 1
			weakest := i
			if left < len(items) && h.weaker(left, weakest) {
				weakest = left
			}
			if right < len(items) && h.weaker(right, weakest) {
				weakest = right
			}
			if weakest == i {
				break
			}
			items[i], items[weakest] = items[weakest], items[i]
			i = weakest
		}
		return
	}
	h.items = append(items, entry)
	items = h.items
	for i := len(items) - 1; i > 0; {
		parent := (i - 1) >> 1
		if !h.weaker(i, parent) {
			break
		}
		items[i], items[parent] = items[parent], items[i]
		i = parent
	}
}

// bestCandidate is the best edit similarity among the candidates whose bigrams overlap the
// query's most, relative to the size of both (Dice). Ties go to the lowest text, so the score does
// not depend on the order the entries were loaded in.
func bestCandidate(queryPoints []rune, queryGrams int, candidates []candidate, heap *candidateHeap) Match {
	queryLength := len(queryPoints)
	heap.items = heap.items[:0]
	for i := range candidates {
		c := &candidates[i]
		if !withinLengthRatio(c.length, queryLength) {
			continue
		}
		heap.offer(ranked{
			dice:   float64(2*c.shared) / float64(queryGrams+c.grams),
			text:   c.text,
			length: c.length,
		})
	}
	return bestOfHeap(queryPoints, heap.items)
}

type capped struct {
	text string
	cap  int
}

// bestOfHeap compares the kept candidates by edit distance. The distance is at least the
// difference in length, which caps each candidate's score: comparing the highest caps first lets
// a close match rule out the rest early.
func bestOfHeap(queryPoints []rune, items []ranked) Match {
	queryLength := len(queryPoints)
	var byCap [CandidateLimit]capped
	list := byCap[:0]
	for i := range items {
		length := items[i].length
		list = append(list, capped{
			text: items[i].text,
			cap:  similarityOf(abs(length-queryLength), max(length, queryLength)),
		})
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].cap > list[j].cap })
	best := Match{}
	for _, c := range list {
		if c.cap <= best.Score {
			break
		}
		score := similarityIfAbove(queryPoints, []rune(c.text), best.Score)
		if score > best.Score {
			best = Match{Score: score, NormalizedText: c.text, HasText: true}
		}
	}
	return best
}

func abs(value int) int {
	if value < 0 {
		return -value
	}
	return value
}

func cappedBelowExact(match Match) Match {
	if match.Score > bestInexactScore {
		match.Score = bestInexactScore
	}
	return match
}

// distinctRunes is new Set(Array.from(text)): the text's distinct characters in first-seen order.
func distinctRunes(text string, into []rune) []rune {
	into = into[:0]
	for _, r := range text {
		seen := false
		for _, existing := range into {
			if existing == r {
				seen = true
				break
			}
		}
		if !seen {
			into = append(into, r)
		}
	}
	return into
}

// shortQueryMatch raises a short query's score from below the lowest band by ranking entries of a
// comparable length on shared characters instead of bigrams. Entries from first up to, not
// including, end must include every entry whose length is within the length ratio of the query.
func shortQueryMatch(queryPoints []rune, bigramMatch Match, entries []string, lengths []int32, first, end int, scratch *scratch) Match {
	queryLength := len(queryPoints)
	if bigramMatch.Score >= LowestBandScore || queryLength > shortQueryLength {
		return bigramMatch
	}
	queryChars := distinctRunes(string(queryPoints), nil)
	candidates := scratch.candidates[:0]
	for id := first; id < end; id++ {
		length := int(lengths[id])
		if !withinLengthRatio(length, queryLength) {
			continue
		}
		scratch.chars = distinctRunes(entries[id], scratch.chars)
		shared := 0
		for _, r := range scratch.chars {
			for _, q := range queryChars {
				if q == r {
					shared++
					break
				}
			}
		}
		if shared > 0 {
			candidates = append(candidates, candidate{text: entries[id], length: length, grams: len(scratch.chars), shared: shared})
		}
	}
	scratch.candidates = candidates[:0]
	charMatch := bestCandidate(queryPoints, len(queryChars), candidates, &scratch.heap)
	if charMatch.Score > bigramMatch.Score {
		return charMatch
	}
	return bigramMatch
}

// scratch is one query's working memory, reused between queries on one goroutine.
type scratch struct {
	candidates []candidate
	chars      []rune
	heap       candidateHeap
	// sharedCounts holds shared bigrams by entry id while a query is counted; all 0 between queries.
	sharedCounts []int32
	// counted holds the ids counted for the current query.
	counted []int32
}
