package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/stretchr/testify/require"
)

// A memory text that is not a translation is not reused. The project's own translations are its
// users' to change: a job keeps them as they are.
func TestBuildLocaleSegmentsChecksOnlyMemoryTexts(t *testing.T) {
	const stray = "Enregistrer 保存"
	entries := []projecttm.SourceEntry{
		{Key: "memory", SourceText: "Save"},
		{Key: "project", SourceText: "Save"},
		{Key: "approved", SourceText: "Save"},
		{Key: "good", SourceText: "Save"},
	}
	approved := stray
	prepared := projecttm.LocaleResult{Strings: []projecttm.Prefill{
		{Key: "memory", Text: stray, Origin: projecttm.OriginMemory},
		{Key: "project", Text: stray, Origin: projecttm.OriginProject, InProject: true},
		{Key: "approved", Text: stray, Origin: projecttm.OriginMemory, ProjectApproved: true, ApprovedText: &approved},
		{Key: "good", Text: "Enregistrer", Origin: projecttm.OriginMemory},
	}}
	for aiFill, status := range map[bool]string{true: segmentPending, false: segmentHeld} {
		segments := buildLocaleSegments(entries, prepared, "fr-FR", nil, nil, false, aiFill)
		require.Equal(t, []rejectedText{{Key: "memory", Reason: answercheck.ReasonWrongScript}}, segments.NotReused)
		require.Equal(t, status, segments.Rows[0].Status)
		for i, want := range []string{stray, stray, "Enregistrer"} {
			require.Equal(t, segmentPrefilled, segments.Rows[i+1].Status)
			require.Equal(t, want, *segments.Rows[i+1].Text)
		}
	}
}
