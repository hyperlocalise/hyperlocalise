package segmentvalidate

import (
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
)

// joinMarkerCheck fails a translation of a joined segment that does not keep each join
// marker once, in order: export cuts the translation at them back into the paragraphs the
// segment joins, and drops a translation it cannot cut. Nil for a segment that joins nothing
// or a translation not yet written.
func joinMarkerCheck(source, target string) *Check {
	markers := len(segmentedit.JoinMarkerSpans(source))
	if markers == 0 || strings.TrimSpace(target) == "" {
		return nil
	}
	if _, ok := segmentedit.SplitJoinedSource(target, markers+1); ok {
		return &Check{
			ID:       "join-markers",
			Label:    "Join points",
			Status:   StatusPass,
			Message:  "Target keeps every join point in order.",
			Category: "placeholder",
		}
	}
	return &Check{
		ID:     "join-markers",
		Label:  "Join points",
		Status: StatusFail,
		Message: "Keep each of the " + strconv.Itoa(markers) + " join point(s) (¶) once, in order: " +
			"the text before a join point goes to one paragraph and the text after it to the next.",
		Category:      "placeholder",
		RelatedTokens: joinMarkerTokens(markers),
	}
}

// joinedParts pairs each paragraph of a joined segment's source with its part of the target,
// as export cuts them. A segment that joins nothing, or a target that lost its join points
// (which joinMarkerCheck fails), is one pair with the join points taken out of both.
func joinedParts(source, target string) [][2]string {
	markers := len(segmentedit.JoinMarkerSpans(source))
	if markers == 0 {
		return [][2]string{{source, target}}
	}
	sourceParts, sourceOK := segmentedit.SplitJoinedSource(source, markers+1)
	targetParts, targetOK := segmentedit.SplitJoinedText(target, markers+1)
	if !sourceOK || !targetOK {
		return [][2]string{{segmentedit.StripJoinMarkers(source), segmentedit.StripJoinMarkers(target)}}
	}
	pairs := make([][2]string, len(sourceParts))
	for index := range sourceParts {
		pairs[index] = [2]string{sourceParts[index], targetParts[index]}
	}
	return pairs
}

func joinMarkerTokens(count int) []string {
	tokens := make([]string, count)
	for index := range tokens {
		tokens[index] = segmentedit.JoinMarker(index + 1)
	}
	return tokens
}
