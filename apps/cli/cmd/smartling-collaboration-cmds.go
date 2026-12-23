package cmd

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/smartling"
	"github.com/spf13/cobra"
)

type smartlingCall struct {
	ctx       context.Context
	cmd       *cobra.Command
	client    *smartling.HTTPClient
	projectID string
}

// newSmartlingProjectCmd returns a command that runs against one Smartling project.
func newSmartlingProjectCmd(use, short, action string, run func(smartlingCall) error) *cobra.Command {
	var o smartlingCredentialOptions
	cmd := &cobra.Command{
		Use:          use,
		Short:        short,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			cfg, err := resolveSmartlingCLICredentials(o.userIdentifier, o.userSecret, o.userSecretEnv, action)
			if err != nil {
				return err
			}
			client, err := smartling.NewHTTPClient(cfg)
			if err != nil {
				return err
			}
			return wrapSmartlingCommandError(action, run(smartlingCall{ctx: backgroundContext(), cmd: cmd, client: client, projectID: o.projectID}))
		},
	}
	o.addFlags(cmd)
	return cmd
}

func newSmartlingJobsCmd() *cobra.Command {
	return newTMSGroupCmd("jobs", "Smartling translation job commands",
		newSmartlingJobsListCmd(), newSmartlingJobsCreateCmd(), newSmartlingJobsAddFileCmd(),
		newSmartlingJobsAuthorizeCmd(), newSmartlingJobsCancelCmd())
}

func smartlingJobLine(j smartling.Job) string {
	return fmt.Sprintf("job_uid=%s name=%s status=%s due_date=%s locales=%s", j.UID, j.Name, j.Status, j.DueDate, strings.Join(j.TargetLocaleIDs, ","))
}

func newSmartlingJobsListCmd() *cobra.Command {
	var in smartling.JobListInput
	var output *string
	cmd := newSmartlingProjectCmd("list", "list jobs in a Smartling project", "smartling jobs list", func(c smartlingCall) error {
		in.ProjectID = c.projectID
		rows, err := c.client.ListJobs(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, smartlingJobLine)
	})
	cmd.Flags().StringVar(&in.Name, "name", "", "list only jobs with this name")
	cmd.Flags().StringSliceVar(&in.Statuses, "status", nil, "status(es) to include, for example IN_PROGRESS")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newSmartlingJobsCreateCmd() *cobra.Command {
	var in smartling.JobCreateInput
	cmd := newSmartlingProjectCmd("create", "create an empty job", "smartling jobs create", func(c smartlingCall) error {
		in.ProjectID = c.projectID
		job, err := c.client.CreateJob(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []smartling.Job{job}, smartlingJobLine)
	})
	cmd.Flags().StringVar(&in.Name, "name", "", "job name")
	cmd.Flags().StringVar(&in.Description, "description", "", "job description")
	cmd.Flags().StringVar(&in.DueDate, "due-date", "", "due date in UTC, for example 2026-01-31T17:00:00Z")
	cmd.Flags().StringVar(&in.ReferenceNumber, "reference-number", "", "your own reference for the job")
	cmd.Flags().StringSliceVarP(&in.TargetLocaleIDs, "target-locale", "l", nil, "target locale(s)")
	markTMSFlagsRequired(cmd, "name")
	return cmd
}

func newSmartlingJobsAddFileCmd() *cobra.Command {
	var in smartling.JobFileInput
	cmd := newSmartlingProjectCmd("add-file", "add an uploaded file to a job", "smartling jobs add-file", func(c smartlingCall) error {
		in.ProjectID = c.projectID
		result, err := c.client.AddJobFile(c.ctx, in)
		if err != nil {
			return err
		}
		if result.ProcessUID != "" {
			_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "job_uid=%s file_uri=%s state=accepted process_uid=%s\n", in.JobUID, in.FileURI, result.ProcessUID)
			return err
		}
		_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "job_uid=%s file_uri=%s state=added strings=%d\n", in.JobUID, in.FileURI, result.SuccessCount)
		return err
	})
	cmd.Flags().StringVar(&in.JobUID, "job-uid", "", "job UID")
	cmd.Flags().StringVar(&in.FileURI, "file-uri", "", "Smartling file URI")
	cmd.Flags().StringSliceVarP(&in.TargetLocaleIDs, "target-locale", "l", nil, "target locale(s); omit for the job's locales")
	markTMSFlagsRequired(cmd, "job-uid", "file-uri")
	return cmd
}

