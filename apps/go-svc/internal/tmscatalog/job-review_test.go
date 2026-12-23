package tmscatalog

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func jobReviewTest(t *testing.T, kind string, routes stringsRoutes) (JobReviewer, *[]recordedRequest) {
	t.Helper()
	editor, writes := stringsTestEditor(t, kind, routes)
	return editor.(JobReviewer), writes
}

func requireThread(t *testing.T, want, got ReviewThread) {
	t.Helper()
	want.Context.ProjectID, want.Context.JobID, want.Context.CommentID = got.Context.ProjectID, got.Context.JobID, got.Context.CommentID
	want.Subject, want.Author, want.CreatedAt = &got.Comments[0].Body, got.Comments[0].Author, got.Comments[0].CreatedAt
	require.Equal(t, want, got)
}

func TestCrowdinJobReview(t *testing.T) {
	t.Parallel()
	reviewer, _ := jobReviewTest(t, "crowdin", stringsRoutes{
		"GET /projects/1":         `{"data":{"id":1,"name":"Site","webUrl":"https://crowdin.test/site/"}}`,
		"GET /projects/1/tasks/9": `{"data":{"id":9,"targetLanguageId":"fr","webUrl":"https://crowdin.test/tasks/9","stringIds":[6]}}`,
		"GET /projects/1/strings": `{"data":[{"data":{"id":5,"identifier":"title","text":"Hello"}}]}`,
		"GET /projects/1/comments": `{"data":[
			{"data":{"id":1,"stringId":5,"text":" Wrong ","languageId":"fr","type":"issue","issueType":"translation_mistake","issueStatus":"resolved","createdAt":"2026-12-01T10:00:00Z","resolvedAt":"2026-12-02T10:00:00Z","user":{"id":3,"username":"ann","fullName":"Ann B"},"resolver":{"id":4,"username":"bo"}}},
			{"data":{"id":2,"stringId":6,"text":"Tone?","type":"comment","createdAt":"2026-12-01T10:00:00Z"}},
			{"data":{"id":3,"stringId":7,"text":"Other job","type":"comment"}}
		]}`,
		"GET /projects/1/tasks/9/comments": `{"data":[{"data":{"id":8,"userId":3,"taskId":9,"text":"Hurry","createdAt":"2026-12-03T10:00:00Z","updatedAt":"2026-12-04T10:00:00Z"}}]}`,
	})
	threads, err := reviewer.JobReview(t.Context(), "1", "9")
	require.NoError(t, err)
	require.Len(t, threads, 3)
	ann := &ReviewAuthor{ID: stringPtr("3"), Username: stringPtr("ann"), DisplayName: stringPtr("Ann B")}
	created, resolved := stringPtr("2026-12-01T10:00:00Z"), stringPtr("2026-12-02T10:00:00Z")
	requireThread(t, ReviewThread{
		ID: "crowdin:1:9:issue:1", Kind: "issue", State: "resolved", IssueType: stringPtr("translation_mistake"),
		Item: &ReviewItem{StringID: "5", Locale: "fr"}, Locale: stringPtr("fr"),
		Comments:  []ReviewComment{{ID: "1", Body: "Wrong", Author: ann, CreatedAt: created, UpdatedAt: resolved}},
		Resolver:  &ReviewAuthor{ID: stringPtr("4"), Username: stringPtr("bo"), DisplayName: stringPtr("bo")},
		UpdatedAt: resolved, ResolvedAt: resolved,
		Context: ReviewContext{ThreadID: "1", URL: stringPtr("https://crowdin.test/site/comments?commentId=1&stringId=5")},
	}, threads[0])
	require.Equal(t, "crowdin:1:9:comment:2", threads[1].ID)
	require.Equal(t, "unknown", threads[1].State)
	require.Equal(t, "crowdin:1:9:task_comment:8", threads[2].ID)
	require.Equal(t, "https://crowdin.test/tasks/9#comment-8", *threads[2].Context.URL)
	require.Nil(t, threads[2].Item)
}

