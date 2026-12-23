package cmd

import (
	"context"
	"fmt"
	"strings"

	crowdinstorage "github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/crowdin"
	"github.com/spf13/cobra"
)

type crowdinAdminClient interface {
	ListProjects(context.Context) ([]crowdinstorage.ProjectSummary, error)
	FindBranch(context.Context, string, string) (crowdinstorage.Branch, error)
	DeleteBranch(context.Context, string, int) error
	CreateGlossary(context.Context, string, string) (crowdinstorage.GlossarySummary, error)
	CreateTranslationMemory(context.Context, string, string) (crowdinstorage.TranslationMemorySummary, error)
}

var newCrowdinAdminClient = func(cfg crowdinstorage.Config) (crowdinAdminClient, error) {
	return crowdinstorage.NewHTTPClient(cfg)
}

func newCrowdinProjectCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "project",
		Short: "Crowdin project commands",
	}
	cmd.AddCommand(newCrowdinProjectListCmd())
	return cmd
}

func newCrowdinProjectListCmd() *cobra.Command {
	o := crowdinListOptions{output: "text"}
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Crowdin projects the token can read",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, err := newCrowdinAccountClient(o)
			if err != nil {
				return err
			}
			rows, err := client.ListProjects(cmd.Context())
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, o.output, rows, func(p crowdinstorage.ProjectSummary) string {
				return fmt.Sprintf("id=%d name=%s identifier=%s source_language=%s target_languages=%s", p.ID, p.Name, p.Identifier, p.SourceLanguageID, strings.Join(p.TargetLanguageIDs, ","))
			})
		},
	}
	addCrowdinListFlags(cmd, &o, false, false)
	return cmd
}

func newCrowdinAccountClient(o crowdinListOptions) (crowdinAdminClient, error) {
	cfg, err := crowdinstorage.LoadAccountConfig(o.configPath, o.identityPath)
	if err != nil {
		return nil, err
	}
	return newCrowdinAdminClient(cfg)
}

func newCrowdinBranchDeleteCmd() *cobra.Command {
	var o crowdinListOptions
	var dryRun bool
	cmd := &cobra.Command{
		Use:          "delete",
		Short:        "delete a Crowdin project branch with its files and strings",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			cfg, _, err := crowdinstorage.LoadClientConfig(o.configPath, o.identityPath)
			if err != nil {
				return err
			}
			client, err := newCrowdinAdminClient(cfg)
			if err != nil {
				return err
			}
			branch, err := client.FindBranch(cmd.Context(), cfg.ProjectID, o.name)
			if err != nil {
				return err
			}
			if dryRun {
				_, err = fmt.Fprintf(cmd.OutOrStdout(), "dry-run action=crowdin-branch-delete id=%d name=%s\n", branch.ID, branch.Name)
				return err
			}
			if err := client.DeleteBranch(cmd.Context(), cfg.ProjectID, branch.ID); err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "deleted id=%d name=%s\n", branch.ID, branch.Name)
			return err
		},
	}
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to crowdin.yml")
	cmd.Flags().StringVar(&o.identityPath, "identity", "", "path to Crowdin identity file")
	cmd.Flags().StringVar(&o.name, "name", "", "exact Crowdin branch name; the branch in crowdin.yml is not used")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "find the branch without deleting it")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newCrowdinGlossaryCreateCmd() *cobra.Command {
	return newCrowdinResourceCreateCmd("glossary", func(cmd *cobra.Command, client crowdinAdminClient, name, language string) (int, string, error) {
		row, err := client.CreateGlossary(cmd.Context(), name, language)
		return row.ID, row.Name, err
	})
}

func newCrowdinTranslationMemoryCreateCmd() *cobra.Command {
	return newCrowdinResourceCreateCmd("translation memory", func(cmd *cobra.Command, client crowdinAdminClient, name, language string) (int, string, error) {
		row, err := client.CreateTranslationMemory(cmd.Context(), name, language)
		return row.ID, row.Name, err
	})
}

func newCrowdinResourceCreateCmd(resource string, create func(cmd *cobra.Command, client crowdinAdminClient, name, language string) (int, string, error)) *cobra.Command {
	var o crowdinListOptions
	var language string
	cmd := &cobra.Command{
		Use:          "create",
		Short:        "create an empty Crowdin " + resource,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, err := newCrowdinAccountClient(o)
			if err != nil {
				return err
			}
			id, name, err := create(cmd, client, o.name, language)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "id=%d name=%s\n", id, name)
			return err
		},
	}
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to crowdin.yml")
	cmd.Flags().StringVar(&o.identityPath, "identity", "", "path to Crowdin identity file")
	cmd.Flags().StringVar(&o.name, "name", "", "name of the new "+resource)
	cmd.Flags().StringVar(&language, "language", "", "default Crowdin language ID, for example en")
	_ = cmd.MarkFlagRequired("name")
	_ = cmd.MarkFlagRequired("language")
	return cmd
}
