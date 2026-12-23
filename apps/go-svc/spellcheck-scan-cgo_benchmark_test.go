//go:build cgo_hunspell

package main

import (
	"os"
	"path/filepath"
	"strconv"
	"testing"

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

// BenchmarkSpellcheckScanPage times the checks of one page of a QA scan with the
// real Hunspell and dictionaries, on published translations. A scan runs the page
// again for the next strings, so its time is this one times its pages: a project
// with 100,000 strings has 400 pages with up to 8 languages, and 1,516 with 30.
//
// "off" has every check but spelling. The rest of a page's time is spell checking.
// Run it with "make bench-spellcheck".
func BenchmarkSpellcheckScanPage(b *testing.B) {
	dir := os.Getenv(qualityDirEnv)
	if dir == "" {
		b.Skipf("%s is not set; run make bench-spellcheck", qualityDirEnv)
	}
	b.Setenv("DICPATH", filepath.Join(dir, "dictionaries"))
	homeAssistant := openQualityArchive(b, filepath.Join(dir, "home-assistant.whl"))
	django := openQualityArchive(b, filepath.Join(dir, "django.whl"))

	locales := spellcheck.LoadRegistry().SupportedLocales()
	segments := make(map[string][]qavalidate.Segment, len(locales))
	for _, locale := range locales {
		names := qualityLocales[locale]
		if locale == "en-US" {
			// The archives' source language, so it has no translations of its own.
			names = qualityLocales["en-GB"]
		}
		pairs := append(homeAssistantQualityPairs(b, homeAssistant, names.homeAssistant), djangoQualityPairs(b, django, names.django)...)
		require.NotEmpty(b, pairs, locale)
		for i := range scanPageStrings {
			// A few languages, such as en-AU, have fewer translations and repeat them.
			pair := pairs[i%len(pairs)]
			segments[locale] = append(segments[locale], qavalidate.Segment{
				ID: locale + strconv.Itoa(i), SourceText: pair.source, TargetText: pair.target, SourcePath: "app.json", TargetLocale: locale,
			})
		}
	}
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
