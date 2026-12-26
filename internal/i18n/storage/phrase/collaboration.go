package phrase

import (
	"bytes"
	"context"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const maxPhraseScreenshotBytes = 10 << 20

var (
	phraseScreenshotTypes     = []string{"image/jpeg", "image/gif", "image/png"}
	phraseTranslatableTypes   = []string{"locale", "job", "translation_key", "upload"}
	preTranslationPollDefault = 2 * time.Second
)

// Job is one Phrase Strings job.
type Job struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	State     string `json:"state,omitempty"`
	DueDate   string `json:"due_date,omitempty"`
	Briefing  string `json:"briefing,omitempty"`
	TicketURL string `json:"ticket_url,omitempty"`
}

// JobCreateInput describes a new job. Phrase creates it as a draft.
type JobCreateInput struct {
	ProjectInput    `json:"-"`
	Name            string   `json:"name"`
	JobBranch       string   `json:"branch,omitempty"`
	SourceLocaleID  string   `json:"source_locale_id,omitempty"`
	Briefing        string   `json:"briefing,omitempty"`
	DueDate         string   `json:"due_date,omitempty"`
	TicketURL       string   `json:"ticket_url,omitempty"`
	Tags            []string `json:"tags,omitempty"`
	KeyIDs          []string `json:"translation_key_ids,omitempty"`
	TargetLocaleIDs []string `json:"target_locale_ids,omitempty"`
	AutoTranslate   bool     `json:"autotranslate,omitempty"`
}

// Screenshot is one Phrase Strings screenshot.
type Screenshot struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	URL         string `json:"screenshot_url,omitempty"`
	Markers     int    `json:"markers_count"`
}

// ScreenshotUploadInput describes one image to upload.
type ScreenshotUploadInput struct {
	ProjectInput
	FilePath    string
	Name        string
	Description string
}

// Comment is one comment on a Phrase key.
type Comment struct {
	ID        string `json:"id"`
	Message   string `json:"message"`
	CreatedAt string `json:"created_at,omitempty"`
	User      struct {
		Username string `json:"username,omitempty"`
	} `json:"user"`
}

// PreTranslationInput selects what Phrase should pre-translate.
type PreTranslationInput struct {
	ProjectInput
	// Type is locale, job, translation_key or upload, and ID is the ID of that item.
	Type string
	ID   string
}

// PreTranslation is one pre-translation run.
type PreTranslation struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	Error  string `json:"error,omitempty"`
}

func (in ProjectInput) token() string { return strings.TrimSpace(in.APIToken) }

func (in ProjectInput) branchPayload() map[string]any {
	payload := map[string]any{}
	if branch := strings.TrimSpace(in.Branch); branch != "" {
		payload["branch"] = branch
	}
	return payload
}

func (in ProjectInput) itemPath(collection, id string) string {
	return in.path("/" + collection + "/" + url.PathEscape(strings.TrimSpace(id)))
}

func requirePhraseID(action, kind, id string) error {
	if strings.TrimSpace(id) == "" {
		return fmt.Errorf("%s: %s id is required", action, kind)
	}
	return nil
}

