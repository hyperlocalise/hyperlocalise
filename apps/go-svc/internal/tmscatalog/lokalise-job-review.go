package tmscatalog

import (
	"context"
	"net/url"
	"strconv"
	"strings"
)

// JobReview reads the comments on the task's keys. Lokalise has no issues, and its
// comments name no language.
func (l *lokalise) JobReview(ctx context.Context, projectID, jobID string) ([]ReviewThread, error) {
	projectID = strings.TrimSpace(projectID)
	task, err := l.task(ctx, projectID, jobID)
	if err != nil {
		return nil, err
	}
	if task == nil {
		return nil, ErrJobNotFound
	}
	comments, err := l.taskKeyComments(ctx, projectID, task)
	if err != nil {
		return nil, err
	}
	threads := make([]ReviewThread, len(comments))
	for index, comment := range comments {
		id, keyID := strconv.FormatInt(comment.CommentID, 10), strconv.FormatInt(comment.KeyID, 10)
		addedAt := lokaliseTimestamp(comment.AddedAtTimestamp, comment.AddedAt)
		var author *ReviewAuthor
		if email := trimmedPtr(&comment.AddedByEmail); email != nil || comment.AddedBy != nil {
			author = &ReviewAuthor{Username: email, DisplayName: email}
			if comment.AddedBy != nil {
				author.ID = stringPtr(strconv.FormatInt(*comment.AddedBy, 10))
			}
		}
		thread := newReviewThread("lokalise", projectID, jobID, reviewComment, id, ReviewComment{
			ID: id, Body: comment.Comment, Author: author, CreatedAt: addedAt, UpdatedAt: addedAt,
		})
		thread.Item = &ReviewItem{StringID: keyID}
		query := url.Values{"task": {strconv.FormatInt(task.TaskID, 10)}, "key": {keyID}, "comment": {id}}
		thread.Context.URL = stringPtr("https://app.lokalise.com/project/" + url.PathEscape(projectID) + "/?" + query.Encode())
		threads[index] = thread
	}
	return threads, nil
}

func (l *lokalise) openFindings(ctx context.Context, projectID string, stringIDs []string) ([]StringComment, error) {
	return chunked(ctx, stringIDs, 1, findingParallel, func(ctx context.Context, ids []string) ([]StringComment, error) {
		return l.StringComments(ctx, StringRef{ProjectID: strings.TrimSpace(projectID), StringID: ids[0]})
	})
}

func (l *lokalise) postFinding(ctx context.Context, projectID string, finding JobFinding) (*StringComment, error) {
	return l.AddStringComment(ctx, StringRef{ProjectID: strings.TrimSpace(projectID), StringID: finding.StringID}, NewStringComment{Text: finding.Text})
}
