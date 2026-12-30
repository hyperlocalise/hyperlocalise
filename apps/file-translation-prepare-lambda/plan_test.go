package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/stretchr/testify/require"
)

// A memory text that is not a translation is not reused.
func TestBuildLocaleSegmentsChecksMemoryTexts(t *testing.T) {
	prepared := projecttm.LocaleResult{Strings: []projecttm.Prefill{
		{Key: "stray", SourceText: "Save", Text: "Enregistrer 保存", Origin: projecttm.OriginMemory},
		{Key: "good", SourceText: "Save", Text: "Enregistrer", Origin: projecttm.OriginMemory},
	}}
	for aiFill, status := range map[bool]string{true: segmentPending, false: segmentHeld} {
		segments := buildLocaleSegments(prepared, "fr-FR", nil, nil, false, aiFill)
		require.Equal(t, []rejectedText{{Key: "stray", Reason: answercheck.ReasonWrongScript}}, segments.NotReused)
		require.Equal(t, status, segments.Rows[0].Status)
		require.Equal(t, segmentPrefilled, segments.Rows[1].Status)
		require.Equal(t, "Enregistrer", *segments.Rows[1].Text)
	}
}
