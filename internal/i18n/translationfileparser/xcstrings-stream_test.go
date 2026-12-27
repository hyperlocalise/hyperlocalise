package translationfileparser

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"runtime"
	"runtime/debug"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// requireXCStringsStreamMatches checks that reading and writing a catalog one string at a time
// gives what decoding it whole gives.
func requireXCStringsStreamMatches(t *testing.T, catalog []byte, values map[string]string, sourceLocale, targetLocale string) {
	t.Helper()
	want, wantErr := marshalXCStrings(catalog, catalog, values, sourceLocale, targetLocale)
	got, gotErr := marshalXCStringsStream(catalog, values, sourceLocale, targetLocale)
	require.NotErrorIs(t, gotErr, errXCStringsNotStreamable, "%s", catalog)
	if wantErr != nil {
		require.Error(t, gotErr, "%s", catalog)
	} else {
		require.NoError(t, gotErr, "%s", catalog)
		require.Equal(t, string(want), string(got))
	}

	read := func(each func([]byte, func(string, string, any) error) error) map[string]string {
		entries := map[string]string{}
		require.NoError(t, each(catalog, func(sourceLanguage, key string, entry any) error {
			encoded, err := json.Marshal(entry)
			entries[key] = sourceLanguage + string(encoded)
			return err
		}))
		return entries
	}
	require.Equal(t, read(eachXCStringsEntryOfWhole), read(eachXCStringsEntry))
}

func TestXCStringsStreamMatchesWholeCatalog(t *testing.T) {
	for name, catalog := range map[string]string{
		"no strings":                 `{"sourceLanguage":"en","strings":{},"version":"1.0"}`,
		"source language at the end": `{"version":"1.0","strings":{"b":{},"a":{"comment":"x"}},"sourceLanguage":" en "}`,
		"no source language":         `{"strings":{"a":{"localizations":{"en":{"stringUnit":{"state":"new","value":"A"}}}}}}`,
		"unknown fields and numbers": `{"sourceLanguage":"en","extra":{"z":[1,{"b":2,"a":[]}],"y":1.50,"big":12345678901234567890},"strings":{"a":{"future":{"q":1.0,"b":null},"shouldTranslate":false}},"version":"1.1"}`,
		"escaped text":               `{"sourceLanguage":"en","strings":{"caf\u00e9 <b>&\"\\\n\ud83d\ude00\u2028":{},"":{},"%xcs:a":{}}}`,
		"bad entry":                  `{"sourceLanguage":"en","strings":{"a":{"localizations":[]}}}`,
		"target is there":            `{"sourceLanguage":"en","strings":{"a":{"localizations":{"fr":{"stringUnit":{"value":"vieux","state":"needs_review"}},"en":{"stringUnit":{"state":"translated","value":"A"}}}}}}`,
		"byte order mark":            "\ufeff" + `{"sourceLanguage" : "en","strings" : {"a" : {}}}`,
	} {
		t.Run(name, func(t *testing.T) {
			for _, target := range []string{"fr", "en"} {
				for _, source := range []string{"", "en"} {
					requireXCStringsStreamMatches(t, []byte(catalog), map[string]string{"a": "Traduit <&>\n", "": "vide"}, source, target)
				}
			}
		})
	}
}

func TestXCStringsStreamMatchesWholeRandomCatalogs(t *testing.T) {
	for seed := range uint64(400) {
		random := rand.New(rand.NewPCG(seed, 1))
		catalog := randomXCStringsCatalog(random)
		entries, _, _, err := parseXCStringsCatalog(catalog, "")
		require.NoError(t, err, "%s", catalog)
		values := map[string]string{}
		for key, value := range entries {
			if random.IntN(4) > 0 {
				values[key] = "Traduit \"" + value + "\" <&> 😀"
			}
		}
		for _, target := range []string{"fr", "en", "pt-BR"} {
			requireXCStringsStreamMatches(t, catalog, values, "", target)
		}
	}
}

