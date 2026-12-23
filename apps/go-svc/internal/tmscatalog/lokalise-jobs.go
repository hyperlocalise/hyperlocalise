package tmscatalog

import (
	"context"
	"errors"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Lokalise tasks as the web's live job list reads them. Lokalise answers dates
// twice, as "2006-01-02 15:04:05 (Etc/UTC)" and as a Unix timestamp; the
// timestamp is preferred.

const (
	lokaliseTaskPageLimit         = 500
	lokaliseCommentPageLimit      = 500
	lokaliseOpenTaskStatuses      = "created,queued,in_progress"
	lokaliseCompletedTaskWindow   = 30 * 24 * time.Hour
	lokaliseCompletedTaskMaxPages = 2
	lokaliseTimeLayout            = "2006-01-02 15:04:05 (Etc/UTC)"
	jobTimeLayout                 = "2006-01-02T15:04:05.000Z"
)

type lokaliseTask struct {
	TaskID               int64                  `json:"task_id"`
	Title                string                 `json:"title"`
	Description          *string                `json:"description"`
	Status               string                 `json:"status"`
	Progress             float64                `json:"progress"`
	TaskType             string                 `json:"task_type"`
	DueDate              *string                `json:"due_date"`
	DueDateTimestamp     *int64                 `json:"due_date_timestamp"`
	SourceLanguageISO    *string                `json:"source_language_iso"`
	KeysCount            int                    `json:"keys_count"`
	WordsCount           int                    `json:"words_count"`
	CreatedAt            *string                `json:"created_at"`
	CreatedAtTimestamp   *int64                 `json:"created_at_timestamp"`
	CompletedAt          *string                `json:"completed_at"`
	CompletedAtTimestamp *int64                 `json:"completed_at_timestamp"`
	Languages            []lokaliseTaskLanguage `json:"languages"`
}

type lokaliseTaskLanguage struct {
	LanguageISO  string  `json:"language_iso"`
	LanguageName string  `json:"language_name"`
	Status       string  `json:"status"`
	Progress     float64 `json:"progress"`
	Keys         []int64 `json:"keys"`
	Users        []struct {
		UserID   int64  `json:"user_id"`
		Email    string `json:"email"`
		Fullname string `json:"fullname"`
	} `json:"users"`
}

type lokaliseComment struct {
	CommentID        int64   `json:"comment_id"`
	KeyID            int64   `json:"key_id"`
	Comment          string  `json:"comment"`
	AddedBy          *int64  `json:"added_by"`
	AddedByEmail     string  `json:"added_by_email"`
	AddedAt          *string `json:"added_at"`
	AddedAtTimestamp *int64  `json:"added_at_timestamp"`
}

type lokaliseKeyTranslation struct {
	LanguageISO  string       `json:"language_iso"`
	Translation  lokaliseText `json:"translation"`
	IsReviewed   bool         `json:"is_reviewed"`
	IsUnverified bool         `json:"is_unverified"`
}

func (l *lokalise) UsesPerUserAuth() bool {
	return false
}

func (l *lokalise) GetUser(context.Context) (*User, error) {
	return &User{}, nil
}

// ListTasks lists every open task and those completed in the last 30 days.
// Lokalise can't filter by completion date, so completed tasks are read two
// pages deep at most.
func (l *lokalise) ListTasks(ctx context.Context, projectID string, _ TaskListOptions) ([]Task, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("lokalise: invalid project id")
	}
	open, err := l.tasks(ctx, projectID, lokaliseOpenTaskStatuses, 0)
	if err != nil {
		return nil, err
	}
	completed, err := l.tasks(ctx, projectID, "completed", lokaliseCompletedTaskMaxPages)
	if err != nil {
		return nil, err
	}
	cutoff := time.Now().Add(-lokaliseCompletedTaskWindow)
	out := make([]Task, 0, len(open))
	seen := map[int64]bool{}
	for _, task := range open {
		if !seen[task.TaskID] {
			seen[task.TaskID] = true
			out = append(out, mapLokaliseTask(projectID, task))
		}
	}
	for _, task := range completed {
		completedAt := lokaliseTime(task.CompletedAtTimestamp, task.CompletedAt)
		if seen[task.TaskID] || completedAt == nil || completedAt.Before(cutoff) {
			continue
		}
		seen[task.TaskID] = true
		out = append(out, mapLokaliseTask(projectID, task))
	}
	return out, nil
}

// tasks pages through tasks in the given statuses, maxPages deep (0 for all).
func (l *lokalise) tasks(ctx context.Context, projectID, statuses string, maxPages int) ([]lokaliseTask, error) {
	tasks := []lokaliseTask{}
	for page := 1; maxPages == 0 || page <= maxPages; page++ {
		params := url.Values{}
		params.Set("page", strconv.Itoa(page))
		params.Set("limit", strconv.Itoa(lokaliseTaskPageLimit))
		params.Set("filter_statuses", statuses)
		var body struct {
			Tasks []lokaliseTask `json:"tasks"`
		}
		if _, err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/tasks?"+params.Encode(), &body); err != nil {
			return nil, err
		}
		tasks = append(tasks, body.Tasks...)
		if len(body.Tasks) < lokaliseTaskPageLimit {
			break
		}
	}
	return tasks, nil
}

