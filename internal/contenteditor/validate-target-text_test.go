package contenteditor

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatValidateTargetText(t *testing.T) {
	limit := func(n int) *int { return &n }
	tests := []struct {
		name             string
		input            ValidationInput
		lengthOverridden bool
		wantMessage      string
	}{
		{
			name:  "passes a text within the limit",
			input: ValidationInput{SourceText: "Member", TargetText: "Membre", MaxLength: limit(8)},
		},
		{
			name:  "passes a text exactly at the limit",
			input: ValidationInput{SourceText: "Member", TargetText: "12345678", MaxLength: limit(8)},
		},
		{
			name:  "ignores a missing limit",
			input: ValidationInput{SourceText: "Member", TargetText: "A very long translation"},
		},
		{
			name:  "ignores a zero limit",
			input: ValidationInput{SourceText: "Member", TargetText: "A very long translation", MaxLength: limit(0)},
		},
		{
			name:  "ignores a negative limit",
			input: ValidationInput{SourceText: "Member", TargetText: "A very long translation", MaxLength: limit(-1)},
		},
		{
			name:        "blocks an overrun without Save anyway",
			input:       ValidationInput{SourceText: "Member", SourcePath: "a.json", TargetText: "Adhérent123", MaxLength: limit(8)},
			wantMessage: "a.json: Translation exceeds 8 characters.",
		},
		{
			name:             "lets an overrun through with Save anyway",
			input:            ValidationInput{SourceText: "Member", SourcePath: "a.json", TargetText: "Adhérent123", MaxLength: limit(8)},
			lengthOverridden: true,
		},
		{
			name:  "counts runes, not bytes",
			input: ValidationInput{SourceText: "Member", TargetText: "Adhérent", MaxLength: limit(8)},
		},
		{
			name:             "Save anyway still blocks a dropped placeholder",
			input:            ValidationInput{SourceText: "Hello {name}", SourcePath: "a.json", TargetText: "Bonjour"},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
		{
			name:             "Save anyway still blocks a dropped placeholder alongside an overrun",
			input:            ValidationInput{SourceText: "Hello {name}", SourcePath: "a.json", TargetText: "Bonjour à tous", MaxLength: limit(8)},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
		{
			name: "Save anyway still blocks a custom placeholder mismatch",
			input: ValidationInput{
				SourceText: "Hello [[name]]", SourcePath: "a.json", TargetText: "Bonjour",
				PlaceholderPatterns: []string{`\[\[\w+\]\]`},
			},
			lengthOverridden: true,
			wantMessage:      "[[name]]",
		},
		{
			name: "Save anyway still blocks a message format mismatch",
			input: ValidationInput{
				SourceText: "Hello {{name}}", SourcePath: "a.json", TargetText: "Bonjour", MessageFormat: "i18next",
			},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateTargetText(tt.input, tt.lengthOverridden)
			if tt.wantMessage == "" {
				require.NoError(t, err)
				return
			}
			var catErr *Error
			require.True(t, errors.As(err, &catErr), "want an Error, got %v", err)
			require.Equal(t, 422, catErr.Status)
			require.Equal(t, "group_member_validation_failed", catErr.Code)
			require.Contains(t, catErr.Message, tt.wantMessage)
			if tt.lengthOverridden {
				require.NotContains(t, catErr.Message, "exceeds", "an overridden length is not the reason it blocked")
			}
		})
	}
}
