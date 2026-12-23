package lokalise

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
)

// TaskTypeAutomaticTranslation is the task type that Lokalise completes with machine translation.
const TaskTypeAutomaticTranslation = "automatic_translation"

var (
	lokaliseTaskTypes          = []string{"translation", TaskTypeAutomaticTranslation, "lqa_by_ai", "review"}
	lokaliseTranslationEngines = []string{"ai", "deepl", "google"}
)

// ProjectBranch identifies a project and, optionally, one of its branches.
type ProjectBranch struct {
	ProjectID string
	Branch    string
}

// Task is one Lokalise project task.
type Task struct {
	ID        int64          `json:"task_id"`
	Title     string         `json:"title"`
	Status    string         `json:"status,omitempty"`
	Progress  int            `json:"progress"`
	Type      string         `json:"task_type,omitempty"`
	DueDate   string         `json:"due_date,omitempty"`
	Languages []TaskLanguage `json:"languages,omitempty"`
}

// TaskLanguage is one target language of a task.
type TaskLanguage struct {
	LanguageISO string `json:"language_iso"`
}

// TaskListInput filters the tasks of a project.
type TaskListInput struct {
	ProjectBranch
	Title    string
	Statuses []string
}

// TaskCreateInput describes a new task. Users and Groups are assigned to every language.
type TaskCreateInput struct {
	ProjectBranch
	Title       string
	Description string
	DueDate     string
	Type        string
	Engine      string
	KeyIDs      []int64
	Languages   []string
	Users       []int64
	Groups      []int64
}

// Screenshot is one Lokalise project screenshot.
type Screenshot struct {
	ID     int64    `json:"screenshot_id"`
	Title  string   `json:"title,omitempty"`
	URL    string   `json:"url,omitempty"`
	KeyIDs []int64  `json:"key_ids,omitempty"`
	Tags   []string `json:"screenshot_tags,omitempty"`
}

// ScreenshotUploadInput describes one image to upload.
type ScreenshotUploadInput struct {
	ProjectID   string
	FilePath    string
	Title       string
	Description string
	KeyIDs      []int64
	Tags        []string
	// OCR lets Lokalise link keys whose text it finds in the image.
	OCR bool
}

// Comment is one comment on a Lokalise key.
type Comment struct {
	ID      int64  `json:"comment_id"`
	KeyID   int64  `json:"key_id"`
	Text    string `json:"comment"`
	AddedBy string `json:"added_by_email,omitempty"`
	AddedAt string `json:"added_at,omitempty"`
}

func (c *HTTPClient) projectURL(in ProjectBranch, suffix string) string {
	return c.baseURL + "/projects/" + lokaliseProjectPathSegment(in.ProjectID, in.Branch) + suffix
}

func formatLokaliseID(id int64) string { return strconv.FormatInt(id, 10) }

