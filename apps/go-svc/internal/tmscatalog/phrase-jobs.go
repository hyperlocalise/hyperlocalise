package tmscatalog

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Phrase Strings jobs. The job list has no languages or assignees, so each
// job's locales are read too.

const (
	phraseCompletedJobWindow = 30 * 24 * time.Hour
	// Phrase Strings allows four requests at a time.
	phraseJobParallel = 4
)

type phraseJob struct {
	ID           string        `json:"id"`
	Name         string        `json:"name"`
	Briefing     *string       `json:"briefing"`
	DueDate      *string       `json:"due_date"`
	State        string        `json:"state"`
	TicketURL    *string       `json:"ticket_url"`
	CreatedAt    *string       `json:"created_at"`
	UpdatedAt    *string       `json:"updated_at"`
	SourceLocale *phraseLocale `json:"source_locale"`
	Branch       *struct {
		Name string `json:"name"`
	} `json:"branch"`
	Keys []struct {
		ID string `json:"id"`
	} `json:"keys"`
}

type phraseJobLocale struct {
	Locale                 phraseLocale `json:"locale"`
	Completed              bool         `json:"completed"`
	TranslationCompletedAt *string      `json:"translation_completed_at"`
	ReviewCompletedAt      *string      `json:"review_completed_at"`
	Users                  []struct {
		ID       string `json:"id"`
		Username string `json:"username"`
		Name     string `json:"name"`
	} `json:"users"`
}

func (p *phraseStrings) UsesPerUserAuth() bool {
	return false
}

func (p *phraseStrings) GetUser(context.Context) (*User, error) {
	return &User{}, nil
}

// ListTasks lists every open job and those completed and changed in the last
// 30 days.
func (p *phraseStrings) ListTasks(ctx context.Context, projectID string, _ TaskListOptions) ([]Task, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("phrase: invalid project id")
	}
	since := time.Now().Add(-phraseCompletedJobWindow).UTC().Format(time.RFC3339)
	jobs := []phraseJob{}
	seen := map[string]bool{}
	for _, query := range []string{
		"state=draft",
		"state=in_progress",
		"state=completed&updated_since=" + url.QueryEscape(since),
	} {
		batch, err := phraseStringsList[phraseJob](ctx, p.client, phraseJobsPath(projectID)+"?"+query)
		if err != nil {
			return nil, err
		}
		for _, job := range batch {
			// A job can change state between two of these requests.
			if !seen[job.ID] {
				seen[job.ID] = true
				jobs = append(jobs, job)
			}
		}
	}
	return mapConcurrent(ctx, jobs, phraseJobParallel, func(ctx context.Context, job phraseJob) (Task, error) {
		locales, err := p.jobLocales(ctx, projectID, job.ID)
		if err != nil && !phraseNotFound(err) {
			return Task{}, err
		}
		return mapPhraseJob(projectID, job, locales), nil
	})
}

func (p *phraseStrings) ListUserTasks(ctx context.Context, projectID string, options TaskListOptions) ([]Task, error) {
	if strings.TrimSpace(projectID) == "" {
		return []Task{}, nil
	}
	return p.ListTasks(ctx, projectID, options)
}

func (p *phraseStrings) GetTask(ctx context.Context, projectID, taskID string) (*Task, error) {
	projectID = strings.TrimSpace(projectID)
	taskID = strings.TrimSpace(taskID)
	job, err := p.job(ctx, projectID, taskID)
	if err != nil || job == nil {
		return nil, err
	}
	locales, err := p.jobLocales(ctx, projectID, taskID)
	if err != nil {
		if phraseNotFound(err) {
			return nil, nil
		}
		return nil, err
	}
	task := mapPhraseJob(projectID, *job, locales)
	return &task, nil
}

func (p *phraseStrings) CreateTask(context.Context, string, CreateTask) (*Task, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Creating jobs is not supported for Phrase"}
}

func (p *phraseStrings) UpdateTask(context.Context, string, string, TaskUpdate) (*Task, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Editing jobs is not supported for Phrase"}
}

func (p *phraseStrings) DeleteTask(context.Context, string, string) error {
	return &ProviderError{Status: http.StatusNotImplemented, Message: "Deleting jobs is not supported for Phrase"}
}

func (p *phraseStrings) ListMembers(context.Context, string) ([]Member, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Listing project members is not supported for Phrase"}
}

