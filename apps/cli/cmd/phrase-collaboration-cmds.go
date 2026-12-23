package cmd

import (
	"context"
	"fmt"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/phrase"
	"github.com/spf13/cobra"
)

type phraseCall struct {
	ctx    context.Context
	cmd    *cobra.Command
	client *phrase.HTTPClient
	in     phrase.ProjectInput
}

// newPhraseProjectCmd returns a command that runs against one Phrase Strings project. withBranch
// adds --branch.
func newPhraseProjectCmd(use, short, action string, withBranch bool, run func(phraseCall) error) *cobra.Command {
	var o phraseProjectOptions
	var branch string
	cmd := &cobra.Command{
		Use:          use,
		Short:        short,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, in, err := o.client(cmd, action)
			if err != nil {
				return err
			}
			in.Branch = branch
			return run(phraseCall{ctx: backgroundContext(), cmd: cmd, client: client, in: in})
		},
	}
	o.addFlags(cmd)
	if withBranch {
		cmd.Flags().StringVar(&branch, "branch", "", "Phrase branch name")
	}
	return cmd
}

func newPhraseJobsCmd() *cobra.Command {
	return newTMSGroupCmd("jobs", "Phrase job commands",
		newPhraseJobsListCmd(), newPhraseJobsCreateCmd(),
		newPhraseJobTransitionCmd("start", "start a draft job", (*phrase.HTTPClient).StartJob),
		newPhraseJobTransitionCmd("complete", "mark a job as completed", (*phrase.HTTPClient).CompleteJob),
		newPhraseJobsDeleteCmd())
}

func phraseJobLine(j phrase.Job) string {
	return fmt.Sprintf("id=%s name=%s state=%s due_date=%s", j.ID, j.Name, j.State, j.DueDate)
}

func newPhraseJobsListCmd() *cobra.Command {
	var state string
	var output *string
	cmd := newPhraseProjectCmd("list", "list jobs in a Phrase project", "phrase jobs list", true, func(c phraseCall) error {
		rows, err := c.client.ListJobs(c.ctx, c.in, state)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, phraseJobLine)
	})
	cmd.Flags().StringVar(&state, "state", "", "list only jobs in this state: draft, in_progress, or completed")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newPhraseJobsCreateCmd() *cobra.Command {
	const action = "phrase jobs create"
	var in phrase.JobCreateInput
	cmd := newPhraseProjectCmd("create", "create a draft job", action, true, func(c phraseCall) error {
		if in.DueDate != "" {
			if _, err := time.Parse(time.RFC3339, in.DueDate); err != nil {
				return fmt.Errorf("%s: --due-date must look like 2026-01-31T17:00:00Z", action)
			}
		}
		in.ProjectInput = c.in
		job, err := c.client.CreateJob(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []phrase.Job{job}, phraseJobLine)
	})
	cmd.Flags().StringVar(&in.Name, "name", "", "job name")
	cmd.Flags().StringVar(&in.Briefing, "briefing", "", "briefing for the translators")
	cmd.Flags().StringVar(&in.DueDate, "due-date", "", "due date in RFC 3339 format")
	cmd.Flags().StringVar(&in.TicketURL, "ticket-url", "", "URL of a related ticket")
	cmd.Flags().StringVar(&in.SourceLocaleID, "source-locale-id", "", "source locale ID")
	cmd.Flags().StringSliceVar(&in.TargetLocaleIDs, "target-locale-id", nil, "target locale ID(s); see phrase locales list")
	cmd.Flags().StringSliceVar(&in.Tags, "tag", nil, "add keys that have these tag(s)")
	cmd.Flags().StringSliceVar(&in.KeyIDs, "key-id", nil, "key ID(s) to add; see phrase keys list")
	cmd.Flags().BoolVar(&in.AutoTranslate, "autotranslate", false, "translate the job content automatically")
	markTMSFlagsRequired(cmd, "name")
	return cmd
}

