package tmsapi

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
)

const (
	smartlingMemoryPageLimit    = 100
	smartlingMemoryMaxPages     = 1000
	smartlingMemoryPollInterval = time.Second
	smartlingMemoryBrowseLimit  = 500
	// smartlingMemorySearchLimit is the most strings one search holds.
	smartlingMemorySearchLimit = 10_000
)

const smartlingSearchMemoriesQuery = `query searchTms($searchTmFilter: SearchTmFilter!) {
  searchTms(searchTmFilter: $searchTmFilter) {
    tmUid
    name
    description
    sourceLocaleId
    localeSummary {
      translationLocaleId
      stringCount
    }
  }
}`

const smartlingStringSearchQuery = `mutation createStringSearch($createStringSearchFilter: CreateStringSearchFilter!) {
  createStringSearch(createStringSearchFilter: $createStringSearchFilter) {
    searchUid
    stringCount
    actionUid
  }
}`

const smartlingBrowseQuery = `query browseStringSearch($browseStringSearchFilter: BrowseStringSearchFilter!) {
  browseStringSearch(browseStringSearchFilter: $browseStringSearchFilter) {
    tmStrings {
      tmStringUid
      sourceLocaleId
      translationLocaleId
      sourceText
      translationText
    }
    stringCount
    asyncActionResult {
      executionComplete
    }
  }
}`

const smartlingBulkExportQuery = `mutation bulkExportTmStrings($bulkExportTmStrings: BulkExportTmStrings!) {
  bulkExportTmStrings(bulkExportTmStrings: $bulkExportTmStrings) {
    actionUid
  }
}`

const smartlingBulkExportStatusQuery = `query bulkExportTmStringsStatus($actionUid: ID!) {
  bulkExportTmStringsStatus(actionUid: $actionUid) {
    totalCount
    executionComplete
    tmxDownloadKey
    expired
    actionStatus
  }
}`

// SmartlingMemory is one translation memory of an account.
type SmartlingMemory struct {
	UID            string
	Name           string
	Description    string
	SourceLocaleID string
	// LocaleIDs are the languages it has translations in.
	LocaleIDs []string
	// StringCount is its translations in all languages, nil when Smartling
	// doesn't say.
	StringCount *int
}

// SmartlingMemoryStrings picks strings of one memory.
type SmartlingMemoryStrings struct {
	MemoryUID    string
	SourceLocale string
	// TargetLocales is empty for every language.
	TargetLocales []string
}

// SmartlingMemoryString is a source text and its translation in one language.
type SmartlingMemoryString struct {
	UID                 string `json:"tmStringUid"`
	SourceLocaleID      string `json:"sourceLocaleId"`
	TranslationLocaleID string `json:"translationLocaleId"`
	SourceText          string `json:"sourceText"`
	TranslationText     string `json:"translationText"`
}

type smartlingMemorySearch struct {
	UID         string `json:"searchUid"`
	StringCount int    `json:"stringCount"`
	// ActionUID is set while Smartling still indexes the search.
	ActionUID string `json:"actionUid"`
}

type smartlingMemoryBrowse struct {
	Strings     []SmartlingMemoryString `json:"tmStrings"`
	StringCount int                     `json:"stringCount"`
	Indexing    *struct {
		ExecutionComplete bool `json:"executionComplete"`
	} `json:"asyncActionResult"`
}

// SmartlingMemoryExport is how ExportMemory waits for and downloads the file.
type SmartlingMemoryExport struct {
	// PollInterval is the wait between looks at the export. 0 means a second.
	PollInterval time.Duration
	// MaxWait is the longest wait for the file. 0 leaves it to the context.
	MaxWait time.Duration
	// StringCount is how many strings the file should have, when it is known. An
	// export that Smartling cut at its limit then fails.
	StringCount int
	// HTTP replaces the client's own for the download.
	HTTP Doer
}

