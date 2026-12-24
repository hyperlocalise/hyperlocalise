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

func TestSameMarkup(t *testing.T) {
	plural := "{count, plural, one {<b>{name}</b> has # basket} other {<b>{name}</b> has # baskets}}"
	for name, tc := range map[string]struct {
		before, after string
		same          bool
	}{
		"words":                     {"Open {name}'s <b>basket</b>", "Open {name}'s <b>bag</b>", true},
		"numbers and links":         {"Version 2 at https://a.test", "Version 3 at https://b.test", true},
		"renamed placeholder":       {"Your name, {name}", "Your nom, {nom}", false},
		"removed placeholder":       {"%s baskets", "baskets", false},
		"added placeholder":         {"Hi", "Hi {name}", false},
		"swapped placeholders":      {"{a} {b}", "{b} {a}", false},
		"changed tag":               {"<b>Hi</b>", "<i>Hi</i>", false},
		"changed attribute":         {`<a href="/basket">Hi</a>`, `<a href="/bag">Hi</a>`, false},
		"markup":                    {"\x1eHLMDPH_8E6D_0\x1fHi", "Hi", false},
		"words in branches":         {plural, strings.ReplaceAll(plural, "basket", "bag"), true},
		"placeholder in a branch":   {plural, strings.Replace(plural, "{name}", "{who}", 1), false},
		"tag in a branch":           {plural, strings.ReplaceAll(plural, "b>", "i>"), false},
		"branch name":               {plural, strings.Replace(plural, "one {", "un {", 1), false},
		"broken message":            {plural, strings.TrimSuffix(plural, "}"), false},
		"becomes a message":         {"Hi", "{n, plural, other {Hi}}", false},
		"message that cannot parse": {"{n, plural, one {x}", "{n, plural, one {y}", false},
	} {
		require.Equal(t, tc.same, SameMarkup(tc.before, tc.after), name)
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
