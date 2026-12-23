package smartling

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	maxJobNameLength   = 170
	maxIssueTextLength = 4000
	maxMTItems         = 1000
	maxMTKeyLength     = 255
	maxMTTextLength    = 64 * 1024
)

var (
	collaborationPageLimit = 100

	smartlingJobStatuses   = []string{"DRAFT", "AWAITING_AUTHORIZATION", "IN_PROGRESS", "COMPLETED", "CANCELLED", "CLOSED", "DELETED"}
	smartlingIssueStates   = []string{"OPENED", "RESOLVED"}
	smartlingIssueTypes    = []string{"SOURCE", "TRANSLATION"}
	smartlingIssueSubTypes = []string{"CLARIFICATION", "MISSPELLING", "POOR_TRANSLATION", "DOES_NOT_FIT_SPACE", "PLACEHOLDER_ISSUE", "REVIEW_TRANSLATION", "CUSTOM", "MT_ERROR"}
	smartlingSeverities    = []string{"LOW", "MEDIUM", "HIGH"}
)

// Job is one Smartling translation job.
type Job struct {
	UID             string   `json:"translationJobUid"`
	Name            string   `json:"jobName"`
	Number          string   `json:"jobNumber,omitempty"`
	Status          string   `json:"jobStatus"`
	DueDate         string   `json:"dueDate,omitempty"`
	TargetLocaleIDs []string `json:"targetLocaleIds,omitempty"`
}

// JobListInput filters the jobs of a project.
type JobListInput struct {
	ProjectID string
	Name      string
	Statuses  []string
}

// JobCreateInput describes a new job.
type JobCreateInput struct {
	ProjectID       string
	Name            string
	Description     string
	DueDate         string
	ReferenceNumber string
	TargetLocaleIDs []string
}

// JobFileInput adds one uploaded file to a job.
type JobFileInput struct {
	ProjectID       string
	JobUID          string
	FileURI         string
	TargetLocaleIDs []string
}

// JobFileResult is the outcome of adding a file. ProcessUID is set when Smartling adds it later.
type JobFileResult struct {
	SuccessCount int    `json:"successCount"`
	FailCount    int    `json:"failCount"`
	ProcessUID   string `json:"processUid,omitempty"`
}

// Issue is one Smartling issue, which is how Smartling records comments on strings.
type Issue struct {
	UID      string `json:"issueUid"`
	Number   int    `json:"issueNumber,omitempty"`
	Text     string `json:"issueText"`
	State    string `json:"issueStateCode"`
	Type     string `json:"issueTypeCode"`
	SubType  string `json:"issueSubTypeCode,omitempty"`
	Severity string `json:"issueSeverityLevelCode,omitempty"`
	String   struct {
		Hashcode string `json:"hashcode"`
		LocaleID string `json:"localeId,omitempty"`
	} `json:"string"`
}

// IssueListInput filters the issues of a project.
type IssueListInput struct {
	ProjectID string
	States    []string
	Hashcodes []string
}

// IssueCreateInput describes a new issue on one string.
type IssueCreateInput struct {
	ProjectID string
	Text      string
	Type      string
	SubType   string
	Severity  string
	Hashcode  string
	LocaleID  string
}

// IssueComment is one reply on an issue.
type IssueComment struct {
	UID         string `json:"issueCommentUid"`
	Text        string `json:"commentText"`
	CreatedDate string `json:"createdDate,omitempty"`
}

// Screenshot is one image context.
type Screenshot struct {
	UID     string `json:"contextUid"`
	Name    string `json:"name"`
	Type    string `json:"contextType"`
	Created string `json:"created,omitempty"`
}

// ScreenshotUploadInput describes one image to upload as context.
type ScreenshotUploadInput struct {
	ProjectID string
	FilePath  string
	Name      string
}

// ScreenshotMatchInput uploads an image and matches it to strings. FileURI limits the match to
// the strings of one file.
type ScreenshotMatchInput struct {
	ScreenshotUploadInput
	FileURI string
}

// MTItem is one source text for machine translation.
type MTItem struct {
	Key        string `json:"key"`
	SourceText string `json:"sourceText"`
}

// MTInput asks Smartling MT to translate texts for one locale.
type MTInput struct {
	AccountUID     string
	SourceLocaleID string
	TargetLocaleID string
	Items          []MTItem
}

