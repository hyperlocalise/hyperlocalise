package cmd

import (
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

func TestValidateCheckInvariantPlaceholderCounts(t *testing.T) {
	tests := []struct {
		name     string
		source   string
		target   string
		wantDiag string
	}{
		{
			name:     "repeat outside plural",
			source:   "Hello {name}, <b>welcome</b>",
			target:   "Bonjour {name} {name}, <b>bienvenue</b>",
			wantDiag: "placeholder count mismatch ({name}: expected 1, got 2",
		},
		{
			name:     "one use dropped",
			source:   "{name} invited {name}'s team",
			target:   "{name} a invité l'équipe",
			wantDiag: "{name}: expected 2, got 1",
		},
		{
			name:   "polish plural with placeholder in every form",
			source: "{count, plural, one {{name} has # item} other {{name} has # items}}",
			target: "{count, plural, one {{name} ma # element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			diags := validateCheckInvariant(storage.Entry{Value: tt.target}, storage.Entry{Value: tt.source})
			if tt.wantDiag == "" {
				if len(diags) != 0 {
					t.Fatalf("expected no diagnostics, got %v", diags)
				}
				return
			}
			if len(diags) != 1 || !strings.Contains(diags[0], tt.wantDiag) {
				t.Fatalf("expected diagnostic containing %q, got %v", tt.wantDiag, diags)
			}
		})
	}
}