func newPhraseJobTransitionCmd(use, short string, move func(*phrase.HTTPClient, context.Context, phrase.ProjectInput, string) (phrase.Job, error)) *cobra.Command {
	var id string
	cmd := newPhraseProjectCmd(use, short, "phrase jobs "+use, true, func(c phraseCall) error {
		job, err := move(c.client, c.ctx, c.in, id)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []phrase.Job{job}, phraseJobLine)
	})
	cmd.Flags().StringVar(&id, "job-id", "", "job ID")
	markTMSFlagsRequired(cmd, "job-id")
	return cmd
}

func newPhraseJobsDeleteCmd() *cobra.Command {
	const action = "phrase jobs delete"
	var id string
	var dryRun bool
	cmd := newPhraseProjectCmd("delete", "delete a job", action, true, func(c phraseCall) error {
		return tmsDelete[phrase.Job, string]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]phrase.Job, error) { return c.client.ListJobs(c.ctx, c.in, "") },
			idOf:   func(j phrase.Job) string { return j.ID },
			delete: func() error { return c.client.DeleteJob(c.ctx, c.in, id) },
		}.run(c.cmd)
	})
	cmd.Flags().StringVar(&id, "job-id", "", "job ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "job-id")
	return cmd
}

func newPhraseScreenshotsCmd() *cobra.Command {
	return newTMSGroupCmd("screenshots", "Phrase screenshot commands",
		newPhraseScreenshotsListCmd(), newPhraseScreenshotsUploadCmd(), newPhraseScreenshotsDeleteCmd())
}

func phraseScreenshotLine(s phrase.Screenshot) string {
	return fmt.Sprintf("id=%s name=%s markers=%d", s.ID, s.Name, s.Markers)
}

func newPhraseScreenshotsListCmd() *cobra.Command {
	var output *string
	cmd := newPhraseProjectCmd("list", "list screenshots in a Phrase project", "phrase screenshots list", true, func(c phraseCall) error {
		rows, err := c.client.ListScreenshots(c.ctx, c.in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, phraseScreenshotLine)
	})
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newPhraseScreenshotsUploadCmd() *cobra.Command {
	var in phrase.ScreenshotUploadInput
	cmd := newPhraseProjectCmd("upload", "upload a JPEG, GIF, or PNG screenshot of at most 10 MB", "phrase screenshots upload", true, func(c phraseCall) error {
		in.ProjectInput = c.in
		row, err := c.client.UploadScreenshot(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []phrase.Screenshot{row}, phraseScreenshotLine)
	})
	cmd.Flags().StringVar(&in.FilePath, "file", "", "path to the image")
	cmd.Flags().StringVar(&in.Name, "name", "", "screenshot name")
	cmd.Flags().StringVar(&in.Description, "description", "", "screenshot description")
	markTMSFlagsRequired(cmd, "file")
	return cmd
}

func newPhraseScreenshotsDeleteCmd() *cobra.Command {
	const action = "phrase screenshots delete"
	var id string
	var dryRun bool
	cmd := newPhraseProjectCmd("delete", "delete a screenshot", action, true, func(c phraseCall) error {
		return tmsDelete[phrase.Screenshot, string]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]phrase.Screenshot, error) { return c.client.ListScreenshots(c.ctx, c.in) },
			idOf:   func(s phrase.Screenshot) string { return s.ID },
			delete: func() error { return c.client.DeleteScreenshot(c.ctx, c.in, id) },
		}.run(c.cmd)
	})
	cmd.Flags().StringVar(&id, "screenshot-id", "", "screenshot ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "screenshot-id")
	return cmd
}

func newPhraseCommentsCmd() *cobra.Command {
	return newTMSGroupCmd("comments", "Phrase key comment commands",
		newPhraseCommentsListCmd(), newPhraseCommentsCreateCmd(), newPhraseCommentsDeleteCmd())
}

