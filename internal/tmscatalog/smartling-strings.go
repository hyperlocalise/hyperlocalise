package tmscatalog

import (
	"context"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	smartlingIssuesAPI          = string(tmsapi.SmartlingIssues)
	smartlingIssueSeverity      = "MEDIUM"
	smartlingIssueResolved      = "RESOLVED"
	smartlingRetrievalPending   = "pending"
	smartlingRetrievalPublished = "published"
)

// smartlingIssueKinds are Smartling's type and subtype for each issue type the
// editor offers. A plain comment is a clarification too: Smartling keeps
// comments on a string as issues.
var smartlingIssueKinds = map[string][2]string{
	"":                    {"TRANSLATION", "CLARIFICATION"},
	"general_question":    {"TRANSLATION", "CLARIFICATION"},
	"translation_mistake": {"TRANSLATION", "POOR_TRANSLATION"},
	"context_request":     {"SOURCE", "CLARIFICATION"},
	"source_mistake":      {"SOURCE", "MISSPELLING"},
}

type smartlingStringTranslation struct {
	Hashcode     string `json:"hashcode"`
	Translations []struct {
		Translation string `json:"translation"`
	} `json:"translations"`
}

type smartlingIssue struct {
	UID         string  `json:"issueUid"`
	Text        string  `json:"issueText"`
	State       string  `json:"issueStateCode"`
	Type        string  `json:"issueTypeCode"`
	CreatedDate *string `json:"createdDate"`
	// ResolvedDate and the users are absent until someone resolves the issue.
	ResolvedDate *string `json:"resolvedDate"`
	ReportedBy   string  `json:"reportedByUserUid"`
	ResolvedBy   string  `json:"resolvedByUserUid"`
	String       struct {
		Hashcode string `json:"hashcode"`
		LocaleID string `json:"localeId"`
	} `json:"string"`
}

// smartlingFileURI is the file of a file resource, a fileUri::hashcode key, or
// a …/keys/{hashcode} path. Empty when a key does not name its file.
func smartlingFileURI(ref StringRef) string {
	resourceID := strings.TrimSpace(ref.ResourceID)
	// The editor sends a key's resource id without its type when it saves.
	if fileURI, ok := strings.CutSuffix(resourceID, "::"+strings.TrimSpace(ref.StringID)); ok {
		return fileURI
	}
	if ref.ResourceType != "key" {
		return firstNonBlank(resourceID, ref.SourcePath)
	}
	if fileURI, _, ok := strings.Cut(resourceID, "::"); ok {
		return fileURI
	}
	if index := strings.LastIndex(ref.SourcePath, "/keys/"); index > 0 {
		return ref.SourcePath[:index]
	}
	return ""
}

func smartlingHashcode(ref StringRef) (string, error) {
	hashcode := strings.TrimSpace(ref.StringID)
	if hashcode == "" {
		return "", stringInputError("invalid_smartling_string_id", "Smartling string identifier is invalid.")
	}
	return hashcode, nil
}

func (s *smartling) stringText(ctx context.Context, ref StringRef, hashcode, retrieval string) (string, error) {
	query := url.Values{"targetLocaleId": {ref.Locale}, "hashcodes": {hashcode}, "retrievalType": {retrieval}}
	if fileURI := smartlingFileURI(ref); fileURI != "" {
		query.Set("fileUri", fileURI)
	}
	items, err := smartlingList[smartlingStringTranslation](ctx, s, smartlingStringsAPI+"/projects/"+url.PathEscape(ref.ProjectID)+"/translations", query, smartlingListPageLimit)
	if err != nil {
		return "", err
	}
	for _, item := range items {
		if item.Hashcode == hashcode && len(item.Translations) > 0 {
			return item.Translations[0].Translation, nil
		}
	}
	return "", nil
}

// StringTranslation reads the newest text, published or not. It is approved
// once Smartling has published that same text.
func (s *smartling) StringTranslation(ctx context.Context, ref StringRef) (*StringTranslation, error) {
	hashcode, err := smartlingHashcode(ref)
	if err != nil {
		return nil, ErrStringNotFound
	}
	text, err := s.stringText(ctx, ref, hashcode, smartlingRetrievalPending)
	if notFound(err) {
		return nil, ErrStringNotFound
	}
	if err != nil || blank(text) {
		return nil, err
	}
	published, err := s.stringText(ctx, ref, hashcode, smartlingRetrievalPublished)
	if err != nil {
		return nil, err
	}
	return &StringTranslation{Text: text, ExternalID: &hashcode, Approved: text == published}, nil
}

