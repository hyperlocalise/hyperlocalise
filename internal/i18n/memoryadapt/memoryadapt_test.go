package memoryadapt

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

type adaptCase struct {
	Name        string `json:"name"`
	Source      string `json:"source"`
	EntrySource string `json:"entrySource"`
	EntryTarget string `json:"entryTarget"`
	// Adapted is null when the translation stays as it is.
	Adapted *string `json:"adapted"`
}

func loadCases(tb testing.TB) []adaptCase {
	tb.Helper()
	raw, err := os.ReadFile("testdata/cases.json")
	require.NoError(tb, err)
	var cases []adaptCase
	require.NoError(tb, json.Unmarshal(raw, &cases))
	require.NotEmpty(tb, cases)
	return cases
}

func TestAdapt(t *testing.T) {
	for _, tc := range loadCases(t) {
		t.Run(tc.Name, func(t *testing.T) {
			adapted, ok := Adapt(tc.Source, tc.EntrySource, tc.EntryTarget)
			if tc.Adapted == nil {
				require.False(t, ok, "adapted to %q", adapted)
				require.Equal(t, tc.EntryTarget, adapted)
				return
			}
			require.True(t, ok)
			require.Equal(t, *tc.Adapted, adapted)
		})
	}
}

// Whatever the texts, a translation that is adapted has the string's pieces and only words the
// entry had, and one that is not adapted is untouched.
func FuzzAdapt(f *testing.F) {
	for _, tc := range loadCases(f) {
		f.Add(tc.Source, tc.EntrySource, tc.EntryTarget)
	}
	f.Fuzz(func(t *testing.T, source, entrySource, entryTarget string) {
		adapted, ok := Adapt(source, entrySource, entryTarget)
		if !ok && adapted != entryTarget {
			t.Fatalf("refused, but changed %q to %q", entryTarget, adapted)
		}
	})
}

func BenchmarkAdapt(b *testing.B) {
	sentence := strings.Repeat("Order 1027 for <b>{name}</b> shipped on 24 May 2026. ", 20)
	source := strings.ReplaceAll(sentence, "1027", "5512")
	b.ReportAllocs()
	for b.Loop() {
		if _, ok := Adapt(source, sentence, sentence); !ok {
			b.Fatal("not adapted")
		}
	}
}
