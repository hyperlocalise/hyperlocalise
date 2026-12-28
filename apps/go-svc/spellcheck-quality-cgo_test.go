//go:build cgo_hunspell

package main

import (
	"archive/zip"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io"
	"math/rand/v2"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

// This measures spell check on published translations: how many correct words it
// flags, and how many made-up typos it misses. It needs the downloads that
// apps/go-svc/build/spellcheck-quality.sh makes, so it is skipped without them.
// Run it with "make spellcheck-quality".

const (
	qualityDirEnv     = "SPELLCHECK_QUALITY_DIR"
	qualityUpdateEnv  = "SPELLCHECK_QUALITY_UPDATE"
	qualityResults    = "testdata/spellcheck-quality.csv"
	qualityMaxPerSet  = 4000
	qualityMaxTypos   = 1500
	qualityMinTypoLen = 5
	qualityListed     = 15
)

type qualityPair struct{ source, target string }

// qualityLocales names each locale in Home Assistant and Django ("" for none).
var qualityLocales = map[string]struct{ homeAssistant, django string }{
	"ar-SA":      {"ar", "ar"},
	"bg-BG":      {"bg", "bg"},
	"ca-ES":      {"ca", "ca"},
	"cs-CZ":      {"cs", "cs"},
	"da-DK":      {"da", "da"},
	"de-DE":      {"de", "de"},
	"el-GR":      {"el", "el"},
	"en-AU":      {"", "en_AU"},
	"en-GB":      {"en-GB", "en_GB"},
	"es-AR":      {"", "es_AR"},
	"es-ES":      {"es", "es"},
	"es-MX":      {"es-419", "es_MX"},
	"et-EE":      {"et", "et"},
	"fa-IR":      {"fa", "fa"},
	"fr-FR":      {"fr", "fr"},
	"hi-IN":      {"hi", "hi"},
	"hr-HR":      {"hr", "hr"},
	"hu-HU":      {"hu", "hu"},
	"id-ID":      {"id", "id"},
	"it-IT":      {"it", "it"},
	"ko-KR":      {"ko", "ko"},
	"lt-LT":      {"lt", "lt"},
	"lv-LV":      {"lv", "lv"},
	"ms-MY":      {"", "ms"},
	"nb-NO":      {"nb", "nb"},
	"nl-NL":      {"nl", "nl"},
	"pl-PL":      {"pl", "pl"},
	"pt-BR":      {"pt-BR", "pt_BR"},
	"pt-PT":      {"pt", "pt"},
	"ro-RO":      {"ro", "ro"},
	"ru-RU":      {"ru", "ru"},
	"sk-SK":      {"sk", "sk"},
	"sl-SI":      {"sl", "sl"},
	"sr-Latn-RS": {"sr-Latn", "sr_Latn"},
	"sr-RS":      {"sr", "sr"},
	"sv-SE":      {"sv", "sv"},
	"tr-TR":      {"tr", "tr"},
	"uk-UA":      {"uk", "uk"},
	"vi-VN":      {"vi", "vi"},
}

type qualityResult struct {
	locale     string
	words      int
	dictionary float64
	flagged    float64
	segments   float64
	// typosKnown is the share of typos the dictionary itself has as a word.
	typosKnown   float64
	typosMissed  float64
	mostFlagged  []string
	segmentCount int
}

func TestSpellcheckQuality(t *testing.T) {
	dir := os.Getenv(qualityDirEnv)
	if dir == "" {
		t.Skipf("%s is not set; run make spellcheck-quality", qualityDirEnv)
	}
	registry := spellcheck.LoadRegistry()
	checker := newHunspellSpellChecker(filepath.Join(dir, "dictionaries"), registry)
	t.Cleanup(func() { require.NoError(t, checker.Close()) })
	require.Len(t, checker.handles, len(registry.SupportedLocales()))

	homeAssistant := openQualityArchive(t, filepath.Join(dir, "home-assistant.whl"))
	django := openQualityArchive(t, filepath.Join(dir, "django.whl"))

	locales := make([]string, 0, len(qualityLocales))
	for locale := range qualityLocales {
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	results := make([]qualityResult, len(locales))
	t.Run("measure", func(t *testing.T) {
		for i, locale := range locales {
			t.Run(locale, func(t *testing.T) {
				t.Parallel()
				require.NoError(t, checker.handles[locale].ensureLoaded())
				names := qualityLocales[locale]
				pairs := slices.Concat(
					ownQualityPairs(t, locale),
					homeAssistantQualityPairs(t, homeAssistant, names.homeAssistant),
					djangoQualityPairs(t, django, names.django),
				)
				require.NotEmpty(t, pairs)
				results[i] = measureQuality(t, checker, locale, pairs)
			})
		}
	})
	if t.Failed() {
		return
	}

	previous := readQualityResults(t)
	fmt.Printf("%-7s %7s %12s %16s %17s %18s %14s\n",
		"locale", "words", "dictionary %", "flagged %", "segments %", "typos in dict %", "typos missed %")
	for _, r := range results {
		old := previous[r.locale]
		fmt.Printf("%-7s %7d %12.2f %16s %17s %18.2f %14s\n", r.locale, r.words, r.dictionary,
			qualityChange(r.flagged, old, 3), qualityChange(r.segments, old, 4), r.typosKnown, qualityChange(r.typosMissed, old, 6))
	}
	fmt.Println("\nMost flagged words:")
	for _, r := range results {
		fmt.Printf("%-7s %s\n", r.locale, strings.Join(r.mostFlagged, ", "))
	}
	if os.Getenv(qualityUpdateEnv) != "" {
		writeQualityResults(t, results)
	}
}

func measureQuality(t *testing.T, checker *hunspellSpellChecker, locale string, pairs []qualityPair) qualityResult {
	t.Helper()
	handle := checker.handles[locale]
	correct := map[spellcheck.Word]bool{}
	known := map[string]bool{}
	isCorrect := func(word spellcheck.Word) bool {
		result, ok := correct[word]
		if !ok {
			var err error
			result, err = spellcheck.IsCorrect(locale, checker.siblings[locale], word, checker.lookup)
			require.NoError(t, err)
			correct[word] = result
		}
		return result
	}
	isKnown := func(word string) bool {
		result, ok := known[word]
		if !ok {
			var err error
			result, err = handle.spell(word)
			require.NoError(t, err)
			known[word] = result
		}
		return result
	}

	random := rand.New(rand.NewPCG(1, 2))
	flaggedWords := map[string]int{}
	words, unknown, flagged, flaggedSegments, typos, typosKnown, missed := 0, 0, 0, 0, 0, 0, 0
	vocabulary := map[string]bool{}
	for _, pair := range pairs {
		for _, word := range spellcheck.Tokenize(pair.target) {
			vocabulary[strings.ToLower(word)] = true
		}
	}
	tried := map[string]bool{}
	for _, pair := range pairs {
		segmentFlagged := false
		for _, word := range spellcheck.WordsToCheck(pair.target, pair.source, spellcheck.AcceptedWords{}) {
			words++
			if !isKnown(word.Text) {
				unknown++
			}
			if !isCorrect(word) {
				flagged++
				flaggedWords[word.Text]++
				segmentFlagged = true
			}
			// The typos do not depend on what is correct, so every run measures the
			// same ones.
			if typos == qualityMaxTypos || tried[word.Text] || utf8.RuneCountInString(word.Text) < qualityMinTypoLen {
				continue
			}
			tried[word.Text] = true
			typo := makeTypo(random, word.Text)
			// A typo that is another word is right as far as a dictionary can tell.
			if vocabulary[strings.ToLower(typo)] {
				continue
			}
			for _, checked := range spellcheck.WordsToCheck(typo, pair.source, spellcheck.AcceptedWords{}) {
				typos++
				if isKnown(checked.Text) {
					typosKnown++
				}
				if isCorrect(checked) {
					missed++
				}
			}
		}
		if segmentFlagged {
			flaggedSegments++
		}
	}

	percent := func(part, whole int) float64 { return 100 * float64(part) / float64(max(whole, 1)) }
	return qualityResult{
		locale: locale, words: words, segmentCount: len(pairs),
		dictionary: percent(unknown, words), flagged: percent(flagged, words),
		segments: percent(flaggedSegments, len(pairs)), typosKnown: percent(typosKnown, typos), typosMissed: percent(missed, typos),
		mostFlagged: mostFlaggedWords(flaggedWords),
	}
}

// makeTypo drops, doubles or swaps a letter inside word.
func makeTypo(random *rand.Rand, word string) string {
	runes := []rune(word)
	i := 1 + random.IntN(len(runes)-2)
	switch random.IntN(3) {
	case 0:
		return string(slices.Delete(runes, i, i+1))
	case 1:
		return string(slices.Insert(runes, i, runes[i]))
	default:
		runes[i], runes[i+1] = runes[i+1], runes[i]
		return string(runes)
	}
}

func mostFlaggedWords(counts map[string]int) []string {
	words := make([]string, 0, len(counts))
	for word := range counts {
		words = append(words, word)
	}
	slices.SortFunc(words, func(a, b string) int {
		if counts[a] != counts[b] {
			return counts[b] - counts[a]
		}
		return strings.Compare(a, b)
	})
	return words[:min(len(words), qualityListed)]
}

// ownQualityPairs reads the web app's own translations.
func ownQualityPairs(t testing.TB, locale string) []qualityPair {
	t.Helper()
	read := func(locale string) map[string]struct{ DefaultMessage string } {
		data, err := os.ReadFile(filepath.Join("..", "hyperlocalise-web", "lang", locale+".json"))
		if os.IsNotExist(err) {
			return nil
		}
		require.NoError(t, err)
		var messages map[string]struct{ DefaultMessage string }
		require.NoError(t, json.Unmarshal(data, &messages))
		return messages
	}
	source := read("en-US")
	var pairs []qualityPair
	for id, message := range read(locale) {
		pairs = append(pairs, qualityPair{source: source[id].DefaultMessage, target: message.DefaultMessage})
	}
	return sampleQualityPairs(pairs)
}

func homeAssistantQualityPairs(t testing.TB, archive *zip.ReadCloser, name string) []qualityPair {
	t.Helper()
	if name == "" {
		return nil
	}
	read := func(name string) map[string]string {
		pattern := regexp.MustCompile(`^hass_frontend/static/translations/` + regexp.QuoteMeta(name) + `-[0-9a-f]{32}\.json$`)
		for _, file := range archive.File {
			if pattern.MatchString(file.Name) {
				var messages map[string]string
				require.NoError(t, json.Unmarshal(readQualityFile(t, file), &messages))
				return messages
			}
		}
		t.Fatalf("no Home Assistant translation for %s", name)
		return nil
	}
	source := read("en")
	var pairs []qualityPair
	for id, message := range read(name) {
		pairs = append(pairs, qualityPair{source: source[id], target: message})
	}
	return sampleQualityPairs(pairs)
}

func djangoQualityPairs(t testing.TB, archive *zip.ReadCloser, name string) []qualityPair {
	t.Helper()
	var pairs []qualityPair
	for _, file := range archive.File {
		if name == "" || !strings.HasSuffix(file.Name, path.Join("/locale", name, "LC_MESSAGES/django.po")) {
			continue
		}
		messages, err := translationfileparser.POFileParser{}.Parse(readQualityFile(t, file))
		require.NoError(t, err, file.Name)
		for source, target := range messages {
			pairs = append(pairs, qualityPair{source: source, target: target})
		}
	}
	return sampleQualityPairs(pairs)
}

// sampleQualityPairs drops untranslated pairs and keeps the same sample in
// every run.
func sampleQualityPairs(pairs []qualityPair) []qualityPair {
	pairs = slices.DeleteFunc(pairs, func(pair qualityPair) bool {
		return pair.source == "" || pair.target == "" || pair.source == pair.target
	})
	order := func(pair qualityPair) uint64 {
		hash := fnv.New64a()
		_, _ = hash.Write([]byte(pair.source + "\x00" + pair.target))
		return hash.Sum64()
	}
	slices.SortFunc(pairs, func(a, b qualityPair) int {
		return strings.Compare(fmt.Sprintf("%016x", order(a)), fmt.Sprintf("%016x", order(b)))
	})
	return pairs[:min(len(pairs), qualityMaxPerSet)]
}

func openQualityArchive(t testing.TB, name string) *zip.ReadCloser {
	t.Helper()
	archive, err := zip.OpenReader(name)
	require.NoError(t, err)
	t.Cleanup(func() { _ = archive.Close() })
	return archive
}

func readQualityFile(t testing.TB, file *zip.File) []byte {
	t.Helper()
	reader, err := file.Open()
	require.NoError(t, err)
	defer func() { _ = reader.Close() }()
	data, err := io.ReadAll(reader)
	require.NoError(t, err)
	return data
}

func qualityChange(value float64, old []string, column int) string {
	if len(old) <= column {
		return fmt.Sprintf("%.2f", value)
	}
	before, err := strconv.ParseFloat(old[column], 64)
	if err != nil || fmt.Sprintf("%.2f", before) == fmt.Sprintf("%.2f", value) {
		return fmt.Sprintf("%.2f", value)
	}
	return fmt.Sprintf("%.2f (was %.2f)", value, before)
}

func readQualityResults(t *testing.T) map[string][]string {
	t.Helper()
	data, err := os.ReadFile(qualityResults)
	if os.IsNotExist(err) {
		return nil
	}
	require.NoError(t, err)
	rows, err := csv.NewReader(strings.NewReader(string(data))).ReadAll()
	require.NoError(t, err)
	byLocale := make(map[string][]string, len(rows))
	for _, row := range rows {
		byLocale[row[0]] = row
	}
	return byLocale
}

func writeQualityResults(t *testing.T, results []qualityResult) {
	t.Helper()
	var out strings.Builder
	writer := csv.NewWriter(&out)
	rows := [][]string{{"locale", "words", "dictionary_only_flagged_percent", "flagged_percent", "segments_flagged_percent", "typos_in_dictionary_percent", "typos_missed_percent"}}
	for _, r := range results {
		rows = append(rows, []string{
			r.locale, strconv.Itoa(r.words), fmt.Sprintf("%.2f", r.dictionary), fmt.Sprintf("%.2f", r.flagged),
			fmt.Sprintf("%.2f", r.segments), fmt.Sprintf("%.2f", r.typosKnown), fmt.Sprintf("%.2f", r.typosMissed),
		})
	}
	require.NoError(t, writer.WriteAll(rows))
	require.NoError(t, os.WriteFile(qualityResults, []byte(out.String()), 0o600))
}
