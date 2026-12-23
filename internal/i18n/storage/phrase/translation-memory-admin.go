package phrase

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const phraseTMSPageSize = 50

var phraseTMSUploadPollInterval = 2 * time.Second

// TranslationMemorySummary is one Phrase TMS translation memory.
type TranslationMemorySummary struct {
	UID             string   `json:"uid"`
	Name            string   `json:"name"`
	SourceLanguage  string   `json:"sourceLang"`
	TargetLanguages []string `json:"targetLangs"`
}

// TranslationMemoryCreateInput describes a translation memory to create.
type TranslationMemoryCreateInput struct {
	APIToken        string
	Name            string
	SourceLanguage  string
	TargetLanguages []string
	Note            string
}

// TranslationMemoryUploadInput is a TMX file to import into a translation memory.
type TranslationMemoryUploadInput struct {
	APIToken            string
	TranslationMemoryID string
	FilePath            string
}

// ListTranslationMemories returns the translation memories whose name matches, or all of them.
func (c *HTTPClient) ListTranslationMemories(ctx context.Context, token, name string) ([]TranslationMemorySummary, error) {
	const action = "phrase tm list"
	if err := requirePhraseToken(action, token); err != nil {
		return nil, err
	}
	query := url.Values{"pageSize": {strconv.Itoa(phraseTMSPageSize)}}
	if name = strings.TrimSpace(name); name != "" {
		query.Set("name", name)
	}
	out := make([]TranslationMemorySummary, 0)
	// Phrase TMS page numbers start at 0.
	for page := 0; ; page++ {
		query.Set("pageNumber", strconv.Itoa(page))
		var resp struct {
			Content    []TranslationMemorySummary `json:"content"`
			TotalPages int                        `json:"totalPages"`
		}
		if err := c.doTMSJSON(ctx, http.MethodGet, "/v2/transMemories?"+query.Encode(), token, nil, &resp); err != nil {
			return nil, fmt.Errorf("%s: %w", action, err)
		}
		out = append(out, resp.Content...)
		if len(resp.Content) == 0 || page+1 >= resp.TotalPages {
			return out, nil
		}
	}
}

// CreateTranslationMemory creates an empty translation memory.
func (c *HTTPClient) CreateTranslationMemory(ctx context.Context, in TranslationMemoryCreateInput) (TranslationMemorySummary, error) {
	const action = "phrase tm create"
	if err := requirePhraseToken(action, in.APIToken); err != nil {
		return TranslationMemorySummary{}, err
	}
	name, source := strings.TrimSpace(in.Name), strings.TrimSpace(in.SourceLanguage)
	switch {
	case name == "":
		return TranslationMemorySummary{}, fmt.Errorf("%s: name is required", action)
	case source == "":
		return TranslationMemorySummary{}, fmt.Errorf("%s: source language is required", action)
	case len(in.TargetLanguages) == 0:
		return TranslationMemorySummary{}, fmt.Errorf("%s: at least one target language is required", action)
	}
	payload := map[string]any{"name": name, "sourceLang": source, "targetLangs": in.TargetLanguages}
	if note := strings.TrimSpace(in.Note); note != "" {
		payload["note"] = note
	}
	var memory TranslationMemorySummary
	if err := c.doTMSJSON(ctx, http.MethodPost, "/v1/transMemories", in.APIToken, payload, &memory); err != nil {
		return TranslationMemorySummary{}, fmt.Errorf("%s: %w", action, err)
	}
	return memory, nil
}

// UploadTranslationMemoryTMX starts a TMX import and returns its async request ID.
func (c *HTTPClient) UploadTranslationMemoryTMX(ctx context.Context, in TranslationMemoryUploadInput) (string, error) {
	const action = "phrase tm upload"
	if err := requirePhraseToken(action, in.APIToken); err != nil {
		return "", err
	}
	tmID := strings.TrimSpace(in.TranslationMemoryID)
	if tmID == "" {
		return "", fmt.Errorf("%s: translation memory id is required", action)
	}
	if !strings.EqualFold(filepath.Ext(in.FilePath), ".tmx") {
		return "", fmt.Errorf("%s: file %q must be a .tmx file", action, in.FilePath)
	}
	content, err := os.ReadFile(in.FilePath)
	if err != nil {
		return "", fmt.Errorf("%s: %w", action, err)
	}
	if len(content) == 0 {
		return "", fmt.Errorf("%s: file %q is empty", action, in.FilePath)
	}

	header := http.Header{
		"Content-Type":        {"application/octet-stream"},
		"Content-Disposition": {"attachment; filename*=UTF-8''" + url.PathEscape(filepath.Base(in.FilePath))},
	}
	var resp struct {
		AsyncRequest struct {
			ID string `json:"id"`
		} `json:"asyncRequest"`
	}
	path := "/v2/transMemories/" + url.PathEscape(tmID) + "/import"
	if err := c.doTMSRequestWithHeader(ctx, http.MethodPost, path, in.APIToken, header, content, &resp); err != nil {
		return "", fmt.Errorf("%s: %w", action, err)
	}
	if resp.AsyncRequest.ID == "" {
		return "", fmt.Errorf("%s: response has no async request id", action)
	}
	return resp.AsyncRequest.ID, nil
}

// WaitForTranslationMemoryUpload polls an import until Phrase finishes it or ctx ends.
func (c *HTTPClient) WaitForTranslationMemoryUpload(ctx context.Context, token, asyncID string) error {
	const action = "phrase tm upload"
	for {
		var resp struct {
			AsyncResponse *struct {
				ErrorCode string `json:"errorCode"`
				ErrorDesc string `json:"errorDesc"`
			} `json:"asyncResponse"`
		}
		if err := c.doTMSJSON(ctx, http.MethodGet, "/v1/async/"+url.PathEscape(asyncID), token, nil, &resp); err != nil {
			return fmt.Errorf("%s: check import %s: %w", action, asyncID, err)
		}
		if done := resp.AsyncResponse; done != nil {
			if done.ErrorCode != "" {
				return fmt.Errorf("%s: import %s failed: %s %s", action, asyncID, done.ErrorCode, done.ErrorDesc)
			}
			return nil
		}
		if err := sleepWithContext(ctx, phraseTMSUploadPollInterval); err != nil {
			return fmt.Errorf("%s: import %s did not finish in time: %w", action, asyncID, err)
		}
	}
}
