// Package notion reads pages from the Notion API and turns them into plain Markdown.
package notion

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

const (
	apiBase = "https://api.notion.com/v1"
	// apiVersion fixes the shape of every answer, so a new Notion release can't change what we read.
	apiVersion = "2026-12-01"
	// maxBodyBytes holds the text of the longest page Notion returns in one answer.
	maxBodyBytes = 16 << 20
	searchLimit  = 50
	// maxUnknownBlocks bounds the extra requests for the parts Notion left out of a long page.
	maxUnknownBlocks = 100
	maxAttempts      = 3
	maxRetryWait     = 5 * time.Second
	defaultRetryWait = time.Second
)

var (
	// ErrNotFound covers a page that is gone and one the connection may not open: Notion answers
	// both the same way.
	ErrNotFound = errors.New("notion: page not found")
	// ErrUnauthorized means the access token no longer works.
	ErrUnauthorized = errors.New("notion: access token refused")
	// ErrUnavailable covers rate limits, outages and answers we can't read. A later try may work.
	ErrUnavailable = errors.New("notion: unavailable")
	// ErrInvalid means Notion refused the request itself, such as an outdated search cursor.
	ErrInvalid = errors.New("notion: invalid request")
	// ErrTooLarge means the page has more text than we read.
	ErrTooLarge = errors.New("notion: page is too large")
)

// HTTP sends one request. It must not follow redirects, which would carry the token elsewhere.
type HTTP interface {
	Do(req *http.Request) (*http.Response, error)
}

// Client reads Notion as one connected account.
type Client struct {
	HTTP  HTTP
	Token string
}

// Page is a page without its content.
type Page struct {
	ID           string `json:"id"`
	Title        string `json:"title"`
	URL          string `json:"url"`
	Icon         string `json:"icon,omitempty"`
	LastEditedAt string `json:"lastEditedAt"`
	// Trashed pages can still be read for a while.
	Trashed bool `json:"-"`
}

type apiPage struct {
	Object     string `json:"object"`
	ID         string `json:"id"`
	URL        string `json:"url"`
	LastEdited string `json:"last_edited_time"`
	InTrash    bool   `json:"in_trash"`
	Archived   bool   `json:"archived"`
	IsArchived bool   `json:"is_archived"`
	Icon       *struct {
		Type  string `json:"type"`
		Emoji string `json:"emoji"`
	} `json:"icon"`
	// Title is set on databases. The title of a page is one of its properties.
	Title      []apiText `json:"title"`
	Properties map[string]struct {
		Type string `json:"type"`
		// Title is text on a page, and an empty object where a database describes its columns.
		Title json.RawMessage `json:"title"`
	} `json:"properties"`
}

type apiText struct {
	PlainText string `json:"plain_text"`
}

func titleText(parts []apiText) string {
	var title strings.Builder
	for _, part := range parts {
		title.WriteString(part.PlainText)
	}
	return strings.Join(strings.Fields(title.String()), " ")
}

func (p apiPage) page() Page {
	page := Page{ID: NormalizeID(p.ID), URL: p.URL, LastEditedAt: p.LastEdited, Trashed: p.InTrash || p.Archived || p.IsArchived}
	if p.Icon != nil {
		page.Icon = p.Icon.Emoji
	}
	if p.Object != "page" {
		page.Title = titleText(p.Title)
		return page
	}
	for _, property := range p.Properties {
		var title []apiText
		if property.Type == "title" && json.Unmarshal(property.Title, &title) == nil {
			page.Title = titleText(title)
		}
	}
	return page
}

// SearchPages lists the pages shared with the connection whose title matches query, last edited
// first. An empty query lists all of them. next is empty on the last page of results.
func (c Client) SearchPages(ctx context.Context, query, cursor string) (pages []Page, next string, err error) {
	return c.search(ctx, "page", query, cursor)
}

// SearchDatabases lists databases as SearchPages lists pages. The API calls the table of a database
// a data source: its id is the one that finds the rows.
func (c Client) SearchDatabases(ctx context.Context, query, cursor string) (databases []Page, next string, err error) {
	return c.search(ctx, "data_source", query, cursor)
}

func (c Client) search(ctx context.Context, object, query, cursor string) (found []Page, next string, err error) {
	body := map[string]any{
		"filter":    map[string]string{"property": "object", "value": object},
		"sort":      map[string]string{"timestamp": "last_edited_time", "direction": "descending"},
		"page_size": searchLimit,
	}
	if query != "" {
		body["query"] = query
	}
	if cursor != "" {
		body["start_cursor"] = cursor
	}
	var answer struct {
		Results    []apiPage `json:"results"`
		NextCursor string    `json:"next_cursor"`
	}
	if err := c.do(ctx, http.MethodPost, "/search", body, &answer); err != nil {
		return nil, "", err
	}
	found = make([]Page, 0, len(answer.Results))
	for _, result := range answer.Results {
		if page := result.page(); result.Object == object && page.ID != "" && !page.Trashed {
			found = append(found, page)
		}
	}
	return found, answer.NextCursor, nil
}

