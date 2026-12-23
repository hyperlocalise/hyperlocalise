package cmd

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/phrase"
	"github.com/spf13/cobra"
)

type phraseConnectionOptions struct {
	tokenEnv   string
	apiBaseURL string
}

func (o *phraseConnectionOptions) addFlags(cmd *cobra.Command) {
	cmd.Flags().StringVar(&o.tokenEnv, "token-env", "PHRASE_API_TOKEN", "environment variable containing the Phrase API token")
	cmd.Flags().StringVar(&o.apiBaseURL, "api-base-url", "", "Phrase API base URL")
}

func (o phraseConnectionOptions) client(action string) (*phrase.HTTPClient, string, error) {
	token, err := phraseAPIToken(action, o.tokenEnv)
	if err != nil {
		return nil, "", err
	}
	client, err := newPhraseStringsClient(o.apiBaseURL)
	return client, token, err
}

func (o phraseConnectionOptions) tmsClient(action string) (*phrase.HTTPClient, string, error) {
	token, err := phraseAPIToken(action, o.tokenEnv)
	if err != nil {
		return nil, "", err
	}
	client, err := phrase.NewTMSHTTPClientWithBaseURL(phrase.Config{}, o.apiBaseURL, &http.Client{Timeout: 30 * time.Second})
	return client, token, err
}

func newPhraseStringsClient(apiBaseURL string) (*phrase.HTTPClient, error) {
	return phrase.NewHTTPClientWithBaseURL(phrase.Config{}, apiBaseURL, &http.Client{Timeout: 30 * time.Second})
}

type phraseProjectOptions struct {
	phraseConnectionOptions
	configPath string
	projectID  string
}

func (o *phraseProjectOptions) addFlags(cmd *cobra.Command) {
	o.phraseConnectionOptions.addFlags(cmd)
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to .phrase.yml")
	cmd.Flags().StringVar(&o.projectID, "project-id", "", "Phrase project ID")
}

// client resolves the project, token and host from the flags and, unless --project-id is set
// without --config, from .phrase.yml.
func (o phraseProjectOptions) client(cmd *cobra.Command, action string) (*phrase.HTTPClient, phrase.ProjectInput, error) {
	in := phrase.ProjectInput{ProjectID: strings.TrimSpace(o.projectID)}
	apiBaseURL := strings.TrimSpace(o.apiBaseURL)
	var err error
	if shouldUsePhraseCLIConfig(o.configPath, in.ProjectID != "") {
		cfg, _, loadErr := phrase.LoadCLIConfig(o.configPath)
		if loadErr != nil {
			return nil, in, loadErr
		}
		if in.ProjectID == "" {
			in.ProjectID = strings.TrimSpace(cfg.ProjectID)
		}
		in.APIToken, err = phraseConfigAPIToken(cmd, cfg, o.tokenEnv, action)
		apiBaseURL = phraseConfigAPIBaseURL(cmd, cfg, o.apiBaseURL)
	} else {
		in.APIToken, err = phraseAPIToken(action, o.tokenEnv)
	}
	if err != nil {
		return nil, in, err
	}
	if in.ProjectID == "" {
		return nil, in, fmt.Errorf("%s: --project-id is required", action)
	}
	client, err := newPhraseStringsClient(apiBaseURL)
	return client, in, err
}

func newPhraseProjectsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "projects",
		Short: "Phrase project commands",
	}
	cmd.AddCommand(newPhraseProjectsListCmd())
	return cmd
}

func newPhraseProjectsListCmd() *cobra.Command {
	var o phraseConnectionOptions
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Phrase Strings projects the token can read",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, token, err := o.client("phrase projects list")
			if err != nil {
				return err
			}
			projects, err := client.ListProjects(backgroundContext(), token)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, projects, func(p phrase.ProjectListItem) string {
				return fmt.Sprintf("id=%s name=%s main_format=%s", p.ID, p.Name, p.MainFormat)
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newPhraseStatusCmd() *cobra.Command {
	const action = "phrase status"
	var o phraseProjectOptions
	var branch string
	var targetLocales []string
	var failIfIncomplete bool
	output := "text"
	cmd := &cobra.Command{
		Use:          "status",
		Short:        "show Phrase translation progress per locale",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, action)
			if err != nil {
				return err
			}
			in.Branch = branch
			rows, err := client.GetProjectStatus(backgroundContext(), phrase.ProjectStatusInput{ProjectInput: in, Locales: targetLocales})
			if err != nil {
				return err
			}
			if err := writeTMSRows(cmd, output, rows, func(row phrase.LocaleProgress) string {
				return fmt.Sprintf("locale=%s code=%s percent=%d keys=%d untranslated=%d unverified=%d", row.Name, row.Code, row.TranslationPercent, row.KeysTotal, row.KeysUntranslated, row.Unverified)
			}); err != nil {
				return err
			}
			if !failIfIncomplete {
				return nil
			}
			return checkTMSComplete(action, rows, phrase.LocaleProgress.Complete)
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&branch, "branch", "", "Phrase branch name")
	cmd.Flags().StringSliceVarP(&targetLocales, "target-locale", "l", nil, "locale ID(s), name(s), or code(s) to include")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	cmd.Flags().BoolVar(&failIfIncomplete, "fail-if-incomplete", false, "exit non-zero unless every listed locale is fully translated with no unverified translations")
	return cmd
}

func newPhraseBranchesCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "branches",
		Short: "Phrase branch commands",
	}
	cmd.AddCommand(newPhraseBranchesListCmd())
	cmd.AddCommand(newPhraseBranchesCreateCmd())
	cmd.AddCommand(newPhraseBranchesDeleteCmd())
	return cmd
}