func TestPhraseJobReview(t *testing.T) {
	t.Parallel()
	reviewer, _ := jobReviewTest(t, "phrase", stringsRoutes{
		"GET /projects/1/jobs/j1":                     `{"id":"j1","branch":{"name":"next"},"keys":[{"id":"k1"},{"id":"gone"}]}`,
		"GET /projects/1/keys/k1/comments":            `[{"id":"c1","message":"Check","created_at":"2026-12-01T10:00:00Z","has_replies":true,"user":{"id":"u1","username":"ann","name":"Ann"},"locales":[{"id":"l1","name":"French","code":"fr"}]}]`,
		"GET /projects/1/keys/k1/comments/c1/replies": `[{"id":"c2","message":"Done","created_at":"2026-12-02T10:00:00Z"}]`,
		"GET /projects/1/keys/gone/comments":          http.StatusNotFound,
	})
	threads, err := reviewer.JobReview(t.Context(), "1", "j1")
	require.NoError(t, err)
	require.Len(t, threads, 1)
	first, second := stringPtr("2026-12-01T10:00:00Z"), stringPtr("2026-12-02T10:00:00Z")
	requireThread(t, ReviewThread{
		ID: "phrase:1:j1:comment:strings-key:k1:c1", Kind: "comment", State: "unknown",
		Item: &ReviewItem{StringID: "k1", Locale: "fr"}, Locale: stringPtr("fr"),
		Comments: []ReviewComment{
			{ID: "c1", Body: "Check", Author: &ReviewAuthor{ID: stringPtr("u1"), Username: stringPtr("ann"), DisplayName: stringPtr("Ann")}, CreatedAt: first, UpdatedAt: first},
			{ID: "c2", Body: "Done", CreatedAt: second, UpdatedAt: second},
		},
		UpdatedAt: first,
		Context:   ReviewContext{ThreadID: "strings-key:k1:c1"},
	}, threads[0])
}

func TestLokaliseJobReview(t *testing.T) {
	t.Parallel()
	reviewer, _ := jobReviewTest(t, "lokalise", stringsRoutes{
		"GET /projects/p.1/tasks/9":  `{"task":{"task_id":9,"languages":[{"language_iso":"fr","keys":[5]}]}}`,
		"GET /projects/p.1/comments": `{"comments":[{"comment_id":44,"key_id":5,"comment":"Check","added_by":420,"added_by_email":"a@b.co","added_at_timestamp":1796875498},{"comment_id":45,"key_id":6,"comment":"Other"}]}`,
	})
	threads, err := reviewer.JobReview(t.Context(), "p.1", "9")
	require.NoError(t, err)
	require.Len(t, threads, 1)
	require.Equal(t, "lokalise:p.1:9:comment:44", threads[0].ID)
	require.Equal(t, &ReviewItem{StringID: "5"}, threads[0].Item)
	require.Equal(t, "420", *threads[0].Author.ID)
	require.Equal(t, "https://app.lokalise.com/project/p.1/?comment=44&key=5&task=9", *threads[0].Context.URL)
}

func TestSmartlingJobReview(t *testing.T) {
	t.Parallel()
	const issues = "POST " + smartlingIssuesAPI + "/projects/p1/issues/list"
	reviewer, requests := jobReviewTest(t, "smartling", stringsRoutes{
		"GET " + smartlingJobsAPI + "/projects/p1/jobs/j1": `{"response":{"code":"SUCCESS","data":{"translationJobUid":"j1"}}}`,
		"GET " + "/projects-api/v2/projects/p1":            `{"response":{"code":"SUCCESS","data":{"projectId":"p1","accountUid":"a1"}}}`,
		issues:                                             `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"issueUid":"i1","issueText":"Check","issueTypeCode":"TRANSLATION","issueStateCode":"OPENED","createdDate":"2026-12-01T10:00:00Z","reportedByUserUid":"u1","string":{"hashcode":"h1","localeId":"fr-FR"}}]}}}`,
	})
	threads, err := reviewer.JobReview(t.Context(), "p1", "j1")
	require.NoError(t, err)
	require.Len(t, threads, 1)
	created := stringPtr("2026-12-01T10:00:00Z")
	requireThread(t, ReviewThread{
		ID: "smartling:p1:j1:issue:i1", Kind: "issue", State: "open", IssueType: stringPtr("TRANSLATION"),
		Item: &ReviewItem{StringID: "h1", Locale: "fr-FR"}, Locale: stringPtr("fr-FR"),
		Comments:  []ReviewComment{{ID: "i1", Body: "Check", Author: &ReviewAuthor{ID: stringPtr("u1")}, CreatedAt: created, UpdatedAt: created}},
		UpdatedAt: created,
		Context:   ReviewContext{ThreadID: "i1", URL: stringPtr("https://dashboard.smartling.com/app/accounts/a1/project/p1/dashboard")},
	}, threads[0])
	requireWrites(t, *requests, recordedRequest{issues, `{"jobFilter":{"jobUids":["j1"]},"limit":100,"offset":0}`})
}

func TestJobReviewOfAMissingJob(t *testing.T) {
	t.Parallel()
	for kind, jobID := range map[string]string{"crowdin": "9", "phrase": "j1", "lokalise": "9", "smartling": "j1"} {
		reviewer, _ := jobReviewTest(t, kind, stringsRoutes{
			"GET /projects/1/tasks/9":                         http.StatusNotFound,
			"GET /projects/1/jobs/j1":                         http.StatusNotFound,
			"GET " + smartlingJobsAPI + "/projects/1/jobs/j1": http.StatusNotFound,
		})
		_, err := reviewer.JobReview(t.Context(), "1", jobID)
		require.ErrorIs(t, err, ErrJobNotFound, kind)
	}
}

