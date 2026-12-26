package memoryinterchange

import (
	"crypto/md5"
	"encoding/hex"
	"math"
)

const (
	// ExactMatchScore is the score of an exact memory match: the memory holds exactly this source
	// text. Fuzzy matches score at most 99.
	ExactMatchScore = 100
	// InContextMatchScore is the score of an exact match whose memory unit was translated under the
	// same string key and context note.
	InContextMatchScore = 101
	// LowestBandScore is the lowest score pre-translation and Reports count as a match.
	LowestBandScore = 50
	// maxFuzzyRunes caps the texts scored by edit distance, which is quadratic.
	maxFuzzyRunes = 20_000
	// maxFuzzyCells caps the edit-distance table left after a shared start and end are trimmed.
	maxFuzzyCells = 4_000_000
	// contextSeparator joins a unit's key and context note in its context key.
	contextSeparator = "\x1f"
)

// MatchScore is how close a memory entry's source is to a string's source, 0 to 100: 100 only
// when the texts are identical, otherwise the character edit similarity of their normalized
// forms, at most 99. It is the web app's memoryMatchScore
// (apps/hyperlocalise-web/src/lib/reporting/memory-match-index.ts); keep the two in step so the
// editor shows the scores pre-translation and Reports use.
func MatchScore(sourceText, entrySourceText string) int {
	if sourceText == entrySourceText {
		return ExactMatchScore
	}
	return min(ExactMatchScore-1, SourceSimilarity(NormalizeSourceText(sourceText), NormalizeSourceText(entrySourceText)))
}

// MatchScoreInContext is MatchScore raised to InContextMatchScore when the match is exact and the
// entry's context key (memory_entries.context_key) is the string's, which must not be empty.
func MatchScoreInContext(sourceText, entrySourceText, contextKey, entryContextKey string) int {
	score := MatchScore(sourceText, entrySourceText)
	if score == ExactMatchScore && contextKey != "" && contextKey == entryContextKey {
		return InContextMatchScore
	}
	return score
}

// PenalizedMatchScore is the score of a match from a memory with a match penalty
// (project_memories.match_penalty), in percentage points. The penalty comes off an exact score at
// most, so a match with any penalty is never exact or in context, and so never confirmed without a
// person. Keep it in step with penalizedMemoryMatchScore in the web app's memory-match-score.ts.
func PenalizedMatchScore(score, penalty int) int {
	if penalty <= 0 {
		return score
	}
	return max(0, min(score, ExactMatchScore)-penalty)
}

// ContextKey is memory_entries.context_key for a unit translated under a string key and context
// note: the md5 of the two joined by U+001F, or "" when both are empty. Keep it in step with the
// generated column and memoryEntryContextKey in the web app.
func ContextKey(segmentKey, context string) string {
	if segmentKey == "" && context == "" {
		return ""
	}
	sum := md5.Sum([]byte(segmentKey + contextSeparator + context))
	return hex.EncodeToString(sum[:])
}

// SourceSimilarity is the character edit similarity of two normalized texts, 0 to 100: 100 only
// for identical texts. Texts too long to compare score 0.
func SourceSimilarity(left, right string) int {
	if left == right {
		return 100
	}
	a := []rune(left)
	b := []rune(right)
	if len(a) == 0 || len(b) == 0 {
		return 0
	}
	if len(a) > maxFuzzyRunes || len(b) > maxFuzzyRunes {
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
	if rows*columns > maxFuzzyCells {
		return 0
	}
	row := make([]int, columns+1)
	for j := range row {
		row[j] = j
	}
	for i := 1; i <= rows; i++ {
		diagonal := row[0]
		row[0] = i
		point := a[start+i-1]
		for j := 1; j <= columns; j++ {
			above := row[j]
			cost := 1
			if point == b[start+j-1] {
				cost = 0
			}
			row[j] = min(row[j-1]+1, above+1, diagonal+cost)
			diagonal = above
		}
	}
	return similarityOf(row[columns], longest)
}

func similarityOf(distance, longest int) int {
	return int(math.Floor(100 * (1 - float64(distance)/float64(longest))))
}