func (c *HTTPClient) deleteProjectItem(ctx context.Context, action string, in ProjectInput, kind, path, id string) error {
	if err := in.validate(action); err != nil {
		return err
	}
	if err := requirePhraseID(action, kind, id); err != nil {
		return err
	}
	if query := in.branchQuery().Encode(); query != "" {
		path += "?" + query
	}
	if err := c.doJSON(ctx, http.MethodDelete, path, in.token(), nil, nil); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// ListJobs returns the project's jobs, optionally only those in one state.
func (c *HTTPClient) ListJobs(ctx context.Context, in ProjectInput, state string) ([]Job, error) {
	const action = "phrase jobs list"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	query := in.branchQuery()
	if state = strings.TrimSpace(state); state != "" {
		if !slices.Contains([]string{"draft", "in_progress", "completed"}, state) {
			return nil, fmt.Errorf("%s: unknown state %q; use draft, in_progress or completed", action, state)
		}
		query.Set("state", state)
	}
	jobs, err := listPages[Job](ctx, c, in.path("/jobs"), in.APIToken, query)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return jobs, nil
}

// CreateJob creates a draft job.
func (c *HTTPClient) CreateJob(ctx context.Context, in JobCreateInput) (Job, error) {
	const action = "phrase jobs create"
	if err := in.validate(action); err != nil {
		return Job{}, err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" {
		return Job{}, fmt.Errorf("%s: name is required", action)
	}
	in.JobBranch = strings.TrimSpace(in.Branch)
	var job Job
	if err := c.doJSON(ctx, http.MethodPost, in.path("/jobs"), in.token(), in, &job); err != nil {
		return Job{}, fmt.Errorf("%s: %w", action, err)
	}
	return job, nil
}

func (c *HTTPClient) moveJob(ctx context.Context, in ProjectInput, id, transition string) (Job, error) {
	action := "phrase jobs " + transition
	if err := in.validate(action); err != nil {
		return Job{}, err
	}
	if err := requirePhraseID(action, "job", id); err != nil {
		return Job{}, err
	}
	var job Job
	if err := c.doJSON(ctx, http.MethodPost, in.itemPath("jobs", id)+"/"+transition, in.token(), in.branchPayload(), &job); err != nil {
		return Job{}, fmt.Errorf("%s: %w", action, err)
	}
	return job, nil
}

// StartJob moves a draft job to in_progress.
func (c *HTTPClient) StartJob(ctx context.Context, in ProjectInput, id string) (Job, error) {
	return c.moveJob(ctx, in, id, "start")
}

// CompleteJob moves a job to completed.
func (c *HTTPClient) CompleteJob(ctx context.Context, in ProjectInput, id string) (Job, error) {
	return c.moveJob(ctx, in, id, "complete")
}

// DeleteJob deletes a job.
func (c *HTTPClient) DeleteJob(ctx context.Context, in ProjectInput, id string) error {
	return c.deleteProjectItem(ctx, "phrase jobs delete", in, "job", in.itemPath("jobs", id), id)
}

// ListScreenshots returns the project's screenshots.
func (c *HTTPClient) ListScreenshots(ctx context.Context, in ProjectInput) ([]Screenshot, error) {
	const action = "phrase screenshots list"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	rows, err := listPages[Screenshot](ctx, c, in.path("/screenshots"), in.APIToken, in.branchQuery())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return rows, nil
}

// UploadScreenshot uploads one JPEG, GIF or PNG image of at most 10 MB.
func (c *HTTPClient) UploadScreenshot(ctx context.Context, in ScreenshotUploadInput) (Screenshot, error) {
	const action = "phrase screenshots upload"
	if err := in.validate(action); err != nil {
		return Screenshot{}, err
	}
	content, err := os.ReadFile(in.FilePath)
	if err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	if !slices.Contains(phraseScreenshotTypes, http.DetectContentType(content)) {
		return Screenshot{}, fmt.Errorf("%s: %q is not a JPEG, GIF or PNG image", action, in.FilePath)
	}
	if len(content) > maxPhraseScreenshotBytes {
		return Screenshot{}, fmt.Errorf("%s: %q is larger than 10 MB", action, in.FilePath)
	}

	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	for _, field := range [][2]string{{"branch", in.Branch}, {"name", in.Name}, {"description", in.Description}} {
		if value := strings.TrimSpace(field[1]); value != "" {
			if err := form.WriteField(field[0], value); err != nil {
				return Screenshot{}, fmt.Errorf("%s: %w", action, err)
			}
		}
	}
	part, err := form.CreateFormFile("filename", filepath.Base(in.FilePath))
	if err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	if _, err := part.Write(content); err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	if err := form.Close(); err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, err)
	}
	var out Screenshot
	request := tmsapi.Request{Method: http.MethodPost, Path: in.path("/screenshots"), Body: body.Bytes(), ContentType: form.FormDataContentType()}
	if _, err := c.strings(in.APIToken).JSON(ctx, request, &out); err != nil {
		return Screenshot{}, fmt.Errorf("%s: %w", action, phraseRefusal(request.Method, request.Path, err))
	}
	return out, nil
}

// DeleteScreenshot deletes a screenshot.
func (c *HTTPClient) DeleteScreenshot(ctx context.Context, in ProjectInput, id string) error {
	return c.deleteProjectItem(ctx, "phrase screenshots delete", in, "screenshot", in.itemPath("screenshots", id), id)
}

