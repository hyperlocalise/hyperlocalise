package cmd

import (
	"encoding/json"
	"fmt"
	"io"
	"runtime"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
	"github.com/spf13/cobra"
)

const pseudoLocaleUsage = "pseudo-locale to write: your source language with region XA, XB, XC or XD; default XC, such as en-XC"

type pseudoOptions struct {
	configPath  string
	locale      string
	bucket      string
	sourcePaths []string
	dryRun      bool
	output      string
}

type pseudoJSONReport struct {
	Action        string   `json:"action"`
	Locale        string   `json:"locale"`
	DryRun        bool     `json:"dryRun"`
	Files         []string `json:"files"`
	Strings       int      `json:"strings"`
	SkippedImages []string `json:"skippedImages,omitempty"`
	Warnings      []string `json:"warnings,omitempty"`
}

func newPseudoCmd() *cobra.Command {
	o := pseudoOptions{output: "text"}
	cmd := &cobra.Command{
		Use:   "pseudo",
		Short: "write pseudo-translated files to test layouts before translation",
		Long: `Write a pseudo-translation of every source file in your i18n config: source text that you can
still read, but changed to find problems. Load it in your app like any language to find text that
is cut off, text that overflows, and text that is not translatable.

The region of --locale says how the text changes. "Pay now" becomes:
  en-XA  Ṕâẏ ńŏẘ                      accents
  en-XB  [!! Ṕâẏẏẏ ńŏŏŏẘ !!]          accents, repeated letters and brackets
  en-XC  မြ······Ṕâẏ ńŏẘ······မြ  accents and a longer text between tall letters
  en-XD  မြ······Pâẏ nŏw······မြ  the same, with fewer accents to read more easily

Placeholders, tags and plural rules are kept. Nothing is sent to a provider, and the lockfile
does not change.`,
		Example: `  hyperlocalise pseudo
  hyperlocalise pseudo --locale en-XB --file src/locales/en.json`,
		Args:         cobra.NoArgs,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			format := strings.ToLower(strings.TrimSpace(o.output))
			if format != "text" && format != "json" {
				return fmt.Errorf("unsupported output format %q", o.output)
			}
			sourcePaths, err := normalizeRunFileFlags(o.sourcePaths)
			if err != nil {
				return err
			}
			report, err := runsvc.RunPseudo(cmd.Context(), runsvc.PseudoInput{
				ConfigPath:  o.configPath,
				Locale:      o.locale,
				Bucket:      o.bucket,
				SourcePaths: sourcePaths,
				DryRun:      o.dryRun,
				Workers:     runtime.NumCPU(),
			})
			if err != nil {
				return err
			}
			return writePseudoReport(cmd.OutOrStdout(), report, o.dryRun, format)
		},
	}
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to i18n config")
	cmd.Flags().StringVar(&o.locale, "locale", "", pseudoLocaleUsage)
	cmd.Flags().StringVar(&o.bucket, "bucket", "", "only write files of the given bucket")
	cmd.Flags().StringSliceVar(&o.sourcePaths, "file", nil, "only write the given source file(s)")
	cmd.Flags().BoolVar(&o.dryRun, "dry-run", false, "list the files without writing them")
	cmd.Flags().StringVar(&o.output, "output", o.output, "output format: text or json")
	return cmd
}

func writePseudoReport(w io.Writer, report runsvc.PseudoReport, dryRun bool, format string) error {
	if format == "json" {
		encoder := json.NewEncoder(w)
		encoder.SetIndent("", "  ")
		files := report.Files
		if files == nil {
			files = []string{}
		}
		return encoder.Encode(pseudoJSONReport{
			Action: "pseudo", Locale: report.Locale, DryRun: dryRun, Files: files, Strings: report.Strings,
			SkippedImages: report.SkippedImages, Warnings: report.Warnings,
		})
	}
	var b strings.Builder
	fmt.Fprintf(&b, "action=pseudo locale=%s files=%d strings=%d dry_run=%t\n", report.Locale, len(report.Files), report.Strings, dryRun)
	verb := "wrote"
	if dryRun {
		verb = "would write"
	}
	for _, file := range report.Files {
		fmt.Fprintf(&b, "%s: %s\n", verb, file)
	}
	for _, image := range report.SkippedImages {
		fmt.Fprintf(&b, "skipped: %s (image)\n", image)
	}
	for _, warning := range report.Warnings {
		fmt.Fprintf(&b, "warning=%s\n", warning)
	}
	_, err := io.WriteString(w, b.String())
	return err
}
