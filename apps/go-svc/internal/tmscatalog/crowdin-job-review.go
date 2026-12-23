package tmscatalog

import (
	"context"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// crowdinFindingTypes are Crowdin's issue types for a finding's severity.
var crowdinFindingTypes = map[string]string{"error": "translation_mistake", "warning": "general_question", "info": "context_request"}

// JobReview reads the comments and issues on the task's strings, then the task's own
// comments. Crowdin can't list comments by task, so it reads the project's.
func (c *crowdin) JobReview(ctx context.Context, projectID, jobID string) ([]ReviewThread, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	id, taskErr := crowdinIntID(jobID, "taskId")
	if projectErr != nil || taskErr != nil {
		return nil, ErrJobNotFound
	}
	projectPath := "/projects/" + strconv.Itoa(project)
	task, err := crowdinGet[crowdinTask](ctx, c, projectPath+"/tasks/"+strconv.Itoa(id))
	if notFound(err) {
		return nil, ErrJobNotFound
	}
	if err != nil {
		return nil, err
	}
	details, err := crowdinGet[crowdinProject](ctx, c, projectPath)
	if err != nil {
		return nil, err
	}
	items, _, err := c.taskStrings(ctx, project, task)
	if err != nil {
		return nil, err
	}
	stringIDs := task.StringIDs
	for _, item := range items {
		stringIDs = append(stringIDs, item.ID)
	}
	comments, err := c.commentsOn(ctx, project, stringIDs, "")
	if err != nil {
		return nil, err
	}
	threads := []ReviewThread{}
	projectURL := strings.TrimRight(deref(details.WebURL), "/")
	for _, comment := range comments {
		thread := comment.thread(projectID, jobID)
		if projectURL != "" {
			thread.Context.URL = stringPtr(fmt.Sprintf("%s/comments?commentId=%d&stringId=%d", projectURL, comment.ID, comment.StringID))
		}
		threads = append(threads, thread)
	}
	taskComments, err := c.ListTaskComments(ctx, projectID, jobID)
	if err != nil {
		return nil, err
	}
	taskURL := strings.TrimRight(task.WebURL, "/")
	for _, comment := range taskComments {
		thread := newReviewThread("crowdin", projectID, jobID, reviewTaskComment, comment.ID, ReviewComment{
			ID: comment.ID, Body: comment.Text, Author: &ReviewAuthor{ID: stringPtr(comment.UserID)},
			CreatedAt: trimmedPtr(&comment.CreatedAt), UpdatedAt: trimmedPtr(&comment.UpdatedAt),
		})
		if taskURL != "" {
			thread.Context.URL = stringPtr(taskURL + "#comment-" + comment.ID)
		}
		threads = append(threads, thread)
	}
	return threads, nil
}

// commentsOn lists the project's comments on the strings. filter is an extra query.
func (c *crowdin) commentsOn(ctx context.Context, projectID int, stringIDs []int, filter string) ([]crowdinStringComment, error) {
	if len(stringIDs) == 0 {
		return nil, nil
	}
	comments, err := crowdinList[crowdinStringComment](ctx, c, "/projects/"+strconv.Itoa(projectID)+"/comments"+filter)
	if err != nil {
		return nil, err
	}
	wanted := make(map[int]bool, len(stringIDs))
	for _, id := range stringIDs {
		wanted[id] = true
	}
	return slices.DeleteFunc(comments, func(comment crowdinStringComment) bool { return !wanted[comment.StringID] }), nil
}

func (c crowdinStringComment) thread(projectID, jobID string) ReviewThread {
	mapped := mapCrowdinStringComment(c)
	thread := newReviewThread("crowdin", projectID, jobID, mapped.Type, mapped.ID, ReviewComment{
		ID: mapped.ID, Body: mapped.Text, Author: c.User.author(), CreatedAt: mapped.CreatedAt, UpdatedAt: firstPtr(c.ResolvedAt, mapped.CreatedAt),
	})
	thread.Locale = mapped.Locale
	thread.Item = &ReviewItem{StringID: strconv.Itoa(c.StringID), Locale: deref(mapped.Locale)}
	thread.IssueType, thread.Resolver, thread.ResolvedAt = trimmedPtr(c.IssueType), c.Resolver.author(), trimmedPtr(c.ResolvedAt)
	if mapped.Type == reviewIssue {
		switch deref(c.IssueStatus) {
		case "resolved":
			thread.State = reviewResolved
		case "unresolved":
			thread.State = reviewOpen
		}
	}
	return thread
}

func (u *crowdinCommentUser) author() *ReviewAuthor {
	if u == nil {
		return nil
	}
	return &ReviewAuthor{ID: optionalID(u.ID), Username: trimmedPtr(&u.Username), DisplayName: firstPtr(u.FullName, &u.Username)}
}

func (c *crowdin) openFindings(ctx context.Context, projectID string, stringIDs []string) ([]StringComment, error) {
	project, err := crowdinIntID(projectID, "project id")
	if err != nil {
		return nil, stringInputError("invalid_crowdin_project_id", "Crowdin project identifier is invalid.")
	}
	ids := []int{}
	for _, stringID := range stringIDs {
		if id, err := crowdinIntID(stringID, "string id"); err == nil {
			ids = append(ids, id)
		}
	}
	filter := url.Values{"type": {"issue"}, "issueStatus": {"unresolved"}}
	comments, err := c.commentsOn(ctx, project, ids, "?"+filter.Encode())
	mapped := make([]StringComment, len(comments))
	for index, comment := range comments {
		mapped[index] = mapCrowdinStringComment(comment)
	}
	return mapped, err
}

func (c *crowdin) postFinding(ctx context.Context, projectID string, finding JobFinding) (*StringComment, error) {
	if finding.Locale == "" {
		return nil, errFindingWithoutLocale
	}
	return c.AddStringComment(ctx, StringRef{ProjectID: projectID, StringID: finding.StringID, Locale: finding.Locale},
		NewStringComment{Text: finding.Text, Issue: true, IssueType: crowdinFindingTypes[finding.Severity]})
}
