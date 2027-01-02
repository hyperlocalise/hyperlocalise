package visualcapture

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestResolveKeyRefs(t *testing.T) {
	enPath, frPath := "locales/en.json", "admin/en.json"
	candidates := map[string][]keyCandidate{
		"home.title": {{id: "k1", sourcePath: &enPath}},
		"save":       {{id: "k2", sourcePath: &frPath}, {id: "k3", sourcePath: &enPath}},
	}
	missingPath := "missing.json"
	resolved, unresolved := resolveKeyRefs([]keyRef{
		{key: "home.title"},
		{key: "save"},
		{key: "save", sourcePath: &enPath},
		{key: "home.title", sourcePath: &missingPath},
		{key: "gone"},
	}, candidates)
	require.Equal(t, []string{"k1", "", "k3", "", ""}, resolved)
	require.Equal(t, []UnresolvedKey{
		{Index: 1, Key: "save", Reason: KeyAmbiguous, SourcePaths: []string{frPath, enPath}},
		{Index: 3, Key: "home.title", SourcePath: &missingPath, Reason: KeyNotFound},
		{Index: 4, Key: "gone", Reason: KeyNotFound},
	}, unresolved)
}

func TestNormalizeRevisionChecksOccurrenceKinds(t *testing.T) {
	sha := strings.Repeat("a", 64)
	base := func(media, contentType string, occurrence Occurrence) RevisionInput {
		return RevisionInput{
			Source: "storybook", SourceInstance: "sb", ScreenID: "button--primary", Locale: "en",
			Viewport:    Viewport{Width: 1280, Height: 720},
			Asset:       Asset{MediaType: media, ContentType: contentType, ContentSHA256: sha, ByteSize: 10},
			Occurrences: []Occurrence{occurrence},
		}
	}
	node := "n1"
	start, end := 0, 500
	duration := 1000
	ok := base("html", "application/zip", Occurrence{Key: "a", NodeID: &node})
	_, err := NormalizeRevision(&ok)
	require.NoError(t, err)
	require.Equal(t, "default", *ok.Variant)

	wrongKind := base("html", "application/zip", Occurrence{Key: "a", StartMs: &start, EndMs: &end})
	_, err = NormalizeRevision(&wrongKind)
	require.Error(t, err)

	video := base("video", "video/mp4", Occurrence{Key: "a", StartMs: &start, EndMs: &end})
	_, err = NormalizeRevision(&video)
	require.Error(t, err, "a video needs a duration")
	video.Asset.DurationMs = &duration
	_, err = NormalizeRevision(&video)
	require.NoError(t, err)

	region := base("image", "image/png", Occurrence{Key: "a", Region: &Region{Left: 90, Top: 0, Width: 20, Height: 10}})
	_, err = NormalizeRevision(&region)
	require.Error(t, err, "a region must fit in the image")

	badType := base("html", "text/html", Occurrence{Key: "a", NodeID: &node})
	_, err = NormalizeRevision(&badType)
	require.Error(t, err)
}
