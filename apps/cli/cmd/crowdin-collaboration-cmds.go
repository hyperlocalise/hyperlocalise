package cmd

import (
	"context"
	"fmt"

	crowdinstorage "github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/crowdin"
	"github.com/spf13/cobra"
)

type crowdinCall struct {
	ctx    context.Context
	cmd    *cobra.Command
	client *crowdinstorage.HTTPClient
	cfg    crowdinstorage.Config
}

// newCrowdinProjectScopedCmd returns a command that runs against the project in crowdin.yml.
func newCrowdinProjectScopedCmd(use, short string, run func(crowdinCall) error) *cobra.Command {
	var o crowdinListOptions
	cmd := &cobra.Command{
		Use:          use,
		Short:        short,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			cfg, _, err := crowdinstorage.LoadClientConfig(o.configPath, o.identityPath)
			if err != nil {
				return err
			}
			client, err := crowdinstorage.NewHTTPClient(cfg)
			if err != nil {
				return err
			}
			return run(crowdinCall{ctx: cmd.Context(), cmd: cmd, client: client, cfg: cfg})
		},
	}
	cmd.Flags().StringVar(&o.configPath, "config", "", "path to crowdin.yml")
	cmd.Flags().StringVar(&o.identityPath, "identity", "", "path to Crowdin identity file")
	return cmd
}

func newCrowdinTaskCmd() *cobra.Command {
	return newTMSGroupCmd("task", "Crowdin task commands", newCrowdinTaskListCmd(), newCrowdinTaskCreateCmd(), newCrowdinTaskDeleteCmd())
}

func crowdinTaskLine(t crowdinstorage.Task) string {
	return fmt.Sprintf("id=%d title=%s status=%s language=%s percent=%d deadline=%s", t.ID, t.Title, t.Status, t.LanguageID, t.Percent, t.Deadline)
}

func newCrowdinTaskListCmd() *cobra.Command {
	var statuses []string
	var output *string
	cmd := newCrowdinProjectScopedCmd("list", "list tasks in a Crowdin project", func(c crowdinCall) error {
		rows, err := c.client.ListTasks(c.ctx, c.cfg.ProjectID, statuses)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, crowdinTaskLine)
	})
	cmd.Flags().StringSliceVar(&statuses, "status", nil, "status(es) to include: todo, in_progress, done, closed")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newCrowdinTaskCreateCmd() *cobra.Command {
	var in crowdinstorage.TaskCreateInput
	cmd := newCrowdinProjectScopedCmd("create", "create a translation or proofreading task", func(c crowdinCall) error {
		in.ProjectID = c.cfg.ProjectID
		if !c.cmd.Flags().Changed("branch") {
			in.Branch = c.cfg.Branch
		}
		task, err := c.client.CreateTask(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []crowdinstorage.Task{task}, crowdinTaskLine)
	})
	cmd.Flags().StringVar(&in.Title, "title", "", "task title")
	cmd.Flags().StringVarP(&in.Language, "language", "l", "", "target language")
	cmd.Flags().StringVar(&in.Type, "type", "translate", "task type: translate or proofread")
	cmd.Flags().StringVar(&in.Description, "description", "", "task description")
	cmd.Flags().StringVar(&in.Deadline, "deadline", "", "deadline in ISO 8601 format, for example 2026-01-31T17:00:00+00:00")
	cmd.Flags().StringSliceVar(&in.FilePaths, "file", nil, "Crowdin file path(s) to include")
	cmd.Flags().IntSliceVar(&in.StringIDs, "string-id", nil, "string ID(s) to include; see crowdin string list")
	cmd.Flags().StringVar(&in.Branch, "branch", "", "branch of the files, or the whole branch when no file or string is given")
	markTMSFlagsRequired(cmd, "title", "language")
	return cmd
}