func newSmartlingJobsAuthorizeCmd() *cobra.Command {
	var uid string
	cmd := newSmartlingProjectCmd("authorize", "authorize a job so that translation starts", "smartling jobs authorize", func(c smartlingCall) error {
		if err := c.client.AuthorizeJob(c.ctx, c.projectID, uid); err != nil {
			return err
		}
		_, err := fmt.Fprintf(c.cmd.OutOrStdout(), "authorized job_uid=%s\n", uid)
		return err
	})
	cmd.Flags().StringVar(&uid, "job-uid", "", "job UID")
	markTMSFlagsRequired(cmd, "job-uid")
	return cmd
}

func newSmartlingJobsCancelCmd() *cobra.Command {
	const action = "smartling jobs cancel"
	var uid, reason string
	var dryRun bool
	cmd := newSmartlingProjectCmd("cancel", "cancel a job", action, func(c smartlingCall) error {
		if dryRun {
			jobs, err := c.client.ListJobs(c.ctx, smartling.JobListInput{ProjectID: c.projectID})
			if err != nil {
				return err
			}
			if !slices.ContainsFunc(jobs, func(j smartling.Job) bool { return j.UID == uid }) {
				return fmt.Errorf("%s: job %s not found", action, uid)
			}
			_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "dry-run action=smartling-jobs-cancel job_uid=%s\n", uid)
			return err
		}
		if err := c.client.CancelJob(c.ctx, c.projectID, uid, reason); err != nil {
			return err
		}
		_, err := fmt.Fprintf(c.cmd.OutOrStdout(), "cancelled job_uid=%s\n", uid)
		return err
	})
	cmd.Flags().StringVar(&uid, "job-uid", "", "job UID")
	cmd.Flags().StringVar(&reason, "reason", "", "reason shown in Smartling")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "check that the job exists without cancelling it")
	markTMSFlagsRequired(cmd, "job-uid")
	return cmd
}

func newSmartlingIssuesCmd() *cobra.Command {
	return newTMSGroupCmd("issues", "Smartling issue commands (comments on strings)",
		newSmartlingIssuesListCmd(), newSmartlingIssuesCreateCmd(), newSmartlingIssuesCommentCmd(),
		newSmartlingIssueStateCmd("resolve", "resolve an issue", "RESOLVED"),
		newSmartlingIssueStateCmd("reopen", "reopen a resolved issue", "OPENED"))
}

func smartlingIssueLine(i smartling.Issue) string {
	return fmt.Sprintf("issue_uid=%s state=%s type=%s subtype=%s hashcode=%s locale=%s text=%q", i.UID, i.State, i.Type, i.SubType, i.String.Hashcode, i.String.LocaleID, i.Text)
}

