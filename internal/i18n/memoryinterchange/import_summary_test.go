package memoryinterchange

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func summaryUnit(unit int, target, source, translation string) Candidate {
	return Candidate{SourceLocale: "en", TargetLocale: target, SourceText: source, TargetText: translation, UnitIndex: unit}
}

func TestFileLocalesListsSourcesFirst(t *testing.T) {
	locales := FileLocales([]Candidate{
		summaryUnit(1, "ja", "One", "一"), summaryUnit(2, "fr", "One", "Un"), summaryUnit(3, "fr", "Two", "Deux"),
	})
	require.Equal(t, []FileLocale{
		{Locale: "en", SourceUnits: 3},
		{Locale: "fr", TargetUnits: 2},
		{Locale: "ja", TargetUnits: 1},
	}, locales)
}

func TestLocaleMappingRenamesAndSkips(t *testing.T) {
	mapping := LocaleMapping{"en": strPtr("en-US"), "fr": strPtr("fr-FR"), "ja": nil, "en-GB": strPtr("en-US")}
	kept, skipped := mapping.Apply([]Candidate{
		summaryUnit(1, "fr", "One", "Un"), summaryUnit(2, "ja", "One", "一"),
		summaryUnit(3, "de", "One", "Eins"), summaryUnit(4, "en-GB", "Color", "Colour"),
	})
	require.Len(t, kept, 2)
	require.Equal(t, []string{"en-US", "fr-FR"}, []string{kept[0].SourceLocale, kept[0].TargetLocale})
	// A language the mapping does not name keeps its own locale.
	require.Equal(t, []string{"en-US", "de"}, []string{kept[1].SourceLocale, kept[1].TargetLocale})
	require.Len(t, skipped, 2)
	require.Equal(t, SkipReasonLocaleSkipped, skipped[0].SkipReason)
	require.Equal(t, "ja", skipped[0].SkipLocale)
	require.Equal(t, SkipReasonSameLocale, skipped[1].SkipReason)

	unmapped := []Candidate{summaryUnit(1, "fr", "One", "Un")}
	kept, skipped = LocaleMapping(nil).Apply(unmapped)
	require.Equal(t, unmapped, kept)
	require.Empty(t, skipped)
}

func TestSummarizeImportCountsEveryUnit(t *testing.T) {
	options := ImportOptions{ReviewStatus: REVIEW_STATUS_PENDING, ConflictMode: IMPORT_CONFLICT_MODE_OVERWRITE}
	existing := func(id, source, target, status string) ExistingEntry {
		return ExistingEntry{ID: id, SourceLocale: "en", SourceText: source, TargetText: target, ReviewStatus: status}
	}
	bySource := map[string]ExistingEntry{
		SourceLookupKey("en", "fr", "Same"):     existing("same", "Same", "Pareil", REVIEW_STATUS_PENDING),
		SourceLookupKey("en", "fr", "Approved"): existing("approved", "Approved", "Validé", REVIEW_STATUS_APPROVED),
		SourceLookupKey("en", "fr", "Changed"):  existing("changed", "Changed", "Avant", REVIEW_STATUS_PENDING),
	}
	planned := PlanImportActionsWithMode([]Candidate{
		summaryUnit(1, "fr", "New", "Nouveau"),
		summaryUnit(2, "fr", "Same", "Pareil"),
		// The same text, but the import sets it back to review.
		summaryUnit(3, "fr", "Approved", "Validé"),
		summaryUnit(4, "fr", "Changed", "Après"),
		summaryUnit(5, "fr", "Changed", "=Encore"),
	}, nil, bySource, options.ConflictMode)
	unit := 6
	issues := []Issue{
		{Code: "missing_text", Message: "Skipping row 6.", UnitIndex: &unit},
		{Code: "missing_text", Message: "3 more units have the same problem.", Units: 3},
		{Code: "unsupported_column", Message: "Column"},
	}

	summary := SummarizeImport(planned, issues, options)
	require.Equal(t, ImportSummary{
		New: 1, Updated: 2, Unchanged: 1, Skipped: 5,
		SkippedReasons: []SkippedUnits{{Reason: "missing_text", Units: 4, Rows: []int{6}}, {Reason: "repeated_in_file", Units: 1, Rows: []int{5}}},
	}, summary)

	samples := SampleChanges(planned, options)
	require.Equal(t, []ImportChange{ImportChangeNew, ImportChangeUpdated, ImportChangeUpdated, ImportChangeSkipped},
		[]ImportChange{samples[0].Change, samples[1].Change, samples[2].Change, samples[3].Change})
	require.Equal(t, "Avant", samples[2].PreviousTarget)

	var report strings.Builder
	require.NoError(t, WriteImportReport(&report, planned, issues, options, false))
	lines := strings.Split(strings.TrimSpace(report.String()), "\r\n")
	require.Len(t, lines, 8)
	require.Equal(t, "4,updated,,en,fr,Changed,Après,Avant", lines[4])
	require.Equal(t, "5,skipped,An earlier unit of the file has the same source.,en,fr,Changed,'=Encore,", lines[5])
	require.Equal(t, "6,skipped,Skipping row 6.,,,,,", lines[6])
	require.Equal(t, ",skipped,3 more units have the same problem.,,,,,", lines[7])
}