// randomXCStringsCatalog writes a catalog with its keys in random order, by hand: a Go map would
// sort them.
func randomXCStringsCatalog(random *rand.Rand) []byte {
	object := func(members ...string) string {
		random.Shuffle(len(members), func(i, j int) { members[i], members[j] = members[j], members[i] })
		return "{" + strings.Join(members, ", ") + "}"
	}
	member := func(key, value string) string { return fmt.Sprintf("%q : %s", key, value) }
	unit := func() string {
		states := []string{"new", "translated", "needs_review"}
		return member("stringUnit", object(member("state", fmt.Sprintf("%q", states[random.IntN(3)])), member("value", fmt.Sprintf("%q", fmt.Sprintf("Text %d", random.IntN(1000))))))
	}
	localization := func(shape int) string {
		switch shape {
		case 0:
			return object(member("variations", object(member("plural", object(member("one", object(unit())), member("other", object(unit())))))))
		case 1:
			return object(member("variations", object(member("device", object(member("iphone", object(unit())), member("other", object(unit())))))))
		case 2:
			return object(unit(), member("substitutions", object(member("count", object(
				member("argNum", "1"), member("formatSpecifier", `"lld"`),
				member("variations", object(member("plural", object(member("one", object(unit())), member("other", object(unit())))))))))))
		default:
			return object(unit())
		}
	}
	var entries []string
	for i := range random.IntN(12) {
		var fields []string
		if random.IntN(3) == 0 {
			fields = append(fields, member("comment", `"Shown to people"`))
		}
		if random.IntN(3) == 0 {
			fields = append(fields, member("extractionState", `"manual"`))
		}
		if random.IntN(4) > 0 {
			shape := random.IntN(5)
			locales := []string{member("en", localization(shape))}
			for _, locale := range []string{"fr", "de", "ja"} {
				if random.IntN(2) == 0 {
					locales = append(locales, member(locale, localization(shape)))
				}
			}
			fields = append(fields, member("localizations", object(locales...)))
		}
		entries = append(entries, member(fmt.Sprintf("key.%d", i), object(fields...)))
	}
	return []byte(object(member("sourceLanguage", `"en"`), member("version", `"1.0"`), member("strings", object(entries...))))
}

// A repeated key keeps the result it has when the catalog is decoded whole.
func TestXCStringsRepeatedKeysAreDecodedWhole(t *testing.T) {
	for _, catalog := range []string{
		`{"sourceLanguage":"en","strings":{"a":{"comment":"1"},"b":{},"a":{"extractionState":"manual"}}}`,
		`{"sourceLanguage":"de","strings":{"a":{}},"sourceLanguage":"en"}`,
		`{"sourceLanguage":"en","strings":{"a":{}},"strings":{"b":{}}}`,
	} {
		values := map[string]string{"a": "A", "b": "B"}
		_, err := marshalXCStringsStream([]byte(catalog), values, "", "fr")
		require.ErrorIs(t, err, errXCStringsNotStreamable)
		want, err := marshalXCStrings([]byte(catalog), []byte(catalog), values, "", "fr")
		require.NoError(t, err)
		got, err := MarshalXCStrings([]byte(catalog), []byte(catalog), values, "", "fr")
		require.NoError(t, err)
		require.Equal(t, string(want), string(got))
	}
}

func TestXCStringsInvalidCatalogsKeepTheirErrors(t *testing.T) {
	for _, catalog := range []string{
		``, `null`, `[]`, `{`, `{"strings":[]}`, `{"sourceLanguage":"en"}`, `{"strings":{"a":{}}`,
		`{"strings":{}} {}`, `{"strings":{"a":{}},}`, `{"strings":{"a" {}}}`,
	} {
		_, want := marshalXCStrings([]byte(catalog), []byte(catalog), nil, "en", "fr")
		require.Error(t, want, catalog)
		_, got := MarshalXCStrings([]byte(catalog), []byte(catalog), nil, "en", "fr")
		require.EqualError(t, got, want.Error(), catalog)
		_, err := XCStringsParser{}.Parse([]byte(catalog))
		require.Error(t, err, catalog)
	}
}

// Decoding a whole catalog takes over 1 KB for each string, however short it is. This fails when
// reading or writing one keeps the decoded strings again.
func TestXCStringsMemoryDoesNotGrowWithDecodedStrings(t *testing.T) {
	const count = 30_000
	var catalog bytes.Buffer
	values := make(map[string]string, count)
	catalog.WriteString(`{"sourceLanguage" : "en", "strings" : {`)
	for i := range count {
		if i > 0 {
			catalog.WriteString(",\n")
		}
		key := fmt.Sprintf("Save item %d", i)
		fmt.Fprintf(&catalog, "%q : {}", key)
		values[key] = key
	}
	catalog.WriteString(`}, "version" : "1.0"}`)

	defer debug.SetGCPercent(debug.SetGCPercent(5))
	var written []byte
	whole := peakHeapBytes(func() {
		written, _ = marshalXCStrings(catalog.Bytes(), catalog.Bytes(), values, "en", "fr")
	})
	require.NotEmpty(t, written)
	streamed := peakHeapBytes(func() {
		written, _ = MarshalXCStrings(catalog.Bytes(), catalog.Bytes(), values, "en", "fr")
	})
	require.NotEmpty(t, written)
	require.Less(t, streamed, whole/2, "writing: streamed %d bytes, whole %d bytes", streamed, whole)
}

// peakHeapBytes returns how much more heap was in use at the worst moment of run than before it.
func peakHeapBytes(run func()) uint64 {
	runtime.GC()
	var stats runtime.MemStats
	runtime.ReadMemStats(&stats)
	before, peak := stats.HeapAlloc, stats.HeapAlloc
	done := make(chan struct{})
	go func() {
		defer close(done)
		run()
	}()
	ticker := time.NewTicker(time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-done:
			return peak - before
		case <-ticker.C:
			runtime.ReadMemStats(&stats)
			peak = max(peak, stats.HeapAlloc)
		}
	}
}
