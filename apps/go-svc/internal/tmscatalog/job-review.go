package tmscatalog

import (
	"context"
	"net/http"
	"regexp"
	"strings"
)

const (
	reviewIssue       = "issue"
	reviewComment     = "comment"
	reviewTaskComment = "task_comment"

	reviewOpen     = "open"
	reviewResolved = "resolved"
	reviewUnknown  = "unknown"
)

// ReviewThread is a comment or issue people left on a job or its strings.
type ReviewThread struct {
	// ID stays the same between reads, so a later read replaces the thread.
	ID         string          `json:"threadId"`
	Kind       string          `json:"kind"`
	State      string          `json:"state"`
	Subject    *string         `json:"subject"`
	IssueType  *string         `json:"issueType"`
	Item       *ReviewItem     `json:"item"`
	Locale     *string         `json:"locale"`
	Comments   []ReviewComment `json:"comments"`
	Author     *ReviewAuthor   `json:"author"`
	Resolver   *ReviewAuthor   `json:"resolver"`
	CreatedAt  *string         `json:"createdAt"`
	UpdatedAt  *string         `json:"updatedAt"`
	ResolvedAt *string         `json:"resolvedAt"`
	Context    ReviewContext   `json:"providerContext"`
}

// ReviewItem is the string a thread is about.
type ReviewItem struct {
	StringID string `json:"externalStringId"`
	Locale   string `json:"locale,omitempty"`
}

// ReviewComment is one message of a thread.
type ReviewComment struct {
	ID        string        `json:"externalCommentId"`
	Body      string        `json:"body"`
	Author    *ReviewAuthor `json:"author"`
	CreatedAt *string       `json:"createdAt"`
	UpdatedAt *string       `json:"updatedAt"`
}

// ReviewAuthor is a TMS user.
type ReviewAuthor struct {
	ID          *string `json:"externalUserId"`
	Username    *string `json:"username"`
	DisplayName *string `json:"displayName"`
}

// ReviewContext says where a thread is in the TMS.
type ReviewContext struct {
	ProjectID string  `json:"externalProjectId"`
	JobID     string  `json:"externalJobId"`
	ThreadID  string  `json:"externalThreadId"`
	CommentID string  `json:"externalCommentId"`
	URL       *string `json:"providerUrl"`
}

// JobReviewer reads what people said about a job, and posts what an agent found.
type JobReviewer interface {
	// JobReview returns ErrJobNotFound when the project has no such job.
	JobReview(ctx context.Context, projectID, jobID string) ([]ReviewThread, error)
	// openFindings are the comments on the strings that can hold a finding.
	openFindings(ctx context.Context, projectID string, stringIDs []string) ([]StringComment, error)
	postFinding(ctx context.Context, projectID string, finding JobFinding) (*StringComment, error)
}

// newReviewThread starts a thread whose first comment is its subject.
func newReviewThread(providerKind, projectID, jobID, kind, threadID string, first ReviewComment) ReviewThread {
	projectID, jobID = strings.TrimSpace(projectID), strings.TrimSpace(jobID)
	first.Body = strings.TrimSpace(first.Body)
	return ReviewThread{
		ID:        strings.Join([]string{providerKind, projectID, jobID, kind, threadID}, ":"),
		Kind:      kind,
		State:     reviewUnknown,
		Subject:   stringPtr(first.Body),
		Comments:  []ReviewComment{first},
		Author:    first.Author,
		CreatedAt: first.CreatedAt,
		UpdatedAt: first.UpdatedAt,
		Context:   ReviewContext{ProjectID: projectID, JobID: jobID, ThreadID: threadID, CommentID: first.ID},
	}
}

// JobFinding is a problem an agent found in a translation.
type JobFinding struct {
	ID       string `json:"findingId"`
	StringID string `json:"externalStringId"`
	Locale   string `json:"locale"`
	// Severity is error, warning or info.
	Severity string `json:"severity"`
	Text     string `json:"text"`
}

// JobFindingResult says what became of a finding. Status is posted, skipped when
// the TMS already has it, or failed.
type JobFindingResult struct {
	ID        string  `json:"findingId"`
	Status    string  `json:"status"`
	CommentID *string `json:"externalCommentId"`
	Message   *string `json:"message"`
}

const findingParallel = 5

var errFindingWithoutLocale = stringInputError("missing_finding_locale", "The finding names no language")

// findingMarker names the finding in its comment, so it is not posted twice.
var findingMarker = regexp.MustCompile(`\[hyperlocalise:finding=([^\]]+)\]`)

// PostJobFindings comments on the strings the findings are about, once per finding.
// It returns an error only when nothing was posted.
func PostJobFindings(ctx context.Context, reviewer JobReviewer, projectID string, findings []JobFinding) ([]JobFindingResult, error) {
	accepted := []JobFinding{}
	stringIDs := []string{}
	seen := map[string]bool{}
	for _, finding := range findings {
		finding.StringID, finding.Locale = strings.TrimSpace(finding.StringID), strings.TrimSpace(finding.Locale)
		if !seen["finding "+finding.ID] {
			seen["finding "+finding.ID] = true
			accepted = append(accepted, finding)
		}
		if finding.StringID != "" && !seen["string "+finding.StringID] {
			seen["string "+finding.StringID] = true
			stringIDs = append(stringIDs, finding.StringID)
		}
	}
	existing := map[string]string{}
	if len(stringIDs) > 0 {
		comments, err := reviewer.openFindings(ctx, projectID, stringIDs)
		if err != nil {
			return nil, err
		}
		for _, comment := range comments {
			if match := findingMarker.FindStringSubmatch(comment.Text); match != nil {
				existing[match[1]] = comment.ID
			}
		}
	}

	errs := make([]error, len(accepted))
	indexes := make([]int, len(accepted))
	for index := range accepted {
		indexes[index] = index
	}
	results, err := mapConcurrent(ctx, indexes, findingParallel, func(ctx context.Context, index int) (JobFindingResult, error) {
		finding := accepted[index]
		if commentID, ok := existing[finding.ID]; ok {
			return JobFindingResult{ID: finding.ID, Status: "skipped", CommentID: &commentID}, nil
		}
		finding.Text = "[hyperlocalise:finding=" + finding.ID + "]\n" + finding.Text
		comment, err := reviewer.postFinding(ctx, projectID, finding)
		if err != nil {
			errs[index] = err
			return JobFindingResult{ID: finding.ID, Status: "failed", Message: stringPtr(saveFailureMessage(err))}, nil
		}
		return JobFindingResult{ID: finding.ID, Status: "posted", CommentID: &comment.ID}, nil
	})
	if err != nil {
		return nil, err
	}
	for _, err := range errs {
		if !providerStatus(err, http.StatusUnauthorized) {
			return results, nil
		}
	}
	if len(errs) > 0 {
		return nil, errs[0]
	}
	return results, nil
}
