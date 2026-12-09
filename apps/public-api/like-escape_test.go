package main

import "testing"

func TestEscapeLikeContains(t *testing.T) {
	cases := map[string]string{
		"":           "%%",
		"hello":      "%hello%",
		"50%":        `%50\%%`,
		"snake_case": `%snake\_case%`,
		`a\b`:        `%a\\b%`,
		`\%_`:        `%\\\%\_%`,
	}
	for term, want := range cases {
		if got := escapeLikeContains(term); got != want {
			t.Errorf("escapeLikeContains(%q) = %q, want %q", term, got, want)
		}
	}
}
