package cmd

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/lokalise"
	"github.com/spf13/cobra"
)

type lokaliseConnectionOptions struct {
	configPath     string
	projectID      string
	tokenEnv       string
	apiBaseURL     string
	timeoutSeconds int
}

func (o *lokaliseConnectionOptions) addFlags(cmd *cobra.Command) {
	o.addAccountFlags(cmd)
	cmd.Flags().StringVar(&o.projectID, "project-id", "", "Lokalise project ID; overrides storage.config.projectID")
}

func (o *lokaliseConnectionOptions) addAccountFlags(cmd *cobra.Command) {
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to i18n.yml with storage.adapter=lokalise")
	cmd.Flags().StringVar(&o.tokenEnv, "token-env", "", "environment variable containing the Lokalise API token")
	cmd.Flags().StringVar(&o.apiBaseURL, "api-base-url", "", "Lokalise API base URL")
	cmd.Flags().IntVar(&o.timeoutSeconds, "timeout-seconds", 0, "HTTP timeout in seconds")
}

func (o lokaliseConnectionOptions) client(action string) (*lokalise.HTTPClient, string, error) {
	cfg, err := resolveLokaliseListConfig(o.configPath, o.projectID, o.tokenEnv, o.apiBaseURL, o.timeoutSeconds, action)
	if err != nil {
		return nil, "", err
	}
	client, err := lokalise.NewHTTPClient(cfg)
	return client, cfg.ProjectID, err
}

func (o lokaliseConnectionOptions) accountClient(action string) (*lokalise.HTTPClient, error) {
	cfg, err := resolveLokaliseAccountConfig(o.configPath, o.tokenEnv, o.apiBaseURL, o.timeoutSeconds, action)
	if err != nil {
		return nil, err
	}
	return lokalise.NewHTTPClient(cfg)
}

func newLokaliseProjectsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "projects",
		Short: "Lokalise project commands",
	}
	cmd.AddCommand(newLokaliseProjectsListCmd())
	return cmd
}

func newLokaliseProjectsListCmd() *cobra.Command {
	var o lokaliseConnectionOptions
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Lokalise projects the token can read",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, err := o.accountClient("lokalise projects list")
			if err != nil {
				return err
			}
			projects, err := client.ListProjects(lokaliseCommandContext(cmd))
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, projects, func(p lokalise.ProjectListItem) string {
				return fmt.Sprintf("id=%s name=%s base_language=%s", p.ProjectID, p.Name, p.BaseLanguageISO)
			})
		},
	}
	o.addAccountFlags(cmd)
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newLokaliseStatusCmd() *cobra.Command {
	const action = "lokalise status"
	var o lokaliseConnectionOptions
	var branch string
	var targetLocales []string
	var failIfIncomplete bool
	output := "text"
	cmd := &cobra.Command{
		Use:          "status",
		Short:        "show Lokalise translation progress per language",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client(action)
			if err != nil {
				return err
			}
			rows, err := client.GetProjectStatus(lokaliseCommandContext(cmd), lokalise.ProjectStatusInput{ProjectID: projectID, Branch: branch})
			if err != nil {
				return err
			}
			rows, err = selectTMSLocales(action, rows, targetLocales, func(row lokalise.LanguageProgress) string { return row.LanguageISO })
			if err != nil {
				return err
			}
			if err := writeTMSRows(cmd, output, rows, func(row lokalise.LanguageProgress) string {
				return fmt.Sprintf("locale=%s percent=%d words_to_do=%d", row.LanguageISO, row.Progress, row.WordsToDo)
			}); err != nil {
				return err
			}
			if !failIfIncomplete {
				return nil
			}
			return checkTMSComplete(action, rows, func(row lokalise.LanguageProgress) bool {
				return row.Progress >= 100 && row.WordsToDo == 0
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&branch, "branch", "", "Lokalise branch name")
	cmd.Flags().StringSliceVarP(&targetLocales, "target-locale", "l", nil, "target locale(s) to include")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	cmd.Flags().BoolVar(&failIfIncomplete, "fail-if-incomplete", false, "exit non-zero unless every listed language is fully translated")
	return cmd
}

func newLokaliseBranchesCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "branches",
		Short: "Lokalise branch commands",
	}
	cmd.AddCommand(newLokaliseBranchesListCmd())
	cmd.AddCommand(newLokaliseBranchesCreateCmd())
	cmd.AddCommand(newLokaliseBranchesDeleteCmd())
	return cmd
}

