package tmscatalog

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sync/errgroup"
)

type crowdinTranslation struct {
	StringID      int     `json:"stringId"`
	TranslationID int     `json:"translationId"`
	Text          *string `json:"text"`
	CreatedAt     string  `json:"createdAt"`
}

type crowdinSavedTranslation struct {
	ID   int    `json:"id"`
	Text string `json:"text"`
}

type crowdinApproval struct {
	ID            int `json:"id"`
	TranslationID int `json:"translationId"`
}

type crowdinStringComment struct {
	ID          int     `json:"id"`
	Text        string  `json:"text"`
	LanguageID  string  `json:"languageId"`
	Type        string  `json:"type"`
	StringID    int     `json:"stringId"`
	IssueType   *string `json:"issueType"`
	IssueStatus *string `json:"issueStatus"`
	CreatedAt   string  `json:"createdAt"`
	ResolvedAt  *string `json:"resolvedAt"`

	User     *crowdinCommentUser `json:"user"`
	Resolver *crowdinCommentUser `json:"resolver"`
}

type crowdinCommentUser struct {
	ID       int     `json:"id"`
	Username string  `json:"username"`
	FullName *string `json:"fullName"`
}

var crowdinIssueTypes = []string{"general_question", "translation_mistake", "context_request", "source_mistake"}

func crowdinStringIDs(projectID, stringID string) (int, int, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	id, stringErr := crowdinIntID(stringID, "string id")
	if projectErr != nil || stringErr != nil {
		return 0, 0, stringInputError("invalid_crowdin_project_or_string_id", "Crowdin project or string identifier is invalid.")
	}
	return project, id, nil
}

func (c *crowdin) stringTranslation(ctx context.Context, projectID, stringID int, locale string) (*crowdinTranslation, []crowdinApproval, error) {
	project := "/projects/" + strconv.Itoa(projectID)
	id := strconv.Itoa(stringID)
	var translations []crowdinTranslation
	var approvals []crowdinApproval
	group, ctx := errgroup.WithContext(ctx)
	group.Go(func() (err error) {
		translations, err = crowdinList[crowdinTranslation](ctx, c, project+"/languages/"+url.PathEscape(locale)+"/translations?stringIds="+id)
		return err
	})
	group.Go(func() (err error) {
		approvals, err = crowdinList[crowdinApproval](ctx, c, project+"/approvals?languageId="+url.QueryEscape(locale)+"&stringId="+id)
		return err
	})
	if err := group.Wait(); err != nil {
		return nil, nil, err
	}
	return preferredCrowdinTranslation(translations, approvals), approvals, nil
}

func crowdinApprovalOf(approvals []crowdinApproval, translation *crowdinTranslation) *crowdinApproval {
	if translation == nil || translation.TranslationID == 0 {
		return nil
	}
	for i := range approvals {
		if approvals[i].TranslationID == translation.TranslationID {
			return &approvals[i]
		}
	}
	return nil
}

// preferredCrowdinTranslation is the newest approved translation, or the newest one.
func preferredCrowdinTranslation(translations []crowdinTranslation, approvals []crowdinApproval) *crowdinTranslation {
	var best *crowdinTranslation
	var bestApproved bool
	var bestTime time.Time
	for i := range translations {
		candidate := &translations[i]
		if candidate.Text == nil {
			continue
		}
		approved := crowdinApprovalOf(approvals, candidate) != nil
		created, _ := time.Parse(time.RFC3339, candidate.CreatedAt)
		if best == nil || (approved && !bestApproved) || (approved == bestApproved && created.After(bestTime)) {
			best, bestApproved, bestTime = candidate, approved, created
		}
	}
	return best
}

func (c *crowdin) StringTranslation(ctx context.Context, ref StringRef) (*StringTranslation, error) {
	projectID, stringID, err := crowdinStringIDs(ref.ProjectID, ref.StringID)
	if err != nil {
		return nil, err
	}
	translation, approvals, err := c.stringTranslation(ctx, projectID, stringID, ref.Locale)
	if notFound(err) || (err == nil && (translation == nil || *translation.Text == "")) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &StringTranslation{
		Text:       *translation.Text,
		ExternalID: optionalID(translation.TranslationID),
		Approved:   crowdinApprovalOf(approvals, translation) != nil,
	}, nil
}

