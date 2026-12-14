package main

import "testing"

func TestValidLocaleCodeMappingRejectsSharedCodes(t *testing.T) {
	if !validLocaleCodeMapping(map[string]string{"pt-BR": "pt_BR", "fr-FR": "fr"}) {
		t.Fatal("distinct codes should be valid")
	}
	if validLocaleCodeMapping(map[string]string{"fr-FR": "fr", "fr-CA": "FR"}) {
		t.Fatal("two locales sharing one code should be invalid")
	}
}

func TestLocaleCodesClash(t *testing.T) {
	targets := []string{"fr-FR", "fr-CA", "de-DE"}
	for _, tc := range []struct {
		name    string
		mapping map[string]string
		want    bool
	}{
		{"own code", map[string]string{"fr-FR": "fr"}, false},
		{"its own locale", map[string]string{"fr-FR": "fr_FR"}, false},
		{"another target", map[string]string{"fr-CA": "fr-FR"}, true},
		{"another target in another spelling", map[string]string{"fr-CA": "FR_fr"}, true},
		{"another target that is mapped away", map[string]string{"fr-FR": "fr", "fr-CA": "fr-FR"}, false},
		{"empty", map[string]string{}, false},
	} {
		if got := localeCodesClash(tc.mapping, targets); got != tc.want {
			t.Fatalf("%s: localeCodesClash = %v, want %v", tc.name, got, tc.want)
		}
	}
}