func newSmartlingIssuesListCmd() *cobra.Command {
	var in smartling.IssueListInput
	var output *string
	cmd := newSmartlingProjectCmd("list", "list issues in a Smartling project", "smartling issues list", func(c smartlingCall) error {
		in.ProjectID = c.projectID
		rows, err := c.client.ListIssues(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, smartlingIssueLine)
	})
	cmd.Flags().StringSliceVar(&in.States, "state", nil, "state(s) to include: OPENED, RESOLVED")
	cmd.Flags().StringSliceVar(&in.Hashcodes, "hashcode", nil, "list only issues on these string hashcode(s)")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newSmartlingIssuesCreateCmd() *cobra.Command {
	var in smartling.IssueCreateInput
	cmd := newSmartlingProjectCmd("create", "open an issue on a string", "smartling issues create", func(c smartlingCall) error {
		in.ProjectID = c.projectID
		issue, err := c.client.CreateIssue(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []smartling.Issue{issue}, smartlingIssueLine)
	})
	cmd.Flags().StringVar(&in.Text, "text", "", "issue text")
	cmd.Flags().StringVar(&in.Hashcode, "hashcode", "", "string hashcode; see smartling strings list")
	cmd.Flags().StringVarP(&in.LocaleID, "target-locale", "l", "", "locale of the string")
	cmd.Flags().StringVar(&in.Type, "type", "SOURCE", "issue type: SOURCE or TRANSLATION")
	cmd.Flags().StringVar(&in.SubType, "subtype", "CLARIFICATION", "issue subtype, for example CLARIFICATION or POOR_TRANSLATION")
	cmd.Flags().StringVar(&in.Severity, "severity", "", "severity: LOW, MEDIUM, or HIGH")
	markTMSFlagsRequired(cmd, "text", "hashcode", "target-locale")
	return cmd
}

func newSmartlingIssuesCommentCmd() *cobra.Command {
	var uid, text string
	cmd := newSmartlingProjectCmd("comment", "reply to an issue", "smartling issues comment", func(c smartlingCall) error {
		comment, err := c.client.CreateIssueComment(c.ctx, c.projectID, uid, text)
		if err != nil {
			return err
		}
		_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "comment_uid=%s issue_uid=%s\n", comment.UID, uid)
		return err
	})
	cmd.Flags().StringVar(&uid, "issue-uid", "", "issue UID")
	cmd.Flags().StringVar(&text, "text", "", "comment text")
	markTMSFlagsRequired(cmd, "issue-uid", "text")
	return cmd
}

func newSmartlingIssueStateCmd(use, short, state string) *cobra.Command {
	var uid string
	cmd := newSmartlingProjectCmd(use, short, "smartling issues "+use, func(c smartlingCall) error {
		if err := c.client.SetIssueState(c.ctx, c.projectID, uid, state); err != nil {
			return err
		}
		_, err := fmt.Fprintf(c.cmd.OutOrStdout(), "issue_uid=%s state=%s\n", uid, state)
		return err
	})
	cmd.Flags().StringVar(&uid, "issue-uid", "", "issue UID")
	markTMSFlagsRequired(cmd, "issue-uid")
	return cmd
}

func newSmartlingScreenshotsCmd() *cobra.Command {
	return newTMSGroupCmd("screenshots", "Smartling image context commands",
		newSmartlingScreenshotsListCmd(), newSmartlingScreenshotsUploadCmd(), newSmartlingScreenshotsDeleteCmd())
}

func smartlingScreenshotLine(s smartling.Screenshot) string {
	return fmt.Sprintf("context_uid=%s name=%s type=%s created=%s", s.UID, s.Name, s.Type, s.Created)
}

func newSmartlingScreenshotsListCmd() *cobra.Command {
	var name string
	var output *string
	cmd := newSmartlingProjectCmd("list", "list image contexts in a Smartling project", "smartling screenshots list", func(c smartlingCall) error {
		rows, err := c.client.ListScreenshots(c.ctx, c.projectID, name)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, smartlingScreenshotLine)
	})
	cmd.Flags().StringVar(&name, "name", "", "filter by context name")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newSmartlingScreenshotsUploadCmd() *cobra.Command {
	const action = "smartling screenshots upload"
	var in smartling.ScreenshotMatchInput
	var match bool
	cmd := newSmartlingProjectCmd("upload", "upload an image as visual context", action, func(c smartlingCall) error {
		if in.FileURI != "" && !match {
			return fmt.Errorf("%s: --file-uri needs --match", action)
		}
		in.ProjectID = c.projectID
		if match {
			processUID, err := c.client.UploadAndMatchScreenshot(c.ctx, in)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "state=accepted process_uid=%s\n", processUID)
			return err
		}
		row, err := c.client.UploadScreenshot(c.ctx, in.ScreenshotUploadInput)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []smartling.Screenshot{row}, smartlingScreenshotLine)
	})
	cmd.Flags().StringVar(&in.FilePath, "file", "", "path to the image")
	cmd.Flags().StringVar(&in.Name, "name", "", "context name; defaults to the file name")
	cmd.Flags().BoolVar(&match, "match", false, "link the image to the strings Smartling finds in it")
	cmd.Flags().StringVar(&in.FileURI, "file-uri", "", "with --match, only match strings of this Smartling file")
	markTMSFlagsRequired(cmd, "file")
	return cmd
}