// SaveStringTranslation edits the translation the editor shows. An approved one
// can't be edited in place, so it is replaced; an empty text removes it.
func (c *crowdin) SaveStringTranslation(ctx context.Context, ref StringRef, text string) (*StringTranslation, error) {
	projectID, stringID, err := crowdinStringIDs(ref.ProjectID, ref.StringID)
	if err != nil {
		return nil, err
	}
	existing, approvals, err := c.stringTranslation(ctx, projectID, stringID, ref.Locale)
	if err != nil {
		return nil, crowdinSaveError(err)
	}
	existingID := 0
	if existing != nil {
		existingID = existing.TranslationID
	}
	approval := crowdinApprovalOf(approvals, existing)
	project := "/projects/" + strconv.Itoa(projectID)
	if blank(text) {
		if approval != nil {
			if err := c.doJSON(ctx, http.MethodDelete, project+"/approvals/"+strconv.Itoa(approval.ID), nil, nil); err != nil {
				return nil, crowdinSaveError(err)
			}
		}
		if existingID != 0 {
			if err := c.doJSON(ctx, http.MethodDelete, project+"/translations/"+strconv.Itoa(existingID), nil, nil); err != nil {
				return nil, crowdinSaveError(err)
			}
		}
		return &StringTranslation{}, nil
	}

	added := map[string]any{"stringId": stringID, "languageId": ref.Locale, "text": text}
	var saved crowdinSavedTranslation
	switch {
	case existingID == 0:
		saved, err = crowdinSend[crowdinSavedTranslation](ctx, c, http.MethodPost, project+"/translations", added)
	case approval != nil:
		saved, err = c.patchTranslations(ctx, project, text, []map[string]any{
			{"op": "remove", "path": "/" + strconv.Itoa(existingID)},
			{"op": "add", "path": "/-", "value": added},
		})
	default:
		saved, err = c.patchTranslations(ctx, project, text, []map[string]any{
			{"op": "replace", "path": "/" + strconv.Itoa(existingID), "value": map[string]any{"text": text}},
		})
	}
	if err != nil {
		return nil, crowdinSaveError(err)
	}
	if saved.ID == 0 {
		saved.ID = existingID
	}
	return &StringTranslation{Text: saved.Text, ExternalID: optionalID(saved.ID)}, nil
}

