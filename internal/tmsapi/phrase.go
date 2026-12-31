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

const (
	phraseStringsBaseURL   = "https://api.phrase.com/v2"
	phraseStringsPageLimit = 100
	phraseTMSPageLimit     = 50
)

// Phrase calls one of Phrase's two products: Phrase Strings (/v2) or Phrase TMS
// (/web/api2). The base URL and the sign-in decide which.
type Phrase struct{ client }

// NewPhrase returns a client for the Phrase product at cfg.BaseURL, which is
// Phrase Strings when it is empty.
func NewPhrase(cfg Config) *Phrase {
	return &Phrase{newClient(cfg, phraseStringsBaseURL, func(raw []byte) string {
		// TMS answers {"errorDescription":"…"}, Strings {"message":"…"}.
		var body struct {
			ErrorDescription string `json:"errorDescription"`
			Message          string `json:"message"`
		}
		_ = json.Unmarshal(raw, &body)
		if strings.TrimSpace(body.ErrorDescription) != "" {
			return body.ErrorDescription
		}
		return body.Message
	})}
}

// PhraseProject is a path under a Phrase Strings project.
func PhraseProject(projectID string, segments ...string) string {
	return phrasePath("projects", projectID, segments)
}

// PhraseAccount is a path under a Phrase Strings account.
func PhraseAccount(accountID string, segments ...string) string {
	return phrasePath("accounts", accountID, segments)
}

func phrasePath(scope, id string, segments []string) string {
	var path strings.Builder
	path.WriteString("/" + scope + "/" + url.PathEscape(strings.TrimSpace(id)))
	for _, segment := range segments {
		path.WriteString("/" + url.PathEscape(strings.TrimSpace(segment)))
	}
	return path.String()
}

// Get reads one resource.
func (p *Phrase) Get(ctx context.Context, path string, query url.Values, out any) error {
	_, err := p.JSON(ctx, Request{Method: http.MethodGet, Path: path, Query: query}, out)
	return err
}

// Send changes a resource.
func (p *Phrase) Send(ctx context.Context, method, path string, body, out any) error {
	_, err := p.JSON(ctx, Request{Method: method, Path: path, JSON: body}, out)
	return err
}

// PhraseList reads a Phrase Strings collection.
func PhraseList[T any](ctx context.Context, p *Phrase, path string, list List) ([]T, error) {
	items := []T{}
	err := list.pages(phraseStringsPageLimit, func(page, limit int, query url.Values) (int, bool, error) {
		query.Set("page", strconv.Itoa(page+1))
		query.Set("per_page", strconv.Itoa(limit))
		var batch []T
		if err := p.Get(ctx, path, query, &batch); err != nil {
			return 0, false, err
		}
		items = append(items, batch...)
		return len(batch), false, nil
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}

// PhraseTMSList reads a Phrase TMS collection, whose pages start at 0.
func PhraseTMSList[T any](ctx context.Context, p *Phrase, path string, list List) ([]T, error) {
	items := []T{}
	limit := phraseTMSPageLimit
	if list.Limit > 0 {
		limit = list.Limit
	}
	for page := 0; ; page++ {
		query := url.Values{"pageNumber": {strconv.Itoa(page)}, "pageSize": {strconv.Itoa(limit)}}
		maps.Copy(query, list.Query)
		var body struct {
			Content    []T `json:"content"`
			TotalPages int `json:"totalPages"`
		}
		if err := p.Get(ctx, path, query, &body); err != nil {
			return nil, err
		}
		items = append(items, body.Content...)
		if len(body.Content) == 0 || page+1 >= body.TotalPages {
			return items, nil
		}
	}
}

// StartMemoryExport starts a Phrase TMS export of a translation memory and
// returns its async request ID.
func (p *Phrase) StartMemoryExport(ctx context.Context, memoryUID string, targetLocales []string) (string, error) {
	var started struct {
		AsyncRequest struct {
			ID string `json:"id"`
		} `json:"asyncRequest"`
	}
	path := "/v2/transMemories/" + url.PathEscape(strings.TrimSpace(memoryUID)) + "/export"
	if err := p.Send(ctx, http.MethodPost, path, map[string]any{"exportTargetLangs": targetLocales}, &started); err != nil {
		return "", err
	}
	id := strings.TrimSpace(started.AsyncRequest.ID)
	if id == "" {
		return "", fmt.Errorf("response missing async request id")
	}
	return id, nil
}

// MemoryExport downloads the TMX of a finished export. It returns nil while
// Phrase is still working on it. The caller closes the body.
func (p *Phrase) MemoryExport(ctx context.Context, asyncID string) (*http.Response, error) {
	// The caller polls, so a 429 is "not yet" and not worth a retry here. Asking
	// for JSON makes Phrase answer 406 or wrap the file.
	once := *p
	once.Retries = 0
	res, err := once.Do(ctx, Request{
		Method: http.MethodGet,
		Path:   "/v1/transMemories/downloadExport/" + url.PathEscape(asyncID),
		Query:  url.Values{"format": {"TMX"}},
	})
	var refused *Error
	if errors.As(err, &refused) && (refused.Status == http.StatusRequestTimeout || refused.Status == http.StatusTooManyRequests) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusAccepted {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, maxErrorBytes))
		_ = res.Body.Close()
		return nil, nil
	}
	return res, nil
}