func phraseCommentLine(c phrase.Comment) string {
	return fmt.Sprintf("id=%s author=%s text=%q", c.ID, c.User.Username, c.Message)
}

func newPhraseCommentsListCmd() *cobra.Command {
	var keyID string
	var output *string
	cmd := newPhraseProjectCmd("list", "list comments on a key", "phrase comments list", true, func(c phraseCall) error {
		rows, err := c.client.ListComments(c.ctx, c.in, keyID)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, phraseCommentLine)
	})
	cmd.Flags().StringVar(&keyID, "key-id", "", "key ID; see phrase keys list")
	output = addTMSOutputFlag(cmd)
	markTMSFlagsRequired(cmd, "key-id")
	return cmd
}

func newPhraseCommentsCreateCmd() *cobra.Command {
	var keyID, text string
	var localeIDs []string
	cmd := newPhraseProjectCmd("create", "add a comment to a key", "phrase comments create", true, func(c phraseCall) error {
		row, err := c.client.CreateComment(c.ctx, c.in, keyID, text, localeIDs)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []phrase.Comment{row}, phraseCommentLine)
	})
	cmd.Flags().StringVar(&keyID, "key-id", "", "key ID; see phrase keys list")
	cmd.Flags().StringVar(&text, "text", "", "comment text")
	cmd.Flags().StringSliceVar(&localeIDs, "locale-id", nil, "locale ID(s) the comment is about")
	markTMSFlagsRequired(cmd, "key-id", "text")
	return cmd
}

func newPhraseCommentsDeleteCmd() *cobra.Command {
	const action = "phrase comments delete"
	var keyID, id string
	var dryRun bool
	cmd := newPhraseProjectCmd("delete", "delete a comment from a key", action, true, func(c phraseCall) error {
		return tmsDelete[phrase.Comment, string]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]phrase.Comment, error) { return c.client.ListComments(c.ctx, c.in, keyID) },
			idOf:   func(row phrase.Comment) string { return row.ID },
			delete: func() error { return c.client.DeleteComment(c.ctx, c.in, keyID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().StringVar(&keyID, "key-id", "", "key ID; see phrase keys list")
	cmd.Flags().StringVar(&id, "comment-id", "", "comment ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "key-id", "comment-id")
	return cmd
}

func newPhrasePreTranslateCmd() *cobra.Command {
	const action = "phrase pre-translate"
	var in phrase.PreTranslationInput
	var wait bool
	var waitTimeout, pollInterval time.Duration
	cmd := newPhraseProjectCmd("pre-translate", "pre-translate a locale, job, key, or upload with the project's settings", action, false, func(c phraseCall) error {
		if wait && waitTimeout <= 0 {
			return fmt.Errorf("%s: --wait-timeout must be greater than 0", action)
		}
		in.ProjectInput = c.in
		run, err := c.client.StartPreTranslation(c.ctx, in)
		if err != nil {
			return err
		}
		if wait {
			ctx, cancel := context.WithTimeout(c.ctx, waitTimeout)
			defer cancel()
			if run, err = c.client.WaitForPreTranslation(ctx, c.in, run, pollInterval); err != nil {
				return err
			}
		}
		_, err = fmt.Fprintf(c.cmd.OutOrStdout(), "id=%s status=%s\n", run.ID, run.Status)
		return err
	})
	cmd.Flags().StringVar(&in.Type, "type", "locale", "what to pre-translate: locale, job, translation_key, or upload")
	cmd.Flags().StringVar(&in.ID, "id", "", "ID of the locale, job, key, or upload")
	cmd.Flags().BoolVar(&wait, "wait", false, "wait until Phrase finishes")
	cmd.Flags().DurationVar(&waitTimeout, "wait-timeout", 10*time.Minute, "how long --wait waits")
	cmd.Flags().DurationVar(&pollInterval, "poll-interval", 2*time.Second, "time between status checks with --wait")
	markTMSFlagsRequired(cmd, "id")
	return cmd
}