func (c *crowdin) patchTranslations(ctx context.Context, projectPath, text string, operations []map[string]any) (crowdinSavedTranslation, error) {
	var body struct {
		Data []struct {
			Data crowdinSavedTranslation `json:"data"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodPatch, projectPath+"/translations", operations, &body); err != nil {
		return crowdinSavedTranslation{}, err
	}
	// Removing and adding answers with the removed translation too.
	for _, item := range slices.Backward(body.Data) {
		if item.Data.Text == text {
			return item.Data, nil
		}
	}
	if len(operations) == 1 && len(body.Data) == 1 {
		return body.Data[0].Data, nil
	}
	return crowdinSavedTranslation{}, &ProviderError{Status: http.StatusBadGateway, Message: "Crowdin did not return the saved translation"}
}

func crowdinSaveError(err error) error {
	if providerStatus(err, http.StatusBadRequest, http.StatusForbidden) {
		return stringInputError("crowdin_translation_update_rejected", "Crowdin rejected the translation update. The string may be hidden or the connection may lack permission to edit it.")
	}
	return err
}

// StringComments leaves out resolved issues and comments on other languages.
func (c *crowdin) StringComments(ctx context.Context, ref StringRef) ([]StringComment, error) {
	projectID, stringID, err := crowdinStringIDs(ref.ProjectID, ref.StringID)
	if err != nil {
		return nil, err
	}
	query := url.Values{"stringId": {strconv.Itoa(stringID)}, "targetLanguageId": {ref.Locale}}
	comments, err := crowdinList[crowdinStringComment](ctx, c, fmt.Sprintf("/projects/%d/comments?%s", projectID, query.Encode()))
	if err != nil && !notFound(err) {
		return nil, err
	}
	comments = slices.DeleteFunc(comments, func(comment crowdinStringComment) bool {
		otherLanguage := comment.LanguageID != "" && comment.LanguageID != ref.Locale
		resolved := comment.Type == "issue" && deref(comment.IssueStatus) != "unresolved"
		return otherLanguage || resolved
	})
	slices.SortStableFunc(comments, func(a, b crowdinStringComment) int {
		left, _ := time.Parse(time.RFC3339, a.CreatedAt)
		right, _ := time.Parse(time.RFC3339, b.CreatedAt)
		return right.Compare(left)
	})
	mapped := make([]StringComment, len(comments))
	for i, comment := range comments {
		mapped[i] = mapCrowdinStringComment(comment)
	}
	return mapped, nil
}

func (c *crowdin) AddStringComment(ctx context.Context, ref StringRef, comment NewStringComment) (*StringComment, error) {
	projectID, stringID, err := crowdinStringIDs(ref.ProjectID, ref.StringID)
	if err != nil {
		return nil, err
	}
	payload := map[string]any{"text": comment.Text, "stringId": stringID, "targetLanguageId": ref.Locale, "type": "comment"}
	if comment.Issue {
		payload["type"] = "issue"
		payload["issueType"] = "general_question"
		if slices.Contains(crowdinIssueTypes, comment.IssueType) {
			payload["issueType"] = comment.IssueType
		}
	}
	created, err := crowdinSend[crowdinStringComment](ctx, c, http.MethodPost, fmt.Sprintf("/projects/%d/comments", projectID), payload)
	if err != nil {
		return nil, err
	}
	mapped := mapCrowdinStringComment(created)
	return &mapped, nil
}

func (c *crowdin) ResolveStringComment(ctx context.Context, projectID, commentID string) (*StringComment, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	id, commentErr := crowdinIntID(commentID, "comment id")
	if projectErr != nil || commentErr != nil {
		return nil, stringInputError("invalid_crowdin_project_or_comment_id", "Crowdin project or comment identifier is invalid.")
	}
	updated, err := crowdinSend[crowdinStringComment](ctx, c, http.MethodPatch, fmt.Sprintf("/projects/%d/comments/%d", project, id), []map[string]any{
		{"op": "replace", "path": "/issueStatus", "value": "resolved"},
	})
	if err != nil {
		return nil, err
	}
	mapped := mapCrowdinStringComment(updated)
	return &mapped, nil
}

func (c *crowdin) SetStringsHidden(ctx context.Context, projectID string, stringIDs []string, hidden bool) (int, error) {
	invalid := stringInputError("invalid_crowdin_project_or_string_id", "Crowdin project or string identifier is invalid.")
	project, err := crowdinIntID(projectID, "project id")
	if err != nil {
		return 0, invalid
	}
	ids, err := crowdinIntIDs(stringIDs, "string id")
	if err != nil || len(ids) == 0 {
		return 0, invalid
	}
	slices.Sort(ids)
	ids = slices.Compact(ids)
	updated := 0
	for batch := range slices.Chunk(ids, crowdinSourceStringBatchPatchLimit) {
		operations := make([]map[string]any, len(batch))
		for i, id := range batch {
			operations[i] = map[string]any{"op": "replace", "path": "/" + strconv.Itoa(id) + "/isHidden", "value": hidden}
		}
		if err := c.doJSON(ctx, http.MethodPatch, "/projects/"+strconv.Itoa(project)+"/strings", operations, nil); err != nil {
			if providerStatus(err, http.StatusBadRequest, http.StatusForbidden) {
				return 0, stringInputError("crowdin_hidden_strings_forbidden", "Crowdin did not allow updating hidden strings. Managers can hide strings.")
			}
			return 0, err
		}
		updated += len(batch)
	}
	return updated, nil
}

func mapCrowdinStringComment(comment crowdinStringComment) StringComment {
	mapped := StringComment{
		ID:        strconv.Itoa(comment.ID),
		Type:      "comment",
		Status:    comment.IssueStatus,
		Text:      comment.Text,
		CreatedAt: trimmedPtr(&comment.CreatedAt),
		Locale:    trimmedPtr(&comment.LanguageID),
	}
	if strings.EqualFold(comment.Type, "issue") {
		mapped.Type = "issue"
	}
	if comment.User != nil {
		mapped.Author = firstPtr(comment.User.FullName, &comment.User.Username)
	}
	return mapped
}
