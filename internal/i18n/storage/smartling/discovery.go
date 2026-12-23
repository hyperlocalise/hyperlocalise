package smartling

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
)

const (
	projectsAPIBaseURL = "https://api.smartling.com/projects-api/v2"
	accountsAPIBaseURL = "https://api.smartling.com/accounts-api/v2"
)

var (
	filesListPageLimit    = 100
	filesListMaxPages     = 1000
	projectsListPageLimit = 100
	projectsListMaxPages  = 1000
)

// FileListInput lists source files in a Smartling project.
type FileListInput struct {
	ProjectID string
	URIMask   string
}

// FileListItem is one file from GET /files-api/v2/projects/{id}/files/list.
type FileListItem struct {
	FileURI      string `json:"fileUri"`
	FileType     string `json:"fileType"`
	LastUploaded string `json:"lastUploaded"`
	Created      string `json:"created,omitempty"`
}

// FileStatusInput fetches translation status for one file URI.
type FileStatusInput struct {
	ProjectID string
	FileURI   string
}

// FileStatus is GET /files-api/v2/projects/{id}/file/status.
type FileStatus struct {
	FileURI          string             `json:"fileUri"`
	FileType         string             `json:"fileType"`
	LastUploaded     string             `json:"lastUploaded"`
	TotalStringCount int                `json:"totalStringCount"`
	TotalWordCount   int                `json:"totalWordCount"`
	Items            []FileStatusLocale `json:"items"`
}

// FileStatusLocale is per-locale progress on a file. Smartling moves a string from authorized
// to completed when it is published, so the two counts do not overlap.
type FileStatusLocale struct {
	LocaleID              string `json:"localeId"`
	CompletedStringCount  int    `json:"completedStringCount"`
	CompletedWordCount    int    `json:"completedWordCount"`
	AuthorizedStringCount int    `json:"authorizedStringCount,omitempty"`
	AuthorizedWordCount   int    `json:"authorizedWordCount,omitempty"`
	ExcludedStringCount   int    `json:"excludedStringCount,omitempty"`
	ExcludedWordCount     int    `json:"excludedWordCount,omitempty"`
}

// LocaleProgress is how much of the translatable content is completed for one locale.
type LocaleProgress struct {
	LocaleID         string `json:"localeId"`
	CompletedStrings int    `json:"completedStrings"`
	TotalStrings     int    `json:"totalStrings"`
	CompletedWords   int    `json:"completedWords"`
	TotalWords       int    `json:"totalWords"`
	Percent          int    `json:"percent"`
}

// Complete reports whether there is content and all of it is completed.
func (p LocaleProgress) Complete() bool {
	return p.TotalStrings > 0 && p.CompletedStrings >= p.TotalStrings
}

// LocaleProgress returns the progress of every locale on the file.
func (s FileStatus) LocaleProgress() []LocaleProgress {
	out := make([]LocaleProgress, 0, len(s.Items))
	for _, item := range s.Items {
		out = append(out, LocaleProgress{
			LocaleID:         item.LocaleID,
			CompletedStrings: item.CompletedStringCount,
			TotalStrings:     localeTotal(s.TotalStringCount, item.CompletedStringCount, item.AuthorizedStringCount, item.ExcludedStringCount),
			CompletedWords:   item.CompletedWordCount,
			TotalWords:       localeTotal(s.TotalWordCount, item.CompletedWordCount, item.AuthorizedWordCount, item.ExcludedWordCount),
		}.withPercent())
	}
	return out
}

func (p LocaleProgress) withPercent() LocaleProgress {
	p.Percent = 0
	if p.TotalStrings > 0 {
		p.Percent = p.CompletedStrings * 100 / p.TotalStrings
	}
	return p
}

// localeTotal is the file total without excluded content. Smartling often leaves the file total
// at 0, and then only the completed and authorized content is known.
func localeTotal(fileTotal, completed, authorized, excluded int) int {
	if fileTotal > 0 {
		return max(fileTotal-excluded, completed)
	}
	return completed + authorized
}

// LocaleListInput lists source and target locales for a project.
type LocaleListInput struct {
	ProjectID string
}