// ListComments returns the comments of one key.
func (c *HTTPClient) ListComments(ctx context.Context, in ProjectInput, keyID string) ([]Comment, error) {
	const action = "phrase comments list"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	if err := requirePhraseID(action, "key", keyID); err != nil {
		return nil, err
	}
	rows, err := listPages[Comment](ctx, c, in.itemPath("keys", keyID)+"/comments", in.APIToken, in.branchQuery())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return rows, nil
}

// CreateComment adds a comment to a key, for the given locales or for all of them.
func (c *HTTPClient) CreateComment(ctx context.Context, in ProjectInput, keyID, message string, localeIDs []string) (Comment, error) {
	const action = "phrase comments create"
	if err := in.validate(action); err != nil {
		return Comment{}, err
	}
	if err := requirePhraseID(action, "key", keyID); err != nil {
		return Comment{}, err
	}
	if strings.TrimSpace(message) == "" {
		return Comment{}, fmt.Errorf("%s: message is required", action)
	}
	payload := in.branchPayload()
	payload["message"] = message
	if len(localeIDs) > 0 {
		payload["locale_ids"] = localeIDs
	}
	var out Comment
	if err := c.doJSON(ctx, http.MethodPost, in.itemPath("keys", keyID)+"/comments", in.token(), payload, &out); err != nil {
		return Comment{}, fmt.Errorf("%s: %w", action, err)
	}
	return out, nil
}

// DeleteComment deletes a comment from a key.
func (c *HTTPClient) DeleteComment(ctx context.Context, in ProjectInput, keyID, id string) error {
	const action = "phrase comments delete"
	if err := requirePhraseID(action, "key", keyID); err != nil {
		return err
	}
	return c.deleteProjectItem(ctx, action, in, "comment", in.itemPath("keys", keyID)+"/comments/"+url.PathEscape(strings.TrimSpace(id)), id)
}

// StartPreTranslation starts a pre-translation run with the project's pre-translation settings.
func (c *HTTPClient) StartPreTranslation(ctx context.Context, in PreTranslationInput) (PreTranslation, error) {
	const action = "phrase pre-translate"
	if err := in.validate(action); err != nil {
		return PreTranslation{}, err
	}
	if !slices.Contains(phraseTranslatableTypes, in.Type) {
		return PreTranslation{}, fmt.Errorf("%s: unknown type %q; use one of %s", action, in.Type, strings.Join(phraseTranslatableTypes, ", "))
	}
	if err := requirePhraseID(action, in.Type, in.ID); err != nil {
		return PreTranslation{}, err
	}
	payload := map[string]string{"translatable_type": in.Type, "translatable_id": strings.TrimSpace(in.ID)}
	var out PreTranslation
	if err := c.doJSON(ctx, http.MethodPost, in.path("/pre_translations"), in.token(), payload, &out); err != nil {
		return PreTranslation{}, fmt.Errorf("%s: %w", action, err)
	}
	if out.ID == "" {
		return PreTranslation{}, fmt.Errorf("%s: response has no pre-translation id", action)
	}
	return out, nil
}

// WaitForPreTranslation polls a run until it succeeds, fails or ctx ends.
func (c *HTTPClient) WaitForPreTranslation(ctx context.Context, in ProjectInput, run PreTranslation, interval time.Duration) (PreTranslation, error) {
	const action = "phrase pre-translate"
	if interval <= 0 {
		interval = preTranslationPollDefault
	}
	for {
		switch run.Status {
		case "success":
			return run, nil
		case "error":
			return run, fmt.Errorf("%s: run %s failed: %s", action, run.ID, run.Error)
		case "pending", "running":
		default:
			return run, fmt.Errorf("%s: run %s is in unknown state %q", action, run.ID, run.Status)
		}
		if err := tmsapi.Sleep(ctx, interval); err != nil {
			return run, fmt.Errorf("%s: run %s is still %s: %w", action, run.ID, run.Status, err)
		}
		var next PreTranslation
		if err := c.doJSON(ctx, http.MethodGet, in.itemPath("pre_translations", run.ID), in.token(), nil, &next); err != nil {
			return run, fmt.Errorf("%s: %w", action, err)
		}
		next.ID = run.ID
		run = next
	}
}
