package memoryinterchange

import "testing"

func TestMatchScore(t *testing.T) {
	cases := []struct {
		name          string
		source, entry string
		want          int
	}{
		{"identical", "Save your changes", "Save your changes", 100},
		{"case differs", "US", "us", 0},
		{"one letter case differs", "Save changes", "save changes", 91},
		{"spacing differs", "Save  changes", "Save changes", 99},
		{"word added", "Save your changes", "Save changes", 70},
		{"unrelated", "Hello", "Goodbye", 0},
		{"empty entry", "Hello", "", 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MatchScore(tc.source, tc.entry); got != tc.want {
				t.Fatalf("MatchScore(%q, %q) = %d, want %d", tc.source, tc.entry, got, tc.want)
			}
		})
	}
}

func TestMatchScoreInContextHomograph(t *testing.T) {
	verb := ContextKey("dialog.close", "Button that closes the dialog")
	adjective := ContextKey("distance.close", "Adjective: near")
	if verb == adjective || verb == "" {
		t.Fatalf("context keys must differ and be set: %q %q", verb, adjective)
	}
	if got := MatchScoreInContext("Close", "Close", verb, verb); got != InContextMatchScore {
		t.Fatalf("same source and context = %d, want %d", got, InContextMatchScore)
	}
	if got := MatchScoreInContext("Close", "Close", verb, adjective); got != ExactMatchScore {
		t.Fatalf("same source, other context = %d, want %d", got, ExactMatchScore)
	}
	if got := MatchScoreInContext("Close", "close", verb, verb); got >= ExactMatchScore {
		t.Fatalf("case-different source in context = %d, want a fuzzy score", got)
	}
	if got := MatchScoreInContext("Close", "Close", "", ""); got != ExactMatchScore {
		t.Fatalf("no context = %d, want %d", got, ExactMatchScore)
	}
}

func TestContextKey(t *testing.T) {
	if ContextKey("", "") != "" {
		t.Fatal("ContextKey of no key and no context must be empty")
	}
	// md5("key\x1fnote"), as the memory_entries.context_key column and the web app compute it.
	if got, want := ContextKey("key", "note"), "fabf8fad3edc70801b4116653fe2dd15"; got != want {
		t.Fatalf("ContextKey() = %q, want %q", got, want)
	}
	if ContextKey("a", "") == ContextKey("", "a") {
		t.Fatal("ContextKey must keep the key and the context note apart")
	}
}
