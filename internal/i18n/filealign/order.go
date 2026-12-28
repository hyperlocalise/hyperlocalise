package filealign

import (
	"math"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// group is consecutive source texts with the consecutive target texts that translate them.
type group struct {
	source []string
	target []string
	check  bool
}

func (g group) row(separator string) Row {
	return Row{
		Source: strings.Join(g.source, separator),
		Target: strings.Join(g.target, separator),
		Check:  g.check,
	}
}

// shape is how many source and target texts a group takes, and what it costs to choose it, as
// -100·ln(p).
type shape struct {
	source, target int
	cost           float64
}

var (
	// sentenceShapes follow the frequencies Gale and Church counted in translated texts (1993).
	sentenceShapes = []shape{{1, 1, 12}, {1, 0, 530}, {0, 1, 530}, {2, 1, 311}, {1, 2, 311}, {2, 2, 451}}
	// paragraphShapes favor a paragraph that one file lacks over two paragraphs joined into one:
	// file parsers keep paragraphs apart, and files that are years apart gain and lose some.
	paragraphShapes = []shape{{1, 1, 12}, {1, 0, 330}, {0, 1, 330}, {2, 1, 400}, {1, 2, 400}, {2, 2, 600}}
)

const (
	// lengthVariance is the variance of a translation's length per character, from the same paper.
	lengthVariance = 6.8
	// doubtfulCost is the length and token cost from which a one to one pair is marked to check.
	doubtfulCost = 450
	// tokenCost is added for each number, link or placeholder that only one side has.
	tokenCost    = 120
	maxTokenCost = 480
	// identicalBonus is taken off for a text that is the same on both sides, such as a code
	// sample or a name: it anchors the texts around it.
	identicalBonus = 150
	// minBand and maxBand bound how far from the diagonal two texts may be in long documents.
	minBand = 200
	maxBand = 500
)

// tokenPattern finds what a translation usually keeps: numbers, links, tags and placeholders.
var tokenPattern = regexp.MustCompile(`https?://[^\s<>")]+|\{[^{}\s]{1,60}\}|</?[A-Za-z][^<>]{0,60}>|\d+`)

// maxTokens is how many tokens of a text are compared.
const maxTokens = 32

type measured struct {
	text   string
	length float64
	// tokens are the numbers that ids gives the text's tokens, sorted.
	tokens []int32
}

func measure(texts []string, ids map[string]int32) []measured {
	out := make([]measured, len(texts))
	for i, value := range texts {
		var tokens []int32
		for _, token := range tokenPattern.FindAllString(value, maxTokens) {
			id, ok := ids[token]
			if !ok {
				id = int32(len(ids)) //nolint:gosec // at most maxTokens for each of MaxDocumentTexts texts
				ids[token] = id
			}
			tokens = append(tokens, id)
		}
		slices.Sort(tokens)
		out[i] = measured{text: value, length: displayLength(value), tokens: tokens}
	}
	return out
}

// displayLength counts characters, and Chinese, Japanese and Korean ones double: they carry more
// text each, so lengths stay comparable with alphabets.
func displayLength(value string) float64 {
	length := 0.0
	for _, r := range value {
		if unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul) {
			length += 2
		} else {
			length++
		}
	}
	return length
}