func (l *lokalise) ListUserTasks(ctx context.Context, projectID string, options TaskListOptions) ([]Task, error) {
	if strings.TrimSpace(projectID) == "" {
		return []Task{}, nil
	}
	return l.ListTasks(ctx, projectID, options)
}

func (l *lokalise) GetTask(ctx context.Context, projectID, taskID string) (*Task, error) {
	projectID = strings.TrimSpace(projectID)
	raw, err := l.task(ctx, projectID, taskID)
	if err != nil || raw == nil {
		return nil, err
	}
	task := mapLokaliseTask(projectID, *raw)
	return &task, nil
}

// task returns nil when the project has no such task.
func (l *lokalise) task(ctx context.Context, projectID, taskID string) (*lokaliseTask, error) {
	id, err := strconv.ParseInt(strings.TrimSpace(taskID), 10, 64)
	if projectID == "" || err != nil || id <= 0 {
		return nil, nil
	}
	var body struct {
		Task *lokaliseTask `json:"task"`
	}
	if _, err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/tasks/"+strconv.FormatInt(id, 10), &body); err != nil {
		var providerErr *ProviderError
		if errors.As(err, &providerErr) && providerErr.Status == http.StatusNotFound {
			return nil, nil
		}
		return nil, err
	}
	return body.Task, nil
}

func (l *lokalise) CreateTask(context.Context, string, CreateTask) (*Task, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Creating jobs is not supported for Lokalise"}
}

func (l *lokalise) UpdateTask(context.Context, string, string, TaskUpdate) (*Task, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Editing jobs is not supported for Lokalise"}
}

func (l *lokalise) DeleteTask(context.Context, string, string) error {
	return &ProviderError{Status: http.StatusNotImplemented, Message: "Deleting jobs is not supported for Lokalise"}
}

func (l *lokalise) ListMembers(context.Context, string) ([]Member, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Listing project members is not supported for Lokalise"}
}

func (l *lokalise) ListTaskComments(ctx context.Context, projectID, taskID string) ([]TaskComment, error) {
	task, err := l.task(ctx, strings.TrimSpace(projectID), taskID)
	if err != nil || task == nil {
		return nil, err
	}
	comments, err := l.taskKeyComments(ctx, projectID, task)
	if err != nil {
		return nil, err
	}
	out := make([]TaskComment, len(comments))
	for index, comment := range comments {
		userID := firstNonBlank(comment.AddedByEmail, "unknown")
		if comment.AddedBy != nil {
			userID = strconv.FormatInt(*comment.AddedBy, 10)
		}
		addedAt := deref(lokaliseTimestamp(comment.AddedAtTimestamp, comment.AddedAt))
		out[index] = TaskComment{
			ID:        strconv.FormatInt(comment.CommentID, 10),
			UserID:    userID,
			TaskID:    strconv.FormatInt(task.TaskID, 10),
			Text:      strings.TrimSpace(comment.Comment),
			CreatedAt: addedAt,
			UpdatedAt: addedAt,
		}
	}
	return out, nil
}

// taskKeyComments: Lokalise comments belong to keys, so a task's comments are
// those on its keys. They are read from the project's comment list, because one
// request per key would run into Lokalise's rate limit on larger tasks.
func (l *lokalise) taskKeyComments(ctx context.Context, projectID string, task *lokaliseTask) ([]lokaliseComment, error) {
	keys := map[int64]bool{}
	for _, language := range task.Languages {
		for _, key := range language.Keys {
			keys[key] = true
		}
	}
	comments := []lokaliseComment{}
	if len(keys) == 0 {
		return comments, nil
	}
	for page := 1; ; page++ {
		var body struct {
			Comments []lokaliseComment `json:"comments"`
		}
		path := "/projects/" + url.PathEscape(strings.TrimSpace(projectID)) + "/comments?page=" + strconv.Itoa(page) + "&limit=" + strconv.Itoa(lokaliseCommentPageLimit)
		if _, err := l.get(ctx, path, &body); err != nil {
			return nil, err
		}
		for _, comment := range body.Comments {
			if keys[comment.KeyID] {
				comments = append(comments, comment)
			}
		}
		if len(body.Comments) < lokaliseCommentPageLimit {
			return comments, nil
		}
	}
}

