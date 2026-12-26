package main

import (
	"math"
	"regexp"
	"sort"
	"strings"
	"unicode"
)

const (
	minCandidateRunes      = 2
	shortCandidateRunes    = 4
	shortStringThreshold   = 0.9
	longStringThreshold    = 0.82
	shortStringLengthLimit = 12
	placeholderMinCoverage = 0.5
	placeholderMinLiteral  = 3
	minLineConfidence      = 40
	maxSegmentLines        = 3
	lineGapFactor          = 1.2
	markerPaddingPercent   = 0.5
	minMarkerPercent       = 0.1
	rivalScoreMargin       = 0.05
	// uncertainMatchScore is the lowest fuzzy score worth asking the decider
	// about. Below it a string is never bound.
	uncertainMatchScore = 0.75
	// confidentMatchScore binds without asking, when no rival on the same
	// region is within ambiguityMargin.
	confidentMatchScore = 0.92
	ambiguityMargin     = 0.05
)

var (
	icuPlaceholderPattern    = regexp.MustCompile(`\{[^{}]*\}`)
	printfPlaceholderPattern = regexp.MustCompile(`%(\d+\$)?[-+ 0#]*\d*(\.\d+)?[sdifuxXoeEgGcp@]`)
	htmlTagPattern           = regexp.MustCompile(`<[^<>]+>`)
)

// ocrBox uses Textract's page-relative ratios in [0, 1].
type ocrBox struct {
	Left, Top, Width, Height float64
}

type ocrLine struct {
	Text       string
	Confidence float64
	Box        ocrBox
}

type matchCandidate struct {
	KeyID      string
	SourceText string
}

// markerPercent matches the binding marker contract: percentages of the image.
type markerPercent struct {
	Left, Top, Width, Height float64
}

type stringMatch struct {
	KeyIDs []string
	Marker markerPercent
	Score  float64
}

type candidateGroup struct {
	keyIDs []string
	// source is the first key's source text, shown to the decider.
	source         string
	compact        []rune
	parts          []string
	literalRunes   int
	hasPlaceholder bool
	bigrams        map[uint64]int
}

type ocrSegment struct {
	lines   []int
	compact []rune
	text    string
	box     ocrBox
}

type scoredMatch struct {
	group   int
	segment int
	score   float64
}

// groupMatch is the place in the image where a group's text was found.
type groupMatch struct {
	group int
	score float64
	box   ocrBox
	// rivals are the groups that fit the same text almost as well. An exact match has none.
	rivals []groupRival
}

type groupRival struct {
	group int
	score float64
}

// matchStrings binds candidate source strings to OCR text regions with the
// edit-distance rules alone. Each key is bound at most once and each OCR line
// is claimed by at most one string.
func matchStrings(lines []ocrLine, candidates []matchCandidate) []stringMatch {
	return planMatches(lines, candidates).assignConfident().finish(nil)
}

// planMatches scores every candidate against every OCR region and splits the
// scores into matches to bind directly and regions the scores cannot settle.
func planMatches(lines []ocrLine, candidates []matchCandidate) *matchPlan {
	plan := &matchPlan{groups: groupCandidates(candidates), segments: buildSegments(lines)}
	plan.classify(scoreGroups(plan.groups, plan.segments, func(int) float64 { return uncertainMatchScore }))
	return plan
}

// matchGroups places candidates that are already grouped with the edit-distance
// rules alone, so many images can be matched against the same strings.
func matchGroups(lines []ocrLine, groups []candidateGroup) []groupMatch {
	segments := buildSegments(lines)
	return assignMatches(scoreGroups(groups, segments, fuzzyThreshold), groups, segments)
}

