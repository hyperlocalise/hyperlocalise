//go:build cgo_hunspell

package main

import (
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/hunspell"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/stretchr/testify/require"
)

// These are the pages of a QA scan: KEY_PAGE_SIZE and QA_SEGMENTS_PER_PAGE in
// apps/hyperlocalise-web/src/lib/qa/run-project-qa-scan.ts.
const (
	scanPageStrings  = 250
	scanPageSegments = 2000
)

// scanPageCorpus returns up to one page of published translations for every language, and points
// the hunspell command at the dictionaries.
func scanPageCorpus(tb testing.TB) map[string][]qavalidate.Segment {
	tb.Helper()
	dir := os.Getenv(qualityDirEnv)
	if dir == "" {
		tb.Skipf("%s is not set; run make bench-spellcheck", qualityDirEnv)
	}
	tb.Setenv("DICPATH", filepath.Join(dir, "dictionaries"))
	homeAssistant := openQualityArchive(tb, filepath.Join(dir, "home-assistant.whl"))
	django := openQualityArchive(tb, filepath.Join(dir, "django.whl"))

	// The locales with a dictionary of their own.
	locales := append(slices.Collect(maps.Keys(qualityLocales)), "en-US")
	slices.Sort(locales)
	segments := make(map[string][]qavalidate.Segment, len(locales))
	for _, locale := range locales {
		names := qualityLocales[locale]
		if locale == "en-US" {
			// The archives' source language, so it has no translations of its own.
			names = qualityLocales["en-GB"]
		}
		pairs := append(homeAssistantQualityPairs(tb, homeAssistant, names.homeAssistant), djangoQualityPairs(tb, django, names.django)...)
		require.NotEmpty(tb, pairs, locale)
		for i := range scanPageStrings {
			// A few languages, such as en-AU, have fewer translations and repeat them.
			pair := pairs[i%len(pairs)]
			segments[locale] = append(segments[locale], qavalidate.Segment{
				ID: locale + strconv.Itoa(i), SourceText: pair.source, TargetText: pair.target, SourcePath: "app.json", TargetLocale: locale,
			})
		}
	}
	return segments
}

// The qa-validate Lambda keeps its dictionaries loaded, and "hl validate" runs the hunspell
// command. Both must flag the same words. Their suggestions can differ: ours are converted to UTF-8
// for dictionaries in an older encoding, and Hunspell stops looking for more after a short time.
// Run it with "make check-qa-validate-findings".
func TestLoadedDictionariesFindWhatTheHunspellCommandFinds(t *testing.T) {
	segments := scanPageCorpus(t)
	speller, err := hunspell.OpenDictionaries(os.Getenv("DICPATH"), spellcheck.LoadRegistry())
	require.NoError(t, err)
	for locale, checked := range segments {
		t.Run(locale, func(t *testing.T) {
			t.Parallel()
			// Suggestions for the misspelled words take most of the time.
			checked := checked[:100]
			// Real translations have few typos, so misspell some words too.
			for i := range checked {
				if text := []rune(checked[i].TargetText); i%5 == 0 && len(text) > 6 {
					checked[i].TargetText = string(slices.Concat(text[:3], text[4:]))
				}
			}
			command, err := qavalidate.ValidateBatch(t.Context(), checked, qavalidate.DefaultPolicy())
			require.NoError(t, err)
			loaded, err := qavalidate.ValidateBatchWithSpeller(t.Context(), checked, qavalidate.DefaultPolicy(), speller)
			require.NoError(t, err)
			for _, result := range loaded.Results {
				require.Empty(t, result.SkippedChecks)
			}
			commandSuggestions, loadedSuggestions := takeSuggestions(command), takeSuggestions(loaded)
			require.Equal(t, command, loaded)
			require.NotEmpty(t, loadedSuggestions)
			differ := 0
			for i := range commandSuggestions {
				if !slices.Equal(commandSuggestions[i], loadedSuggestions[i]) {
					differ++
				}
			}
			t.Logf("suggestions differ for %d of %d misspelled words", differ, len(commandSuggestions))
		})
	}
}

// takeSuggestions removes the suggestions from the spelling findings and returns them.
func takeSuggestions(report qavalidate.Report) [][]string {
	var suggestions [][]string
	for _, result := range report.Results {
		for i, check := range result.Checks {
			if check.CheckType != "spelling" {
				continue
			}
			suggestions = append(suggestions, check.RelatedTokens[1:])
			result.Checks[i].RelatedTokens = check.RelatedTokens[:1]
			result.Checks[i].Message = ""
		}
	}
	return suggestions
}

// BenchmarkSpellcheckScanPage times the checks of one page of a QA scan with the
// real Hunspell and dictionaries, on published translations. A scan runs the page
// again for the next strings, so its time is this one times its pages: a project
// with 100,000 strings has 400 pages with up to 8 languages, and 1,516 with 30.
//
// "off" has every check but spelling. The rest of a page's time is spell checking.
// Run it with "make bench-spellcheck".
func BenchmarkSpellcheckScanPage(b *testing.B) {
	segments := scanPageCorpus(b)
	locales := slices.Sorted(maps.Keys(segments))
	page := func(locales ...string) []qavalidate.Segment {
		var checked []qavalidate.Segment
		for _, locale := range locales {
			checked = append(checked, segments[locale][:min(scanPageStrings, scanPageSegments/len(locales))]...)
		}
		return checked
	}

	off := qavalidate.DefaultPolicy()
	off.Checks["spelling"] = qavalidate.Setting{Enabled: false, Severity: "warning"}
	run := func(name string, checked []qavalidate.Segment, policy qavalidate.Policy) {
		b.Run(name, func(b *testing.B) {
			for b.Loop() {
				report, err := qavalidate.ValidateBatch(b.Context(), checked, policy)
				require.NoError(b, err)
				require.Len(b, report.Results, len(checked))
				for _, result := range report.Results {
					// Without a dictionary there is nothing to time.
					require.Empty(b, result.SkippedChecks)
				}
			}
			b.ReportMetric(float64(b.Elapsed().Milliseconds())/float64(b.N)/float64(len(checked)), "ms/translation")
		})
	}
	for _, locale := range locales {
		run("languages=1/"+locale, page(locale), qavalidate.DefaultPolicy())
	}
	eight := []string{"de-DE", "es-ES", "fr-FR", "it-IT", "ko-KR", "nl-NL", "pl-PL", "pt-BR"}
	run("languages=8", page(eight...), qavalidate.DefaultPolicy())
	run("languages=30", page(locales...), qavalidate.DefaultPolicy())
	run("languages=30/off", page(locales...), off)
}