func (p *phraseStrings) ListTaskComments(context.Context, string, string) ([]TaskComment, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Task comments are not available for Phrase"}
}

func (p *phraseStrings) LocaleReadiness(context.Context, string, string) (map[string]LocaleReadiness, error) {
	return nil, &ProviderError{Status: http.StatusNotImplemented, Message: "Language progress is not available for Phrase"}
}

func (p *phraseStrings) jobLocales(ctx context.Context, projectID, jobID string) ([]phraseJobLocale, error) {
	return phraseStringsList[phraseJobLocale](ctx, p.client, phraseJobsPath(projectID)+"/"+url.PathEscape(jobID)+"/locales")
}

func phraseJobsPath(projectID string) string {
	return "/projects/" + url.PathEscape(projectID) + "/jobs"
}

func phraseNotFound(err error) bool {
	var providerErr *ProviderError
	return errors.As(err, &providerErr) && providerErr.Status == http.StatusNotFound
}

func mapPhraseJob(projectID string, job phraseJob, locales []phraseJobLocale) Task {
	targets := []string{}
	assigned := []string{}
	assigneeIDs := []string{}
	seenUsers := map[string]bool{}
	payloadLocales := make([]map[string]any, 0, len(locales))
	var lastCompleted *string
	for _, locale := range locales {
		identifier := phraseLocaleIdentifier(locale.Locale)
		if identifier != "" {
			targets = append(targets, identifier)
		}
		payloadLocales = append(payloadLocales, map[string]any{
			"locale":    identifier,
			"name":      locale.Locale.Name,
			"completed": locale.Completed,
		})
		lastCompleted = laterRevision(lastCompleted, laterRevision(trimmedPtr(locale.TranslationCompletedAt), trimmedPtr(locale.ReviewCompletedAt)))
		for _, user := range locale.Users {
			if user.ID == "" || seenUsers[user.ID] {
				continue
			}
			seenUsers[user.ID] = true
			assigned = append(assigned, firstNonBlank(user.Name, user.Username, user.ID))
			// Phrase usernames can be what a workspace member is matched on.
			if username := strings.TrimSpace(user.Username); username != "" {
				assigneeIDs = append(assigneeIDs, username)
			}
		}
	}
	branch := ""
	if job.Branch != nil {
		branch = job.Branch.Name
	}
	keyIDs := make([]string, 0, len(job.Keys))
	for _, key := range job.Keys {
		keyIDs = append(keyIDs, phraseScopedID(branch, key.ID))
	}
	var source *string
	if job.SourceLocale != nil {
		source = stringPtr(phraseLocaleIdentifier(*job.SourceLocale))
	}
	var completedAt *string
	if strings.EqualFold(job.State, "completed") {
		completedAt = firstNonEmpty(lastCompleted, job.UpdatedAt)
	}
	return Task{
		ExternalID:       job.ID,
		ProjectID:        projectID,
		Status:           job.State,
		Title:            job.Name,
		Description:      trimmedPtr(job.Briefing),
		Kind:             "translation",
		TargetLocales:    targets,
		AssignedUsers:    assigned,
		AssigneeIDs:      assigneeIDs,
		FileIDs:          keyIDs,
		DueDate:          trimmedPtr(job.DueDate),
		CreatedAt:        trimmedPtr(job.CreatedAt),
		UpdatedAt:        firstNonEmpty(job.UpdatedAt, job.CreatedAt),
		CompletedAt:      completedAt,
		SourceLanguageID: source,
		ProviderPayload: map[string]any{
			"description":  optionalJSONString(job.Briefing),
			"ticketUrl":    optionalJSONString(job.TicketURL),
			"sourceLocale": optionalJSONString(source),
			"branch":       optionalJSONString(&branch),
			"locales":      payloadLocales,
		},
	}
}

// job returns nil when the project has no such job.
func (p *phraseStrings) job(ctx context.Context, projectID, jobID string) (*phraseJob, error) {
	projectID, jobID = strings.TrimSpace(projectID), strings.TrimSpace(jobID)
	if projectID == "" || jobID == "" {
		return nil, nil
	}
	var job phraseJob
	path := phraseJobsPath(projectID) + "/" + url.PathEscape(jobID) + "?omit_translation_keys=false"
	if err := p.client.doJSON(ctx, http.MethodGet, path, nil, &job); err != nil {
		if phraseNotFound(err) {
			return nil, nil
		}
		return nil, err
	}
	return &job, nil
}
