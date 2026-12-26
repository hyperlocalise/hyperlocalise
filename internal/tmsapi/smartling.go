package tmsapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// SmartlingAPI is one of Smartling's versioned APIs.
type SmartlingAPI string

// Smartling's APIs, all on one host.
const (
	SmartlingAuth       SmartlingAPI = "/auth-api/v2"
	SmartlingStrings    SmartlingAPI = "/strings-api/v2"
	SmartlingFiles      SmartlingAPI = "/files-api/v2"
	SmartlingProjects   SmartlingAPI = "/projects-api/v2"
	SmartlingAccounts   SmartlingAPI = "/accounts-api/v2"
	SmartlingGlossary   SmartlingAPI = "/glossary-api/v2"
	SmartlingGlossaryV3 SmartlingAPI = "/glossary-api/v3"
	SmartlingMemory     SmartlingAPI = "/translation-memory-api/v2"
	SmartlingMemoryQL   SmartlingAPI = "/tm-graphql-api/v2"
	SmartlingMemoryTMX  SmartlingAPI = "/tm-tmx-api/v2"
	SmartlingJobs       SmartlingAPI = "/jobs-api/v3"
	SmartlingIssues     SmartlingAPI = "/issues-api/v2"
	SmartlingContext    SmartlingAPI = "/context-api/v2"
	SmartlingMTRouter   SmartlingAPI = "/mt-router-api/v2"

	smartlingBaseURL   = "https://api.smartling.com"
	smartlingPageLimit = 100
	// smartlingGlossaryExportLimit is the most entries one glossary download holds.
	smartlingGlossaryExportLimit = 5000
)

// Project is a path under the project in this API.
func (api SmartlingAPI) Project(projectID string, segments ...string) string {
	return api.path("projects", projectID, segments)
}

// Account is a path under the account in this API.
func (api SmartlingAPI) Account(accountUID string, segments ...string) string {
	return api.path("accounts", accountUID, segments)
}

func (api SmartlingAPI) path(scope, id string, segments []string) string {
	var path strings.Builder
	path.WriteString(string(api) + "/" + scope + "/" + url.PathEscape(strings.TrimSpace(id)))
	for _, segment := range segments {
		path.WriteString("/" + url.PathEscape(strings.TrimSpace(segment)))
	}
	return path.String()
}

// Smartling calls Smartling's REST APIs.
type Smartling struct{ client }

// NewSmartling returns a client for Smartling's REST APIs.
func NewSmartling(cfg Config) *Smartling {
	return &Smartling{newClient(cfg, smartlingBaseURL, func(raw []byte) string {
		var body struct {
			Response struct {
				Errors []struct {
					Message string `json:"message"`
				} `json:"errors"`
			} `json:"response"`
		}
		_ = json.Unmarshal(raw, &body)
		if len(body.Response.Errors) == 0 {
			return ""
		}
		return body.Response.Errors[0].Message
	})}
}

// Data sends a request and decodes the data in Smartling's envelope,
// {"response":{"code":"SUCCESS","data":…}}, into out. Some translation memory
// endpoints put data beside response rather than in it. The code is ACCEPTED
// when Smartling finishes the work later. A nil out needs no data, not
// even an envelope.
func (s *Smartling) Data(ctx context.Context, in Request, out any) error {
	var envelope struct {
		Response struct {
			Code string          `json:"code"`
			Data json.RawMessage `json:"data"`
		} `json:"response"`
		Data json.RawMessage `json:"data"`
	}
	_, err := s.JSON(ctx, in, &envelope)
	if out == nil && errors.Is(err, io.EOF) {
		return nil
	}
	if err != nil {
		return err
	}
	switch code := strings.TrimSpace(envelope.Response.Code); strings.ToUpper(code) {
	case "", "SUCCESS", "ACCEPTED":
	default:
		return &Error{Status: http.StatusBadGateway, Message: "unexpected response code " + code}
	}
	if out == nil {
		return nil
	}
	data := envelope.Response.Data
	if emptyJSON(data) {
		data = envelope.Data
	}
	if emptyJSON(data) {
		return fmt.Errorf("empty response data")
	}
	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("decode response data: %w", err)
	}
	return nil
}

func emptyJSON(raw json.RawMessage) bool { return len(raw) == 0 || string(raw) == "null" }

type smartlingPage[T any] struct {
	TotalCount int `json:"totalCount"`
	Items      []T `json:"items"`
}