func (s *smartling) SaveStringTranslation(ctx context.Context, ref StringRef, text string) (*StringTranslation, error) {
	hashcode, err := smartlingHashcode(ref)
	fileURI := smartlingFileURI(ref)
	if err != nil || fileURI == "" {
		return nil, stringInputError("invalid_smartling_string_id", "Smartling string identifier is invalid.")
	}
	if blank(text) {
		return nil, stringInputError("smartling_translation_empty", "Smartling can't save an empty translation.")
	}
	failures, err := s.SaveTranslations(ctx, ref.ProjectID, fileURI, ref.Locale, []TranslationWrite{{StringID: hashcode, Text: text}})
	if err != nil {
		return nil, err
	}
	if len(failures) > 0 {
		return nil, stringInputError("smartling_translation_not_saved", failures[0].Message)
	}
	return &StringTranslation{Text: text, ExternalID: &hashcode}, nil
}

func smartlingIssuesPath(projectID string) string {
	return smartlingIssuesAPI + "/projects/" + url.PathEscape(projectID) + "/issues"
}

// issues lists every issue filter matches.
func (s *smartling) issues(ctx context.Context, projectID string, filter map[string]any) ([]smartlingIssue, error) {
	issues, err := tmsapi.SmartlingIssueList[smartlingIssue](ctx, s.api, projectID, filter, tmsapi.List{})
	return issues, refusedBy("Smartling", err)
}

func (s *smartling) StringComments(ctx context.Context, ref StringRef) ([]StringComment, error) {
	hashcode, err := smartlingHashcode(ref)
	if err != nil {
		return []StringComment{}, nil //nolint:nilerr // an ID Smartling never gives out is a string without comments
	}
	issues, err := s.issues(ctx, ref.ProjectID, map[string]any{
		"stringFilter": map[string]any{"hashcodes": []string{hashcode}, "localeIds": []string{ref.Locale}},
	})
	if err != nil && !notFound(err) {
		return nil, err
	}
	comments := make([]StringComment, len(issues))
	for i, issue := range issues {
		comments[i] = mapSmartlingIssue(issue)
	}
	return comments, nil
}

func (s *smartling) AddStringComment(ctx context.Context, ref StringRef, comment NewStringComment) (*StringComment, error) {
	hashcode, err := smartlingHashcode(ref)
	if err != nil {
		return nil, err
	}
	kind := smartlingIssueKinds[""]
	if known, ok := smartlingIssueKinds[comment.IssueType]; ok && comment.Issue {
		kind = known
	}
	return s.createIssue(ctx, ref.ProjectID, hashcode, ref.Locale, kind, smartlingIssueSeverity, comment.Text)
}

func (s *smartling) createIssue(ctx context.Context, projectID, hashcode, locale string, kind [2]string, severity, text string) (*StringComment, error) {
	var created smartlingIssue
	err := s.api.CreateIssue(ctx, projectID, tmsapi.SmartlingIssue{
		Hashcode: hashcode, Locale: locale, Text: text, Type: kind[0], SubType: kind[1], Severity: severity,
	}, &created)
	if err != nil {
		return nil, refusedBy("Smartling", err)
	}
	mapped := mapSmartlingIssue(created)
	return &mapped, nil
}

func (s *smartling) ResolveStringComment(ctx context.Context, projectID, commentID string) (*StringComment, error) {
	if blank(commentID) {
		return nil, stringInputError("invalid_smartling_comment_id", "Smartling issue identifier is invalid.")
	}
	if err := s.api.SetIssueState(ctx, projectID, commentID, smartlingIssueResolved); err != nil {
		return nil, refusedBy("Smartling", err)
	}
	// The state change answers with the state only.
	var issue smartlingIssue
	if err := s.doData(ctx, http.MethodGet, smartlingIssuesPath(projectID)+"/"+url.PathEscape(strings.TrimSpace(commentID)), nil, &issue); err != nil {
		return nil, err
	}
	mapped := mapSmartlingIssue(issue)
	return &mapped, nil
}

func (s *smartling) SetStringsHidden(context.Context, string, []string, bool) (int, error) {
	return 0, ErrUnsupported
}

func mapSmartlingIssue(issue smartlingIssue) StringComment {
	status := "unresolved"
	if strings.EqualFold(strings.TrimSpace(issue.State), smartlingIssueResolved) {
		status = "resolved"
	}
	return StringComment{
		ID:        issue.UID,
		Type:      "issue",
		Status:    &status,
		Text:      issue.Text,
		CreatedAt: trimmedPtr(issue.CreatedDate),
		Locale:    trimmedPtr(&issue.String.LocaleID),
	}
}
