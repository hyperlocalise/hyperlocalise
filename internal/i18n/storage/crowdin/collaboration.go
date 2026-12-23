package crowdin

import (
	"context"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	sdkcrowdin "github.com/crowdin/crowdin-api-client-go/crowdin"
	"github.com/crowdin/crowdin-api-client-go/crowdin/model"
)

var (
	crowdinTaskTypes     = map[string]model.TaskType{"translate": model.TaskTypeTranslate, "proofread": model.TaskTypeProofread}
	crowdinTaskStatuses  = []string{"todo", "in_progress", "done", "closed"}
	crowdinCommentTypes  = []string{"comment", "issue"}
	crowdinIssueTypes    = []string{"general_question", "translation_mistake", "context_request", "source_mistake"}
	crowdinIssueStatuses = []string{"unresolved", "resolved"}
)

// Task is one Crowdin project task.
type Task struct {
	ID         int    `json:"id"`
	Title      string `json:"title"`
	Status     string `json:"status"`
	LanguageID string `json:"targetLanguageId"`
	Percent    int    `json:"percent"`
	Deadline   string `json:"deadline,omitempty"`
}

// TaskCreateInput describes a new translation or proofreading task. Its content is FilePaths,
// StringIDs, or the whole Branch when both are empty.
type TaskCreateInput struct {
	ProjectID   string
	Title       string
	Language    string
	Type        string
	Description string
	Deadline    string
	Branch      string
	FilePaths   []string
	StringIDs   []int
}

// Screenshot is one Crowdin project screenshot.
type Screenshot struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	URL       string `json:"url,omitempty"`
	TagsCount int    `json:"tagsCount"`
}

// ScreenshotUploadInput describes one image to upload. FilePath and Branch limit AutoTag.
type ScreenshotUploadInput struct {
	ProjectID string
	ImagePath string
	Name      string
	AutoTag   bool
	FilePath  string
	Branch    string
}

// StringComment is one comment or issue on a Crowdin string.
type StringComment struct {
	ID          int    `json:"id"`
	StringID    int    `json:"stringId"`
	LanguageID  string `json:"languageId"`
	Type        string `json:"type"`
	IssueType   string `json:"issueType,omitempty"`
	IssueStatus string `json:"issueStatus,omitempty"`
	Text        string `json:"text"`
}

// StringCommentListInput filters the comments of a project.
type StringCommentListInput struct {
	ProjectID   string
	StringID    int
	Type        string
	IssueStatus string
}

// StringCommentCreateInput describes a new comment or issue.
type StringCommentCreateInput struct {
	ProjectID string
	StringID  int
	Language  string
	Text      string
	Type      string
	IssueType string
}

// MTEngine is one machine translation engine on the account.
type MTEngine struct {
	ID        int      `json:"id"`
	Name      string   `json:"name"`
	Type      string   `json:"type"`
	Languages []string `json:"supportedLanguageIds,omitempty"`
}

func (c *HTTPClient) requireProjectID(action, projectID string) (int, error) {
	if c == nil || c.client == nil {
		return 0, fmt.Errorf("%s: client is nil", action)
	}
	id, err := parseProjectID(projectID)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", action, err)
	}
	return id, nil
}

func requireCrowdinOption(action, name, value string, allowed []string) error {
	if value != "" && !slices.Contains(allowed, value) {
		return fmt.Errorf("%s: unknown %s %q; use one of %s", action, name, value, strings.Join(allowed, ", "))
	}
	return nil
}

// listAllPages reads pages of a Crowdin collection until one is not full.
func listAllPages[S, T any](action string, fetch func(model.ListOptions) ([]*S, *sdkcrowdin.Response, error), convert func(*S) T) ([]T, error) {
	out := make([]T, 0)
	for offset := 0; ; offset += pageLimit {
		items, _, err := fetch(model.ListOptions{Limit: pageLimit, Offset: offset})
		if err != nil {
			return nil, fmt.Errorf("%s: %w", action, err)
		}
		for _, item := range items {
			if item != nil {
				out = append(out, convert(item))
			}
		}
		if len(items) < pageLimit {
			return out, nil
		}
	}
}

