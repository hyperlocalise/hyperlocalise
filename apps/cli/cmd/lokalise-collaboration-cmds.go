package cmd

import (
	"context"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/lokalise"
	"github.com/spf13/cobra"
)

type lokaliseCall struct {
	ctx     context.Context
	cmd     *cobra.Command
	client  *lokalise.HTTPClient
	project lokalise.ProjectBranch
}

// newLokaliseProjectCmd returns a command that runs against one Lokalise project. withBranch
// adds --branch.
func newLokaliseProjectCmd(use, short, action string, withBranch bool, run func(lokaliseCall) error) *cobra.Command {
	var o lokaliseConnectionOptions
	var branch string
	cmd := &cobra.Command{
		Use:          use,
		Short:        short,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, projectID, err := o.client(action)
			if err != nil {
				return err
			}
			return run(lokaliseCall{
				ctx: lokaliseCommandContext(cmd), cmd: cmd, client: client,
				project: lokalise.ProjectBranch{ProjectID: projectID, Branch: branch},
			})
		},
	}
	o.addFlags(cmd)
	if withBranch {
		cmd.Flags().StringVar(&branch, "branch", "", "Lokalise branch name")
	}
	return cmd
}

func lokaliseTaskLine(t lokalise.Task) string {
	locales := make([]string, 0, len(t.Languages))
	for _, language := range t.Languages {
		locales = append(locales, language.LanguageISO)
	}
	return fmt.Sprintf("id=%d title=%s type=%s status=%s progress=%d locales=%s", t.ID, t.Title, t.Type, t.Status, t.Progress, strings.Join(locales, ","))
}

func newLokaliseTasksCmd() *cobra.Command {
	return newTMSGroupCmd("tasks", "Lokalise task commands",
		newLokaliseTasksListCmd(), newLokaliseTasksCreateCmd(), newLokaliseTasksCloseCmd(), newLokaliseTasksDeleteCmd())
}

