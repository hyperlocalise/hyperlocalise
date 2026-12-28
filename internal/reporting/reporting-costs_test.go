package reporting

import (
	"slices"
	"testing"
)

func TestReportingEstimateRowsKeepOneOrder(t *testing.T) {
	line := func(locale, step, pricing, card, rateID string) reportingCostEstimateRow {
		row := reportingCostEstimateRow{TargetLocale: locale, Step: step, Pricing: pricing}
		if card != "" {
			row.RateCardName, row.RateID = &card, &rateID
		}
		return row
	}
	want := []reportingCostEstimateRow{
		line("de-DE", "translation", "none", "", ""),
		line("fr-FR", "translation", "rate", "Standard", "2"),
		line("fr-FR", "review", "rate", "Rush", "3"),
		line("fr-FR", "review", "rate", "Standard", "1"),
		line("fr-FR", "review", "rate", "Standard", "4"),
		line("fr-FR", "review", "fixed", "", ""),
		line("fr-FR", "review", "none", "", ""),
	}
	got := slices.Clone(want)
	slices.Reverse(got)
	slices.SortStableFunc(got, compareReportingEstimateRows)
	for i := range want {
		if compareReportingEstimateRows(got[i], want[i]) != 0 {
			t.Fatalf("line %d is %+v, want %+v", i, got[i], want[i])
		}
	}
}