// LocaleListItem is a source or target locale from project details.
type LocaleListItem struct {
	LocaleID    string `json:"localeId"`
	Description string `json:"description,omitempty"`
	Source      bool   `json:"source"`
	Enabled     *bool  `json:"enabled,omitempty"`
}

// ProjectListInput lists projects on a Smartling account.
type ProjectListInput struct {
	AccountUID string
}

// ProjectListItem is one account project.
type ProjectListItem struct {
	ProjectID      string `json:"projectId"`
	ProjectName    string `json:"projectName"`
	SourceLocaleID string `json:"sourceLocaleId,omitempty"`
	Archived       bool   `json:"archived,omitempty"`
}

// ProjectInfoInput fetches one project by ID.
type ProjectInfoInput struct {
	ProjectID string
}

// ProjectInfo is GET /projects-api/v2/projects/{id} without target locales.
type ProjectInfo struct {
	ProjectID      string `json:"projectId"`
	ProjectName    string `json:"projectName"`
	AccountUID     string `json:"accountUid,omitempty"`
	SourceLocaleID string `json:"sourceLocaleId,omitempty"`
	Archived       bool   `json:"archived"`
}

// FileDeleteInput deletes one source file URI.
type FileDeleteInput struct {
	ProjectID string
	FileURI   string
}

// FileRenameInput changes a source file URI.
type FileRenameInput struct {
	ProjectID  string
	FileURI    string
	NewFileURI string
}

type filesListPayload struct {
	TotalCount int            `json:"totalCount"`
	Items      []FileListItem `json:"items"`
}

type projectDetailsPayload struct {
	ProjectID               string `json:"projectId"`
	ProjectName             string `json:"projectName"`
	AccountUID              string `json:"accountUid"`
	Archived                bool   `json:"archived"`
	SourceLocaleID          string `json:"sourceLocaleId"`
	SourceLocaleDescription string `json:"sourceLocaleDescription"`
	TargetLocales           []struct {
		LocaleID    string `json:"localeId"`
		Description string `json:"description"`
		Enabled     *bool  `json:"enabled"`
	} `json:"targetLocales"`
}

type projectsListPayload struct {
	TotalCount int               `json:"totalCount"`
	Items      []ProjectListItem `json:"items"`
}

type smartlingDataEnvelope struct {
	Response struct {
		Code string          `json:"code"`
		Data json.RawMessage `json:"data"`
	} `json:"response"`
	Data json.RawMessage `json:"data"`
}

func (e smartlingDataEnvelope) code() string {
	return strings.TrimSpace(e.Response.Code)
}

func (e smartlingDataEnvelope) data() json.RawMessage {
	if len(e.Response.Data) > 0 && string(e.Response.Data) != "null" {
		return e.Response.Data
	}
	return e.Data
}

func decodeSmartlingData(envelope smartlingDataEnvelope, action string, out any) error {
	code := envelope.code()
	if code != "" && !strings.EqualFold(code, "SUCCESS") {
		return fmt.Errorf("%s: unexpected response code %s", action, code)
	}
	raw := envelope.data()
	if len(raw) == 0 || string(raw) == "null" {
		return fmt.Errorf("%s: empty response data", action)
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("%s: decode response data: %w", action, err)
	}
	return nil
}

// ListFiles pages GET /files-api/v2/projects/{id}/files/list with limit=100 and orderBy=fileUri.
func (c *HTTPClient) ListFiles(ctx context.Context, in FileListInput) ([]FileListItem, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return nil, fmt.Errorf("smartling files list: project id is required")
	}

	token, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}

	limit := filesListPageLimit
	if limit <= 0 {
		limit = 100
	}
	maxPages := filesListMaxPages
	if maxPages <= 0 {
		maxPages = 1000
	}

	var all []FileListItem
	offset := 0
	for page := 1; ; page++ {
		if page > maxPages {
			return nil, fmt.Errorf("smartling files list: exceeded maximum page count")
		}
		params := url.Values{}
		params.Set("limit", fmt.Sprintf("%d", limit))
		params.Set("offset", fmt.Sprintf("%d", offset))
		params.Set("orderBy", "fileUri")
		if mask := strings.TrimSpace(in.URIMask); mask != "" {
			params.Set("uriMask", mask)
		}
		endpoint := fmt.Sprintf("%s/projects/%s/files/list?%s", c.filesBaseURL, url.PathEscape(strings.TrimSpace(in.ProjectID)), params.Encode())

		var envelope smartlingDataEnvelope
		if err := c.getJSON(ctx, endpoint, token, &envelope); err != nil {
			return nil, fmt.Errorf("smartling files list: %w", err)
		}
		var payload filesListPayload
		if err := decodeSmartlingData(envelope, "smartling files list", &payload); err != nil {
			return nil, err
		}
		if len(payload.Items) == 0 {
			break
		}
		all = append(all, payload.Items...)
		if len(payload.Items) < limit {
			break
		}
		if payload.TotalCount > 0 && len(all) >= payload.TotalCount {
			break
		}
		next := offset + limit
		if next <= offset {
			return nil, fmt.Errorf("smartling files list: pagination offset did not advance")
		}
		offset = next
	}
	return all, nil
}

