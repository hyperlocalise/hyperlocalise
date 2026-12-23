package cmd

import (
	"fmt"
	"os"
	"slices"
	"strings"

	"github.com/spf13/cobra"
)

// writeTMSRows writes rows as JSON, or as text with one line per row.
func writeTMSRows[T any](cmd *cobra.Command, output string, rows []T, line func(T) string) error {
	if rows == nil {
		rows = []T{}
	}
	return writeEncodedOutput(cmd.OutOrStdout(), output, func() error {
		for _, row := range rows {
			if _, err := fmt.Fprintln(cmd.OutOrStdout(), line(row)); err != nil {
				return err
			}
		}
		return nil
	}, rows)
}

// selectTMSLocales keeps the rows for the requested locales. It fails when one has no row, so
// a mistyped locale cannot pass a --fail-if-incomplete check.
func selectTMSLocales[T any](action string, rows []T, requested []string, locale func(T) string) ([]T, error) {
	if len(requested) == 0 {
		return rows, nil
	}
	normalize := func(value string) string {
		return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(value), "_", "-"))
	}
	out := make([]T, 0, len(requested))
	seen := map[string]struct{}{}
	for _, value := range requested {
		want := normalize(value)
		if _, duplicate := seen[want]; duplicate {
			continue
		}
		seen[want] = struct{}{}
		idx := slices.IndexFunc(rows, func(row T) bool { return normalize(locale(row)) == want })
		if idx < 0 {
			return nil, fmt.Errorf("%s: no progress for locale %q", action, value)
		}
		out = append(out, rows[idx])
	}
	return out, nil
}

// checkTMSComplete returns an error when there are no rows or when a row is not complete.
func checkTMSComplete[T any](action string, rows []T, complete func(T) bool) error {
	if len(rows) == 0 || slices.ContainsFunc(rows, func(row T) bool { return !complete(row) }) {
		return fmt.Errorf("%s: translations are not complete", action)
	}
	return nil
}

func openTMSInput(action, path string) (*os.File, error) {
	path = strings.TrimSpace(path)
	if path == "" {
		return nil, fmt.Errorf("%s: --input is required", action)
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return file, nil
}
