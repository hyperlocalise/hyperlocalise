package runsvc

// CSV helpers handle locale-column detection and marshal/parser selection.

import (
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func parseCSVForTargetLocale(content []byte, targetLocale string) (map[string]string, error) {
	return translationfileparser.ParseCSVLocale(content, targetLocale)
}

func marshalCSVTarget(template []byte, values map[string]string, targetLocale string) ([]byte, error) {
	return marshalDelimitedTarget(template, values, targetLocale, 0)
}

func marshalTSVTarget(template []byte, values map[string]string, targetLocale string) ([]byte, error) {
	return marshalDelimitedTarget(template, values, targetLocale, '\t')
}

func marshalDelimitedTarget(template []byte, values map[string]string, targetLocale string, delimiter rune) ([]byte, error) {
	// Shared with server exports, so the CLI and the web app pick the same column.
	return translationfileparser.MarshalCSVForLocale(template, values, targetLocale, delimiter)
}