// MTTranslation is one machine translation.
type MTTranslation struct {
	Key  string `json:"key"`
	Text string `json:"translationText"`
}

func requireSmartlingValue(action, name, value string) error {
	if strings.TrimSpace(value) == "" {
		return fmt.Errorf("%s: %s is required", action, name)
	}
	return nil
}

func requireSmartlingCode(action, name, value string, allowed []string) error {
	if !slices.Contains(allowed, value) {
		return fmt.Errorf("%s: unknown %s %q; use one of %s", action, name, value, strings.Join(allowed, ", "))
	}
	return nil
}

func smartlingProjectURL(baseURL, projectID string, segments ...string) string {
	out := baseURL + "/projects/" + url.PathEscape(strings.TrimSpace(projectID))
	for _, segment := range segments {
		out += "/" + url.PathEscape(strings.TrimSpace(segment))
	}
	return out
}

// call sends one authenticated request and decodes the response data into out when out is not
// nil. Smartling answers ACCEPTED instead of SUCCESS when it finishes the work later.
func (c *HTTPClient) call(ctx context.Context, action, method, endpoint string, payload, out any) error {
	token, err := c.accessToken(ctx)
	if err != nil {
		return err
	}
	var envelope smartlingDataEnvelope
	if payload != nil {
		err = c.sendJSON(ctx, method, endpoint, token, payload, &envelope)
	} else {
		var req *http.Request
		if req, err = http.NewRequestWithContext(ctx, method, endpoint, nil); err == nil {
			req.Header.Set("Authorization", "Bearer "+token)
			err = c.do(req, &envelope)
		}
	}
	if err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return decodeAcceptedSmartlingData(envelope, action, out)
}

func decodeAcceptedSmartlingData(envelope smartlingDataEnvelope, action string, out any) error {
	if strings.EqualFold(envelope.code(), "ACCEPTED") {
		envelope.Response.Code = "SUCCESS"
	}
	if out == nil {
		if code := envelope.code(); code != "" && !strings.EqualFold(code, "SUCCESS") {
			return fmt.Errorf("%s: unexpected response code %s", action, code)
		}
		return nil
	}
	return decodeSmartlingData(envelope, action, out)
}

// ListJobs returns the jobs that match the filters.
func (c *HTTPClient) ListJobs(ctx context.Context, in JobListInput) ([]Job, error) {
	const action = "smartling jobs list"
	if err := requireSmartlingValue(action, "project id", in.ProjectID); err != nil {
		return nil, err
	}
	query := url.Values{"limit": {strconv.Itoa(collaborationPageLimit)}}
	if name := strings.TrimSpace(in.Name); name != "" {
		query.Set("jobName", name)
	}
	for _, status := range in.Statuses {
		if err := requireSmartlingCode(action, "status", status, smartlingJobStatuses); err != nil {
			return nil, err
		}
		query.Add("translationJobStatus", status)
	}
	out := make([]Job, 0)
	for {
		query.Set("offset", strconv.Itoa(len(out)))
		var page struct {
			Items []Job `json:"items"`
		}
		if err := c.call(ctx, action, http.MethodGet, smartlingProjectURL(c.jobsBaseURL, in.ProjectID, "jobs")+"?"+query.Encode(), nil, &page); err != nil {
			return nil, err
		}
		out = append(out, page.Items...)
		if len(page.Items) < collaborationPageLimit {
			return out, nil
		}
	}
}

// CreateJob creates a job without any content.
func (c *HTTPClient) CreateJob(ctx context.Context, in JobCreateInput) (Job, error) {
	const action = "smartling jobs create"
	if err := requireSmartlingValue(action, "project id", in.ProjectID); err != nil {
		return Job{}, err
	}
	name := strings.TrimSpace(in.Name)
	if err := requireSmartlingValue(action, "name", name); err != nil {
		return Job{}, err
	}
	if utf8.RuneCountInString(name) >= maxJobNameLength {
		return Job{}, fmt.Errorf("%s: name must be shorter than %d characters", action, maxJobNameLength)
	}
	payload := map[string]any{"jobName": name}
	for key, value := range map[string]string{"description": in.Description, "dueDate": in.DueDate, "referenceNumber": in.ReferenceNumber} {
		if value = strings.TrimSpace(value); value != "" {
			payload[key] = value
		}
	}
	if len(in.TargetLocaleIDs) > 0 {
		payload["targetLocaleIds"] = in.TargetLocaleIDs
	}
	var out Job
	if err := c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.jobsBaseURL, in.ProjectID, "jobs"), payload, &out); err != nil {
		return Job{}, err
	}
	return out, nil
}

