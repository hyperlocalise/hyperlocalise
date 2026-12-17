package segmentvalidate

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
)

func TestValidateSegmentChecksJoinPoints(t *testing.T) {
	marker := segmentedit.JoinMarker(1)
	for _, path := range []string{"brochure.docx", "deck.pptx", "page.html", "guide.md"} {
		source := "The quick brown fox" + marker + "jumps over the lazy dog."
		byID := func(target string) map[string]Check {
			out := map[string]Check{}
			for _, check := range ValidateSegment(Request{SourceText: source, TargetText: target, SourcePath: path}) {
				out[check.ID] = check
			}
			return out
		}

		kept := byID("Le renard brun " + marker + " saute par-dessus le chien.")
		if kept["join-markers"].Status != StatusPass {
			t.Errorf("%s: a translation keeping the join point: %+v", path, kept)
		}
		for id, check := range kept {
			if check.Status == StatusFail {
				t.Errorf("%s: check %s fails a translation keeping the join point: %+v", path, id, check)
			}
		}

		lost := byID("Le renard brun saute par-dessus le chien.")
		if lost["join-markers"].Status != StatusFail {
			t.Errorf("%s: a translation without the join point: %+v", path, lost)
		}

		if _, ok := byID("")["join-markers"]; ok {
			t.Errorf("%s: an empty translation is not checked", path)
		}
	}

	for _, check := range ValidateSegment(Request{SourceText: "Hello", TargetText: "Bonjour", SourcePath: "a.docx"}) {
		if check.ID == "join-markers" {
			t.Fatalf("a segment without join points is not checked: %+v", check)
		}
	}
}