// Databases reads the data sources of the database that a link in Notion leads to.
func (c Client) Databases(ctx context.Context, databaseID string) ([]Page, error) {
	var answer struct {
		apiPage
		DataSources []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"data_sources"`
	}
	if err := c.do(ctx, http.MethodGet, "/databases/"+url.PathEscape(databaseID), nil, &answer); err != nil {
		return nil, err
	}
	database := answer.page()
	found := make([]Page, 0, len(answer.DataSources))
	for _, source := range answer.DataSources {
		page := database
		page.ID = NormalizeID(source.ID)
		if source.Name != "" {
			page.Title = source.Name
		}
		if page.ID != "" && !page.Trashed {
			found = append(found, page)
		}
	}
	return found, nil
}

// Page reads one page without its content.
func (c Client) Page(ctx context.Context, id string) (Page, error) {
	var answer apiPage
	if err := c.do(ctx, http.MethodGet, "/pages/"+url.PathEscape(id), nil, &answer); err != nil {
		return Page{}, err
	}
	page := answer.page()
	if page.ID == "" {
		return Page{}, fmt.Errorf("%w: page without an id", ErrUnavailable)
	}
	return page, nil
}

type markdownAnswer struct {
	Markdown        string   `json:"markdown"`
	Truncated       bool     `json:"truncated"`
	UnknownBlockIDs []string `json:"unknown_block_ids"`
}

// Markdown reads the content of a page in Notion's own flavor of Markdown. complete is false when
// Notion left out a part that could not be read separately either.
func (c Client) Markdown(ctx context.Context, id string) (markdown string, complete bool, err error) {
	answer, err := c.markdown(ctx, id)
	if err != nil {
		return "", false, err
	}
	var text strings.Builder
	text.WriteString(answer.Markdown)
	complete = true
	// Notion cuts a very long page and names the blocks it left out, which are read one by one.
	// A block it does not support is named too, and answers "not found".
	pending := answer.UnknownBlockIDs
	if answer.Truncated && len(pending) == 0 {
		complete = false
	}
	seen := map[string]bool{}
	for len(pending) > 0 {
		blockID := pending[0]
		pending = pending[1:]
		if seen[blockID] {
			continue
		}
		if len(seen) >= maxUnknownBlocks {
			return text.String(), false, nil
		}
		seen[blockID] = true
		part, err := c.markdown(ctx, blockID)
		if errors.Is(err, ErrNotFound) || errors.Is(err, ErrInvalid) {
			complete = false
			continue
		}
		if err != nil {
			return "", false, err
		}
		text.WriteString("\n\n")
		text.WriteString(part.Markdown)
		if text.Len() > maxBodyBytes {
			return "", false, ErrTooLarge
		}
		if part.Truncated && len(part.UnknownBlockIDs) == 0 {
			complete = false
		}
		pending = append(pending, part.UnknownBlockIDs...)
	}
	return text.String(), complete, nil
}

func (c Client) markdown(ctx context.Context, id string) (markdownAnswer, error) {
	var answer markdownAnswer
	err := c.do(ctx, http.MethodGet, "/pages/"+url.PathEscape(id)+"/markdown?markdown_version=v2", nil, &answer)
	return answer, err
}

// do sends a request and reads its JSON answer. All requests here only read, so each may be sent
// again after a rate limit or an outage.
func (c Client) do(ctx context.Context, method, path string, body, answer any) error {
	var payload []byte
	if body != nil {
		var err error
		if payload, err = json.Marshal(body); err != nil {
			return err
		}
	}
	for attempt := 1; ; attempt++ {
		status, header, data, err := c.send(ctx, method, path, payload)
		if err != nil {
			if errors.Is(err, ErrTooLarge) {
				return err
			}
			return fmt.Errorf("%w: %w", ErrUnavailable, err)
		}
		if status >= 200 && status < 300 {
			if err := json.Unmarshal(data, answer); err != nil {
				return fmt.Errorf("%w: read answer: %w", ErrUnavailable, err)
			}
			return nil
		}
		if err := statusError(status, data); !errors.Is(err, ErrUnavailable) || attempt == maxAttempts {
			return err
		}
		wait := retryWait(header, attempt)
		if wait > maxRetryWait {
			return fmt.Errorf("%w: status %d, asked to wait %s", ErrUnavailable, status, wait)
		}
		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			timer.Stop()
			return fmt.Errorf("%w: %w", ErrUnavailable, ctx.Err())
		case <-timer.C:
		}
	}
}

func (c Client) send(ctx context.Context, method, path string, payload []byte) (int, http.Header, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, apiBase+path, bytes.NewReader(payload))
	if err != nil {
		return 0, nil, nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.Token)
	req.Header.Set("Notion-Version", apiVersion)
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return 0, nil, nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes+1))
	if err != nil {
		return 0, nil, nil, err
	}
	if len(data) > maxBodyBytes {
		return 0, nil, nil, ErrTooLarge
	}
	return resp.StatusCode, resp.Header, data, nil
}

func statusError(status int, body []byte) error {
	var answer struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(body, &answer)
	kind := ErrUnavailable
	switch status {
	case http.StatusUnauthorized:
		kind = ErrUnauthorized
	case http.StatusForbidden, http.StatusNotFound:
		kind = ErrNotFound
	case http.StatusBadRequest:
		kind = ErrInvalid
	}
	return fmt.Errorf("%w: status %d %s", kind, status, answer.Code)
}

func retryWait(header http.Header, attempt int) time.Duration {
	if seconds, err := strconv.Atoi(strings.TrimSpace(header.Get("Retry-After"))); err == nil && seconds >= 0 {
		return time.Duration(seconds) * time.Second
	}
	return time.Duration(attempt) * defaultRetryWait
}