// ListTasks returns the tasks that match the filters.
func (c *HTTPClient) ListTasks(ctx context.Context, in TaskListInput) ([]Task, error) {
	const action = "lokalise tasks list"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return nil, err
	}
	out := make([]Task, 0)
	err := listOffsetPages(action, lokaliseAdminPageLimit, func(query url.Values) (int, error) {
		if title := strings.TrimSpace(in.Title); title != "" {
			query.Set("filter_title", title)
		}
		if len(in.Statuses) > 0 {
			query.Set("filter_statuses", strings.Join(in.Statuses, ","))
		}
		var resp struct {
			Tasks []Task `json:"tasks"`
		}
		_, err := c.doLokaliseJSON(ctx, http.MethodGet, c.projectURL(in.ProjectBranch, "/tasks?"+query.Encode()), &resp)
		out = append(out, resp.Tasks...)
		return len(resp.Tasks), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (in TaskCreateInput) validate(action string) error {
	if strings.TrimSpace(in.Title) == "" {
		return fmt.Errorf("%s: title is required", action)
	}
	if len(in.KeyIDs) == 0 {
		return fmt.Errorf("%s: at least one key id is required", action)
	}
	if len(in.Languages) == 0 {
		return fmt.Errorf("%s: at least one language is required", action)
	}
	if in.Type != "" && !slices.Contains(lokaliseTaskTypes, in.Type) {
		return fmt.Errorf("%s: unknown task type %q; use one of %s", action, in.Type, strings.Join(lokaliseTaskTypes, ", "))
	}
	assigned := len(in.Users) > 0 || len(in.Groups) > 0
	if in.Type == TaskTypeAutomaticTranslation {
		if assigned {
			return fmt.Errorf("%s: an %s task cannot have users or groups", action, TaskTypeAutomaticTranslation)
		}
		if in.Engine != "" && !slices.Contains(lokaliseTranslationEngines, in.Engine) {
			return fmt.Errorf("%s: unknown translation engine %q; use one of %s", action, in.Engine, strings.Join(lokaliseTranslationEngines, ", "))
		}
		return nil
	}
	if in.Engine != "" {
		return fmt.Errorf("%s: a translation engine needs task type %s", action, TaskTypeAutomaticTranslation)
	}
	return nil
}

// CreateTask creates a task for the given keys and languages.
func (c *HTTPClient) CreateTask(ctx context.Context, in TaskCreateInput) (Task, error) {
	const action = "lokalise tasks create"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return Task{}, err
	}
	if err := in.validate(action); err != nil {
		return Task{}, err
	}
	type language struct {
		LanguageISO string  `json:"language_iso"`
		Users       []int64 `json:"users,omitempty"`
		Groups      []int64 `json:"groups,omitempty"`
	}
	payload := struct {
		Title       string     `json:"title"`
		Description string     `json:"description,omitempty"`
		DueDate     string     `json:"due_date,omitempty"`
		Keys        []int64    `json:"keys"`
		Languages   []language `json:"languages"`
		Type        string     `json:"task_type,omitempty"`
		Engine      string     `json:"translation_engine,omitempty"`
	}{
		Title: strings.TrimSpace(in.Title), Description: in.Description, DueDate: strings.TrimSpace(in.DueDate),
		Keys: in.KeyIDs, Type: in.Type, Engine: in.Engine,
	}
	for _, iso := range in.Languages {
		payload.Languages = append(payload.Languages, language{LanguageISO: strings.TrimSpace(iso), Users: in.Users, Groups: in.Groups})
	}
	var resp struct {
		Task Task `json:"task"`
	}
	if _, err := c.doLokaliseJSONBody(ctx, http.MethodPost, c.projectURL(in.ProjectBranch, "/tasks"), payload, &resp); err != nil {
		return Task{}, fmt.Errorf("%s: %w", action, err)
	}
	if resp.Task.ID == 0 {
		return Task{}, fmt.Errorf("%s: response has no task", action)
	}
	return resp.Task, nil
}

// CloseTask closes a task. Lokalise cannot reopen a closed task.
func (c *HTTPClient) CloseTask(ctx context.Context, in ProjectBranch, taskID int64) (Task, error) {
	const action = "lokalise tasks close"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return Task{}, err
	}
	if taskID <= 0 {
		return Task{}, fmt.Errorf("%s: task id must be positive", action)
	}
	var resp struct {
		Task Task `json:"task"`
	}
	endpoint := c.projectURL(in, "/tasks/"+formatLokaliseID(taskID))
	if _, err := c.doLokaliseJSONBody(ctx, http.MethodPut, endpoint, map[string]bool{"close_task": true}, &resp); err != nil {
		return Task{}, fmt.Errorf("%s: %w", action, err)
	}
	return resp.Task, nil
}

// deleteProjectItem deletes one item and checks the "<kind>_deleted" flag in the response.
func (c *HTTPClient) deleteProjectItem(ctx context.Context, in ProjectBranch, kind, path string, id int64) error {
	action := "lokalise " + kind + "s delete"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return err
	}
	if id <= 0 {
		return fmt.Errorf("%s: %s id must be positive", action, kind)
	}
	var resp map[string]json.RawMessage
	if _, err := c.doLokaliseJSON(ctx, http.MethodDelete, c.projectURL(in, path+"/"+formatLokaliseID(id)), &resp); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	var deleted bool
	if err := json.Unmarshal(resp[kind+"_deleted"], &deleted); err != nil || !deleted {
		return fmt.Errorf("%s: Lokalise did not delete %s %d", action, kind, id)
	}
	return nil
}

// DeleteTask deletes a task.
func (c *HTTPClient) DeleteTask(ctx context.Context, in ProjectBranch, taskID int64) error {
	return c.deleteProjectItem(ctx, in, "task", "/tasks", taskID)
}

