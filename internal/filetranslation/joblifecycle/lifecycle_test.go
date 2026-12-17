package joblifecycle

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestParseAutoRetryAttempt(t *testing.T) {
	for raw, want := range map[string]int{"": 0, "1": 1, " 2 ": 2, "3x": 3, "-1": 0, "x": 0} {
		require.Equal(t, want, ParseAutoRetryAttempt(map[string]string{"autoRetryAttempt": raw}), raw)
	}
}

func TestGatewayModelID(t *testing.T) {
	require.Equal(t, "anthropic/claude-opus-4.1", GatewayModelID("anthropic", "claude-opus-4-1"))
	require.Equal(t, "anthropic/claude-sonnet-4", GatewayModelID("anthropic", "claude-sonnet-4"))
	require.Equal(t, "google/gemini-3-pro", GatewayModelID("gemini", "gemini-3-pro"))
	require.Equal(t, "anthropic/claude-haiku-4.5", GatewayModelID("openai", "anthropic/claude-haiku-4-5"))
	require.Equal(t, "openai/gpt-6", GatewayModelID("anthropic", "openai/gpt-6"))
	billed := WithBillingMetadata(&TokenUsage{TotalTokens: 3}, nil)
	require.Equal(t, sandboxGatewayModelID, billed.ModelID)
	require.Equal(t, CredentialSourceGateway, billed.CredentialSource)
	require.Nil(t, WithBillingMetadata(nil, nil))
}

func TestMergeFileJobMetadata(t *testing.T) {
	at := time.Date(2026, 12, 17, 9, 5, 0, 0, time.UTC)
	merged := MergeFileJobMetadata("organizations/o/projects/p/files/f/app.json", map[string]string{"sourcePath": "locales/en/app.json"}, at)
	require.Equal(t, map[string]string{
		"title": "app.json · 2026-12-17 09:05", "sourceFilename": "app.json", "sourcePath": "locales/en/app.json",
	}, merged)
	kept := MergeFileJobMetadata("app.json", map[string]string{"title": "Mine"}, at)
	require.Equal(t, "Mine", kept["title"])
	require.Equal(t, "app.json", kept["sourcePath"])
}

func TestErrorKindAndFailureText(t *testing.T) {
	require.Equal(t, CodePDFRenderFailed, ErrorKind(fmt.Errorf("wrap: %w", NewWorkflowError(CodePDFRenderFailed, "x"))))
	require.Equal(t, CodeAICreditExhausted, ErrorKind(&AIFeaturesError{Code: CodeAICreditExhausted}))
	require.Equal(t, "unknown", ErrorKind(errors.New("x")))
	require.Equal(t, "Set a target column for fr-FR, de-DE in the file's Import filters, then run the job again.",
		FormatFailureReason(ExcelTargetColumnMissingMessage([]string{"fr-FR", "de-DE"})))
	require.Equal(t, []string{"de-DE"}, RemainingLocales([]string{"fr-FR", "de-DE"}, []string{"fr-FR"}))
	require.Equal(t, []string{"a", "b"}, UniqueLocales([]string{"a", "b", "a"}))
}