// LocaleReadiness counts the project's visible keys per language: translated
// when there is text, approved when that text is also reviewed and verified.
func (l *lokalise) LocaleReadiness(ctx context.Context, projectID, languageID string) (map[string]LocaleReadiness, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("lokalise: invalid project id")
	}
	languages, err := l.languages(ctx, projectID)
	if err != nil {
		return nil, err
	}
	keys, err := l.keys(ctx, projectID, true, 0)
	if err != nil {
		return nil, err
	}
	languageID = strings.TrimSpace(languageID)
	out := map[string]LocaleReadiness{}
	for _, language := range languages {
		locale := strings.TrimSpace(language.LangISO)
		if locale == "" || (languageID != "" && locale != languageID) {
			continue
		}
		counts := Counts{}
		for _, key := range keys {
			if key.IsArchived || key.IsHidden {
				continue
			}
			counts.Total++
			for _, translation := range key.Translations {
				if !strings.EqualFold(strings.TrimSpace(translation.LanguageISO), locale) {
					continue
				}
				if strings.TrimSpace(string(translation.Translation)) != "" {
					counts.Translated++
					if translation.IsReviewed && !translation.IsUnverified {
						counts.Approved++
					}
				}
				break
			}
		}
		out[locale] = LocaleReadiness{
			TranslationProgress: percentOf(counts.Translated, counts.Total),
			ApprovalProgress:    percentOf(counts.Approved, counts.Total),
			Words:               counts,
			Phrases:             counts,
		}
	}
	return out, nil
}

func percentOf(part, total int) int {
	if total <= 0 {
		return 0
	}
	return int(math.Round(float64(part) * 100 / float64(total)))
}

func mapLokaliseTask(projectID string, task lokaliseTask) Task {
	taskID := strconv.FormatInt(task.TaskID, 10)
	targets := []string{}
	assigned := []string{}
	assigneeIDs := []string{}
	seenUsers := map[string]bool{}
	languages := make([]map[string]any, 0, len(task.Languages))
	for _, language := range task.Languages {
		iso := strings.TrimSpace(language.LanguageISO)
		if iso != "" {
			targets = append(targets, iso)
		}
		for _, user := range language.Users {
			label := firstNonBlank(user.Fullname, user.Email)
			if label == "" || seenUsers[label] {
				continue
			}
			seenUsers[label] = true
			assigned = append(assigned, label)
			// Email is what a workspace member is matched on for their own jobs.
			if email := strings.TrimSpace(user.Email); email != "" {
				assigneeIDs = append(assigneeIDs, email)
			}
		}
		languages = append(languages, map[string]any{
			"languageIso":  iso,
			"languageName": strings.TrimSpace(language.LanguageName),
			"status":       strings.TrimSpace(language.Status),
			"progress":     language.Progress,
		})
	}
	taskType := firstNonBlank(task.TaskType, "translation")
	createdAt := lokaliseTimestamp(task.CreatedAtTimestamp, task.CreatedAt)
	completedAt := lokaliseTimestamp(task.CompletedAtTimestamp, task.CompletedAt)
	taskURL := lokaliseProjectURL(projectID) + "?task=" + taskID
	return Task{
		ExternalID:       taskID,
		ProjectID:        projectID,
		Status:           task.Status,
		Title:            task.Title,
		Description:      trimmedPtr(task.Description),
		Kind:             lokaliseTaskKind(taskType),
		TargetLocales:    targets,
		AssignedUsers:    assigned,
		AssigneeIDs:      assigneeIDs,
		FileIDs:          []string{},
		DueDate:          lokaliseTimestamp(task.DueDateTimestamp, task.DueDate),
		URL:              &taskURL,
		CreatedAt:        createdAt,
		UpdatedAt:        firstNonEmpty(completedAt, createdAt),
		CompletedAt:      completedAt,
		SourceLanguageID: trimmedPtr(task.SourceLanguageISO),
		ProviderPayload: map[string]any{
			"taskType":          taskType,
			"description":       optionalJSONString(task.Description),
			"progress":          task.Progress,
			"sourceLanguageIso": optionalJSONString(task.SourceLanguageISO),
			"keysCount":         task.KeysCount,
			"wordsCount":        task.WordsCount,
			"languages":         languages,
			"createdAt":         optionalJSONString(createdAt),
			"completedAt":       optionalJSONString(completedAt),
		},
	}
}

func lokaliseTaskKind(taskType string) string {
	switch strings.ToLower(taskType) {
	case "review", "lqa_by_ai":
		return "review"
	case "automatic_translation":
		return "sync"
	default:
		return "translation"
	}
}

func lokaliseTime(timestamp *int64, raw *string) *time.Time {
	if timestamp != nil && *timestamp > 0 {
		at := time.Unix(*timestamp, 0).UTC()
		return &at
	}
	if at, err := time.Parse(lokaliseTimeLayout, strings.TrimSpace(deref(raw))); err == nil {
		return &at
	}
	return nil
}

func lokaliseTimestamp(timestamp *int64, raw *string) *string {
	at := lokaliseTime(timestamp, raw)
	if at == nil {
		return nil
	}
	formatted := at.Format(jobTimeLayout)
	return &formatted
}
