package phrase

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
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
	query := url.Values{}
	if name = strings.TrimSpace(name); name != "" {
		query.Set("name", name)
	}
	memories, err := tmsapi.PhraseTMSList[TranslationMemorySummary](ctx, c.tms(token), "/v2/transMemories", tmsapi.List{Query: query, Limit: phraseTMSPageSize})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return memories, nil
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
	if err := c.tms(in.APIToken).Send(ctx, http.MethodPost, "/v1/transMemories", payload, &memory); err != nil {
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

	var resp struct {
		AsyncRequest struct {
			ID string `json:"id"`
		} `json:"asyncRequest"`
	}
	request := tmsapi.Request{
		Method:      http.MethodPost,
		Path:        "/v2/transMemories/" + url.PathEscape(tmID) + "/import",
		Body:        content,
		ContentType: "application/octet-stream",
		Header:      http.Header{"Content-Disposition": {"attachment; filename*=UTF-8''" + url.PathEscape(filepath.Base(in.FilePath))}},
	}
	if _, err := c.tms(in.APIToken).JSON(ctx, request, &resp); err != nil {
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
		if err := c.tms(token).Get(ctx, "/v1/async/"+url.PathEscape(asyncID), nil, &resp); err != nil {
			return fmt.Errorf("%s: check import %s: %w", action, asyncID, err)
		}
		if done := resp.AsyncResponse; done != nil {
			if done.ErrorCode != "" {
				return fmt.Errorf("%s: import %s failed: %s %s", action, asyncID, done.ErrorCode, done.ErrorDesc)
			}
			return nil
		}
		if err := tmsapi.Sleep(ctx, phraseTMSUploadPollInterval); err != nil {
			return fmt.Errorf("%s: import %s did not finish in time: %w", action, asyncID, err)
		}
	}
}
