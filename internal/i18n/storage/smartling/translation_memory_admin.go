package smartling

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/locales"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	translationMemoryListPageLimit = 100
	translationMemoryListMaxPages  = 1000
)

// TranslationMemorySummary is one account translation memory.
type TranslationMemorySummary struct {
	TranslationMemoryUID string   `json:"translationMemoryUid"`
	Name                 string   `json:"name"`
	Description          string   `json:"description,omitempty"`
	SourceLocaleID       string   `json:"sourceLocaleId,omitempty"`
	LocaleIDs            []string `json:"localeIds,omitempty"`
}

// TranslationMemoryListInput lists translation memories on an account.
type TranslationMemoryListInput struct {
	AccountUID string
	Query      string
}

// TranslationMemoryCreateInput creates a translation memory on an account.
type TranslationMemoryCreateInput struct {
	AccountUID     string
	Name           string
	Description    string
	SourceLocaleID string
}

// TranslationMemoryCreateResult is the created translation memory identity.
type TranslationMemoryCreateResult struct {
	TranslationMemoryUID string `json:"translationMemoryUid"`
	Name                 string `json:"name"`
	Description          string `json:"description,omitempty"`
	SourceLocaleID       string `json:"sourceLocaleId,omitempty"`
}

// TranslationMemoryImportInput uploads a TMX file into a translation memory.
type TranslationMemoryImportInput struct {
	AccountUID           string
	TranslationMemoryUID string
	FilePath             string
	FileURI              string
}

// TranslationMemoryImportResult summarizes an accepted TMX import.
type TranslationMemoryImportResult struct {
	JobUID      string `json:"jobUid"`
	TmxUID      string `json:"tmxUid"`
	StringCount int    `json:"stringCount"`
	WordCount   int    `json:"wordCount"`
}

type memorySearchResult struct {
	TmUID          string `json:"tmUid"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	SourceLocaleID string `json:"sourceLocaleId"`
	LocaleSummary  []struct {
		TranslationLocaleID string `json:"translationLocaleId"`
	} `json:"localeSummary"`
}

type translationMemoryImportPayload struct {
	JobUID      string `json:"jobUid"`
	TmxUID      string `json:"tmxUid"`
	StringCount int    `json:"stringCount"`
	WordCount   int    `json:"wordCount"`
}

type graphqlEnvelope struct {
	Data   map[string]json.RawMessage `json:"data"`
	Errors []struct {
		Message string `json:"message"`
	} `json:"errors"`
}

type createTmResult struct {
	TmUID          string `json:"tmUid"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	SourceLocaleID string `json:"sourceLocaleId"`
}

const createTmGraphQLQuery = `mutation createTm($createTm: CreateTm!) {
  createTm(createTm: $createTm) {
    tmUid
    name
    description
    sourceLocaleId
  }
}`

const searchTmsGraphQLQuery = `query searchTms($searchTmFilter: SearchTmFilter!) {
  searchTms(searchTmFilter: $searchTmFilter) {
    tmUid
    name
    description
    sourceLocaleId
    localeSummary {
      translationLocaleId
    }
  }
}`

// ListTranslationMemories pages the Translation Memory GraphQL searchTms query.
func (c *HTTPClient) ListTranslationMemories(ctx context.Context, in TranslationMemoryListInput) ([]TranslationMemorySummary, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return nil, fmt.Errorf("smartling tm list: account uid is required")
	}

	query := strings.ToLower(strings.TrimSpace(in.Query))
	seen := make(map[string]bool)
	var out []TranslationMemorySummary
	for page, offset := 0, 0; ; page++ {
		if page >= translationMemoryListMaxPages {
			return nil, fmt.Errorf("smartling tm list: pagination exceeded %d pages", translationMemoryListMaxPages)
		}
		// Items can be null.
		var items []*memorySearchResult
		if err := c.memoryGraphQL(ctx, "smartling tm list", accountUID, "searchTms", searchTmsGraphQLQuery, map[string]any{
			"searchTmFilter": map[string]any{"first": translationMemoryListPageLimit, "offset": offset, "sortBy": "BY_NAME_ASC"},
		}, &items); err != nil {
			return nil, err
		}
		// Smartling doesn't say how large a page can be, so only a page with
		// nothing new is the end.
		found := false
		for _, item := range items {
			if item == nil || seen[item.TmUID] {
				continue
			}
			found = true
			seen[item.TmUID] = true
			if summary := item.summary(); strings.Contains(strings.ToLower(summary.Name), query) {
				out = append(out, summary)
			}
		}
		if !found {
			return out, nil
		}
		offset += len(items)
	}
}