func newPhraseBranchesListCmd() *cobra.Command {
	var o phraseProjectOptions
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Phrase project branches",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, "phrase branches list")
			if err != nil {
				return err
			}
			branches, err := client.ListBranches(backgroundContext(), in)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, branches, func(b phrase.Branch) string {
				return fmt.Sprintf("name=%s state=%s merged_at=%s", b.Name, b.State, b.MergedAt)
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newPhraseBranchesCreateCmd() *cobra.Command {
	var o phraseProjectOptions
	var name, base string
	cmd := &cobra.Command{
		Use:          "create",
		Short:        "create a Phrase project branch",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, "phrase branches create")
			if err != nil {
				return err
			}
			in.Branch = name
			branch, err := client.CreateBranch(backgroundContext(), in, base)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "name=%s state=%s\n", branch.Name, branch.State)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&name, "name", "", "branch name")
	cmd.Flags().StringVar(&base, "base", "", "branch to start from; omit for the main branch")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newPhraseBranchesDeleteCmd() *cobra.Command {
	const action = "phrase branches delete"
	var o phraseProjectOptions
	var name string
	var dryRun bool
	cmd := &cobra.Command{
		Use:          "delete",
		Short:        "delete a Phrase project branch",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, action)
			if err != nil {
				return err
			}
			in.Branch = strings.TrimSpace(name)
			if in.Branch == "" {
				return fmt.Errorf("%s: --name is required", action)
			}
			if dryRun {
				branches, err := client.ListBranches(backgroundContext(), in)
				if err != nil {
					return err
				}
				if !slices.ContainsFunc(branches, func(b phrase.Branch) bool { return b.Name == in.Branch }) {
					return fmt.Errorf("%s: branch %q not found", action, in.Branch)
				}
				_, err = fmt.Fprintf(cmd.OutOrStdout(), "dry-run action=phrase-branches-delete name=%s\n", in.Branch)
				return err
			}
			if err := client.DeleteBranch(backgroundContext(), in); err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "deleted name=%s\n", in.Branch)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&name, "name", "", "exact branch name")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "find the branch without deleting it")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newPhraseKeysCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "keys",
		Short: "Phrase key commands",
	}
	cmd.AddCommand(newPhraseKeysListCmd())
	return cmd
}

