package tmscatalog

import (
	"context"
	"net/url"
	"strings"
)

// smartlingFindingKind is the type and subtype of an issue an agent opens.
var smartlingFindingKind = [2]string{"TRANSLATION", "REVIEW_TRANSLATION"}

var smartlingFindingSeverities = map[string]string{"error": "HIGH", "warning": "MEDIUM", "info": "LOW"}

// JobReview reads the issues on the job's strings.
func (s *smartling) JobReview(ctx context.Context, projectID, jobID string) ([]ReviewThread, error) {
	projectID, jobID = strings.TrimSpace(projectID), strings.TrimSpace(jobID)
	if projectID == "" || jobID == "" {
		return nil, ErrJobNotFound
	}
	job, err := s.job(ctx, projectID, jobID)
	if err != nil {
		return nil, err
	}
	if job == nil {
		return nil, ErrJobNotFound
	}
	details, err := s.projectDetails(ctx, projectID)
	if err != nil {
		return nil, err
	}
	issues, err := s.issues(ctx, projectID, map[string]any{"jobFilter": map[string]any{"jobUids": []string{jobID}}})
	if err != nil {
		return nil, err
	}
	threads := make([]ReviewThread, len(issues))
	for index, issue := range issues {
		thread := newReviewThread("smartling", projectID, jobID, reviewIssue, issue.UID, ReviewComment{
			ID: issue.UID, Body: issue.Text, Author: smartlingReviewAuthor(issue.ReportedBy),
			CreatedAt: trimmedPtr(issue.CreatedDate), UpdatedAt: firstPtr(issue.ResolvedDate, issue.CreatedDate),
		})
		switch issue.State {
		case "OPENED":
			thread.State = reviewOpen
		case smartlingIssueResolved:
			thread.State = reviewResolved
		}
		thread.IssueType, thread.ResolvedAt, thread.Resolver = trimmedPtr(&issue.Type), trimmedPtr(issue.ResolvedDate), smartlingReviewAuthor(issue.ResolvedBy)
		thread.Locale = trimmedPtr(&issue.String.LocaleID)
		if hashcode := strings.TrimSpace(issue.String.Hashcode); hashcode != "" {
			thread.Item = &ReviewItem{StringID: hashcode, Locale: deref(thread.Locale)}
		}
		if details.AccountUID != "" {
			thread.Context.URL = stringPtr("https://dashboard.smartling.com/app/accounts/" + url.PathEscape(details.AccountUID) + "/project/" + url.PathEscape(projectID) + "/dashboard")
		}
		threads[index] = thread
	}
	return threads, nil
}

func smartlingReviewAuthor(userUID string) *ReviewAuthor {
	if blank(userUID) {
		return nil
	}
	return &ReviewAuthor{ID: &userUID}
}

func (s *smartling) openFindings(ctx context.Context, projectID string, stringIDs []string) ([]StringComment, error) {
	return chunked(ctx, stringIDs, stringScanPageSize, 1, func(ctx context.Context, hashcodes []string) ([]StringComment, error) {
		issues, err := s.issues(ctx, strings.TrimSpace(projectID), map[string]any{
			"stringFilter": map[string]any{"hashcodes": hashcodes}, "issueStateCodes": []string{"OPENED"},
		})
		comments := make([]StringComment, len(issues))
		for index, issue := range issues {
			comments[index] = mapSmartlingIssue(issue)
		}
		return comments, err
	})
}

func (s *smartling) postFinding(ctx context.Context, projectID string, finding JobFinding) (*StringComment, error) {
	if finding.Locale == "" {
		return nil, errFindingWithoutLocale
	}
	hashcode, err := smartlingHashcode(StringRef{StringID: finding.StringID})
	if err != nil {
		return nil, err
	}
	severity := firstNonBlank(smartlingFindingSeverities[finding.Severity], "LOW")
	return s.createIssue(ctx, strings.TrimSpace(projectID), hashcode, finding.Locale, smartlingFindingKind, severity, finding.Text)
}
