package tmsapi

import "testing"

func TestPluralForms(t *testing.T) {
	for value, want := range map[string]bool{
		`{"one":"%d file","other":"%d files"}`: true,
		` {"other":""}`:                        true,
		`{"other":1}`:                          false,
		`{"one":"a","title":"b"}`:              false,
		`{}`:                                   false,
		`{name} saved`:                         false,
		`plain`:                                false,
		``:                                     false,
	} {
		if _, ok := PluralForms(value); ok != want {
			t.Errorf("PluralForms(%q) = %v, want %v", value, ok, want)
		}
	}
}

func TestEmptyPlural(t *testing.T) {
	for value, want := range map[string]bool{
		`{"one":"","other":" "}`:     true,
		`{"one":"","other":"files"}`: false,
		`plain`:                      false,
	} {
		if got := EmptyPlural(value); got != want {
			t.Errorf("EmptyPlural(%q) = %v, want %v", value, got, want)
		}
	}
}