func (c *HTTPClient) resolveLanguageID(ctx context.Context, action, projectID, language string) (string, error) {
	if strings.TrimSpace(language) == "" {
		return "", fmt.Errorf("%s: language is required", action)
	}
	locales, err := c.ResolveLocales(ctx, projectID, []string{strings.TrimSpace(language)})
	if err != nil {
		return "", fmt.Errorf("%s: %w", action, err)
	}
	if len(locales) == 0 || locales[0].LanguageID == "" {
		return "", fmt.Errorf("%s: language %q not found in the project", action, language)
	}
	return locales[0].LanguageID, nil
}

func (c *HTTPClient) deleteItem(ctx context.Context, action, projectID string, id int, remove func(context.Context, int, int) (*sdkcrowdin.Response, error)) error {
	project, err := c.requireProjectID(action, projectID)
	if err != nil {
		return err
	}
	if id <= 0 {
		return fmt.Errorf("%s: id must be positive", action)
	}
	if _, err := remove(ctx, project, id); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

func newTask(t *model.Task) Task {
	return Task{ID: t.ID, Title: t.Title, Status: string(t.Status), LanguageID: t.TargetLanguageID, Percent: t.Progress.Percent, Deadline: t.Deadline}
}

// ListTasks returns the project's tasks, optionally only those with the given statuses.
func (c *HTTPClient) ListTasks(ctx context.Context, projectID string, statuses []string) ([]Task, error) {
	const action = "crowdin task list"
	project, err := c.requireProjectID(action, projectID)
	if err != nil {
		return nil, err
	}
	opts := &model.TasksListOptions{}
	for _, status := range statuses {
		if err := requireCrowdinOption(action, "status", status, crowdinTaskStatuses); err != nil {
			return nil, err
		}
		opts.Status = append(opts.Status, model.TaskStatus(status))
	}
	return listAllPages(action, func(page model.ListOptions) ([]*model.Task, *sdkcrowdin.Response, error) {
		opts.ListOptions = page
		return c.client.Tasks.List(ctx, project, opts)
	}, newTask)
}

// CreateTask creates a translation or proofreading task for project members.
func (c *HTTPClient) CreateTask(ctx context.Context, in TaskCreateInput) (Task, error) {
	const action = "crowdin task create"
	project, err := c.requireProjectID(action, in.ProjectID)
	if err != nil {
		return Task{}, err
	}
	taskType, ok := crowdinTaskTypes[in.Type]
	if !ok {
		return Task{}, fmt.Errorf("%s: unknown type %q; use translate or proofread", action, in.Type)
	}
	branch := strings.TrimSpace(in.Branch)
	if len(in.FilePaths) > 0 && len(in.StringIDs) > 0 {
		return Task{}, fmt.Errorf("%s: use files or string ids, not both", action)
	}
	if len(in.FilePaths) == 0 && len(in.StringIDs) == 0 && branch == "" {
		return Task{}, fmt.Errorf("%s: a file, string id or branch is required", action)
	}
	req := &model.TaskCreateForm{
		Title: strings.TrimSpace(in.Title), Type: &taskType, StringIDs: in.StringIDs,
		Description: in.Description, Deadline: strings.TrimSpace(in.Deadline),
	}
	if req.Title == "" {
		return Task{}, fmt.Errorf("%s: title is required", action)
	}
	if req.LanguageID, err = c.resolveLanguageID(ctx, action, in.ProjectID, in.Language); err != nil {
		return Task{}, err
	}
	for _, path := range in.FilePaths {
		file, err := c.ResolveProjectFile(ctx, in.ProjectID, branch, path)
		if err != nil {
			return Task{}, fmt.Errorf("%s: %w", action, err)
		}
		req.FileIDs = append(req.FileIDs, file.ID)
	}
	if len(req.FileIDs) == 0 && len(req.StringIDs) == 0 {
		branchID, err := c.ResolveBranch(ctx, in.ProjectID, branch)
		if err != nil {
			return Task{}, fmt.Errorf("%s: %w", action, err)
		}
		req.BranchIDs = []int{branchID}
	}
	task, _, err := c.client.Tasks.Add(ctx, project, req)
	if err != nil {
		return Task{}, fmt.Errorf("%s: %w", action, err)
	}
	if task == nil {
		return Task{}, fmt.Errorf("%s: empty response", action)
	}
	return newTask(task), nil
}

// DeleteTask deletes a task.
func (c *HTTPClient) DeleteTask(ctx context.Context, projectID string, taskID int) error {
	return c.deleteItem(ctx, "crowdin task delete", projectID, taskID, func(ctx context.Context, project, id int) (*sdkcrowdin.Response, error) {
		return c.client.Tasks.Delete(ctx, project, id)
	})
}

func newScreenshot(s *model.Screenshot) Screenshot {
	return Screenshot{ID: s.ID, Name: s.Name, URL: s.WebURL, TagsCount: s.TagsCount}
}

// ListScreenshots returns every screenshot in the project.
func (c *HTTPClient) ListScreenshots(ctx context.Context, projectID string) ([]Screenshot, error) {
	const action = "crowdin screenshot list"
	project, err := c.requireProjectID(action, projectID)
	if err != nil {
		return nil, err
	}
	return listAllPages(action, func(page model.ListOptions) ([]*model.Screenshot, *sdkcrowdin.Response, error) {
		return c.client.Screenshots.ListScreenshots(ctx, project, &model.ScreenshotListOptions{ListOptions: page})
	}, newScreenshot)
}

// UploadScreenshot uploads one JPEG, PNG or GIF image.
func (c *HTTPClient) UploadScreenshot(ctx context.Context, in ScreenshotUploadInput) (Screenshot, error) {
	const action = "crowdin screenshot upload"
	project, err := c.requireProjectID(action, in.ProjectID)
	if err != nil {
		return Screenshot{}, err
	}
	switch strings.ToLower(filepath.Ext(in.ImagePath)) {
	case ".jpeg", ".jpg", ".png", ".gif":
	default:
		return Screenshot{}, fmt.Errorf("%s: %q must be a .jpg, .jpeg, .png or .gif file", action, in.ImagePath)
	}
	req := &model.ScreenshotAddRequest{Name: strings.TrimSpace(in.Name)}
	if req.Name == "" {
		req.Name = filepath.Base(in.ImagePath)
	}
	filePath, branch := strings.TrimSpace(in.FilePath), strings.TrimSpace(in.Branch)
	if in.AutoTag {
		req.AutoTag = &in.AutoTag
		switch {
		case filePath != "":
			file, err := c.ResolveProjectFile(ctx, in.ProjectID, branch, filePath)
			if err != nil {
				return Screenshot{}, fmt.Errorf("%s: %w", action, err)
			}
			req.FileID = file.ID
		case branch != "":
			if req.BranchID, err = c.ResolveBranch(ctx, in.ProjectID, branch); err != nil {
				return Screenshot{}, fmt.Errorf("%s: %w", action, err)
			}
		}
	} else if filePath != "" {
		return Screenshot{}, fmt.Errorf("%s: a file can only be used with auto-tag", action)
	}
	if req.StorageID, err = c.uploadStorage(ctx, in.ImagePath); err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	screenshot, _, err := c.client.Screenshots.AddScreenshot(ctx, project, req)
	if err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	if screenshot == nil {
		return Screenshot{}, fmt.Errorf("%s: empty response", action)
	}
	return newScreenshot(screenshot), nil
}

// DeleteScreenshot deletes a screenshot.
func (c *HTTPClient) DeleteScreenshot(ctx context.Context, projectID string, screenshotID int) error {
	return c.deleteItem(ctx, "crowdin screenshot delete", projectID, screenshotID, func(ctx context.Context, project, id int) (*sdkcrowdin.Response, error) {
		return c.client.Screenshots.DeleteScreenshot(ctx, project, id)
	})
}

func newStringComment(s *model.StringComment) StringComment {
	return StringComment{ID: s.ID, StringID: s.StringID, LanguageID: s.LanguageID, Type: s.Type, IssueType: s.IssueType, IssueStatus: s.IssueStatus, Text: s.Text}
}

// ListStringComments returns the comments and issues that match the filters.
func (c *HTTPClient) ListStringComments(ctx context.Context, in StringCommentListInput) ([]StringComment, error) {
	const action = "crowdin comment list"
	project, err := c.requireProjectID(action, in.ProjectID)
	if err != nil {
		return nil, err
	}
	if err := requireCrowdinOption(action, "type", in.Type, crowdinCommentTypes); err != nil {
		return nil, err
	}
	if err := requireCrowdinOption(action, "issue status", in.IssueStatus, crowdinIssueStatuses); err != nil {
		return nil, err
	}
	if in.IssueStatus != "" && in.Type == "comment" {
		return nil, fmt.Errorf("%s: an issue status needs type issue", action)
	}
	return listAllPages(action, func(page model.ListOptions) ([]*model.StringComment, *sdkcrowdin.Response, error) {
		return c.client.StringComments.List(ctx, project, &model.StringCommentsListOptions{
			StringID: in.StringID, Type: in.Type, IssueStatus: in.IssueStatus, ListOptions: page,
		})
	}, newStringComment)
}

// CreateStringComment adds a comment or opens an issue on a string.
func (c *HTTPClient) CreateStringComment(ctx context.Context, in StringCommentCreateInput) (StringComment, error) {
	const action = "crowdin comment create"
	project, err := c.requireProjectID(action, in.ProjectID)
	if err != nil {
		return StringComment{}, err
	}
	if in.StringID <= 0 {
		return StringComment{}, fmt.Errorf("%s: string id must be positive", action)
	}
	if strings.TrimSpace(in.Text) == "" {
		return StringComment{}, fmt.Errorf("%s: text is required", action)
	}
	if in.Type == "" {
		in.Type = "comment"
	}
	if err := requireCrowdinOption(action, "type", in.Type, crowdinCommentTypes); err != nil {
		return StringComment{}, err
	}
	if err := requireCrowdinOption(action, "issue type", in.IssueType, crowdinIssueTypes); err != nil {
		return StringComment{}, err
	}
	if in.IssueType != "" && in.Type != "issue" {
		return StringComment{}, fmt.Errorf("%s: an issue type needs type issue", action)
	}
	languageID, err := c.resolveLanguageID(ctx, action, in.ProjectID, in.Language)
	if err != nil {
		return StringComment{}, err
	}
	comment, _, err := c.client.StringComments.Add(ctx, project, &model.StringCommentsAddRequest{
		Text: in.Text, StringID: in.StringID, TargetLanguageID: languageID, Type: in.Type, IssueType: in.IssueType,
	})
	if err != nil {
		return StringComment{}, fmt.Errorf("%s: %w", action, err)
	}
	if comment == nil {
		return StringComment{}, fmt.Errorf("%s: empty response", action)
	}
	return newStringComment(comment), nil
}

// DeleteStringComment deletes a comment or issue.
func (c *HTTPClient) DeleteStringComment(ctx context.Context, projectID string, commentID int) error {
	return c.deleteItem(ctx, "crowdin comment delete", projectID, commentID, func(ctx context.Context, project, id int) (*sdkcrowdin.Response, error) {
		return c.client.StringComments.Delete(ctx, project, id)
	})
}

// ListMTEngines returns the machine translation engines the token can use.
func (c *HTTPClient) ListMTEngines(ctx context.Context) ([]MTEngine, error) {
	const action = "crowdin mt list"
	if c == nil || c.client == nil {
		return nil, fmt.Errorf("%s: client is nil", action)
	}
	return listAllPages(action, func(page model.ListOptions) ([]*model.MachineTranslation, *sdkcrowdin.Response, error) {
		return c.client.MachineTranslationEngines.ListMT(ctx, &model.MTListOptions{ListOptions: page})
	}, func(mt *model.MachineTranslation) MTEngine {
		return MTEngine{ID: mt.ID, Name: mt.Name, Type: mt.Type, Languages: mt.SupportedLanguageIDs}
	})
}