func smartlingList[T any](ctx context.Context, list List, limit int, send func(offset, limit int, query url.Values) Request, s *Smartling) ([]T, error) {
	items := []T{}
	err := list.pages(limit, func(page, limit int, query url.Values) (int, bool, error) {
		var body smartlingPage[T]
		if err := s.Data(ctx, send(page*limit, limit, query), &body); err != nil {
			return 0, false, err
		}
		items = append(items, body.Items...)
		return len(body.Items), body.TotalCount > 0 && len(items) >= body.TotalCount, nil
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}

// SmartlingList reads a collection that takes limit and offset in the query.
func SmartlingList[T any](ctx context.Context, s *Smartling, path string, list List) ([]T, error) {
	return smartlingList[T](ctx, list, smartlingPageLimit, func(offset, limit int, query url.Values) Request {
		query.Set("limit", strconv.Itoa(limit))
		query.Set("offset", strconv.Itoa(offset))
		return Request{Method: http.MethodGet, Path: path, Query: query}
	}, s)
}

// SmartlingIssueList reads the project's issues that match filter.
func SmartlingIssueList[T any](ctx context.Context, s *Smartling, projectID string, filter map[string]any, list List) ([]T, error) {
	return smartlingList[T](ctx, list, smartlingPageLimit, func(offset, limit int, _ url.Values) Request {
		body := map[string]any{"limit": limit, "offset": offset}
		maps.Copy(body, filter)
		return Request{Method: http.MethodPost, Path: SmartlingIssues.Project(projectID, "issues", "list"), JSON: body}
	}, s)
}

// SmartlingGlossarySearch reads the account's glossaries whose name matches query.
func SmartlingGlossarySearch[T any](ctx context.Context, s *Smartling, accountUID, query string, list List) ([]T, error) {
	return smartlingList[T](ctx, list, smartlingPageLimit, func(offset, limit int, _ url.Values) Request {
		return Request{Method: http.MethodPost, Path: SmartlingGlossaryV3.Account(accountUID, "glossaries", "search"), JSON: map[string]any{
			"query": query, "paging": map[string]int{"offset": offset, "limit": limit},
		}}
	}, s)
}

// SmartlingGlossaryEntries reads a glossary's entries, with their terms in locales.
func SmartlingGlossaryEntries[T any](ctx context.Context, s *Smartling, accountUID, glossaryUID string, locales []string, list List) ([]T, error) {
	return smartlingList[T](ctx, list, smartlingPageLimit, func(offset, limit int, _ url.Values) Request {
		return Request{Method: http.MethodPost, Path: SmartlingGlossaryV3.Account(accountUID, "glossaries", glossaryUID, "entries", "search"), JSON: map[string]any{
			"localeIds": locales, "paging": map[string]int{"offset": offset, "limit": limit},
		}}
	}, s)
}

// SmartlingIssue is an issue to open on one string.
type SmartlingIssue struct {
	Hashcode, Locale, Text string
	Type, SubType          string
	Severity               string
}

// CreateIssue opens an issue on one string.
func (s *Smartling) CreateIssue(ctx context.Context, projectID string, issue SmartlingIssue, out any) error {
	body := map[string]any{
		"string":           map[string]string{"hashcode": strings.TrimSpace(issue.Hashcode), "localeId": strings.TrimSpace(issue.Locale)},
		"issueText":        issue.Text,
		"issueTypeCode":    issue.Type,
		"issueSubTypeCode": issue.SubType,
	}
	if issue.Severity != "" {
		body["issueSeverityLevelCode"] = issue.Severity
	}
	return s.Data(ctx, Request{Method: http.MethodPost, Path: SmartlingIssues.Project(projectID, "issues"), JSON: body}, out)
}

// SetIssueState opens or resolves an issue.
func (s *Smartling) SetIssueState(ctx context.Context, projectID, issueUID, state string) error {
	return s.Data(ctx, Request{
		Method: http.MethodPut,
		Path:   SmartlingIssues.Project(projectID, "issues", issueUID, "state"),
		JSON:   map[string]string{"issueStateCode": state},
	}, nil)
}

// Project reads one project.
func (s *Smartling) Project(ctx context.Context, projectID string, out any) error {
	return s.Data(ctx, Request{Method: http.MethodGet, Path: SmartlingProjects.Project(projectID)}, out)
}

// FileStatus reads one file and its progress per locale.
func (s *Smartling) FileStatus(ctx context.Context, projectID, fileURI string, out any) error {
	return s.Data(ctx, Request{
		Method: http.MethodGet,
		Path:   SmartlingFiles.Project(projectID, "file", "status"),
		Query:  url.Values{"fileUri": {fileURI}},
	}, out)
}

// SourceFile downloads a file as it was uploaded. The caller closes the body.
func (s *Smartling) SourceFile(ctx context.Context, projectID, fileURI string) (*http.Response, error) {
	return s.Do(ctx, Request{
		Method: http.MethodGet,
		Path:   SmartlingFiles.Project(projectID, "file"),
		Query:  url.Values{"fileUri": {fileURI}},
	})
}

// Glossary reads one glossary.
func (s *Smartling) Glossary(ctx context.Context, accountUID, glossaryUID string, out any) error {
	return s.Data(ctx, Request{Method: http.MethodGet, Path: SmartlingGlossaryV3.Account(accountUID, "glossaries", glossaryUID)}, out)
}

// SmartlingGlossaryExport picks the file a glossary download returns.
type SmartlingGlossaryExport struct {
	Format string
	// TBXVersion is for the TBX format only.
	TBXVersion string
	Locales    []string
}

// ExportGlossary downloads a glossary's first 5,000 entries, the most Smartling
// puts in one file. The caller closes the body.
func (s *Smartling) ExportGlossary(ctx context.Context, accountUID, glossaryUID string, export SmartlingGlossaryExport) (*http.Response, error) {
	body := map[string]any{
		"format":    export.Format,
		"localeIds": export.Locales,
		"filter":    map[string]any{"paging": map[string]int{"offset": 0, "limit": smartlingGlossaryExportLimit}},
	}
	if export.TBXVersion != "" {
		body["tbxVersion"] = export.TBXVersion
	}
	return s.Do(ctx, Request{
		Method: http.MethodPost,
		Path:   SmartlingGlossaryV3.Account(accountUID, "glossaries", glossaryUID, "entries", "download"),
		JSON:   body,
	})
}