// MemoryQuery sends one operation to the Translation Memory GraphQL API and
// decodes its result into out. GraphQL refuses with HTTP 200 and errors in the
// body, which are an *Error too.
func (s *Smartling) MemoryQuery(ctx context.Context, accountUID, operation, query string, variables map[string]any, out any) error {
	var envelope struct {
		Data   map[string]json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if _, err := s.JSON(ctx, Request{
		Method: http.MethodPost,
		Path:   SmartlingMemoryQL.Account(accountUID, "graphql"),
		JSON:   map[string]any{"query": query, "variables": variables},
	}, &envelope); err != nil {
		return err
	}
	if len(envelope.Errors) > 0 {
		messages := []string{}
		for _, item := range envelope.Errors {
			if message := strings.TrimSpace(item.Message); message != "" {
				messages = append(messages, message)
			}
		}
		if len(messages) == 0 {
			messages = append(messages, "graphql error")
		}
		return smartlingMemoryRefusal(strings.Join(messages, "; "))
	}
	result := envelope.Data[operation]
	if emptyJSON(result) {
		return errors.New("empty response data")
	}
	if err := json.Unmarshal(result, out); err != nil {
		return fmt.Errorf("decode response data: %w", err)
	}
	return nil
}

func smartlingMemoryRefusal(message string) *Error {
	return &Error{Status: http.StatusBadGateway, Message: message}
}

// Memories lists the account's translation memories by name.
func (s *Smartling) Memories(ctx context.Context, accountUID string) ([]SmartlingMemory, error) {
	seen := map[string]bool{}
	memories := []SmartlingMemory{}
	for page, offset := 0, 0; ; page++ {
		if page >= smartlingMemoryMaxPages {
			return nil, fmt.Errorf("pagination exceeded %d pages", smartlingMemoryMaxPages)
		}
		// Items can be null.
		var items []*struct {
			TmUID          string `json:"tmUid"`
			Name           string `json:"name"`
			Description    string `json:"description"`
			SourceLocaleID string `json:"sourceLocaleId"`
			LocaleSummary  []struct {
				TranslationLocaleID string `json:"translationLocaleId"`
				StringCount         *int   `json:"stringCount"`
			} `json:"localeSummary"`
		}
		if err := s.MemoryQuery(ctx, accountUID, "searchTms", smartlingSearchMemoriesQuery, map[string]any{
			"searchTmFilter": map[string]any{"first": smartlingMemoryPageLimit, "offset": offset, "sortBy": "BY_NAME_ASC"},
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
			memory := SmartlingMemory{
				UID:            strings.TrimSpace(item.TmUID),
				Name:           strings.TrimSpace(item.Name),
				Description:    strings.TrimSpace(item.Description),
				SourceLocaleID: strings.TrimSpace(item.SourceLocaleID),
				LocaleIDs:      []string{},
			}
			for _, summary := range item.LocaleSummary {
				if locale := strings.TrimSpace(summary.TranslationLocaleID); locale != "" && !slices.Contains(memory.LocaleIDs, locale) {
					memory.LocaleIDs = append(memory.LocaleIDs, locale)
				}
				if summary.StringCount != nil {
					memory.StringCount = new(*summary.StringCount + valueOrZero(memory.StringCount))
				}
			}
			memories = append(memories, memory)
		}
		if !found {
			return memories, nil
		}
		offset += len(items)
	}
}

func valueOrZero(value *int) int {
	if value == nil {
		return 0
	}
	return *value
}

// searchMemory starts a search for at most maxStrings strings, and waits until
// Smartling has indexed it.
func (s *Smartling) searchMemory(ctx context.Context, accountUID string, in SmartlingMemoryStrings, maxStrings int, pollInterval time.Duration) (smartlingMemorySearch, error) {
	filter := map[string]any{
		"tmUids":          []string{strings.TrimSpace(in.MemoryUID)},
		"sourceLocaleIds": []string{strings.TrimSpace(in.SourceLocale)},
		"searchOptions":   map[string]any{"requestedResultsCount": maxStrings, "highlightMatches": false},
	}
	if len(in.TargetLocales) > 0 {
		filter["translationLocaleIds"] = in.TargetLocales
	}
	var search smartlingMemorySearch
	if err := s.MemoryQuery(ctx, accountUID, "createStringSearch", smartlingStringSearchQuery,
		map[string]any{"createStringSearchFilter": filter}, &search); err != nil {
		return search, err
	}
	for search.ActionUID != "" {
		page, err := s.browseMemorySearch(ctx, accountUID, search.UID, 0, 1)
		if err != nil {
			return search, err
		}
		if page.Indexing == nil || page.Indexing.ExecutionComplete {
			search.StringCount = page.StringCount
			break
		}
		if err := Sleep(ctx, pollInterval); err != nil {
			return search, fmt.Errorf("the search is not ready: %w", err)
		}
	}
	return search, nil
}

func (s *Smartling) browseMemorySearch(ctx context.Context, accountUID, searchUID string, offset, limit int) (smartlingMemoryBrowse, error) {
	var page smartlingMemoryBrowse
	err := s.MemoryQuery(ctx, accountUID, "browseStringSearch", smartlingBrowseQuery, map[string]any{
		"browseStringSearchFilter": map[string]any{"searchUid": searchUID, "offset": offset, "first": limit, "includeCounts": true},
	}, &page)
	return page, err
}

// MemoryStrings reads up to maxStrings strings of a memory.
func (s *Smartling) MemoryStrings(ctx context.Context, accountUID string, in SmartlingMemoryStrings, maxStrings int) ([]SmartlingMemoryString, error) {
	search, err := s.searchMemory(ctx, accountUID, in, maxStrings, smartlingMemoryPollInterval)
	if err != nil {
		return nil, err
	}
	found := []SmartlingMemoryString{}
	for len(found) < min(search.StringCount, maxStrings) {
		page, err := s.browseMemorySearch(ctx, accountUID, search.UID, len(found), min(smartlingMemoryBrowseLimit, maxStrings-len(found)))
		if err != nil {
			return nil, err
		}
		if len(page.Strings) == 0 {
			break
		}
		found = append(found, page.Strings...)
	}
	return found, nil
}

// ExportMemory asks Smartling for a TMX file of a memory's strings, waits until
// it is built and opens it. The caller closes the body. The response is nil when
// the memory has no such strings.
func (s *Smartling) ExportMemory(ctx context.Context, accountUID string, in SmartlingMemoryStrings, export SmartlingMemoryExport) (*http.Response, error) {
	waitCtx := ctx
	if export.MaxWait > 0 {
		var cancel context.CancelFunc
		waitCtx, cancel = context.WithTimeout(ctx, export.MaxWait)
		defer cancel()
	}
	if export.PollInterval <= 0 {
		export.PollInterval = smartlingMemoryPollInterval
	}
	search, err := s.searchMemory(waitCtx, accountUID, in, smartlingMemorySearchLimit, export.PollInterval)
	if err != nil || search.StringCount == 0 {
		return nil, err
	}
	export.StringCount = max(export.StringCount, search.StringCount)
	var action struct {
		UID string `json:"actionUid"`
	}
	if err := s.MemoryQuery(ctx, accountUID, "bulkExportTmStrings", smartlingBulkExportQuery,
		map[string]any{"bulkExportTmStrings": map[string]any{"searchUid": search.UID}}, &action); err != nil {
		return nil, err
	}
	key, err := s.waitForMemoryExport(waitCtx, accountUID, action.UID, export)
	if err != nil {
		return nil, err
	}
	return s.Do(ctx, Request{Method: http.MethodGet, Path: SmartlingMemoryTMX.Account(accountUID, "tmx", "file", key), HTTP: export.HTTP})
}

func (s *Smartling) waitForMemoryExport(ctx context.Context, accountUID, actionUID string, export SmartlingMemoryExport) (string, error) {
	for {
		var status struct {
			TotalCount        int    `json:"totalCount"`
			ExecutionComplete bool   `json:"executionComplete"`
			TMXDownloadKey    string `json:"tmxDownloadKey"`
			Expired           bool   `json:"expired"`
			ActionStatus      string `json:"actionStatus"`
		}
		if err := s.MemoryQuery(ctx, accountUID, "bulkExportTmStringsStatus", smartlingBulkExportStatusQuery,
			map[string]any{"actionUid": actionUID}, &status); err != nil {
			return "", err
		}
		switch {
		case status.Expired:
			return "", smartlingMemoryRefusal("the export expired")
		case status.ExecutionComplete && strings.TrimSpace(status.TMXDownloadKey) == "":
			return "", smartlingMemoryRefusal(fmt.Sprintf("the export ended without a file (status %q)", status.ActionStatus))
		case status.ExecutionComplete && status.TotalCount == smartlingMemorySearchLimit && export.StringCount > smartlingMemorySearchLimit:
			return "", smartlingMemoryRefusal(fmt.Sprintf("only %d of the memory's %d strings can be exported", status.TotalCount, export.StringCount))
		case status.ExecutionComplete:
			return status.TMXDownloadKey, nil
		}
		if err := Sleep(ctx, export.PollInterval); err != nil {
			return "", fmt.Errorf("the export is not ready: %w", err)
		}
	}
}

// SmartlingEmptyTMX is the TMX file of a memory without strings, for which
// Smartling builds none.
func SmartlingEmptyTMX(sourceLocale string) []byte {
	// Writing to a buffer can't fail.
	var locale bytes.Buffer
	_ = xml.EscapeText(&locale, []byte(sourceLocale))
	return fmt.Appendf(nil, `%s<tmx version="1.4">
  <header creationtool="hyperlocalise" creationtoolversion="1" segtype="sentence" o-tmf="smartling" adminlang="en" srclang="%s" datatype="PlainText"></header>
  <body></body>
</tmx>
`, xml.Header, locale.String())
}