// ListScreenshots returns every screenshot in the project.
func (c *HTTPClient) ListScreenshots(ctx context.Context, projectID string) ([]Screenshot, error) {
	const action = "lokalise screenshots list"
	if err := c.requireProject(action, projectID); err != nil {
		return nil, err
	}
	out := make([]Screenshot, 0)
	err := listOffsetPages(action, lokaliseAdminPageLimit, func(query url.Values) (int, error) {
		var resp struct {
			Screenshots []Screenshot `json:"screenshots"`
		}
		_, err := c.doLokaliseJSON(ctx, http.MethodGet, c.projectURL(ProjectBranch{ProjectID: projectID}, "/screenshots?"+query.Encode()), &resp)
		out = append(out, resp.Screenshots...)
		return len(resp.Screenshots), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// UploadScreenshot uploads one JPG or PNG image.
func (c *HTTPClient) UploadScreenshot(ctx context.Context, in ScreenshotUploadInput) (Screenshot, error) {
	const action = "lokalise screenshots upload"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return Screenshot{}, err
	}
	content, err := os.ReadFile(in.FilePath)
	if err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	mediaType := http.DetectContentType(content)
	if mediaType != "image/jpeg" && mediaType != "image/png" {
		return Screenshot{}, fmt.Errorf("%s: %q is not a JPG or PNG image", action, in.FilePath)
	}
	type screenshot struct {
		Data        string   `json:"data"`
		Title       string   `json:"title,omitempty"`
		Description string   `json:"description,omitempty"`
		OCR         bool     `json:"ocr"`
		KeyIDs      []int64  `json:"key_ids,omitempty"`
		Tags        []string `json:"tags,omitempty"`
	}
	payload := map[string][]screenshot{"screenshots": {{
		Data:  "data:" + mediaType + ";base64," + base64.StdEncoding.EncodeToString(content),
		Title: in.Title, Description: in.Description, OCR: in.OCR, KeyIDs: in.KeyIDs, Tags: in.Tags,
	}}}
	var resp struct {
		Screenshots []Screenshot    `json:"screenshots"`
		Errors      json.RawMessage `json:"errors"`
	}
	if _, err := c.doLokaliseJSONBody(ctx, http.MethodPost, c.projectURL(ProjectBranch{ProjectID: in.ProjectID}, "/screenshots"), payload, &resp); err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	if len(resp.Screenshots) == 0 {
		return Screenshot{}, fmt.Errorf("%s: Lokalise did not create the screenshot: %s", action, resp.Errors)
	}
	return resp.Screenshots[0], nil
}

// DeleteScreenshot deletes a screenshot.
func (c *HTTPClient) DeleteScreenshot(ctx context.Context, projectID string, screenshotID int64) error {
	return c.deleteProjectItem(ctx, ProjectBranch{ProjectID: projectID}, "screenshot", "/screenshots", screenshotID)
}

// ListComments returns the comments of one key, or of the whole project when keyID is 0.
func (c *HTTPClient) ListComments(ctx context.Context, in ProjectBranch, keyID int64) ([]Comment, error) {
	const action = "lokalise comments list"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return nil, err
	}
	path := "/comments?"
	if keyID > 0 {
		path = "/keys/" + formatLokaliseID(keyID) + path
	}
	out := make([]Comment, 0)
	err := listOffsetPages(action, lokaliseAdminPageLimit, func(query url.Values) (int, error) {
		var resp struct {
			Comments []Comment `json:"comments"`
		}
		_, err := c.doLokaliseJSON(ctx, http.MethodGet, c.projectURL(in, path+query.Encode()), &resp)
		out = append(out, resp.Comments...)
		return len(resp.Comments), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// CreateComment adds a comment to a key.
func (c *HTTPClient) CreateComment(ctx context.Context, in ProjectBranch, keyID int64, text string) (Comment, error) {
	const action = "lokalise comments create"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return Comment{}, err
	}
	if keyID <= 0 {
		return Comment{}, fmt.Errorf("%s: key id must be positive", action)
	}
	if strings.TrimSpace(text) == "" {
		return Comment{}, fmt.Errorf("%s: text is required", action)
	}
	payload := map[string][]map[string]string{"comments": {{"comment": text}}}
	var resp struct {
		Comments []Comment `json:"comments"`
	}
	if _, err := c.doLokaliseJSONBody(ctx, http.MethodPost, c.projectURL(in, "/keys/"+formatLokaliseID(keyID)+"/comments"), payload, &resp); err != nil {
		return Comment{}, fmt.Errorf("%s: %w", action, err)
	}
	if len(resp.Comments) == 0 {
		return Comment{}, fmt.Errorf("%s: response has no comment", action)
	}
	return resp.Comments[0], nil
}

// DeleteComment deletes a comment from a key.
func (c *HTTPClient) DeleteComment(ctx context.Context, in ProjectBranch, keyID, commentID int64) error {
	if keyID <= 0 {
		return fmt.Errorf("lokalise comments delete: key id must be positive")
	}
	return c.deleteProjectItem(ctx, in, "comment", "/keys/"+formatLokaliseID(keyID)+"/comments", commentID)
}
