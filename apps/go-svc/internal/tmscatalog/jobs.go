package tmscatalog

import (
	"context"
	"strings"
)

// Task is one TMS job as the web's live job list reads it.
type Task struct {
	ExternalID       string
	ProjectID        string
	Status           string
	Title            string
	Description      *string
	Kind             string
	TargetLocales    []string
	AssignedUsers    []string
	AssigneeIDs      []string
	FileIDs          []string
	DueDate          *string
	URL              *string
	CreatedAt        *string
	UpdatedAt        *string
	CompletedAt      *string
	SourceLanguageID *string
	LanguageID       *string
	Type             int
	ProviderPayload  map[string]any
}

// Member is a TMS project member, used as a job assignee candidate.
type Member struct {
	ExternalUserID string
	Username       string
	DisplayName    string
	AvatarURL      *string
	Role           *string
}

// TaskComment is a comment on a TMS task (not a CAT string comment).
type TaskComment struct {
	ID        string
	UserID    string
	TaskID    string
	Text      string
	TimeSpent *int
	CreatedAt string
	UpdatedAt string
}

// User is the authenticated TMS user the minted token belongs to.
type User struct {
	ID       string
	Username string
}

// TaskListOptions controls a project task list, matching Crowdin's live list.
type TaskListOptions struct {
	FetchAll bool
	Recent   bool
}

// CreateTask is one Crowdin task. Crowdin accepts exactly one of FileIDs,
// StringIDs, or BranchIDs.
type CreateTask struct {
	Title       string
	LanguageID  string
	Kind        string
	Description *string
	FileIDs     []string
	StringIDs   []string
	BranchIDs   []string
	Assignees   []string
	Status      string
}

// TaskUpdate changes the fields that are set. DueDate is an RFC 3339 time.
type TaskUpdate struct {
	Title        *string
	Description  *string
	DueDate      *string
	AssigneeIDs  []string
	HasAssignees bool
}

// LocaleReadiness is how far a project is translated into one language.
type LocaleReadiness struct {
	TranslationProgress int    `json:"translationProgress"`
	ApprovalProgress    int    `json:"approvalProgress"`
	Words               Counts `json:"words"`
	Phrases             Counts `json:"phrases"`
}

// JobOperator reads and mutates TMS jobs. JobFeaturesFor says which of these a
// provider supports beyond listing and reading.
type JobOperator interface {
	ProjectReader
	JobContentStore
	JobReviewer
	ListTasks(ctx context.Context, projectID string, options TaskListOptions) ([]Task, error)
	ListUserTasks(ctx context.Context, projectID string, options TaskListOptions) ([]Task, error)
	GetTask(ctx context.Context, projectID, taskID string) (*Task, error)
	CreateTask(ctx context.Context, projectID string, task CreateTask) (*Task, error)
	UpdateTask(ctx context.Context, projectID, taskID string, update TaskUpdate) (*Task, error)
	DeleteTask(ctx context.Context, projectID, taskID string) error
	ListMembers(ctx context.Context, projectID string) ([]Member, error)
	ListTaskComments(ctx context.Context, projectID, taskID string) ([]TaskComment, error)
	// LocaleReadiness is keyed by language, for languageID alone when it is set.
	LocaleReadiness(ctx context.Context, projectID, languageID string) (map[string]LocaleReadiness, error)
	GetUser(ctx context.Context) (*User, error)
	UsesPerUserAuth() bool
}

// JobFeatures is the live job work a provider actually supports. List, detail
// and files are implied by JobsSupported.
type JobFeatures struct {
	Create          bool
	Edit            bool
	Delete          bool
	Members         bool
	Comments        bool
	Assignees       bool
	DueDate         bool
	LocaleReadiness bool
}

// JobsSupported reports whether NewJobOperator can run providerKind.
func JobsSupported(providerKind string) bool {
	switch strings.ToLower(providerKind) {
	case "crowdin", "phrase", "lokalise", "smartling":
		return true
	default:
		return false
	}
}

// JobFeaturesFor is the extra live job work providerKind supports.
func JobFeaturesFor(providerKind string) JobFeatures {
	switch strings.ToLower(providerKind) {
	case "crowdin":
		return JobFeatures{Create: true, Edit: true, Delete: true, Members: true, Comments: true, Assignees: true, DueDate: true, LocaleReadiness: true}
	case "smartling":
		return JobFeatures{Edit: true}
	case "lokalise":
		return JobFeatures{Comments: true, LocaleReadiness: true}
	default:
		return JobFeatures{}
	}
}

// NewJobOperator returns the JobOperator for providerKind, or ErrUnsupported.
// Phrase jobs come from Phrase Strings, like its projects, so a Phrase TMS
// (OAuth) connection is unsupported.
func NewJobOperator(providerKind string, credentials Credentials, httpClient HTTPDoer) (JobOperator, error) {
	if httpClient == nil {
		return nil, ErrUnsupported
	}
	switch strings.ToLower(providerKind) {
	case "crowdin":
		return newCrowdin(credentials, httpClient), nil
	case "smartling":
		return newSmartling(credentials, httpClient), nil
	case "lokalise":
		return newLokalise(credentials, httpClient), nil
	case "phrase":
		operator, ok := newPhrase(credentials, httpClient).(*phraseStrings)
		if !ok {
			return nil, ErrUnsupported
		}
		return operator, nil
	default:
		return nil, ErrUnsupported
	}
}

// MapJobStatus maps a provider task status onto a native job status.
func MapJobStatus(providerKind, status string) string {
	if strings.EqualFold(providerKind, "smartling") {
		return MapSmartlingStatus(status)
	}
	return MapCrowdinStatus(status)
}

// MapCrowdinStatus maps a Crowdin task status onto a native job status. Phrase
// and Lokalise statuses are read the same way.
func MapCrowdinStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "done", "closed", "completed":
		return "succeeded"
	case "in_progress", "in-progress", "inprogress", "in progress", "active":
		return "running"
	case "todo", "new", "pending", "created", "draft":
		return "queued"
	case "failed", "rejected", "error":
		return "failed"
	case "review", "waiting_for_review", "waiting-for-review", "waiting for review", "in_review", "in-review", "in review":
		return "waiting_for_review"
	case "cancelled", "canceled", "aborted":
		return "cancelled"
	default:
		return "queued"
	}
}

// MapSmartlingStatus maps a Smartling job status onto a native job status.
func MapSmartlingStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "completed", "published", "done", "closed":
		return "succeeded"
	case "in_progress", "in-progress", "inprogress", "active", "in_translation", "in-translation", "in translation":
		return "running"
	case "awaiting_authorization", "awaiting-authorization", "awaiting authorization", "new", "pending", "created", "draft":
		return "queued"
	case "failed", "rejected", "error":
		return "failed"
	case "cancelled", "canceled":
		return "cancelled"
	case "waiting_for_review", "waiting-for-review", "waiting for review", "in_review", "in-review", "in review", "in_edit", "in-edit", "in edit":
		return "waiting_for_review"
	default:
		return "queued"
	}
}

// OpenJobStatus reports whether a normalized job status counts as open.
func OpenJobStatus(status string) bool {
	switch status {
	case "queued", "running", "waiting_for_review":
		return true
	default:
		return false
	}
}