func newLokaliseTasksListCmd() *cobra.Command {
	var in lokalise.TaskListInput
	var output *string
	cmd := newLokaliseProjectCmd("list", "list tasks in a Lokalise project", "lokalise tasks list", true, func(c lokaliseCall) error {
		in.ProjectBranch = c.project
		rows, err := c.client.ListTasks(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, lokaliseTaskLine)
	})
	cmd.Flags().StringVar(&in.Title, "title", "", "list only tasks with this title")
	cmd.Flags().StringSliceVar(&in.Statuses, "status", nil, "status(es) to include: created, queued, in_progress, completed")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newLokaliseTasksCreateCmd() *cobra.Command {
	var in lokalise.TaskCreateInput
	cmd := newLokaliseProjectCmd("create", "create a task, including automatic (machine) translation", "lokalise tasks create", true, func(c lokaliseCall) error {
		in.ProjectBranch = c.project
		task, err := c.client.CreateTask(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []lokalise.Task{task}, lokaliseTaskLine)
	})
	cmd.Flags().StringVar(&in.Title, "title", "", "task title")
	cmd.Flags().StringVar(&in.Description, "description", "", "task description")
	cmd.Flags().StringVar(&in.DueDate, "due-date", "", `due date as "YYYY-MM-DD HH:MM:SS"`)
	cmd.Flags().StringVar(&in.Type, "type", "translation", "task type: translation, automatic_translation, lqa_by_ai, or review")
	cmd.Flags().StringVar(&in.Engine, "engine", "", "engine for automatic_translation: ai, deepl, or google")
	cmd.Flags().Int64SliceVar(&in.KeyIDs, "key-id", nil, "key ID(s) to include; see lokalise keys list")
	cmd.Flags().StringSliceVarP(&in.Languages, "target-locale", "l", nil, "target locale(s)")
	cmd.Flags().Int64SliceVar(&in.Users, "user-id", nil, "user ID(s) to assign to every locale")
	cmd.Flags().Int64SliceVar(&in.Groups, "group-id", nil, "group ID(s) to assign to every locale")
	markTMSFlagsRequired(cmd, "title", "key-id", "target-locale")
	return cmd
}

func newLokaliseTasksCloseCmd() *cobra.Command {
	var id int64
	cmd := newLokaliseProjectCmd("close", "close a task; Lokalise cannot reopen it", "lokalise tasks close", true, func(c lokaliseCall) error {
		if _, err := c.client.CloseTask(c.ctx, c.project, id); err != nil {
			return err
		}
		_, err := fmt.Fprintf(c.cmd.OutOrStdout(), "closed id=%d\n", id)
		return err
	})
	cmd.Flags().Int64Var(&id, "task-id", 0, "task ID")
	markTMSFlagsRequired(cmd, "task-id")
	return cmd
}

func newLokaliseTasksDeleteCmd() *cobra.Command {
	const action = "lokalise tasks delete"
	var id int64
	var dryRun bool
	cmd := newLokaliseProjectCmd("delete", "delete a task", action, true, func(c lokaliseCall) error {
		return tmsDelete[lokalise.Task, int64]{
			action: action, id: id, dryRun: dryRun,
			list: func() ([]lokalise.Task, error) {
				return c.client.ListTasks(c.ctx, lokalise.TaskListInput{ProjectBranch: c.project})
			},
			idOf:   func(t lokalise.Task) int64 { return t.ID },
			delete: func() error { return c.client.DeleteTask(c.ctx, c.project, id) },
		}.run(c.cmd)
	})
	cmd.Flags().Int64Var(&id, "task-id", 0, "task ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "task-id")
	return cmd
}

func newLokaliseScreenshotsCmd() *cobra.Command {
	return newTMSGroupCmd("screenshots", "Lokalise screenshot commands",
		newLokaliseScreenshotsListCmd(), newLokaliseScreenshotsUploadCmd(), newLokaliseScreenshotsDeleteCmd())
}

func lokaliseScreenshotLine(s lokalise.Screenshot) string {
	return fmt.Sprintf("id=%d title=%s keys=%d", s.ID, s.Title, len(s.KeyIDs))
}

func newLokaliseScreenshotsListCmd() *cobra.Command {
	var output *string
	cmd := newLokaliseProjectCmd("list", "list screenshots in a Lokalise project", "lokalise screenshots list", false, func(c lokaliseCall) error {
		rows, err := c.client.ListScreenshots(c.ctx, c.project.ProjectID)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, lokaliseScreenshotLine)
	})
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newLokaliseScreenshotsUploadCmd() *cobra.Command {
	var in lokalise.ScreenshotUploadInput
	cmd := newLokaliseProjectCmd("upload", "upload a JPG or PNG screenshot", "lokalise screenshots upload", false, func(c lokaliseCall) error {
		in.ProjectID = c.project.ProjectID
		row, err := c.client.UploadScreenshot(c.ctx, in)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []lokalise.Screenshot{row}, lokaliseScreenshotLine)
	})
	cmd.Flags().StringVar(&in.FilePath, "file", "", "path to the image")
	cmd.Flags().StringVar(&in.Title, "title", "", "screenshot title")
	cmd.Flags().StringVar(&in.Description, "description", "", "screenshot description")
	cmd.Flags().Int64SliceVar(&in.KeyIDs, "key-id", nil, "key ID(s) to attach the screenshot to")
	cmd.Flags().StringSliceVar(&in.Tags, "tag", nil, "screenshot tag(s)")
	cmd.Flags().BoolVar(&in.OCR, "ocr", true, "let Lokalise attach keys whose text it finds in the image")
	markTMSFlagsRequired(cmd, "file")
	return cmd
}

func newLokaliseScreenshotsDeleteCmd() *cobra.Command {
	const action = "lokalise screenshots delete"
	var id int64
	var dryRun bool
	cmd := newLokaliseProjectCmd("delete", "delete a screenshot", action, false, func(c lokaliseCall) error {
		return tmsDelete[lokalise.Screenshot, int64]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]lokalise.Screenshot, error) { return c.client.ListScreenshots(c.ctx, c.project.ProjectID) },
			idOf:   func(s lokalise.Screenshot) int64 { return s.ID },
			delete: func() error { return c.client.DeleteScreenshot(c.ctx, c.project.ProjectID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().Int64Var(&id, "screenshot-id", 0, "screenshot ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "screenshot-id")
	return cmd
}

func newLokaliseCommentsCmd() *cobra.Command {
	return newTMSGroupCmd("comments", "Lokalise key comment commands",
		newLokaliseCommentsListCmd(), newLokaliseCommentsCreateCmd(), newLokaliseCommentsDeleteCmd())
}

func lokaliseCommentLine(c lokalise.Comment) string {
	return fmt.Sprintf("id=%d key_id=%d author=%s text=%q", c.ID, c.KeyID, c.AddedBy, c.Text)
}

func newLokaliseCommentsListCmd() *cobra.Command {
	var keyID int64
	var output *string
	cmd := newLokaliseProjectCmd("list", "list comments on keys", "lokalise comments list", true, func(c lokaliseCall) error {
		rows, err := c.client.ListComments(c.ctx, c.project, keyID)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, *output, rows, lokaliseCommentLine)
	})
	cmd.Flags().Int64Var(&keyID, "key-id", 0, "list only comments on this key")
	output = addTMSOutputFlag(cmd)
	return cmd
}

func newLokaliseCommentsCreateCmd() *cobra.Command {
	var keyID int64
	var text string
	cmd := newLokaliseProjectCmd("create", "add a comment to a key", "lokalise comments create", true, func(c lokaliseCall) error {
		row, err := c.client.CreateComment(c.ctx, c.project, keyID, text)
		if err != nil {
			return err
		}
		return writeTMSRows(c.cmd, "text", []lokalise.Comment{row}, lokaliseCommentLine)
	})
	cmd.Flags().Int64Var(&keyID, "key-id", 0, "key ID")
	cmd.Flags().StringVar(&text, "text", "", "comment text")
	markTMSFlagsRequired(cmd, "key-id", "text")
	return cmd
}

func newLokaliseCommentsDeleteCmd() *cobra.Command {
	const action = "lokalise comments delete"
	var keyID, id int64
	var dryRun bool
	cmd := newLokaliseProjectCmd("delete", "delete a comment from a key", action, true, func(c lokaliseCall) error {
		return tmsDelete[lokalise.Comment, int64]{
			action: action, id: id, dryRun: dryRun,
			list:   func() ([]lokalise.Comment, error) { return c.client.ListComments(c.ctx, c.project, keyID) },
			idOf:   func(row lokalise.Comment) int64 { return row.ID },
			delete: func() error { return c.client.DeleteComment(c.ctx, c.project, keyID, id) },
		}.run(c.cmd)
	})
	cmd.Flags().Int64Var(&keyID, "key-id", 0, "key ID")
	cmd.Flags().Int64Var(&id, "comment-id", 0, "comment ID")
	addTMSDryRunFlag(cmd, &dryRun)
	markTMSFlagsRequired(cmd, "key-id", "comment-id")
	return cmd
}
