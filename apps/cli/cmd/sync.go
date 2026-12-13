package cmd

import (
	"context"

	"github.com/spf13/cobra"
)

type syncCommonOptions struct {
	configPath string
	locales    []string
	dryRun     bool
	output     string
	// allowMissing lets a pull succeed when the platform has no file for a source and locale
	// (HL-1150). Without it a missing file fails the run, so CI does not ship stale targets.
	allowMissing bool
}

func defaultSyncCommonOptions() syncCommonOptions {
	return syncCommonOptions{
		output: "text",
	}
}

func newSyncCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "sync",
		Short: "upload or download translations via Hyperlocalise or a TMS storage adapter",
	}

	cmd.AddCommand(newSyncPullCmd())
	cmd.AddCommand(newSyncPushCmd())

	return cmd
}

func addSyncCommonFlags(cmd *cobra.Command, o *syncCommonOptions) {
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to i18n config")
	cmd.Flags().StringSliceVar(&o.locales, "locale", nil, "target locale(s) to sync")
	cmd.Flags().BoolVar(&o.dryRun, "dry-run", o.dryRun, "preview changes without applying")
	cmd.Flags().StringVar(&o.output, "output", o.output, "output format: text, json, or markdown")
}

func backgroundContext() context.Context {
	return context.Background()
}
