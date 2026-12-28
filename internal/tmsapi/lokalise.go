package tmsapi

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

const (
	lokaliseBaseURL      = "https://api.lokalise.com/api2"
	lokalisePageLimit    = 100
	lokaliseCursorLimit  = 500
	lokaliseCursorHeader = "X-Pagination-Next-Cursor"
)

// Lokalise calls Lokalise's API v2.
type Lokalise struct{ client }

// NewLokalise returns a client for Lokalise's API v2.
func NewLokalise(cfg Config) *Lokalise {
	return &Lokalise{newClient(cfg, lokaliseBaseURL, func(raw []byte) string {
		var body struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(raw, &body)
		return body.Error.Message
	})}
}

// LokaliseProject is a path under a project, and under its branch when there is one.
func LokaliseProject(projectID, branch string, segments ...string) string {
	var path strings.Builder
	path.WriteString("/projects/" + url.PathEscape(strings.TrimSpace(projectID)))
	if branch = strings.TrimSpace(branch); branch != "" {
		path.WriteString(":" + url.PathEscape(branch))
	}
	for _, segment := range segments {
		path.WriteString("/" + url.PathEscape(strings.TrimSpace(segment)))
	}
	return path.String()
}

// Get reads one resource.
func (l *Lokalise) Get(ctx context.Context, path string, query url.Values, out any) error {
	_, err := l.JSON(ctx, Request{Method: http.MethodGet, Path: path, Query: query}, out)
	return err
}

// Send changes a resource.
func (l *Lokalise) Send(ctx context.Context, method, path string, body, out any) error {
	_, err := l.JSON(ctx, Request{Method: method, Path: path, JSON: body}, out)
	return err
}

// LokaliseList reads a collection page by page. fields are the names its items
// can be under; the first with items counts.
func LokaliseList[T any](ctx context.Context, l *Lokalise, path string, list List, fields ...string) ([]T, error) {
	items := []T{}
	err := list.pages(lokalisePageLimit, func(page, limit int, query url.Values) (int, bool, error) {
		query.Set("limit", strconv.Itoa(limit))
		query.Set("page", strconv.Itoa(page+1))
		var body map[string]json.RawMessage
		if err := l.Get(ctx, path, query, &body); err != nil {
			return 0, false, err
		}
		batch, err := lokaliseItems[T](body, fields)
		items = append(items, batch...)
		return len(batch), false, err
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}

func lokaliseItems[T any](body map[string]json.RawMessage, fields []string) ([]T, error) {
	for _, field := range fields {
		if emptyJSON(body[field]) {
			continue
		}
		var items []T
		if err := json.Unmarshal(body[field], &items); err != nil {
			return nil, fmt.Errorf("decode response: %w", err)
		}
		if len(items) > 0 {
			return items, nil
		}
	}
	return nil, nil
}

// lokaliseCursor pages through a collection by cursor. each takes the items out
// of a page. It gets the next cursor from the response header, and returns how
// many items there were and the cursor to go on with, or "" to stop.
func lokaliseCursor[B any](ctx context.Context, l *Lokalise, path string, list List, each func(body B, next string) (count int, cursor string)) error {
	query := url.Values{}
	maps.Copy(query, list.Query)
	limit := list.Limit
	if limit <= 0 {
		limit = lokaliseCursorLimit
	}
	query.Set("limit", strconv.Itoa(limit))
	seen := map[string]bool{}
	total := 0
	for page := 0; ; page++ {
		if list.MaxPages > 0 && page >= list.MaxPages {
			return fmt.Errorf("pagination exceeded %d pages", list.MaxPages)
		}
		var body B
		header, err := l.JSON(ctx, Request{Method: http.MethodGet, Path: path, Query: query}, &body)
		if err != nil {
			return err
		}
		count, cursor := each(body, strings.TrimSpace(header.Get(lokaliseCursorHeader)))
		total += count
		if cursor == "" || (list.StopAfter > 0 && total >= list.StopAfter) {
			return nil
		}
		if seen[cursor] {
			return fmt.Errorf("pagination repeated cursor %q", cursor)
		}
		seen[cursor] = true
		query.Set("cursor", cursor)
	}
}

// LokaliseKeys reads the keys of a project, a LokaliseProject path, that match
// list.Query.
func LokaliseKeys[T any](ctx context.Context, l *Lokalise, project string, list List) ([]T, error) {
	query := url.Values{"pagination": {"cursor"}}
	maps.Copy(query, list.Query)
	list.Query = query
	type page struct {
		Keys []T `json:"keys"`
	}
	keys := []T{}
	err := lokaliseCursor(ctx, l, project+"/keys", list, func(body page, next string) (int, string) {
		keys = append(keys, body.Keys...)
		return len(body.Keys), next
	})
	if err != nil {
		return nil, err
	}
	return keys, nil
}

// LokaliseGlossaryTerms reads the terms of a project's glossary.
func LokaliseGlossaryTerms[T any](ctx context.Context, l *Lokalise, projectID string, list List) ([]T, error) {
	type cursors struct {
		NextCursor      json.RawMessage `json:"nextCursor"`
		NextCursorSnake json.RawMessage `json:"next_cursor"`
	}
	type page struct {
		cursors
		Items []T     `json:"items"`
		Data  []T     `json:"data"`
		Meta  cursors `json:"meta"`
	}
	terms := []T{}
	err := lokaliseCursor(ctx, l, LokaliseProject(projectID, "", "glossary-terms"), list, func(body page, next string) (int, string) {
		items := body.Items
		if len(items) == 0 {
			items = body.Data
		}
		terms = append(terms, items...)
		if len(items) == 0 {
			return 0, ""
		}
		if next != "" {
			return len(items), next
		}
		for _, raw := range []json.RawMessage{body.NextCursor, body.NextCursorSnake, body.Meta.NextCursor, body.Meta.NextCursorSnake} {
			if cursor := lokaliseCursorText(raw); cursor != "" {
				return len(items), cursor
			}
		}
		return len(items), ""
	})
	if err != nil {
		return nil, err
	}
	return terms, nil
}

// lokaliseCursorText reads a cursor given as a number or a string.
func lokaliseCursorText(raw json.RawMessage) string {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return strings.TrimSpace(text)
	}
	var number json.Number
	if json.Unmarshal(raw, &number) == nil && number != "0" {
		return number.String()
	}
	return ""
}

// AddComment comments on a key and decodes {"comments":[…]} into out.
func (l *Lokalise) AddComment(ctx context.Context, project, keyID, text string, out any) error {
	body := map[string][]map[string]string{"comments": {{"comment": text}}}
	return l.Send(ctx, http.MethodPost, project+"/keys/"+url.PathEscape(keyID)+"/comments", body, out)
}
