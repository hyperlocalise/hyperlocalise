package cmd

import (
	"fmt"
	"io"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/smartling"
	"github.com/spf13/cobra"
)

type smartlingCredentialOptions struct {
	projectID      string
	userIdentifier string
	userSecret     string
	userSecretEnv  string
}

func (o *smartlingCredentialOptions) addFlags(cmd *cobra.Command) {
	cmd.Flags().StringVar(&o.projectID, "project-id", "", "Smartling project ID")
	addSmartlingCredentialFlags(cmd, &o.userIdentifier, &o.userSecret, &o.userSecretEnv)
	_ = cmd.MarkFlagRequired("project-id")
}

func (o smartlingCredentialOptions) client(action string) (smartlingDiscoveryClient, string, error) {
	projectID := strings.TrimSpace(o.projectID)
	if projectID == "" {
		return nil, "", fmt.Errorf("%s: --project-id is required", action)
	}
	cfg, err := resolveSmartlingCLICredentials(o.userIdentifier, o.userSecret, o.userSecretEnv, action)
	if err != nil {
		return nil, "", err
	}
	cfg.ProjectID = projectID
	client, err := newSmartlingDiscoveryClient(cfg)
	return client, projectID, err
}

func writeSmartlingLocaleProgress(w io.Writer, rows []smartling.LocaleProgress) error {
	for _, row := range rows {
		if _, err := fmt.Fprintln(w, smartlingLocaleProgressLine(row)); err != nil {
			return err
		}
	}
	return nil
}

func smartlingLocaleProgressLine(row smartling.LocaleProgress) string {
	return fmt.Sprintf("locale=%s completed_strings=%d total_strings=%d completed_words=%d total_words=%d percent=%d", row.LocaleID, row.CompletedStrings, row.TotalStrings, row.CompletedWords, row.TotalWords, row.Percent)
}

func newSmartlingStatusCmd() *cobra.Command {
	const action = "smartling status"
	var o smartlingCredentialOptions
	var uriMask string
	var targetLocales []string
	var failIfIncomplete bool
	output := "text"
	cmd := &cobra.Command{
		Use:          "status",
		Short:        "show Smartling translation progress per locale across files",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client(action)
			if err != nil {
				return err
			}
			rows, err := client.GetProjectStatus(backgroundContext(), smartling.ProjectStatusInput{ProjectID: projectID, URIMask: strings.TrimSpace(uriMask)})
			if err != nil {
				return wrapSmartlingCommandError(action, err)
			}
			rows, err = selectTMSLocales(action, rows, targetLocales, func(row smartling.LocaleProgress) string { return row.LocaleID })
			if err != nil {
				return err
			}
			if err := writeTMSRows(cmd, output, rows, smartlingLocaleProgressLine); err != nil {
				return err
			}
			if !failIfIncomplete {
				return nil
			}
			return checkTMSComplete(action, rows, smartling.LocaleProgress.Complete)
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&uriMask, "uri-mask", "", "substring filter on file URI (not a glob)")
	cmd.Flags().StringSliceVarP(&targetLocales, "target-locale", "l", nil, "target locale(s) to include")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	cmd.Flags().BoolVar(&failIfIncomplete, "fail-if-incomplete", false, "exit non-zero unless every listed locale is fully translated")
	return cmd
}

func newSmartlingStringsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "strings",
		Short: "Smartling source string commands",
	}
	cmd.AddCommand(newSmartlingStringsListCmd())
	return cmd
}

func newSmartlingStringsListCmd() *cobra.Command {
	const action = "smartling strings list"
	var o smartlingCredentialOptions
	var fileURI string
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list source strings in one Smartling file",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client(action)
			if err != nil {
				return err
			}
			rows, err := client.ListSourceStrings(backgroundContext(), smartling.SourceStringListInput{ProjectID: projectID, FileURI: strings.TrimSpace(fileURI)})
			if err != nil {
				return wrapSmartlingCommandError(action, err)
			}
			return writeTMSRows(cmd, output, rows, func(row smartling.SourceString) string {
				return fmt.Sprintf("hashcode=%s key=%s text=%q", row.Hashcode, row.Key, row.Text)
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&fileURI, "file-uri", "", "exact Smartling file URI")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	_ = cmd.MarkFlagRequired("file-uri")
	return cmd
}
