package segmentvalidate

import (
	"slices"
	"strings"
	"testing"
)

func TestValidateSegmentPlaceholderCounts(t *testing.T) {
	const enPlural = "{count, plural, one {{name} has # item} other {{name} has # items}}"
	tests := []struct {
		name       string
		source     string
		target     string
		locale     string
		wantDetail string
	}{
		{
			name:       "repeat outside a plural",
			source:     "Hello {name}, <b>welcome</b>",
			target:     "Bonjour {name} {name}, <b>bienvenue</b>",
			locale:     "fr-FR",
			wantDetail: "{name}: expected 1, got 2",
		},
		{
			name:       "drop of one of two uses",
			source:     "{name} invited {name}'s team",
			target:     "{name} a invité l'équipe",
			locale:     "fr-FR",
			wantDetail: "{name}: expected 2, got 1",
		},
		{
			name:   "same placeholder in every polish form",
			source: enPlural,
			target: "{count, plural, one {{name} ma # element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
			locale: "pl-PL",
		},
		{
			name:   "same placeholder in every arabic form",
			source: enPlural,
			target: "{count, plural, zero {{name} a} one {{name} b} two {{name} c} few {{name} d} many {{name} e} other {{name} f}}",
			locale: "ar",
		},
		{
			name:   "placeholder only in source other, target few and many",
			source: "{count, plural, one {One item} other {{name} has # items}}",
			target: "{count, plural, one {Jeden element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
			locale: "pl-PL",
		},
		{
			name:       "repeat inside one branch",
			source:     enPlural,
			target:     "{count, plural, one {{name} ma # element} few {{name} {name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
			locale:     "pl-PL",
			wantDetail: "{name} in the few form of {count}: expected 1, got 2",
		},
		{
			name:   "reordered placeholders",
			source: "{first} sent {file} to {second}",
			target: "{second} a reçu {file} de {first}",
			locale: "fr-FR",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checks := ValidateSegment(Request{SourceText: tt.source, TargetText: tt.target, TargetLocale: tt.locale})
			var found *Check
			for i := range checks {
				if checks[i].Category == "placeholder" && checks[i].Status == StatusFail {
					found = &checks[i]
				}
			}
			if tt.wantDetail == "" {
				if found != nil {
					t.Fatalf("expected no placeholder finding, got %+v", *found)
				}
				return
			}
			if found == nil {
				t.Fatalf("expected placeholder finding, got %+v", checks)
			}
			if found.ID != "format-missing-token" {
				t.Fatalf("expected format-missing-token, got %q", found.ID)
			}
			if !strings.Contains(found.Message, tt.wantDetail) || !strings.Contains(found.Message, PLACEHOLDER_COUNT_HINT) {
				t.Fatalf("message %q does not contain %q and the hint", found.Message, tt.wantDetail)
			}
			if !slices.Equal(found.RelatedTokens, []string{"{name}"}) {
				t.Fatalf("expected related token {name}, got %v", found.RelatedTokens)
			}
		})
	}
}

func TestFirstValidationErrorPlaceholderCounts(t *testing.T) {
	err := FirstValidationError("messages/fr.json", "Hello {name}, <b>welcome</b>", "Bonjour {name} {name}, <b>bienvenue</b>")
	if err == nil || !strings.Contains(err.Error(), "placeholder count mismatch") {
		t.Fatalf("expected placeholder count mismatch, got %v", err)
	}
	if !strings.Contains(err.Error(), "translation invariant violation") {
		t.Fatalf("expected an invariant violation so runsvc retries it, got %v", err)
	}
}
