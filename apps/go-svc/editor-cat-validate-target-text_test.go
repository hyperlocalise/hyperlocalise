package main

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatValidateTargetText(t *testing.T) {
	limit := func(n int) *int { return &n }
	tests := []struct {
		name             string
		input            editorCatValidationInput
		lengthOverridden bool
		wantMessage      string
	}{
		{
			name:  "passes a text within the limit",
			input: editorCatValidationInput{sourceText: "Member", targetText: "Membre", maxLength: limit(8)},
		},
		{
			name:  "passes a text exactly at the limit",
			input: editorCatValidationInput{sourceText: "Member", targetText: "12345678", maxLength: limit(8)},
		},
		{
			name:  "ignores a missing limit",
			input: editorCatValidationInput{sourceText: "Member", targetText: "A very long translation"},
		},
		{
			name:  "ignores a zero limit",
			input: editorCatValidationInput{sourceText: "Member", targetText: "A very long translation", maxLength: limit(0)},
		},
		{
			name:  "ignores a negative limit",
			input: editorCatValidationInput{sourceText: "Member", targetText: "A very long translation", maxLength: limit(-1)},
		},
		{
			name:        "blocks an overrun without Save anyway",
			input:       editorCatValidationInput{sourceText: "Member", sourcePath: "a.json", targetText: "Adhérent123", maxLength: limit(8)},
			wantMessage: "a.json: Translation exceeds 8 characters.",
		},
		{
			name:             "lets an overrun through with Save anyway",
			input:            editorCatValidationInput{sourceText: "Member", sourcePath: "a.json", targetText: "Adhérent123", maxLength: limit(8)},
			lengthOverridden: true,
		},
		{
			name:  "counts runes, not bytes",
			input: editorCatValidationInput{sourceText: "Member", targetText: "Adhérent", maxLength: limit(8)},
		},
		{
			name:             "Save anyway still blocks a dropped placeholder",
			input:            editorCatValidationInput{sourceText: "Hello {name}", sourcePath: "a.json", targetText: "Bonjour"},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
		{
			name:             "Save anyway still blocks a dropped placeholder alongside an overrun",
			input:            editorCatValidationInput{sourceText: "Hello {name}", sourcePath: "a.json", targetText: "Bonjour à tous", maxLength: limit(8)},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
		{
			name: "Save anyway still blocks a custom placeholder mismatch",
			input: editorCatValidationInput{
				sourceText: "Hello [[name]]", sourcePath: "a.json", targetText: "Bonjour",
				placeholderPatterns: []string{`\[\[\w+\]\]`},
			},
			lengthOverridden: true,
			wantMessage:      "[[name]]",
		},
		{
			name: "Save anyway still blocks a message format mismatch",
			input: editorCatValidationInput{
				sourceText: "Hello {{name}}", sourcePath: "a.json", targetText: "Bonjour", messageFormat: "i18next",
			},
			lengthOverridden: true,
			wantMessage:      "a.json: ",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := editorCatValidateTargetText(tt.input, tt.lengthOverridden)
			if tt.wantMessage == "" {
				require.NoError(t, err)
				return
			}
			var catErr *editorCatError
			require.True(t, errors.As(err, &catErr), "want an editorCatError, got %v", err)
			require.Equal(t, 422, catErr.status)
			require.Equal(t, "group_member_validation_failed", catErr.code)
			require.Contains(t, catErr.message, tt.wantMessage)
			if tt.lengthOverridden {
				require.NotContains(t, catErr.message, "exceeds", "an overridden length is not the reason it blocked")
			}
		})
	}
}