func newCrowdinTaskDeleteCmd() *cobra.Command {
	const action = "crowdin task delete"
	var id int
	var dryRun bool
	cmd := newCrowdinProjectScopedCmd("delete", "delete a task", func(c crowdinCall) error {
		return tmsDelete[crowdinstorage.Task, int]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]crowdinstorage.Task, error) { return c.client.ListTasks(c.ctx, c.cfg.ProjectID, nil) },
			idOf:   func(t crowdinstorage.Task) int { return t.ID },
			delete: func() error { return c.client.DeleteTask(c.ctx, c.cfg.ProjectID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().IntVar(&id, "id", 0, "task ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "id")
	return cmd
}

func newCrowdinScreenshotCmd() *cobra.Command {
	return newTMSGroupCmd("screenshot", "Crowdin screenshot commands", newCrowdinScreenshotListCmd(), newCrowdinScreenshotUploadCmd(), newCrowdinScreenshotDeleteCmd())
}

func crowdinScreenshotLine(s crowdinstorage.Screenshot) string {
	return fmt.Sprintf("id=%d name=%s tags=%d", s.ID, s.Name, s.TagsCount)
}

func newCrowdinScreenshotListCmd() *cobra.Command {
	var output *string
	cmd := newCrowdinProjectScopedCmd("list", "list screenshots in a Crowdin project", func(c crowdinCall) error {
		rows, err := c.client.ListScreenshots(c.ctx, c.cfg.ProjectID)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, crowdinScreenshotLine)
	})
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newCrowdinScreenshotUploadCmd() *cobra.Command {
	in := crowdinstorage.ScreenshotUploadInput{}
	cmd := newCrowdinProjectScopedCmd("upload", "upload a JPEG, PNG, or GIF screenshot", func(c crowdinCall) error {
		in.ProjectID = c.cfg.ProjectID
		if !c.cmd.Flags().Changed("branch") {
			in.Branch = c.cfg.Branch
		}
		row, err := c.client.UploadScreenshot(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []crowdinstorage.Screenshot{row}, crowdinScreenshotLine)
	})
	cmd.Flags().StringVar(&in.ImagePath, "image", "", "path to the image")
	cmd.Flags().StringVar(&in.Name, "name", "", "screenshot name; defaults to the file name")
	cmd.Flags().BoolVar(&in.AutoTag, "auto-tag", false, "let Crowdin tag the strings it finds in the image")
	cmd.Flags().StringVar(&in.FilePath, "file", "", "with --auto-tag, only tag strings of this Crowdin file")
	cmd.Flags().StringVar(&in.Branch, "branch", "", "with --auto-tag, only tag strings of this branch")
	markTMSFlagsRequired(cmd, "image")
	return cmd
}

func newCrowdinScreenshotDeleteCmd() *cobra.Command {
	const action = "crowdin screenshot delete"
	var id int
	var dryRun bool
	cmd := newCrowdinProjectScopedCmd("delete", "delete a screenshot", func(c crowdinCall) error {
		return tmsDelete[crowdinstorage.Screenshot, int]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]crowdinstorage.Screenshot, error) { return c.client.ListScreenshots(c.ctx, c.cfg.ProjectID) },
			idOf:   func(s crowdinstorage.Screenshot) int { return s.ID },
			delete: func() error { return c.client.DeleteScreenshot(c.ctx, c.cfg.ProjectID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().IntVar(&id, "id", 0, "screenshot ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "id")
	return cmd
}

func newCrowdinCommentCmd() *cobra.Command {
	return newTMSGroupCmd("comment", "Crowdin string comment and issue commands", newCrowdinCommentListCmd(), newCrowdinCommentCreateCmd(), newCrowdinCommentDeleteCmd())
}

func crowdinCommentLine(c crowdinstorage.StringComment) string {
	return fmt.Sprintf("id=%d string_id=%d language=%s type=%s issue_type=%s issue_status=%s text=%q", c.ID, c.StringID, c.LanguageID, c.Type, c.IssueType, c.IssueStatus, c.Text)
}

func newCrowdinCommentListCmd() *cobra.Command {
	var in crowdinstorage.StringCommentListInput
	var output *string
	cmd := newCrowdinProjectScopedCmd("list", "list comments and issues on strings", func(c crowdinCall) error {
		in.ProjectID = c.cfg.ProjectID
		rows, err := c.client.ListStringComments(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, crowdinCommentLine)
	})
	cmd.Flags().IntVar(&in.StringID, "string-id", 0, "list only comments on this string")
	cmd.Flags().StringVar(&in.Type, "type", "", "list only this type: comment or issue")
	cmd.Flags().StringVar(&in.IssueStatus, "issue-status", "", "list only issues with this status: unresolved or resolved")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newCrowdinCommentCreateCmd() *cobra.Command {
	var in crowdinstorage.StringCommentCreateInput
	cmd := newCrowdinProjectScopedCmd("create", "add a comment or open an issue on a string", func(c crowdinCall) error {
		in.ProjectID = c.cfg.ProjectID
		row, err := c.client.CreateStringComment(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []crowdinstorage.StringComment{row}, crowdinCommentLine)
	})
	cmd.Flags().IntVar(&in.StringID, "string-id", 0, "string ID; see crowdin string list")
	cmd.Flags().StringVarP(&in.Language, "language", "l", "", "target language the comment is about")
	cmd.Flags().StringVar(&in.Text, "text", "", "comment text")
	cmd.Flags().StringVar(&in.Type, "type", "comment", "comment or issue")
	cmd.Flags().StringVar(&in.IssueType, "issue-type", "", "general_question, translation_mistake, context_request, or source_mistake")
	markTMSFlagsRequired(cmd, "string-id", "language", "text")
	return cmd
}

func newCrowdinCommentDeleteCmd() *cobra.Command {
	const action = "crowdin comment delete"
	var id int
	var dryRun bool
	cmd := newCrowdinProjectScopedCmd("delete", "delete a comment or issue", func(c crowdinCall) error {
		return tmsDelete[crowdinstorage.StringComment, int]{
			action: action, id: id, dryRun: dryRun,
			list: func() ([]crowdinstorage.StringComment, error) {
				return c.client.ListStringComments(c.ctx, crowdinstorage.StringCommentListInput{ProjectID: c.cfg.ProjectID})
			},
			idOf:   func(row crowdinstorage.StringComment) int { return row.ID },
			delete: func() error { return c.client.DeleteStringComment(c.ctx, c.cfg.ProjectID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().IntVar(&id, "id", 0, "comment ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "id")
	return cmd
}

func newCrowdinMTCmd() *cobra.Command {
	return newTMSGroupCmd("mt", "Crowdin machine translation engine commands", newCrowdinMTListCmd())
}

func newCrowdinMTListCmd() *cobra.Command {
	o := crowdinListOptions{output: "text"}
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list machine translation engines; use an ID with crowdin auto-translate --engine-id",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			cfg, err := crowdinstorage.LoadAccountConfig(o.configPath, o.identityPath)
			if err != nil {
				return err
			}
			client, err := crowdinstorage.NewHTTPClient(cfg)
			if err != nil {
				return err
			}
			rows, err := client.ListMTEngines(cmd.Context())
			if err != nil {
				return err
			}
			return writeTMSRows(cmd, o.output, rows, func(row crowdinstorage.MTEngine) string {
				return fmt.Sprintf("id=%d name=%s type=%s", row.ID, row.Name, row.Type)
			})
		},
	}
	addCrowdinListFlags(cmd, &o, false, false)
	return cmd
}