// GetFileStatus fetches GET /files-api/v2/projects/{id}/file/status for one URI.
func (c *HTTPClient) GetFileStatus(ctx context.Context, in FileStatusInput) (FileStatus, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return FileStatus{}, fmt.Errorf("smartling files status: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return FileStatus{}, fmt.Errorf("smartling files status: file uri is required")
	}

	token, err := c.accessToken(ctx)
	if err != nil {
		return FileStatus{}, err
	}

	params := url.Values{}
	params.Set("fileUri", strings.TrimSpace(in.FileURI))
	endpoint := fmt.Sprintf("%s/projects/%s/file/status?%s", c.filesBaseURL, url.PathEscape(strings.TrimSpace(in.ProjectID)), params.Encode())

	var envelope smartlingDataEnvelope
	if err := c.getJSON(ctx, endpoint, token, &envelope); err != nil {
		return FileStatus{}, fmt.Errorf("smartling files status: %w", err)
	}
	var payload FileStatus
	if err := decodeSmartlingData(envelope, "smartling files status", &payload); err != nil {
		return FileStatus{}, err
	}
	return payload, nil
}

// GetProject fetches GET /projects-api/v2/projects/{id}.
func (c *HTTPClient) GetProject(ctx context.Context, in ProjectInfoInput) (ProjectInfo, error) {
	payload, err := c.fetchProjectDetails(ctx, in.ProjectID, "smartling projects info")
	if err != nil {
		return ProjectInfo{}, err
	}
	return ProjectInfo{
		ProjectID:      strings.TrimSpace(payload.ProjectID),
		ProjectName:    strings.TrimSpace(payload.ProjectName),
		AccountUID:     strings.TrimSpace(payload.AccountUID),
		SourceLocaleID: strings.TrimSpace(payload.SourceLocaleID),
		Archived:       payload.Archived,
	}, nil
}

func (c *HTTPClient) fetchProjectDetails(ctx context.Context, projectID, action string) (projectDetailsPayload, error) {
	if strings.TrimSpace(projectID) == "" {
		return projectDetailsPayload{}, fmt.Errorf("%s: project id is required", action)
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return projectDetailsPayload{}, err
	}
	endpoint := fmt.Sprintf("%s/projects/%s", c.projectsBaseURL, url.PathEscape(strings.TrimSpace(projectID)))
	var envelope smartlingDataEnvelope
	if err := c.getJSON(ctx, endpoint, token, &envelope); err != nil {
		return projectDetailsPayload{}, fmt.Errorf("%s: %w", action, err)
	}
	var payload projectDetailsPayload
	if err := decodeSmartlingData(envelope, action, &payload); err != nil {
		return projectDetailsPayload{}, err
	}
	return payload, nil
}