// CreateTranslationMemory posts the Translation Memory GraphQL createTm mutation.
func (c *HTTPClient) CreateTranslationMemory(ctx context.Context, in TranslationMemoryCreateInput) (TranslationMemoryCreateResult, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return TranslationMemoryCreateResult{}, fmt.Errorf("smartling tm create: account uid is required")
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return TranslationMemoryCreateResult{}, fmt.Errorf("smartling tm create: translation memory name is required")
	}
	localeIDs := locales.NormalizeList([]string{in.SourceLocaleID})
	if len(localeIDs) == 0 {
		return TranslationMemoryCreateResult{}, fmt.Errorf("smartling tm create: source locale is required")
	}
	sourceLocaleID := localeIDs[0]

	createInput := map[string]any{
		"name":           name,
		"sourceLocaleId": sourceLocaleID,
	}
	if description := strings.TrimSpace(in.Description); description != "" {
		createInput["description"] = description
	}

	var created createTmResult
	if err := c.memoryGraphQL(ctx, "smartling tm create", accountUID, "createTm", createTmGraphQLQuery,
		map[string]any{"createTm": createInput}, &created); err != nil {
		return TranslationMemoryCreateResult{}, err
	}
	tmUID := strings.TrimSpace(created.TmUID)
	if tmUID == "" {
		return TranslationMemoryCreateResult{}, fmt.Errorf("smartling tm create: missing translation memory uid in response")
	}
	return TranslationMemoryCreateResult{
		TranslationMemoryUID: tmUID,
		Name:                 strings.TrimSpace(created.Name),
		Description:          strings.TrimSpace(created.Description),
		SourceLocaleID:       strings.TrimSpace(created.SourceLocaleID),
	}, nil
}

// ImportTranslationMemory uploads a TMX file into a translation memory.
func (c *HTTPClient) ImportTranslationMemory(ctx context.Context, in TranslationMemoryImportInput) (TranslationMemoryImportResult, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: account uid is required")
	}
	tmUID := strings.TrimSpace(in.TranslationMemoryUID)
	if tmUID == "" {
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: tm uid is required")
	}
	filePath := strings.TrimSpace(in.FilePath)
	if filePath == "" {
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: file path is required")
	}
	if !strings.EqualFold(filepath.Ext(filePath), ".tmx") {
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: input file must be .tmx")
	}
	if _, err := os.Stat(filePath); err != nil {
		if os.IsNotExist(err) {
			return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: file %q does not exist", filePath)
		}
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: stat file %q: %w", filePath, err)
	}

	fileURI := strings.TrimSpace(in.FileURI)
	if fileURI == "" {
		fileURI = filepath.Base(filePath)
	}

	var payload translationMemoryImportPayload
	if err := c.postForm(ctx, "smartling tm import", tmsapi.SmartlingMemoryTMX.Account(accountUID, "tmx", "file"),
		map[string]string{"tmUid": tmUID, "fileUri": fileURI}, "file", filePath, &payload); err != nil {
		return TranslationMemoryImportResult{}, err
	}
	if strings.TrimSpace(payload.JobUID) == "" && strings.TrimSpace(payload.TmxUID) == "" {
		return TranslationMemoryImportResult{}, fmt.Errorf("smartling tm import: missing job uid in response")
	}
	return TranslationMemoryImportResult{
		JobUID:      strings.TrimSpace(payload.JobUID),
		TmxUID:      strings.TrimSpace(payload.TmxUID),
		StringCount: payload.StringCount,
		WordCount:   payload.WordCount,
	}, nil
}

func (item memorySearchResult) summary() TranslationMemorySummary {
	localeIDs := make([]string, 0, len(item.LocaleSummary))
	for _, locale := range item.LocaleSummary {
		localeIDs = append(localeIDs, locale.TranslationLocaleID)
	}
	return TranslationMemorySummary{
		TranslationMemoryUID: strings.TrimSpace(item.TmUID),
		Name:                 strings.TrimSpace(item.Name),
		Description:          strings.TrimSpace(item.Description),
		SourceLocaleID:       strings.TrimSpace(item.SourceLocaleID),
		LocaleIDs:            locales.NormalizeList(localeIDs),
	}
}

func (e graphqlEnvelope) err(action string) error {
	if len(e.Errors) == 0 {
		return nil
	}
	messages := make([]string, 0, len(e.Errors))
	for _, item := range e.Errors {
		if message := strings.TrimSpace(item.Message); message != "" {
			messages = append(messages, message)
		}
	}
	if len(messages) == 0 {
		return fmt.Errorf("%s: graphql error", action)
	}
	return fmt.Errorf("%s: %s", action, strings.Join(messages, "; "))
}
