package glossarymatch

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestContainsTerm(t *testing.T) {
	for _, tc := range []struct {
		text, term    string
		caseSensitive bool
		want          bool
	}{
		{"Start the import.", "art", false, false},
		{"Modern art museum", "art", false, true},
		{"Pay with PayPal", "pay", false, true},
		{"Use PayPal", "pay", false, false},
		{"Open your Account", "account", true, false},
		{"Open your Account", "account", false, true},
		{"Request refunds today", "refund", false, true},
		{"Request a refund today", "refunds", false, true},
		{"Read the news", "new", false, false},
		{"Book a flight", "booking", false, true},
		{"Find a nearby airport", "nearby airports", false, true},
		{"e-tickets", "e-ticket", false, false},
		{"Réglages du café", "café", false, true},
		{"cafés", "caf", false, false},
		{"予約する", "予約", false, true},
		{"예약을 확인", "예약", false, true},
		{"จองตั๋ว", "จอง", false, true},
		{"हिंदी", "हि", false, false},
		{"", "art", false, false},
		{"art", "", false, false},
	} {
		require.Equal(t, tc.want, ContainsTerm(tc.text, tc.term, tc.caseSensitive), "%q in %q", tc.term, tc.text)
	}
}

func TestContainsTermExact(t *testing.T) {
	for _, tc := range []struct {
		text, term string
		want       bool
	}{
		{"Besuchen Sie unseren Shop", "shopping", false},
		{"Die Marke", "marketing", false},
		{"Request refunds today", "refund", false},
		{"Request a refund today", "refunds", false},
		{"Jetzt Shopping erleben", "shopping", true},
		{"Start the import.", "art", false},
		{"予約する", "予約", true},
		{"", "art", false},
	} {
		require.Equal(t, tc.want, ContainsTermExact(tc.text, tc.term, false), "%q in %q", tc.term, tc.text)
	}
}

func TestForLocale(t *testing.T) {
	locales := []string{"fr", "de-DE", "fr-CA"}
	id := func(s string) string { return s }
	require.Equal(t, []string{"fr"}, ForLocale(locales, "fr-FR", id))
	require.Equal(t, []string{"fr-CA"}, ForLocale(locales, "fr_ca", id))
	require.Equal(t, []string{"de-DE"}, ForLocale(locales, "de-de", id))
	require.Nil(t, ForLocale(locales, "es-ES", id))
	require.Nil(t, ForLocale(locales, "es", id))
}