// AddJobFile adds an uploaded file to a job.
func (c *HTTPClient) AddJobFile(ctx context.Context, in JobFileInput) (JobFileResult, error) {
	const action = "smartling jobs add-file"
	for _, field := range [][2]string{{"project id", in.ProjectID}, {"job uid", in.JobUID}, {"file uri", in.FileURI}} {
		if err := requireSmartlingValue(action, field[0], field[1]); err != nil {
			return JobFileResult{}, err
		}
	}
	payload := map[string]any{"fileUri": strings.TrimSpace(in.FileURI)}
	if len(in.TargetLocaleIDs) > 0 {
		payload["targetLocaleIds"] = in.TargetLocaleIDs
	}
	var out JobFileResult
	if err := c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.jobsBaseURL, in.ProjectID, "jobs", in.JobUID, "file", "add"), payload, &out); err != nil {
		return JobFileResult{}, err
	}
	if out.FailCount > 0 {
		return out, fmt.Errorf("%s: Smartling could not add %d strings of %q", action, out.FailCount, in.FileURI)
	}
	return out, nil
}

// AuthorizeJob authorizes a job with the default workflow of every job locale.
func (c *HTTPClient) AuthorizeJob(ctx context.Context, projectID, jobUID string) error {
	return c.moveJob(ctx, projectID, jobUID, "authorize", map[string]string{})
}

// CancelJob cancels a job. Smartling drops its unfinished translations from the workflow.
func (c *HTTPClient) CancelJob(ctx context.Context, projectID, jobUID, reason string) error {
	payload := map[string]string{}
	if reason = strings.TrimSpace(reason); reason != "" {
		payload["reason"] = reason
	}
	return c.moveJob(ctx, projectID, jobUID, "cancel", payload)
}

func (c *HTTPClient) moveJob(ctx context.Context, projectID, jobUID, transition string, payload any) error {
	action := "smartling jobs " + transition
	if err := requireSmartlingValue(action, "project id", projectID); err != nil {
		return err
	}
	if err := requireSmartlingValue(action, "job uid", jobUID); err != nil {
		return err
	}
	return c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.jobsBaseURL, projectID, "jobs", jobUID, transition), payload, nil)
}

// ListIssues returns the issues that match the filters.
func (c *HTTPClient) ListIssues(ctx context.Context, in IssueListInput) ([]Issue, error) {
	const action = "smartling issues list"
	if err := requireSmartlingValue(action, "project id", in.ProjectID); err != nil {
		return nil, err
	}
	payload := map[string]any{"limit": collaborationPageLimit}
	for _, state := range in.States {
		if err := requireSmartlingCode(action, "state", state, smartlingIssueStates); err != nil {
			return nil, err
		}
	}
	if len(in.States) > 0 {
		payload["issueStateCodes"] = in.States
	}
	if len(in.Hashcodes) > 0 {
		payload["stringFilter"] = map[string]any{"hashcodes": in.Hashcodes}
	}
	out := make([]Issue, 0)
	for {
		payload["offset"] = len(out)
		var page struct {
			Items []Issue `json:"items"`
		}
		if err := c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.issuesBaseURL, in.ProjectID, "issues", "list"), payload, &page); err != nil {
			return nil, err
		}
		out = append(out, page.Items...)
		if len(page.Items) < collaborationPageLimit {
			return out, nil
		}
	}
}

