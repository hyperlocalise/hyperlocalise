package barelocale

import "testing"

func TestRegional(t *testing.T) {
	tests := []struct {
		name, locale string
		inUse        []string
		want         string
	}{
		{name: "the default", locale: "fr", want: "fr-FR"},
		{name: "the only region in use", locale: "fr", inUse: []string{"en-US", "fr-CA"}, want: "fr-CA"},
		{name: "the same region in use twice", locale: "fr", inUse: []string{"fr-CA", "fr-CA"}, want: "fr-CA"},
		{name: "in use without a region", locale: "fr", inUse: []string{"fr-FR", "fr"}, want: "fr"},
		{name: "two regions in use", locale: "fr", inUse: []string{"fr-CA", "fr-FR"}, want: "fr-FR"},
		{name: "an explicit region", locale: "fr-CA", inUse: []string{"fr-FR"}, want: "fr-CA"},
		{name: "no default", locale: "eo", want: "eo"},
		{name: "another language with the same start", locale: "fi", inUse: []string{"fil-PH"}, want: "fi"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := Regional(test.locale, test.inUse); got != test.want {
				t.Fatalf("Regional(%q, %v) = %q, want %q", test.locale, test.inUse, got, test.want)
			}
		})
	}
}
