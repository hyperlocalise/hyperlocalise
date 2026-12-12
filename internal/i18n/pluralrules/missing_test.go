package pluralrules

import (
	"slices"
	"testing"
)

func TestMissingPolishFormsFromAnEnglishShape(t *testing.T) {
	got := Missing("pl", "plural", []string{"one", "other"})
	if !slices.Equal(got, []string{CategoryFew, CategoryMany}) {
		t.Fatalf("pl missing = %v, want [few many]", got)
	}
}

func TestMissingNothingWhenEveryFormIsThere(t *testing.T) {
	if got := Missing("ru", "plural", []string{"one", "few", "many", "other"}); len(got) != 0 {
		t.Fatalf("ru missing = %v", got)
	}
	if got := Missing("ja", "plural", []string{"other"}); len(got) != 0 {
		t.Fatalf("ja missing = %v", got)
	}
}

func TestMissingEnglishOneIsCoveredByExactOne(t *testing.T) {
	if got := Missing("en", "plural", []string{"=0", "=1", "other"}); len(got) != 0 {
		t.Fatalf("en with =1 missing = %v", got)
	}
}

func TestMissingRussianOneIsNotCoveredByExactOne(t *testing.T) {
	got := Missing("ru", "plural", []string{"=1", "few", "many", "other"})
	if !slices.Equal(got, []string{CategoryOne}) {
		t.Fatalf("ru with =1 missing = %v, want [one]", got)
	}
}

func TestMissingUnknownLocale(t *testing.T) {
	if got := Missing("", "plural", []string{"other"}); got != nil {
		t.Fatalf("empty locale = %v", got)
	}
}
