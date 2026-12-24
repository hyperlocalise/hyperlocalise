package lilt

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const apiBaseURL = "https://api.lilt.com/v2"

// Client is the part of LILT's API that sync needs. See https://support.lilt.com/developers/introduction.
type Client interface {
	Projects(ctx context.Context, ids []string) ([]Project, error)
	UploadDocument(ctx context.Context, projectID int64, name string, data []byte) (Document, error)
	DownloadDocument(ctx context.Context, id int64, withSegmentIDs bool) ([]byte, error)
	UpdateSegment(ctx context.Context, id int64, target string) error
}

// Project is a LILT project. It has one language pair.
type Project struct {
	ID                int64      `json:"id"`
	SourceLanguage    string     `json:"srclang"`
	TargetLanguage    string     `json:"trglang"`
	SourceLanguageTag string     `json:"src_language_tag"`
	TargetLanguageTag string     `json:"trg_language_tag"`
	Documents         []Document `json:"document"`
}

type Document struct {
	ID                 int64  `json:"id"`
	Name               string `json:"name"`
	ImportInProgress   bool   `json:"import_in_progress"`
	ImportSucceeded    bool   `json:"import_succeeded"`
	ImportErrorMessage string `json:"import_error_message"`
	ExportInProgress   bool   `json:"export_in_progress"`
	IsPretranslating   bool   `json:"is_pretranslating"`
}

// busy documents can't be downloaded yet.
func (d Document) busy() bool {
	return d.ImportInProgress || d.ExportInProgress || d.IsPretranslating
}

type statusError struct {
	code    int
	message string
}

func (e *statusError) Error() string { return fmt.Sprintf("status %d: %s", e.code, e.message) }

func hasStatus(err error, code int) bool {
	var status *statusError
	return errors.As(err, &status) && status.code == code
}

type HTTPClient struct {
	baseURL string
	token   string
	http    *http.Client
}

func NewHTTPClient(cfg Config) (*HTTPClient, error) {
	return &HTTPClient{
		baseURL: apiBaseURL,
		token:   strings.TrimSpace(cfg.APIToken),
		http:    &http.Client{Timeout: time.Duration(cfg.TimeoutSeconds) * time.Second},
	}, nil
}

func (c *HTTPClient) Projects(ctx context.Context, ids []string) ([]Project, error) {
	var projects []Project
	query := url.Values{"id": {strings.Join(ids, ",")}}
	if err := c.doJSON(ctx, http.MethodGet, "/projects?"+query.Encode(), nil, nil, &projects); err != nil {
		return nil, fmt.Errorf("read projects: %w", err)
	}
	return projects, nil
}

func (c *HTTPClient) UploadDocument(ctx context.Context, projectID int64, name string, data []byte) (Document, error) {
	settings, err := json.Marshal(map[string]any{
		"name":       name,
		"project_id": projectID,
		// Pushed texts are for people to check, whatever the organization's default is.
		"auto_accept": false,
	})
	if err != nil {
		return Document{}, fmt.Errorf("upload %s: %w", name, err)
	}
	header := http.Header{"Content-Type": {"application/octet-stream"}, "LILT-API": {string(settings)}}
	var document Document
	if err := c.doJSON(ctx, http.MethodPost, "/documents/files", header, data, &document); err != nil {
		return Document{}, fmt.Errorf("upload %s: %w", name, err)
	}
	return document, nil
}

func (c *HTTPClient) DownloadDocument(ctx context.Context, id int64, withSegmentIDs bool) ([]byte, error) {
	query := url.Values{"id": {strconv.FormatInt(id, 10)}, "is_xliff": {"true"}}
	if withSegmentIDs {
		query.Set("include_segment_ids", "true")
	}
	data, err := c.do(ctx, http.MethodGet, "/documents/files?"+query.Encode(), nil, nil)
	if err != nil {
		return nil, fmt.Errorf("download document %d: %w", id, err)
	}
	return data, nil
}

func (c *HTTPClient) UpdateSegment(ctx context.Context, id int64, target string) error {
	body, err := json.Marshal(map[string]any{"id": id, "target": target})
	if err != nil {
		return fmt.Errorf("update segment %d: %w", id, err)
	}
	header := http.Header{"Content-Type": {"application/json"}}
	if _, err := c.do(ctx, http.MethodPut, "/segments", header, body); err != nil {
		return fmt.Errorf("update segment %d: %w", id, err)
	}
	return nil
}

func (c *HTTPClient) doJSON(ctx context.Context, method, path string, header http.Header, body []byte, out any) error {
	data, err := c.do(ctx, method, path, header, body)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("decode response: %w", err)
	}
	return nil
}

func (c *HTTPClient) do(ctx context.Context, method, path string, header http.Header, body []byte) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	for name, values := range header {
		req.Header[name] = values
	}
	// LILT takes the API key as both the user name and the password.
	req.SetBasicAuth(c.token, c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("do request: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		message, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &statusError{code: resp.StatusCode, message: strings.TrimSpace(string(message))}
	}
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}
	return data, nil
}
