package projectmemory

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDedupeEntriesKeepsOneEntryPerUnit(t *testing.T) {
	entries := dedupeEntries([]Entry{
		{TargetLocale: "fr", SourceText: "Open", TargetText: "Ouvrir", ExternalKey: "k1:fr", SegmentKey: "open"},
		// Same unit (whitespace normalizes away, same key): the later entry wins.
		{TargetLocale: "fr", SourceText: " Open ", TargetText: "Ouvrir le fichier", ExternalKey: "k2:fr", SegmentKey: "open"},
		// Another context is another unit.
		{TargetLocale: "fr", SourceText: "Open", TargetText: "Ouvert", ExternalKey: "k3:fr", SegmentKey: "status"},
		// Empty sides are dropped.
		{TargetLocale: "fr", SourceText: "Close", TargetText: "  ", ExternalKey: "k4:fr"},
		{TargetLocale: "fr", SourceText: "", TargetText: "Vide", ExternalKey: "k5:fr"},
	})
	require.Len(t, entries, 2)
	require.Equal(t, "Ouvrir le fichier", entries[0].TargetText)
	require.Equal(t, "k2:fr", entries[0].ExternalKey)
	require.Equal(t, "Ouvert", entries[1].TargetText)
}

func TestDedupeEntriesGivesAnExternalKeyToOneUnit(t *testing.T) {
	entries := dedupeEntries([]Entry{
		{TargetLocale: "fr", SourceText: "Open", TargetText: "Ouvrir", ExternalKey: "k1:fr"},
		{TargetLocale: "fr", SourceText: "Close", TargetText: "Fermer", ExternalKey: "k1:fr"},
	})
	require.Len(t, entries, 2)
	keys := map[string]string{}
	for _, entry := range entries {
		keys[entry.SourceText] = entry.ExternalKey
	}
	require.Equal(t, map[string]string{"Open": "", "Close": "k1:fr"}, keys)
}

func TestEntryMetadataCarriesContext(t *testing.T) {
	raw, err := Entry{SegmentKey: "open", Context: "button", Metadata: map[string]any{"projectId": "p1", "context": "stale"}}.metadataJSON()
	require.NoError(t, err)
	require.JSONEq(t, `{"projectId":"p1","segmentKey":"open","context":"button"}`, string(raw))
	raw, err = Entry{}.metadataJSON()
	require.NoError(t, err)
	require.JSONEq(t, `{}`, string(raw))
}

func TestNormalizeLocale(t *testing.T) {
	require.Equal(t, "en-US", NormalizeLocale(" en_US "))
}