func newPhraseKeysListCmd() *cobra.Command {
	var o phraseProjectOptions
	var branch, query string
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list keys in a Phrase project",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, "phrase keys list")
			if err != nil {
				return err
			}
			in.Branch = branch
			keys, err := client.ListProjectKeys(backgroundContext(), phrase.KeyListInput{ProjectInput: in, Query: query})
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, keys, func(k phrase.KeyListItem) string {
				return fmt.Sprintf("id=%s key=%s plural=%t tags=%s", k.ID, k.Name, k.Plural, strings.Join(k.Tags, ","))
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&branch, "branch", "", "Phrase branch name")
	cmd.Flags().StringVar(&query, "query", "", "Phrase search query, for example \"name:home.* tags:web\"")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newPhraseUploadTranslationsCmd() *cobra.Command {
	const action = "phrase upload translations"
	var o phraseProjectOptions
	var upload phraseUploadSourcesOptions
	var targetLocale string
	cmd := &cobra.Command{
		Use:          "translations",
		Short:        "upload translated files for one locale to Phrase",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			locale, format := strings.TrimSpace(targetLocale), strings.TrimSpace(upload.format)
			if locale == "" {
				return fmt.Errorf("%s: --target-locale is required", action)
			}
			if format == "" {
				return fmt.Errorf("%s: --format is required", action)
			}
			files, err := validatePhraseUploadFiles(action, upload.files)
			if err != nil {
				return err
			}
			if upload.dryRun {
				_, err := fmt.Fprintf(cmd.OutOrStdout(), "dry-run action=phrase-upload-translations target_locale=%s format=%s files=%d\n", locale, format, len(files))
				return err
			}
			client, in, err := o.client(cmd, action)
			if err != nil {
				return err
			}
			for _, file := range files {
				result, err := client.UploadSourceFile(backgroundContext(), phrase.SourceUploadInput{
					ProjectID:          in.ProjectID,
					APIToken:           in.APIToken,
					LocaleID:           locale,
					FilePath:           file,
					FileFormat:         format,
					Branch:             strings.TrimSpace(upload.branch),
					Tags:               upload.tags,
					UpdateTranslations: upload.updateTranslations,
					SkipUploadTags:     upload.skipUploadTags,
				})
				if err != nil {
					return fmt.Errorf("%s: %w", action, err)
				}
				result, waitErr := waitForPhraseUploadIfRequested(cmd, client, action, in.APIToken, in.ProjectID, strings.TrimSpace(upload.branch), upload, result)
				if _, err := printPhraseUploadResult(cmd, file, result); err != nil {
					return err
				}
				if waitErr != nil {
					return waitErr
				}
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "action=phrase-upload-translations target_locale=%s processed=%d\n", locale, len(files))
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVarP(&targetLocale, "target-locale", "l", "", "Phrase target locale ID or name")
	cmd.Flags().StringArrayVarP(&upload.files, "file", "f", nil, "translated file path(s) to upload")
	cmd.Flags().StringVar(&upload.format, "format", "", "Phrase file format, for example json, yml, or strings")
	cmd.Flags().StringVar(&upload.branch, "branch", "", "Phrase branch name")
	cmd.Flags().StringSliceVar(&upload.tags, "tag", nil, "tag(s) to assign to uploaded keys")
	cmd.Flags().BoolVar(&upload.updateTranslations, "update-translations", false, "replace translations that already exist in Phrase")
	cmd.Flags().BoolVar(&upload.skipUploadTags, "skip-upload-tags", false, "do not create upload tags in Phrase")
	cmd.Flags().BoolVar(&upload.wait, "wait", false, "wait until each upload reaches a terminal state")
	cmd.Flags().DurationVar(&upload.waitTimeout, "wait-timeout", 10*time.Minute, "maximum time to wait for each upload when --wait is set")
	cmd.Flags().BoolVar(&upload.dryRun, "dry-run", false, "preview command without uploading files")
	return cmd
}

func newPhraseGlossaryListCmd() *cobra.Command {
	var o phraseConnectionOptions
	var accountID string
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Phrase glossaries on an account",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, token, err := o.client("phrase glossary list")
			if err != nil {
				return err
			}
			glossaries, err := client.ListGlossaries(backgroundContext(), accountID, token)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, glossaries, func(g phrase.GlossarySummary) string {
				return fmt.Sprintf("id=%s name=%s terms=%d", g.ID, g.Name, g.TermsCount)
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&accountID, "account-id", "", "Phrase account ID")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	_ = cmd.MarkFlagRequired("account-id")
	return cmd
}

func newPhraseGlossaryCreateCmd() *cobra.Command {
	var o phraseConnectionOptions
	var accountID, name string
	var projectIDs []string
	cmd := &cobra.Command{
		Use:          "create",
		Short:        "create an empty Phrase glossary",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, token, err := o.client("phrase glossary create")
			if err != nil {
				return err
			}
			glossary, err := client.CreateGlossary(backgroundContext(), accountID, token, name, projectIDs)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "id=%s name=%s\n", glossary.ID, glossary.Name)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&accountID, "account-id", "", "Phrase account ID")
	cmd.Flags().StringVar(&name, "name", "", "glossary name")
	cmd.Flags().StringSliceVar(&projectIDs, "project-id", nil, "Phrase project ID(s) to assign the glossary to")
	_ = cmd.MarkFlagRequired("account-id")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newPhraseGlossaryUploadCmd() *cobra.Command {
	const action = "phrase glossary upload"
	var o phraseConnectionOptions
	var in phrase.GlossaryUploadInput
	var input string
	cmd := &cobra.Command{
		Use:          "upload",
		Short:        "add new terms and translations from a CSV file to a Phrase glossary",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			file, err := openTMSInput(action, input)
			if err != nil {
				return err
			}
			defer func() { _ = file.Close() }()
			client, token, err := o.client(action)
			if err != nil {
				return err
			}
			in.APIToken = token
			result, err := client.UploadGlossaryCSV(backgroundContext(), in, file)
			if err != nil {
				if result.TermsCreated+result.TranslationsCreated > 0 {
					return fmt.Errorf("%w (%d terms and %d translations were created before the error; run the command again to add the rest)", err, result.TermsCreated, result.TranslationsCreated)
				}
				return err
			}
			prefix := ""
			if in.DryRun {
				prefix = "dry-run "
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "%saction=phrase-glossary-upload glossary_id=%s terms_created=%d translations_created=%d skipped=%d\n", prefix, strings.TrimSpace(in.GlossaryID), result.TermsCreated, result.TranslationsCreated, result.Skipped)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&in.AccountID, "account-id", "", "Phrase account ID")
	cmd.Flags().StringVar(&in.GlossaryID, "glossary-id", "", "Phrase glossary ID")
	cmd.Flags().StringVar(&input, "input", "", "path to a CSV file in the glossary download format")
	cmd.Flags().BoolVar(&in.DryRun, "dry-run", false, "count the new terms and translations without adding them")
	_ = cmd.MarkFlagRequired("account-id")
	_ = cmd.MarkFlagRequired("glossary-id")
	_ = cmd.MarkFlagRequired("input")
	return cmd
}

func newPhraseTranslationMemoryListCmd() *cobra.Command {
	var o phraseConnectionOptions
	var name string
	output := "text"
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list Phrase TMS translation memories",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, token, err := o.tmsClient("phrase tm list")
			if err != nil {
				return err
			}
			memories, err := client.ListTranslationMemories(backgroundContext(), token, name)
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, output, memories, func(m phrase.TranslationMemorySummary) string {
				return fmt.Sprintf("id=%s name=%s source_language=%s target_languages=%s", m.UID, m.Name, m.SourceLanguage, strings.Join(m.TargetLanguages, ","))
			})
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&name, "name", "", "filter by translation memory name")
	cmd.Flags().StringVar(&output, "output", output, "output format: text or json")
	return cmd
}

