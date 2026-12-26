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

func newTMSGroupCmd(use, short string, subcommands ...*cobra.Command) *cobra.Command {
	cmd := &cobra.Command{Use: use, Short: short}
	cmd.AddCommand(subcommands...)
	return cmd
}

func addTMSOutputFlag(cmd *cobra.Command) *string {
	return cmd.Flags().String("output", "text", "output format: text or json")
}

// tmsDelete deletes one item by ID. With --dry-run it only checks that the item exists.
type tmsDelete[T any, ID comparable] struct {
	action string
	id     ID
	dryRun bool
	list   func() ([]T, error)
	idOf   func(T) ID
	delete func() error
}

func (d tmsDelete[T, ID]) run(cmd *cobra.Command) error {
	if !d.dryRun {
		if err := d.delete(); err != nil {
			return err
		}
		_, err := fmt.Fprintf(cmd.OutOrStdout(), "deleted id=%v\n", d.id)
		return err
	}
	rows, err := d.list()
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(rows, func(row T) bool { return d.idOf(row) == d.id }) {
		return fmt.Errorf("%s: id %v not found", d.action, d.id)
	}
	_, err = fmt.Fprintf(cmd.OutOrStdout(), "dry-run action=%s id=%v\n", strings.ReplaceAll(d.action, " ", "-"), d.id)
	return err
}

func addTMSDryRunFlag(cmd *cobra.Command, dryRun *bool) {
	cmd.Flags().BoolVar(dryRun, "dry-run", false, "check that the item exists without deleting it")
}

func markTMSFlagsRequired(cmd *cobra.Command, names ...string) {
	for _, name := range names {
		_ = cmd.MarkFlagRequired(name)
	}
}
