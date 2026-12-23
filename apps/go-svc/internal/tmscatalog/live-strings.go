package tmscatalog

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

// ErrStringNotFound means the TMS no longer has the string.
var ErrStringNotFound = errors.New("tmscatalog: the string was not found")

// ErrFileNotFound means no file of the project has the path asked for.
var ErrFileNotFound = errors.New("tmscatalog: the file was not found")

// stringFilesLimit is how many files are searched for a path.
const stringFilesLimit = 1000

// StringInputError is a request the TMS could never accept. Code is the one the
// web app already answers with.
type StringInputError struct {
	Code, Message string
}

func (e *StringInputError) Error() string { return e.Message }

// StringRef names one string of a project file in one target language. ResourceID
// is the file or key the editor opened, empty when only its path is known.
type StringRef struct {
	ProjectID    string
	StringID     string
	Locale       string
	ResourceID   string
	ResourceType string
	SourcePath   string
}

// StringTranslation is the translation the editor shows for a string.
type StringTranslation struct {
	Text       string  `json:"text"`
	ExternalID *string `json:"externalTranslationId"`
	Approved   bool    `json:"isApproved"`
}

// StringComment is a comment or issue on a string.
type StringComment struct {
	ID        string  `json:"externalCommentId"`
	Type      string  `json:"type"`
	Status    *string `json:"status"`
	Text      string  `json:"text"`
	CreatedAt *string `json:"createdAt"`
	Locale    *string `json:"locale"`
	Author    *string `json:"author"`
}

// NewStringComment is a comment to add, or an issue when Issue is set.
type NewStringComment struct {
	Text      string
	Issue     bool
	IssueType string
}

// StringEditor reads and changes single strings of a live project, for the
// content editor. Work the TMS has no API for answers ErrUnsupported.
type StringEditor interface {
	ProjectReader
	// StringTranslation is nil when the string has no translation yet.
	StringTranslation(ctx context.Context, ref StringRef) (*StringTranslation, error)
	StringComments(ctx context.Context, ref StringRef) ([]StringComment, error)
	SaveStringTranslation(ctx context.Context, ref StringRef, text string) (*StringTranslation, error)
	AddStringComment(ctx context.Context, ref StringRef, comment NewStringComment) (*StringComment, error)
	ResolveStringComment(ctx context.Context, projectID, commentID string) (*StringComment, error)
	// SetStringsHidden returns how many strings changed.
	SetStringsHidden(ctx context.Context, projectID string, stringIDs []string, hidden bool) (int, error)
}

// NewStringEditor returns the StringEditor for providerKind, or ErrUnsupported.
func NewStringEditor(providerKind string, credentials Credentials, httpClient HTTPDoer) (StringEditor, error) {
	operator, err := NewJobOperator(providerKind, credentials, httpClient)
	if err != nil {
		return nil, err
	}
	editor, ok := operator.(StringEditor)
	if !ok {
		return nil, ErrUnsupported
	}
	return editor, nil
}

// ResolveFile fills in the file a string belongs to: by its path when ref has no
// resource id, and with the provider's usual resource type when ref has none.
// It answers ErrFileNotFound when no file has that path.
func (ref StringRef) ResolveFile(ctx context.Context, providerKind string, editor StringEditor) (StringRef, error) {
	if blank(ref.ResourceID) {
		project, err := editor.GetProject(ctx, ref.ProjectID)
		if err != nil {
			return ref, err
		}
		if project == nil {
			return ref, ErrFileNotFound
		}
		files, err := editor.ListFiles(ctx, *project, "", stringFilesLimit)
		if err != nil {
			return ref, err
		}
		index := slices.IndexFunc(files, func(file File) bool { return file.SourcePath == ref.SourcePath })
		if index < 0 {
			return ref, ErrFileNotFound
		}
		ref.ResourceID, ref.ResourceType = files[index].ExternalResourceID, files[index].ResourceType
	}
	if ref.ResourceType == "" {
		ref.ResourceType = "file"
		if providerKind == "phrase" || providerKind == "lokalise" {
			ref.ResourceType = "key"
		}
	}
	if providerKind == "crowdin" && ref.ResourceType != "file" {
		return ref, ErrUnsupported
	}
	return ref, nil
}

func stringInputError(code, message string) error {
	return &StringInputError{Code: code, Message: message}
}

func providerStatus(err error, statuses ...int) bool {
	var refused *ProviderError
	if !errors.As(err, &refused) {
		return false
	}
	for _, status := range statuses {
		if refused.Status == status {
			return true
		}
	}
	return false
}

func notFound(err error) bool { return providerStatus(err, http.StatusNotFound) }

func optionalID(id int) *string {
	if id == 0 {
		return nil
	}
	value := strconv.Itoa(id)
	return &value
}

func blank(value string) bool { return strings.TrimSpace(value) == "" }