func newPhraseTranslationMemoryCreateCmd() *cobra.Command {
	var o phraseConnectionOptions
	var in phrase.TranslationMemoryCreateInput
	cmd := &cobra.Command{
		Use:          "create",
		Short:        "create an empty Phrase TMS translation memory",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, token, err := o.tmsClient("phrase tm create")
			if err != nil {
				return err
			}
			in.APIToken = token
			memory, err := client.CreateTranslationMemory(backgroundContext(), in)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "id=%s name=%s\n", memory.UID, memory.Name)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&in.Name, "name", "", "translation memory name")
	cmd.Flags().StringVar(&in.SourceLanguage, "source-language", "", "source language code")
	cmd.Flags().StringSliceVarP(&in.TargetLanguages, "target-language", "l", nil, "target language code(s)")
	cmd.Flags().StringVar(&in.Note, "note", "", "note to store on the translation memory")
	_ = cmd.MarkFlagRequired("name")
	_ = cmd.MarkFlagRequired("source-language")
	_ = cmd.MarkFlagRequired("target-language")
	return cmd
}

func newPhraseTranslationMemoryUploadCmd() *cobra.Command {
	const action = "phrase tm upload"
	var o phraseConnectionOptions
	var in phrase.TranslationMemoryUploadInput
	var wait bool
	var waitTimeout time.Duration
	cmd := &cobra.Command{
		Use:          "upload",
		Short:        "import a TMX file into a Phrase TMS translation memory",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if wait && waitTimeout <= 0 {
				return fmt.Errorf("%s: --wait-timeout must be greater than 0", action)
			}
			client, token, err := o.tmsClient(action)
			if err != nil {
				return err
			}
			in.APIToken = token
			importID, err := client.UploadTranslationMemoryTMX(backgroundContext(), in)
			if err != nil {
				return err
			}
			state := "started"
			if wait {
				ctx, cancel := context.WithTimeout(backgroundContext(), waitTimeout)
				defer cancel()
				if err := client.WaitForTranslationMemoryUpload(ctx, token, importID); err != nil {
					return err
				}
				state = "finished"
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "action=phrase-tm-upload tm_id=%s import_id=%s state=%s\n", strings.TrimSpace(in.TranslationMemoryID), importID, state)
			return err
		},
	}
	o.addFlags(cmd)
	cmd.Flags().StringVar(&in.TranslationMemoryID, "tm-id", "", "Phrase translation memory UID")
	cmd.Flags().StringVar(&in.FilePath, "input", "", "path to a TMX file")
	cmd.Flags().BoolVar(&wait, "wait", false, "wait until Phrase finishes the import")
	cmd.Flags().DurationVar(&waitTimeout, "wait-timeout", 10*time.Minute, "maximum time to wait when --wait is set")
	_ = cmd.MarkFlagRequired("tm-id")
	_ = cmd.MarkFlagRequired("input")
	return cmd
}