// scoreGroups scores every group against every OCR region. minScore gives the
// lowest fuzzy score to keep for a string of that many runes.
func scoreGroups(groups []candidateGroup, segments []ocrSegment, minScore func(runes int) float64) []scoredMatch {
	if len(groups) == 0 || len(segments) == 0 {
		return nil
	}
	exact := make(map[string][]int, len(segments))
	index := make(map[uint64][]bigramPosting)
	segmentBigrams := make([]map[uint64]int, len(segments))
	for i, segment := range segments {
		exact[segment.text] = append(exact[segment.text], i)
		segmentBigrams[i] = runeBigrams(segment.compact)
		for bigram, count := range segmentBigrams[i] {
			index[bigram] = append(index[bigram], bigramPosting{segment: i, count: count})
		}
	}
	scored := make([]scoredMatch, 0)
	shared := make(map[int]int)
	for g := range groups {
		group := &groups[g]
		if group.hasPlaceholder {
			scored = append(scored, matchPlaceholderGroup(g, group, segments)...)
			continue
		}
		if hits, ok := exact[string(group.compact)]; ok {
			for _, s := range hits {
				scored = append(scored, scoredMatch{group: g, segment: s, score: 1})
			}
			continue
		}
		if len(group.compact) <= shortCandidateRunes {
			continue
		}
		clear(shared)
		for bigram, count := range group.bigrams {
			for _, posting := range index[bigram] {
				shared[posting.segment] += min(count, posting.count)
			}
		}
		threshold := minScore(len(group.compact))
		for s, common := range shared {
			segment := segments[s]
			longest := max(len(group.compact), len(segment.compact))
			maxDistance := int(math.Floor((1 - threshold) * float64(longest)))
			if abs(len(group.compact)-len(segment.compact)) > maxDistance {
				continue
			}
			// q-gram lemma: strings within edit distance d share at least
			// longest-1-2d bigrams, so cheaper pairs are skipped before Levenshtein.
			if common < longest-1-2*maxDistance {
				continue
			}
			distance := boundedLevenshtein(group.compact, segment.compact, maxDistance)
			if distance > maxDistance {
				continue
			}
			score := 1 - float64(distance)/float64(longest)
			if score >= threshold {
				scored = append(scored, scoredMatch{group: g, segment: s, score: score})
			}
		}
	}
	return scored
}

type bigramPosting struct {
	segment int
	count   int
}

func matchPlaceholderGroup(g int, group *candidateGroup, segments []ocrSegment) []scoredMatch {
	if group.literalRunes < placeholderMinLiteral {
		return nil
	}
	matches := make([]scoredMatch, 0)
	for s, segment := range segments {
		if !containsPartsInOrder(segment.text, group.parts) {
			continue
		}
		coverage := float64(group.literalRunes) / float64(len(segment.compact))
		if coverage < placeholderMinCoverage {
			continue
		}
		matches = append(matches, scoredMatch{group: g, segment: s, score: 0.8 + 0.2*min(coverage, 1)})
	}
	return matches
}

// matchPlan holds one screenshot's scored matches. confident matches bind
// without a decision; each region lists the keys that may be shown in one OCR
// region whose scores are too low or too close to call; fallback matches are
// the other keys that clear the edit-distance threshold on a confident region.
type matchPlan struct {
	groups    []candidateGroup
	segments  []ocrSegment
	confident []scoredMatch
	fallback  []scoredMatch
	regions   []ambiguousRegion
}

// ambiguousRegion is one OCR region with its candidate keys, best first, one
// match per key.
type ambiguousRegion struct {
	segment    int
	candidates []scoredMatch
}

// regionDecision settles one ambiguous region. group is an index into
// matchPlan.groups, or -1 when the region shows none of the candidates.
type regionDecision struct {
	group       int
	probability float64
}

func (p *matchPlan) classify(scored []scoredMatch) {
	bySegment := make(map[int][]scoredMatch)
	for _, match := range scored {
		bySegment[match.segment] = append(bySegment[match.segment], match)
	}
	for segment := range p.segments {
		matches := bySegment[segment]
		if len(matches) == 0 {
			continue
		}
		p.sortMatches(matches)
		top := matches[0]
		if top.score >= confidentMatchScore && (len(matches) == 1 || top.score-matches[1].score >= ambiguityMargin) {
			p.confident = append(p.confident, top)
			for _, match := range matches[1:] {
				if p.clearsThreshold(match) {
					p.fallback = append(p.fallback, match)
				}
			}
			continue
		}
		if len(matches) > maxDecisionCandidates {
			matches = matches[:maxDecisionCandidates]
		}
		p.regions = append(p.regions, ambiguousRegion{segment: segment, candidates: matches})
	}
}

