package smartling

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/locales"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

var (
	memoryExportPollInterval = time.Second
	// maxMemoryExportWait is how long to wait for Smartling to build a TMX file.
	maxMemoryExportWait = 30 * time.Minute
)

const createStringSearchGraphQLQuery = `mutation createStringSearch($createStringSearchFilter: CreateStringSearchFilter!) {
  createStringSearch(createStringSearchFilter: $createStringSearchFilter) {
    searchUid
    stringCount
  }
}`

const bulkExportGraphQLQuery = `mutation bulkExportTmStrings($bulkExportTmStrings: BulkExportTmStrings!) {
  bulkExportTmStrings(bulkExportTmStrings: $bulkExportTmStrings) {
    actionUid
  }
}`

const bulkExportStatusGraphQLQuery = `query bulkExportTmStringsStatus($actionUid: ID!) {
  bulkExportTmStringsStatus(actionUid: $actionUid) {
    executionComplete
    tmxDownloadKey
    expired
    actionStatus
  }
}`

// memoryGraphQL sends one operation to the Translation Memory GraphQL API and
// decodes its result into out.
func (c *HTTPClient) memoryGraphQL(ctx context.Context, action, accountUID, operation, query string, variables map[string]any, out any) error {
	var envelope graphqlEnvelope
	if _, err := c.api.JSON(ctx, tmsapi.Request{
		Method: http.MethodPost,
		Path:   tmsapi.SmartlingMemoryQL.Account(accountUID, "graphql"),
		JSON:   map[string]any{"query": query, "variables": variables},
	}, &envelope); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	if err := envelope.err(action); err != nil {
		return err
	}
	result := envelope.Data[operation]
	if len(result) == 0 || string(result) == "null" {
		return fmt.Errorf("%s: empty response data", action)
	}
	if err := json.Unmarshal(result, out); err != nil {
		return fmt.Errorf("%s: decode response data: %w", action, err)
	}
	return nil
}

// exportTranslationMemory asks Smartling for a TMX file with the memory's strings
// and opens it. It returns nil when the memory has no such strings.
func (c *HTTPClient) exportTranslationMemory(ctx context.Context, req TranslationMemoryDownloadRequest) (io.ReadCloser, error) {
	const action = "smartling tm download"
	accountUID := strings.TrimSpace(req.AccountUID)
	filter := map[string]any{
		"tmUids":          []string{strings.TrimSpace(req.TranslationMemoryUID)},
		"sourceLocaleIds": []string{strings.TrimSpace(req.SourceLanguage)},
	}
	if targets := locales.NormalizeList(req.TargetLanguages); len(targets) > 0 {
		filter["translationLocaleIds"] = targets
	}
	var search struct {
		SearchUID   string `json:"searchUid"`
		StringCount int    `json:"stringCount"`
	}
	if err := c.memoryGraphQL(ctx, action, accountUID, "createStringSearch", createStringSearchGraphQLQuery,
		map[string]any{"createStringSearchFilter": filter}, &search); err != nil {
		return nil, err
	}
	if search.StringCount == 0 {
		return nil, nil
	}

	var export struct {
		ActionUID string `json:"actionUid"`
	}
	if err := c.memoryGraphQL(ctx, action, accountUID, "bulkExportTmStrings", bulkExportGraphQLQuery,
		map[string]any{"bulkExportTmStrings": map[string]any{"searchUid": search.SearchUID}}, &export); err != nil {
		return nil, err
	}
	key, err := c.waitForMemoryExport(ctx, action, accountUID, export.ActionUID)
	if err != nil {
		return nil, err
	}
	response, err := c.api.Do(ctx, tmsapi.Request{
		Method: http.MethodGet,
		Path:   tmsapi.SmartlingMemoryTMX.Account(accountUID, "tmx", "file", key),
		HTTP:   c.fileUploadHTTPClient(),
	})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return response.Body, nil
}

func (c *HTTPClient) waitForMemoryExport(ctx context.Context, action, accountUID, actionUID string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, maxMemoryExportWait)
	defer cancel()
	for {
		var status struct {
			ExecutionComplete bool   `json:"executionComplete"`
			TMXDownloadKey    string `json:"tmxDownloadKey"`
			Expired           bool   `json:"expired"`
			ActionStatus      string `json:"actionStatus"`
		}
		if err := c.memoryGraphQL(ctx, action, accountUID, "bulkExportTmStringsStatus", bulkExportStatusGraphQLQuery,
			map[string]any{"actionUid": actionUID}, &status); err != nil {
			return "", err
		}
		switch {
		case status.Expired:
			return "", fmt.Errorf("%s: the export expired", action)
		case status.ExecutionComplete && strings.TrimSpace(status.TMXDownloadKey) == "":
			return "", fmt.Errorf("%s: the export ended without a file (status %q)", action, status.ActionStatus)
		case status.ExecutionComplete:
			return status.TMXDownloadKey, nil
		}
		if err := tmsapi.Sleep(ctx, memoryExportPollInterval); err != nil {
			return "", fmt.Errorf("%s: the export is not ready: %w", action, err)
		}
	}
}

// tmxUnit is one <tu> of a TMX file.
type tmxUnit struct {
	ID       string       `xml:"tuid,attr"`
	Variants []tmxVariant `xml:"tuv"`
}

type tmxVariant struct {
	Language string  `xml:"http://www.w3.org/XML/1998/namespace lang,attr"`
	Segment  tmxText `xml:"seg"`
}

// tmxText is the text of a segment, without the inline tags in it.
type tmxText string

func (t *tmxText) UnmarshalXML(decoder *xml.Decoder, _ xml.StartElement) error {
	var text strings.Builder
	for depth := 1; depth > 0; {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		switch token := token.(type) {
		case xml.StartElement:
			depth++
		case xml.EndElement:
			depth--
		case xml.CharData:
			text.Write(token)
		}
	}
	*t = tmxText(text.String())
	return nil
}

// readTMX calls each for every unit of a TMX file, and reads it to its end.
func readTMX(r io.Reader, each func(tmxUnit)) error {
	decoder := xml.NewDecoder(r)
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read smartling tmx file: %w", err)
		}
		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "tu" {
			continue
		}
		var unit tmxUnit
		if err := decoder.DecodeElement(&unit, &start); err != nil {
			return fmt.Errorf("read smartling tmx file: %w", err)
		}
		each(unit)
	}
}