func TestPostJobFindings(t *testing.T) {
	t.Parallel()
	const smartlingIssues = smartlingIssuesAPI + "/projects/1/issues"
	for kind, test := range map[string]struct {
		routes    stringsRoutes
		requests  []recordedRequest
		commentID string
	}{
		"crowdin": {
			stringsRoutes{
				"GET /projects/1/comments?issueStatus=unresolved&type=issue&limit=500&offset=0": `{"data":[
					{"data":{"id":7,"stringId":5,"type":"issue","text":"[hyperlocalise:finding=old]\nx"}},
					{"data":{"id":8,"stringId":99,"type":"issue","text":"[hyperlocalise:finding=new]\nx"}}]}`,
				"POST /projects/1/comments": `{"data":{"id":9,"stringId":5}}`,
			},
			[]recordedRequest{{"POST /projects/1/comments", `{"text":"[hyperlocalise:finding=new]\nBad","stringId":5,"targetLanguageId":"fr","type":"issue","issueType":"translation_mistake"}`}},
			"9",
		},
		"lokalise": {
			stringsRoutes{
				"GET /projects/1/keys/5/comments":  `{"comments":[{"comment_id":7,"key_id":5,"comment":"[hyperlocalise:finding=old]\nx"}]}`,
				"POST /projects/1/keys/5/comments": `{"comments":[{"comment_id":9,"key_id":5}]}`,
			},
			[]recordedRequest{{"POST /projects/1/keys/5/comments", `{"comments":[{"comment":"[hyperlocalise:finding=new]\nBad"}]}`}},
			"9",
		},
		"smartling": {
			stringsRoutes{
				"POST " + smartlingIssues + "/list": `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"issueUid":"7","issueText":"[hyperlocalise:finding=old]\nx"}]}}}`,
				"POST " + smartlingIssues:           `{"response":{"code":"SUCCESS","data":{"issueUid":"i9"}}}`,
			},
			[]recordedRequest{
				{"POST " + smartlingIssues + "/list", `{"stringFilter":{"hashcodes":["5"]},"issueStateCodes":["OPENED"],"limit":100,"offset":0}`},
				{"POST " + smartlingIssues, `{"string":{"hashcode":"5","localeId":"fr"},"issueTypeCode":"TRANSLATION","issueSubTypeCode":"REVIEW_TRANSLATION","issueSeverityLevelCode":"HIGH","issueText":"[hyperlocalise:finding=new]\nBad"}`},
			},
			"i9",
		},
	} {
		t.Run(kind, func(t *testing.T) {
			t.Parallel()
			reviewer, requests := jobReviewTest(t, kind, test.routes)
			finding := JobFinding{ID: "new", StringID: " 5 ", Locale: "fr", Severity: "error", Text: "Bad"}
			results, err := PostJobFindings(t.Context(), reviewer, "1", []JobFinding{
				{ID: "old", StringID: "5", Locale: "fr", Text: "Known"}, finding, finding, {ID: "blank", Locale: "fr", Text: "No string"},
			})
			require.NoError(t, err)
			require.Len(t, results, 3)
			require.Equal(t, JobFindingResult{ID: "old", Status: "skipped", CommentID: stringPtr("7")}, results[0])
			require.Equal(t, JobFindingResult{ID: "new", Status: "posted", CommentID: &test.commentID}, results[1])
			require.Equal(t, "failed", results[2].Status)
			require.NotNil(t, results[2].Message)
			requireWrites(t, *requests, test.requests...)
		})
	}
}

func TestPostJobFindingsFailures(t *testing.T) {
	t.Parallel()
	post := func(status int, locale string) ([]JobFindingResult, error) {
		reviewer, _ := jobReviewTest(t, "crowdin", stringsRoutes{
			"GET /projects/1/comments":  `{"data":[]}`,
			"POST /projects/1/comments": status,
		})
		return PostJobFindings(t.Context(), reviewer, "1", []JobFinding{{ID: "f1", StringID: "5", Locale: locale, Text: "Bad"}})
	}
	results, err := post(http.StatusBadRequest, "fr")
	require.NoError(t, err)
	require.Equal(t, "failed", results[0].Status)

	results, err = post(http.StatusOK, "")
	require.NoError(t, err)
	require.Equal(t, "The finding names no language", *results[0].Message)

	_, err = post(http.StatusUnauthorized, "fr")
	require.True(t, providerStatus(err, http.StatusUnauthorized), err)

	reviewer, _ := jobReviewTest(t, "phrase", nil)
	_, err = PostJobFindings(t.Context(), reviewer, "1", []JobFinding{{ID: "f1", StringID: "k1", Locale: "fr", Text: "Bad"}})
	require.ErrorIs(t, err, ErrUnsupported)
}