// clearsThreshold reports whether a match binds under the edit-distance rules
// alone: exact and placeholder matches always do, fuzzy ones by length.
func (p *matchPlan) clearsThreshold(match scoredMatch) bool {
	group := p.groups[match.group]
	return group.hasPlaceholder || match.score >= fuzzyThreshold(len(group.compact))
}

// sortMatches orders by score, then longer literal text, then fewer lines.
func (p *matchPlan) sortMatches(matches []scoredMatch) {
	sort.SliceStable(matches, func(i, j int) bool {
		if matches[i].score != matches[j].score {
			return matches[i].score > matches[j].score
		}
		li, lj := p.groups[matches[i].group].literalRunes, p.groups[matches[j].group].literalRunes
		if li != lj {
			return li > lj
		}
		return len(p.segments[matches[i].segment].lines) < len(p.segments[matches[j].segment].lines)
	})
}

// matchAssigner binds greedily: each key once, each OCR line once.
type matchAssigner struct {
	plan       *matchPlan
	usedGroups map[int]bool
	usedLines  map[int]bool
	out        []stringMatch
}

// assignConfident binds the confident matches and returns the assigner for
// the remaining regions.
func (p *matchPlan) assignConfident() *matchAssigner {
	a := &matchAssigner{plan: p, usedGroups: make(map[int]bool), usedLines: make(map[int]bool)}
	a.assign(append([]scoredMatch(nil), p.confident...))
	return a
}

// openRegion is an ambiguous region still free after the confident pass.
// index points into matchPlan.regions.
type openRegion struct {
	index      int
	segment    int
	candidates []scoredMatch
}

// openRegions lists the ambiguous regions whose lines are unclaimed, with
// candidates whose keys are still unbound, best first.
func (a *matchAssigner) openRegions() []openRegion {
	out := make([]openRegion, 0, len(a.plan.regions))
	for i, region := range a.plan.regions {
		if a.linesClaimed(region.segment) {
			continue
		}
		candidates := make([]scoredMatch, 0, len(region.candidates))
		for _, candidate := range region.candidates {
			if !a.usedGroups[candidate.group] {
				candidates = append(candidates, candidate)
			}
		}
		if len(candidates) == 0 {
			continue
		}
		out = append(out, openRegion{index: i, segment: region.segment, candidates: candidates})
	}
	sort.SliceStable(out, func(i, j int) bool {
		return out[i].candidates[0].score > out[j].candidates[0].score
	})
	return out
}

// finish binds decided regions by probability, then falls back to the
// edit-distance rules for regions without a decision.
func (a *matchAssigner) finish(decisions map[int]regionDecision) []stringMatch {
	decided := make([]scoredMatch, 0, len(decisions))
	fallback := append([]scoredMatch(nil), a.plan.fallback...)
	for i, region := range a.plan.regions {
		decision, ok := decisions[i]
		if !ok {
			for _, candidate := range region.candidates {
				if a.plan.clearsThreshold(candidate) {
					fallback = append(fallback, candidate)
				}
			}
			continue
		}
		if decision.group < 0 || decision.probability < decisionMinProbability {
			continue
		}
		decided = append(decided, scoredMatch{group: decision.group, segment: region.segment, score: decision.probability})
	}
	a.assign(decided)
	a.assign(fallback)
	return a.out
}

func (a *matchAssigner) linesClaimed(segment int) bool {
	for _, line := range a.plan.segments[segment].lines {
		if a.usedLines[line] {
			return true
		}
	}
	return false
}

func (a *matchAssigner) assign(matches []scoredMatch) {
	a.plan.sortMatches(matches)
	for _, match := range matches {
		if a.usedGroups[match.group] || a.linesClaimed(match.segment) {
			continue
		}
		a.usedGroups[match.group] = true
		segment := a.plan.segments[match.segment]
		for _, line := range segment.lines {
			a.usedLines[line] = true
		}
		a.out = append(a.out, stringMatch{
			KeyIDs: a.plan.groups[match.group].keyIDs,
			Marker: markerFromBox(segment.box),
			Score:  match.score,
		})
	}
}

