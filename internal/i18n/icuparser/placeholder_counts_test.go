package icuparser

import (
	"slices"
	"testing"
)

const (
	enNamePlural = "{count, plural, one {{name} has # item} other {{name} has # items}}"
)

func TestPlaceholderCountMismatches(t *testing.T) {
	tests := []struct {
		name   string
		source string
		target string
		want   []string
	}{
		{
			name:   "repeat outside a plural",
			source: "Hello {name}, <b>welcome</b>",
			target: "Bonjour {name} {name}, <b>bienvenue</b>",
			want:   []string{"{name}: expected 1, got 2"},
		},
		{
			name:   "drop of one of two uses",
			source: "{name} invited {name}'s team",
			target: "{name} a invité l'équipe",
			want:   []string{"{name}: expected 2, got 1"},
		},
		{
			name:   "same placeholder in every polish form",
			source: enNamePlural,
			target: "{count, plural, one {{name} ma # element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
		},
		{
			name:   "same placeholder in every arabic form",
			source: enNamePlural,
			target: "{count, plural, zero {{name} a} one {{name} b} two {{name} c} few {{name} d} many {{name} e} other {{name} f}}",
		},
		{
			name:   "placeholder only in source other, target few and many",
			source: "{count, plural, one {One item} other {{name} has # items}}",
			target: "{count, plural, one {Jeden element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
		},
		{
			name:   "repeat inside one branch",
			source: enNamePlural,
			target: "{count, plural, one {{name} ma # element} few {{name} {name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
			want:   []string{"{name} in the few form of {count}: expected 1, got 2"},
		},
		{
			name:   "reordered placeholders",
			source: "{first} sent {file} to {second}",
			target: "{second} a reçu {file} de {first}",
		},
		{
			name:   "tag used twice",
			source: "Hello <b>welcome</b>",
			target: "<b>Bonjour</b> <b>bienvenue</b>",
			want:   []string{"<b>: expected 1, got 2"},
		},
		{
			name:   "plural argument and pound are not counted in branches",
			source: "{count, plural, one {# item} other {# items}}",
			target: "{count, plural, one {un élément} other {{count} éléments}}",
		},
		{
			name:   "nested select inside plural",
			source: "{count, plural, other {{gender, select, female {{name} and her # items} other {{name} and # items}}}}",
			target: "{count, plural, other {{gender, select, female {{name} {name} et ses # éléments} other {{name} et # éléments}}}}",
			want:   []string{"{name} in the female option of {gender}, inside the other form of {count}: expected 1, got 2"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mismatches, err := PlaceholderCountMismatches(tt.source, tt.target, InvariantOptions{})
			if err != nil {
				t.Fatalf("PlaceholderCountMismatches: %v", err)
			}
			var got []string
			for _, mismatch := range mismatches {
				got = append(got, mismatch.String())
			}
			if !slices.Equal(got, tt.want) {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestPlaceholderCountMismatchesParseError(t *testing.T) {
	if _, err := PlaceholderCountMismatches("Hello {name}", "Bonjour {name", InvariantOptions{StrictICU: true}); err == nil {
		t.Fatal("expected parse error for unbalanced braces")
	}
}