// CreateIssue opens an issue on one string.
func (c *HTTPClient) CreateIssue(ctx context.Context, in IssueCreateInput) (Issue, error) {
	const action = "smartling issues create"
	for _, field := range [][2]string{{"project id", in.ProjectID}, {"text", in.Text}, {"string hashcode", in.Hashcode}, {"locale", in.LocaleID}} {
		if err := requireSmartlingValue(action, field[0], field[1]); err != nil {
			return Issue{}, err
		}
	}
	if utf8.RuneCountInString(in.Text) > maxIssueTextLength {
		return Issue{}, fmt.Errorf("%s: text must have at most %d characters", action, maxIssueTextLength)
	}
	if err := requireSmartlingCode(action, "type", in.Type, smartlingIssueTypes); err != nil {
		return Issue{}, err
	}
	if err := requireSmartlingCode(action, "subtype", in.SubType, smartlingIssueSubTypes); err != nil {
		return Issue{}, err
	}
	payload := map[string]any{
		"issueText": in.Text, "issueTypeCode": in.Type, "issueSubTypeCode": in.SubType,
		"string": map[string]string{"hashcode": strings.TrimSpace(in.Hashcode), "localeId": strings.TrimSpace(in.LocaleID)},
	}
	if in.Severity != "" {
		if err := requireSmartlingCode(action, "severity", in.Severity, smartlingSeverities); err != nil {
			return Issue{}, err
		}
		payload["issueSeverityLevelCode"] = in.Severity
	}
	var out Issue
	if err := c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.issuesBaseURL, in.ProjectID, "issues"), payload, &out); err != nil {
		return Issue{}, err
	}
	return out, nil
}

// SetIssueState opens or resolves an issue.
func (c *HTTPClient) SetIssueState(ctx context.Context, projectID, issueUID, state string) error {
	const action = "smartling issues state"
	if err := requireSmartlingValue(action, "project id", projectID); err != nil {
		return err
	}
	if err := requireSmartlingValue(action, "issue uid", issueUID); err != nil {
		return err
	}
	if err := requireSmartlingCode(action, "state", state, smartlingIssueStates); err != nil {
		return err
	}
	return c.call(ctx, action, http.MethodPut, smartlingProjectURL(c.issuesBaseURL, projectID, "issues", issueUID, "state"), map[string]string{"issueStateCode": state}, nil)
}

// CreateIssueComment replies to an issue.
func (c *HTTPClient) CreateIssueComment(ctx context.Context, projectID, issueUID, text string) (IssueComment, error) {
	const action = "smartling issues comment"
	for _, field := range [][2]string{{"project id", projectID}, {"issue uid", issueUID}, {"text", text}} {
		if err := requireSmartlingValue(action, field[0], field[1]); err != nil {
			return IssueComment{}, err
		}
	}
	if utf8.RuneCountInString(text) > maxIssueTextLength {
		return IssueComment{}, fmt.Errorf("%s: text must have at most %d characters", action, maxIssueTextLength)
	}
	var out IssueComment
	if err := c.call(ctx, action, http.MethodPost, smartlingProjectURL(c.issuesBaseURL, projectID, "issues", issueUID, "comments"), map[string]string{"commentText": text}, &out); err != nil {
		return IssueComment{}, err
	}
	return out, nil
}

// ListScreenshots returns the project's image contexts whose name contains nameFilter.
func (c *HTTPClient) ListScreenshots(ctx context.Context, projectID, nameFilter string) ([]Screenshot, error) {
	const action = "smartling screenshots list"
	if err := requireSmartlingValue(action, "project id", projectID); err != nil {
		return nil, err
	}
	query := url.Values{"type": {"IMAGE"}}
	if nameFilter = strings.TrimSpace(nameFilter); nameFilter != "" {
		query.Set("nameFilter", nameFilter)
	}
	out := make([]Screenshot, 0)
	seen := map[string]struct{}{}
	for {
		var page struct {
			// Offset is an opaque token for the next page.
			Offset string       `json:"offset"`
			Items  []Screenshot `json:"items"`
		}
		if err := c.call(ctx, action, http.MethodGet, smartlingProjectURL(c.contextBaseURL, projectID, "contexts")+"?"+query.Encode(), nil, &page); err != nil {
			return nil, err
		}
		out = append(out, page.Items...)
		if page.Offset == "" || len(page.Items) == 0 {
			return out, nil
		}
		if _, repeated := seen[page.Offset]; repeated {
			return nil, fmt.Errorf("%s: pagination repeated offset %q", action, page.Offset)
		}
		seen[page.Offset] = struct{}{}
		query.Set("offset", page.Offset)
	}
}