// DeleteFile posts POST /files-api/v2/projects/{id}/file/delete. Smartling finishes asynchronously.
func (c *HTTPClient) DeleteFile(ctx context.Context, in FileDeleteInput) error {
	if strings.TrimSpace(in.ProjectID) == "" {
		return fmt.Errorf("smartling files delete: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return fmt.Errorf("smartling files delete: file uri is required")
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return err
	}
	endpoint := fmt.Sprintf("%s/projects/%s/file/delete", c.filesBaseURL, url.PathEscape(strings.TrimSpace(in.ProjectID)))
	if err := c.postMultipartFields(ctx, endpoint, token, map[string]string{"fileUri": strings.TrimSpace(in.FileURI)}, nil); err != nil {
		return fmt.Errorf("smartling files delete: %w", err)
	}
	return nil
}

// RenameFile posts POST /files-api/v2/projects/{id}/file/rename.
func (c *HTTPClient) RenameFile(ctx context.Context, in FileRenameInput) error {
	if strings.TrimSpace(in.ProjectID) == "" {
		return fmt.Errorf("smartling files rename: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return fmt.Errorf("smartling files rename: file uri is required")
	}
	if strings.TrimSpace(in.NewFileURI) == "" {
		return fmt.Errorf("smartling files rename: new file uri is required")
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return err
	}
	endpoint := fmt.Sprintf("%s/projects/%s/file/rename", c.filesBaseURL, url.PathEscape(strings.TrimSpace(in.ProjectID)))
	params := map[string]string{
		"fileUri":    strings.TrimSpace(in.FileURI),
		"newFileUri": strings.TrimSpace(in.NewFileURI),
	}
	if err := c.postMultipartFields(ctx, endpoint, token, params, nil); err != nil {
		return fmt.Errorf("smartling files rename: %w", err)
	}
	return nil
}

// ListLocales returns the project source locale plus target locales.
func (c *HTTPClient) ListLocales(ctx context.Context, in LocaleListInput) ([]LocaleListItem, error) {
	payload, err := c.fetchProjectDetails(ctx, in.ProjectID, "smartling locales list")
	if err != nil {
		return nil, err
	}

	var out []LocaleListItem
	sourceID := strings.TrimSpace(payload.SourceLocaleID)
	if sourceID != "" {
		out = append(out, LocaleListItem{
			LocaleID:    sourceID,
			Description: strings.TrimSpace(payload.SourceLocaleDescription),
			Source:      true,
		})
	}
	for _, locale := range payload.TargetLocales {
		id := strings.TrimSpace(locale.LocaleID)
		if id == "" || id == sourceID {
			continue
		}
		out = append(out, LocaleListItem{
			LocaleID:    id,
			Description: strings.TrimSpace(locale.Description),
			Source:      false,
			Enabled:     locale.Enabled,
		})
	}
	return out, nil
}

// ListProjects pages GET /accounts-api/v2/accounts/{accountUid}/projects.
func (c *HTTPClient) ListProjects(ctx context.Context, in ProjectListInput) ([]ProjectListItem, error) {
	if strings.TrimSpace(in.AccountUID) == "" {
		return nil, fmt.Errorf("smartling projects list: account uid is required")
	}

	token, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}

	limit := projectsListPageLimit
	if limit <= 0 {
		limit = 100
	}
	maxPages := projectsListMaxPages
	if maxPages <= 0 {
		maxPages = 1000
	}

	var all []ProjectListItem
	offset := 0
	for page := 1; ; page++ {
		if page > maxPages {
			return nil, fmt.Errorf("smartling projects list: exceeded maximum page count")
		}
		params := url.Values{}
		params.Set("limit", fmt.Sprintf("%d", limit))
		params.Set("offset", fmt.Sprintf("%d", offset))
		endpoint := fmt.Sprintf("%s/accounts/%s/projects?%s", c.accountsBaseURL, url.PathEscape(strings.TrimSpace(in.AccountUID)), params.Encode())

		var envelope smartlingDataEnvelope
		if err := c.getJSON(ctx, endpoint, token, &envelope); err != nil {
			return nil, fmt.Errorf("smartling projects list: %w", err)
		}
		var payload projectsListPayload
		if err := decodeSmartlingData(envelope, "smartling projects list", &payload); err != nil {
			return nil, err
		}
		if len(payload.Items) == 0 {
			break
		}
		all = append(all, payload.Items...)
		if len(payload.Items) < limit {
			break
		}
		if payload.TotalCount > 0 && len(all) >= payload.TotalCount {
			break
		}
		next := offset + limit
		if next <= offset {
			return nil, fmt.Errorf("smartling projects list: pagination offset did not advance")
		}
		offset = next
	}
	return all, nil
}