func assignMatches(scored []scoredMatch, groups []candidateGroup, segments []ocrSegment) []groupMatch {
	sort.SliceStable(scored, func(i, j int) bool {
		if scored[i].score != scored[j].score {
			return scored[i].score > scored[j].score
		}
		li, lj := groups[scored[i].group].literalRunes, groups[scored[j].group].literalRunes
		if li != lj {
			return li > lj
		}
		return len(segments[scored[i].segment].lines) < len(segments[scored[j].segment].lines)
	})
	usedGroups := make(map[int]bool)
	usedLines := make(map[int]bool)
	out := make([]groupMatch, 0)
	for _, match := range scored {
		if usedGroups[match.group] {
			continue
		}
		segment := segments[match.segment]
		claimed := false
		for _, line := range segment.lines {
			if usedLines[line] {
				claimed = true
				break
			}
		}
		if claimed {
			continue
		}
		usedGroups[match.group] = true
		for _, line := range segment.lines {
			usedLines[line] = true
		}
		out = append(out, groupMatch{
			group:  match.group,
			score:  match.score,
			box:    segment.box,
			rivals: rivalsOf(match, scored, usedGroups),
		})
	}
	return out
}

// rivalsOf lists the other groups that match the same segment nearly as well, best first.
// Groups already placed on other text are not rivals.
func rivalsOf(winner scoredMatch, scored []scoredMatch, placed map[int]bool) []groupRival {
	if winner.score >= 1 {
		return nil
	}
	var rivals []groupRival
	for _, match := range scored {
		if match.segment == winner.segment && !placed[match.group] && match.score >= winner.score-rivalScoreMargin {
			rivals = append(rivals, groupRival{group: match.group, score: match.score})
		}
	}
	return rivals
}

func groupCandidates(candidates []matchCandidate) []candidateGroup {
	byKey := make(map[string]int)
	groups := make([]candidateGroup, 0)
	for _, candidate := range candidates {
		parts, hasPlaceholder := literalParts(candidate.SourceText)
		compact := strings.Join(parts, "")
		literalRunes := len([]rune(compact))
		if literalRunes < minCandidateRunes {
			continue
		}
		groupKey := compact
		if hasPlaceholder {
			groupKey = "\x00" + strings.Join(parts, "\x00")
		}
		if existing, ok := byKey[groupKey]; ok {
			groups[existing].keyIDs = append(groups[existing].keyIDs, candidate.KeyID)
			continue
		}
		runes := []rune(compact)
		byKey[groupKey] = len(groups)
		groups = append(groups, candidateGroup{
			keyIDs:         []string{candidate.KeyID},
			source:         candidate.SourceText,
			compact:        runes,
			parts:          parts,
			literalRunes:   literalRunes,
			hasPlaceholder: hasPlaceholder,
			bigrams:        runeBigrams(runes),
		})
	}
	return groups
}

// literalParts strips placeholders and markup, returning compact literal runs.
func literalParts(source string) ([]string, bool) {
	text := htmlTagPattern.ReplaceAllString(source, " ")
	const sentinel = "\x00"
	hasPlaceholder := false
	for {
		next := icuPlaceholderPattern.ReplaceAllString(text, sentinel)
		if next == text {
			break
		}
		hasPlaceholder = true
		text = next
	}
	if printfPlaceholderPattern.MatchString(text) {
		hasPlaceholder = true
		text = printfPlaceholderPattern.ReplaceAllString(text, sentinel)
	}
	raw := strings.Split(text, sentinel)
	parts := make([]string, 0, len(raw))
	for _, part := range raw {
		if compact := compactText(part); compact != "" {
			parts = append(parts, compact)
		}
	}
	return parts, hasPlaceholder
}

// compactText lowercases and keeps only letters, digits, and combining marks so
// OCR spacing and punctuation differences do not affect comparison.
func compactText(value string) string {
	var builder strings.Builder
	for _, r := range strings.ToLower(value) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsMark(r) {
			builder.WriteRune(r)
		}
	}
	return builder.String()
}