func (c *HTTPClient) postScreenshot(ctx context.Context, in ScreenshotUploadInput, params map[string]string, out any, segments ...string) error {
	const action = "smartling screenshots upload"
	if err := requireSmartlingValue(action, "project id", in.ProjectID); err != nil {
		return err
	}
	if err := requireImageFile(action, in.FilePath); err != nil {
		return err
	}
	params["name"] = strings.TrimSpace(in.Name)
	if params["name"] == "" {
		params["name"] = filepath.Base(in.FilePath)
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return err
	}
	var envelope smartlingDataEnvelope
	if err := c.uploadMultipart(ctx, smartlingProjectURL(c.contextBaseURL, in.ProjectID, segments...), token, params, "content", in.FilePath, &envelope); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return decodeAcceptedSmartlingData(envelope, action, out)
}

func requireImageFile(action, path string) error {
	file, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	defer func() { _ = file.Close() }()
	head := make([]byte, 512)
	count, _ := file.Read(head)
	if !strings.HasPrefix(http.DetectContentType(head[:count]), "image/") {
		return fmt.Errorf("%s: %q is not an image", action, path)
	}
	return nil
}

// UploadScreenshot uploads an image as context without linking it to strings.
func (c *HTTPClient) UploadScreenshot(ctx context.Context, in ScreenshotUploadInput) (Screenshot, error) {
	var out Screenshot
	if err := c.postScreenshot(ctx, in, map[string]string{}, &out, "contexts"); err != nil {
		return Screenshot{}, err
	}
	return out, nil
}

// UploadAndMatchScreenshot uploads an image and starts a process that links it to the strings
// Smartling finds in it. It returns the process UID.
func (c *HTTPClient) UploadAndMatchScreenshot(ctx context.Context, in ScreenshotMatchInput) (string, error) {
	match := map[string]string{}
	if fileURI := strings.TrimSpace(in.FileURI); fileURI != "" {
		match["contentFileUri"] = fileURI
	}
	encoded, err := json.Marshal(match)
	if err != nil {
		return "", err
	}
	var out struct {
		ProcessUID string `json:"processUid"`
	}
	if err := c.postScreenshot(ctx, in.ScreenshotUploadInput, map[string]string{"matchParams": string(encoded)}, &out, "contexts", "upload-and-match-async"); err != nil {
		return "", err
	}
	return out.ProcessUID, nil
}

// DeleteScreenshot deletes a context.
func (c *HTTPClient) DeleteScreenshot(ctx context.Context, projectID, contextUID string) error {
	const action = "smartling screenshots delete"
	if err := requireSmartlingValue(action, "project id", projectID); err != nil {
		return err
	}
	if err := requireSmartlingValue(action, "context uid", contextUID); err != nil {
		return err
	}
	return c.call(ctx, action, http.MethodDelete, smartlingProjectURL(c.contextBaseURL, projectID, "contexts", contextUID), nil, nil)
}

// MachineTranslate translates texts with Smartling MT. It does not store them in a project.
func (c *HTTPClient) MachineTranslate(ctx context.Context, in MTInput) ([]MTTranslation, error) {
	const action = "smartling mt translate"
	for _, field := range [][2]string{{"account uid", in.AccountUID}, {"source locale", in.SourceLocaleID}, {"target locale", in.TargetLocaleID}} {
		if err := requireSmartlingValue(action, field[0], field[1]); err != nil {
			return nil, err
		}
	}
	if len(in.Items) == 0 || len(in.Items) > maxMTItems {
		return nil, fmt.Errorf("%s: needs 1 to %d texts, got %d", action, maxMTItems, len(in.Items))
	}
	for _, item := range in.Items {
		if item.Key == "" || utf8.RuneCountInString(item.Key) > maxMTKeyLength {
			return nil, fmt.Errorf("%s: key %q must have 1 to %d characters", action, item.Key, maxMTKeyLength)
		}
		if item.SourceText == "" || len(item.SourceText) > maxMTTextLength {
			return nil, fmt.Errorf("%s: text for key %q must have 1 to %d bytes", action, item.Key, maxMTTextLength)
		}
	}
	payload := map[string]any{
		"sourceLocaleId": strings.TrimSpace(in.SourceLocaleID), "targetLocaleId": strings.TrimSpace(in.TargetLocaleID), "items": in.Items,
	}
	var out struct {
		Items []MTTranslation `json:"items"`
	}
	endpoint := c.mtRouterBaseURL + "/accounts/" + url.PathEscape(strings.TrimSpace(in.AccountUID)) + "/smartling-mt"
	if err := c.call(ctx, action, http.MethodPost, endpoint, payload, &out); err != nil {
		return nil, err
	}
	return out.Items, nil
}