func newSmartlingScreenshotsDeleteCmd() *cobra.Command {
	const action = "smartling screenshots delete"
	var uid string
	var dryRun bool
	cmd := newSmartlingProjectCmd("delete", "delete an image context", action, func(c smartlingCall) error {
		return tmsDelete[smartling.Screenshot, string]{
			action: action, id: uid, dryRun: dryRun,
			list:   func() ([]smartling.Screenshot, error) { return c.client.ListScreenshots(c.ctx, c.projectID, "") },
			idOf:   func(s smartling.Screenshot) string { return s.UID },
			delete: func() error { return c.client.DeleteScreenshot(c.ctx, c.projectID, uid) },
		}.run(c.cmd)
	})
	cmd.Flags().StringVar(&uid, "context-uid", "", "context UID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "context-uid")
	return cmd
}

func newSmartlingMTCmd() *cobra.Command {
	return newTMSGroupCmd("mt", "Smartling machine translation commands", newSmartlingMTTranslateCmd())
}

func newSmartlingMTTranslateCmd() *cobra.Command {
	const action = "smartling mt translate"
	var in smartling.MTInput
	var o smartlingCredentialOptions
	var texts []string
	var input string
	var output *string
	cmd := &cobra.Command{
		Use:          "translate",
		Short:        "machine translate texts without storing them in a project",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			items, err := smartlingMTItems(action, texts, input)
			if err != nil {
				return err
			}
			in.Items = items
			cfg, err := resolveSmartlingCLICredentials(o.userIdentifier, o.userSecret, o.userSecretEnv, action)
			if err != nil {
				return err
			}
			client, err := smartling.NewHTTPClient(cfg)
			if err != nil {
				return err
			}
			rows, err := client.MachineTranslate(backgroundContext(), in)
			if err != nil {
				return wrapSmartlingCommandError(action, err)
			}
			return writeTMSRows(cmd, *output, rows, func(row smartling.MTTranslation) string {
				return fmt.Sprintf("key=%s text=%q", row.Key, row.Text)
			})
		},
	}
	addSmartlingCredentialFlags(cmd, &o.userIdentifier, &o.userSecret, &o.userSecretEnv)
	cmd.Flags().StringVar(&in.AccountUID, "account-uid", "", "Smartling account UID")
	cmd.Flags().StringVar(&in.SourceLocaleID, "source-locale", "", "source locale")
	cmd.Flags().StringVarP(&in.TargetLocaleID, "target-locale", "l", "", "target locale")
	cmd.Flags().StringArrayVar(&texts, "text", nil, "text to translate; repeat for more")
	cmd.Flags().StringVar(&input, "input", "", "JSON file with one object of key and text pairs")
	output = addTMSOutputFlag(cmd)
	markTMSFlagsRequired(cmd, "account-uid", "source-locale", "target-locale")
	cmd.MarkFlagsMutuallyExclusive("text", "input")
	cmd.MarkFlagsOneRequired("text", "input")
	return cmd
}

// smartlingMTItems numbers --text values from 1, or reads the pairs in the --input file.
func smartlingMTItems(action string, texts []string, input string) ([]smartling.MTItem, error) {
	items := make([]smartling.MTItem, 0, len(texts))
	for i, text := range texts {
		items = append(items, smartling.MTItem{Key: strconv.Itoa(i + 1), SourceText: text})
	}
	if len(texts) > 0 {
		return items, nil
	}
	file, err := openTMSInput(action, input)
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()
	var pairs map[string]string
	if err := json.NewDecoder(file).Decode(&pairs); err != nil {
		return nil, fmt.Errorf("%s: %s must hold one JSON object of strings: %w", action, input, err)
	}
	for key, text := range pairs {
		items = append(items, smartling.MTItem{Key: key, SourceText: text})
	}
	slices.SortFunc(items, func(a, b smartling.MTItem) int { return strings.Compare(a.Key, b.Key) })
	return items, nil
}