func buildSegments(lines []ocrLine) []ocrSegment {
	kept := make([]ocrLine, 0, len(lines))
	for _, line := range lines {
		if line.Confidence >= minLineConfidence && compactText(line.Text) != "" && line.Box.Width > 0 && line.Box.Height > 0 {
			kept = append(kept, line)
		}
	}
	segments := make([]ocrSegment, 0, len(kept)*maxSegmentLines)
	for start := range kept {
		box := kept[start].Box
		text := compactText(kept[start].Text)
		indices := []int{start}
		segments = append(segments, ocrSegment{lines: append([]int(nil), indices...), compact: []rune(text), text: text, box: box})
		for next := start + 1; next < len(kept) && len(indices) < maxSegmentLines; next++ {
			if !linesContinue(kept[next-1].Box, kept[next].Box) {
				break
			}
			indices = append(indices, next)
			text += compactText(kept[next].Text)
			box = unionBox(box, kept[next].Box)
			segments = append(segments, ocrSegment{lines: append([]int(nil), indices...), compact: []rune(text), text: text, box: box})
		}
	}
	return segments
}

// linesContinue treats the next line as part of the same wrapped string when it
// sits just below and overlaps horizontally.
func linesContinue(prev, next ocrBox) bool {
	gap := next.Top - (prev.Top + prev.Height)
	if next.Top < prev.Top || gap > prev.Height*lineGapFactor {
		return false
	}
	return math.Max(prev.Left, next.Left) < math.Min(prev.Left+prev.Width, next.Left+next.Width)
}

func unionBox(a, b ocrBox) ocrBox {
	left := math.Min(a.Left, b.Left)
	top := math.Min(a.Top, b.Top)
	right := math.Max(a.Left+a.Width, b.Left+b.Width)
	bottom := math.Max(a.Top+a.Height, b.Top+b.Height)
	return ocrBox{Left: left, Top: top, Width: right - left, Height: bottom - top}
}

func markerFromBox(box ocrBox) markerPercent {
	left := clampPercent(box.Left*100 - markerPaddingPercent)
	top := clampPercent(box.Top*100 - markerPaddingPercent)
	right := clampPercent((box.Left+box.Width)*100 + markerPaddingPercent)
	bottom := clampPercent((box.Top+box.Height)*100 + markerPaddingPercent)
	left = math.Min(left, 100-minMarkerPercent)
	top = math.Min(top, 100-minMarkerPercent)
	return markerPercent{
		Left:   roundPercent(left),
		Top:    roundPercent(top),
		Width:  roundPercent(math.Max(right-left, minMarkerPercent)),
		Height: roundPercent(math.Max(bottom-top, minMarkerPercent)),
	}
}

func clampPercent(value float64) float64 {
	return math.Max(0, math.Min(100, value))
}

// roundPercent rounds down so left+width never exceeds the DB's 100% bound.
func roundPercent(value float64) float64 {
	return math.Floor(value*10000) / 10000
}

func fuzzyThreshold(length int) float64 {
	if length < shortStringLengthLimit {
		return shortStringThreshold
	}
	return longStringThreshold
}

func containsPartsInOrder(text string, parts []string) bool {
	offset := 0
	for _, part := range parts {
		index := strings.Index(text[offset:], part)
		if index < 0 {
			return false
		}
		offset += index + len(part)
	}
	return true
}

func runeBigrams(runes []rune) map[uint64]int {
	bigrams := make(map[uint64]int, len(runes))
	for i := 0; i+1 < len(runes); i++ {
		bigrams[uint64(runes[i])<<32|uint64(runes[i+1])]++
	}
	return bigrams
}

// boundedLevenshtein returns maxDistance+1 once the distance must exceed it.
func boundedLevenshtein(a, b []rune, maxDistance int) int {
	if len(a) < len(b) {
		a, b = b, a
	}
	previous := make([]int, len(b)+1)
	current := make([]int, len(b)+1)
	for j := range previous {
		previous[j] = j
	}
	for i := 1; i <= len(a); i++ {
		current[0] = i
		rowMin := current[0]
		for j := 1; j <= len(b); j++ {
			cost := 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			current[j] = min(previous[j]+1, current[j-1]+1, previous[j-1]+cost)
			rowMin = min(rowMin, current[j])
		}
		if rowMin > maxDistance {
			return maxDistance + 1
		}
		previous, current = current, previous
	}
	return previous[len(b)]
}

func abs(value int) int {
	if value < 0 {
		return -value
	}
	return value
}