func TestSummarizeImportAddModeKeepsExistingTranslations(t *testing.T) {
	options := DefaultImportOptions()
	bySource := map[string]ExistingEntry{
		SourceLookupKey("en", "fr", "Same"): {ID: "same", TargetText: "Pareil"},
		SourceLookupKey("en", "fr", "Kept"): {ID: "kept", TargetText: "Avant"},
	}
	planned := PlanImportActions([]Candidate{summaryUnit(1, "fr", "Same", "Pareil"), summaryUnit(2, "fr", "Kept", "Après")}, nil, bySource)
	summary := SummarizeImport(planned, nil, options)
	require.Equal(t, 1, summary.Unchanged)
	require.Equal(t, []SkippedUnits{{Reason: "source_exists", Units: 1, Rows: []int{2}}}, summary.SkippedReasons)
}

func TestParsersReportUnitsWithoutText(t *testing.T) {
	_, issues, _ := ParseTMX(`<tmx version="1.4"><header srclang="en"/><body><tu tuid="a"><tuv xml:lang="en"><seg>One</seg></tuv><tuv xml:lang="fr"><seg> </seg></tuv><tuv xml:lang="not a language"><seg>Un</seg></tuv></tu></body></tmx>`)
	require.Equal(t, []string{"missing_text", "invalid_locale"}, issueCodes(issues))
	require.Equal(t, 1, *issues[0].UnitIndex)

	_, issues = ParseCSV("en,fr,One,Un\nen,fr,Two,\nen,fr,Three\n")
	require.Equal(t, []string{"missing_text", "missing_text"}, issueCodes(issues))

	candidates, issues := ParseCSV("en,fr\nOne,Un\nTwo,\n")
	require.Len(t, candidates, 1)
	require.Equal(t, 3, *issues[0].UnitIndex)
}

func TestSkippedRowsAreCappedAndListedOnce(t *testing.T) {
	summary := ImportSummary{}
	summary.Skip("missing_text", "", 1, 7)
	summary.Skip("missing_text", "", 1, 7)
	for row := range 200 {
		summary.Skip("repeated_in_file", "", 1, row)
	}
	require.Equal(t, SkippedUnits{Reason: "missing_text", Units: 2, Rows: []int{7}}, summary.SkippedReasons[0])
	require.Equal(t, 200, summary.SkippedReasons[1].Units)
	require.Len(t, summary.SkippedReasons[1].Rows, maxSkippedRows)
	require.Equal(t, 202, summary.Skipped)
}
