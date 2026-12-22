package translationfileparser

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestParseSubtitleCuesKeepsRepeatedCuesApart(t *testing.T) {
	cues, err := ParseSubtitleCues([]byte("1\n00:00:01,000 --> 00:00:02,500\nNext\n\n2\n00:00:03,000 --> 00:00:04,000\n\n3\n01:00:05,5 --> 01:00:06,000\nNext\n\n4\n00:00:09,000 --> 00:00:08,000\nBackwards\n"), SubtitleSRT)
	require.NoError(t, err)
	// The empty cue has no string, and the backwards one never shows, but keys match the import's.
	require.Equal(t, []SubtitleCue{
		{Key: "srt.0001", Text: "Next", StartMs: 1000, EndMs: 2500},
		{Key: "srt.0002", Text: "Next", StartMs: 3605500, EndMs: 3606000},
	}, cues)
}

func TestParseSubtitleCuesReadsWebVTTSettings(t *testing.T) {
	cues, err := ParseSubtitleCues([]byte("WEBVTT\n\nNOTE hi\n\nintro\n00:01.250 --> 00:02.000 align:start line:0\n<v Ana>Hello\nthere\n"), SubtitleVTT)
	require.NoError(t, err)
	require.Equal(t, []SubtitleCue{{Key: "vtt.0001", Text: "<v Ana>Hello\nthere", StartMs: 1250, EndMs: 2000}}, cues)

	_, err = ParseSubtitleCues([]byte("no header"), SubtitleVTT)
	require.Error(t, err)
}

func TestTimedSubtitleKind(t *testing.T) {
	kind, ok := TimedSubtitleKind("videos/Tour.VTT")
	require.True(t, ok)
	require.Equal(t, SubtitleVTT, kind)
	_, ok = TimedSubtitleKind("videos/tour.sbv")
	require.False(t, ok)
}