// alignTexts pairs two lists of texts that are in the same order (Gale and Church's length-based
// alignment), using shared numbers, links and placeholders as well as lengths.
func alignTexts(source, target []string, shapes []shape) []group {
	if len(source) == 0 || len(target) == 0 {
		var groups []group
		for _, value := range source {
			groups = append(groups, group{source: []string{value}, check: true})
		}
		for _, value := range target {
			groups = append(groups, group{target: []string{value}, check: true})
		}
		return groups
	}
	ids := map[string]int32{}
	s, t := measure(source, ids), measure(target, ids)
	ratio := total(t) / total(s)
	n, m := len(s), len(t)
	// Only cells near the diagonal are visited, so two long documents stay affordable.
	band := min(max(minBand, abs(n-m)), maxBand)
	// The windows of two source texts in a row must overlap, also when the target is much longer.
	band = max(band, m/n+2)
	low := func(i int) int { return max(0, i*m/n-band) }
	high := func(i int) int { return min(m, i*m/n+band) }

	costs := make([][]float64, n+1)
	steps := make([][]int8, n+1)
	at := func(i, j int) float64 {
		if i < 0 || j < low(i) || j > high(i) {
			return math.Inf(1)
		}
		return costs[i][j-low(i)]
	}
	for i := 0; i <= n; i++ {
		width := high(i) - low(i) + 1
		costs[i], steps[i] = make([]float64, width), make([]int8, width)
		if i > 2 {
			// No shape reaches back further than two source texts.
			costs[i-3] = nil
		}
		for j := low(i); j <= high(i); j++ {
			if i == 0 && j == 0 {
				continue
			}
			best, step := math.Inf(1), int8(0)
			for index, candidate := range shapes {
				if i < candidate.source || j < candidate.target {
					continue
				}
				cost := at(i-candidate.source, j-candidate.target)
				if math.IsInf(cost, 1) {
					continue
				}
				cost += candidate.cost + matchCost(s[i-candidate.source:i], t[j-candidate.target:j], ratio)
				if cost < best {
					best, step = cost, int8(index)
				}
			}
			costs[i][j-low(i)], steps[i][j-low(i)] = best, step
		}
	}

	var groups []group
	for i, j := n, m; i > 0 || j > 0; {
		chosen := shapes[steps[i][j-low(i)]]
		from, to := i-chosen.source, j-chosen.target
		pair := group{source: source[from:i], target: target[to:j]}
		pair.check = chosen.source != 1 || chosen.target != 1 ||
			source[from] == target[to] || matchCost(s[from:i], t[to:j], ratio) >= doubtfulCost
		groups = append(groups, pair)
		i, j = from, to
	}
	slices.Reverse(groups)
	return groups
}

func total(texts []measured) float64 {
	sum := 0.0
	for _, entry := range texts {
		sum += entry.length
	}
	return max(sum, 1)
}

// matchCost is how unlikely it is that the target texts translate the source texts. ratio is the
// length of the whole translation per character of the source.
func matchCost(source, target []measured, ratio float64) float64 {
	if len(source) == 0 || len(target) == 0 {
		return 0
	}
	if len(source) == 1 && len(target) == 1 && source[0].text == target[0].text {
		return -identicalBonus
	}
	sourceLength, targetLength := 0.0, 0.0
	// Joined on the stack: this runs for millions of candidate pairs.
	var sourceBuffer, targetBuffer [2 * maxTokens]int32
	var sourceTokens, targetTokens []int32
	for _, entry := range source {
		sourceLength += entry.length
		sourceTokens = joinSorted(sourceBuffer[:0], sourceTokens, entry.tokens)
	}
	for _, entry := range target {
		targetLength += entry.length
		targetTokens = joinSorted(targetBuffer[:0], targetTokens, entry.tokens)
	}
	expected := sourceLength * ratio
	mean := (expected + targetLength) / 2
	delta := math.Abs(targetLength-expected) / math.Sqrt(max(mean, 1)*lengthVariance)
	// The chance that a translation is at least this much longer or shorter than expected.
	cost := -100 * math.Log(max(math.Erfc(delta/math.Sqrt2), 1e-12))
	return cost + min(float64(differentTokens(sourceTokens, targetTokens))*tokenCost, maxTokenCost)
}

// joinSorted returns the tokens of both sorted lists, sorted. It uses buffer when both have some.
func joinSorted(buffer, a, b []int32) []int32 {
	if len(a) == 0 {
		return b
	}
	if len(b) == 0 {
		return a
	}
	joined := append(append(buffer, a...), b...)
	slices.Sort(joined)
	return joined
}

// differentTokens counts the tokens that only one of two sorted lists has.
func differentTokens(a, b []int32) int {
	different := 0
	for len(a) > 0 && len(b) > 0 {
		switch {
		case a[0] == b[0]:
			a, b = a[1:], b[1:]
		case a[0] < b[0]:
			a = a[1:]
			different++
		default:
			b = b[1:]
			different++
		}
	}
	return different + len(a) + len(b)
}

func abs(value int) int {
	if value < 0 {
		return -value
	}
	return value
}