func newLokaliseBranchesListCmd() *cobra.Command {
	var o lokaliseConnectionOptions
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Lokalise project branches",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client("lokalise branches list")
			if err != nil {
				return err
			}
			branches, err := client.ListBranches(lokaliseCommandContext(cmd), projectID)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, branches, func(b lokalise.Branch) string {
				return fmt.Sprintf("id=%d name=%s", b.ID, b.Name)
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newLokaliseBranchesCreateCmd() *cobra.Command {
	var o lokaliseConnectionOptions
	var name string
	cmd := &cobra.Command{
		Use:          "create",
		Short:        "create a Lokalise project branch",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client("lokalise branches create")
			if err != nil {
				return err
			}
			branch, err := client.CreateBranch(lokaliseCommandContext(cmd), projectID, name)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "id=%d name=%s\n", branch.ID, branch.Name)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&name, "name", "", "branch name")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newLokaliseBranchesDeleteCmd() *cobra.Command {
	var o lokaliseConnectionOptions
	var name string
	var dryRun bool
	cmd := &cobra.Command{
		Use:          "delete",
		Short:        "delete a Lokalise project branch",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client("lokalise branches delete")
			if err != nil {
				return err
			}
			branch, err := client.FindBranch(lokaliseCommandContext(cmd), projectID, name)
			if err != nil {
				return err
			}
			if dryRun {
				_, err = fmt.Fprintf(cmd.OutOrStdout(), "dry-run action=lokalise-branches-delete id=%d name=%s\n", branch.ID, branch.Name)
				return err
			}
			if err := client.DeleteBranch(lokaliseCommandContext(cmd), projectID, branch.ID); err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "deleted id=%d name=%s\n", branch.ID, branch.Name)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&name, "name", "", "exact branch name")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "find the branch without deleting it")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newLokaliseKeysCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "keys",
		Short: "Lokalise key commands",
	}
	cmd.AddCommand(newLokaliseKeysListCmd())
	return cmd
}

// lokaliseKeyLine adds key.<platform> and filename.<platform> fields when platforms differ.
func lokaliseKeyLine(k lokalise.KeyListItem) string {
	var line strings.Builder
	fmt.Fprintf(&line, "id=%d key=%s filename=%s platforms=%s", k.ID, k.Name, k.Filename, strings.Join(k.Platforms, ","))
	for _, field := range []struct {
		name   string
		values map[string]string
	}{{"key", k.PlatformNames}, {"filename", k.PlatformFilenames}} {
		for _, platform := range slices.Sorted(maps.Keys(field.values)) {
			fmt.Fprintf(&line, " %s.%s=%s", field.name, platform, field.values[platform])
		}
	}
	return line.String()
}

func newLokaliseKeysListCmd() *cobra.Command {
	var o lokaliseConnectionOptions
	var in lokalise.KeyListInput
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list keys in a Lokalise project",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client("lokalise keys list")
			if err != nil {
				return err
			}
			in.ProjectID = projectID
			keys, err := client.ListProjectKeys(lokaliseCommandContext(cmd), in)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, keys, lokaliseKeyLine)
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&in.Branch, "branch", "", "Lokalise branch name")
	cmd.Flags().StringSliceVar(&in.Keys, "filter-key", nil, "exact key name(s) to include")
	cmd.Flags().StringSliceVar(&in.Filenames, "filter-filename", nil, "exact filename(s) to include")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newLokaliseGlossaryUploadCmd() *cobra.Command {
	const action = "lokalise glossary upload"
	var o lokaliseConnectionOptions
	var input string
	var dryRun bool
	cmd := &cobra.Command{
		Use:          "upload",
		Short:        "add new terms from a CSV file to the Lokalise glossary",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			file, err := openTMSInput(action, input)
			if err != nil {
				return err
			}
			defer func() { _ = file.Close() }()
			client, projectID, err := o.client(action)
			if err != nil {
				return err
			}
			result, err := client.UploadGlossaryCSV(lokaliseCommandContext(cmd), lokalise.GlossaryUploadInput{ProjectID: projectID, DryRun: dryRun}, file)
			if err != nil {
				if result.Created > 0 {
					return fmt.Errorf("%w (%d terms were created before the error; run the command again to add the rest)", err, result.Created)
				}
				return err
			}
			prefix := ""
			if dryRun {
				prefix = "dry-run "
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "%saction=lokalise-glossary-upload project_id=%s terms_created=%d skipped=%d\n", prefix, projectID, result.Created, result.Skipped)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&input, "input", "", "path to a CSV file in the glossary download format")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "count the new terms without adding them")
	_ = cmd.MarkFlagRequired("input")
	return cmd
}
