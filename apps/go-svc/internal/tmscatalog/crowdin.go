package tmscatalog

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	crowdinPageLimit                   = 500
	crowdinExportPoll                  = time.Second
	crowdinMaxErrorBytes               = 64 << 10
	crowdinExportFinished              = "finished"
	crowdinLiveTaskListLimit           = 50
	crowdinLiveTaskListOrderBy         = "createdAt desc"
	crowdinRecentTaskListOrderBy       = "updatedAt desc"
	crowdinSyncTaskPageLimit           = 500
	crowdinSourceStringBatchPatchLimit = 500
	crowdinGlossaryListLimit           = 25
	crowdinGlossaryListOrderBy         = "createdAt desc,name"
)

// crowdin talks to Crowdin API v2. BaseURL already ends in /api/v2, for both
// crowdin.com and Enterprise ({org}.api.crowdin.com) accounts.
type crowdin struct {
	credentials Credentials
	http        HTTPDoer
	api         *tmsapi.Crowdin
	// apiErr is why there is no api: the credential's base URL is not a URL.
	apiErr    error
	pollEvery time.Duration
}

func newCrowdin(credentials Credentials, httpClient HTTPDoer) *crowdin {
	credentials.BaseURL = strings.TrimRight(strings.TrimSpace(credentials.BaseURL), "/")
	api, err := tmsapi.NewCrowdin(apiConfig(credentials, credentials.BaseURL, httpClient))
	return &crowdin{credentials: credentials, http: httpClient, api: api, apiErr: err, pollEvery: crowdinExportPoll}
}

type crowdinLanguageResource struct {
	ID          int      `json:"id"`
	Name        string   `json:"name"`
	LanguageID  string   `json:"languageId"`
	LanguageIDs []string `json:"languageIds"`
	// Glossaries report terms, memories segmentsCount.
	Terms         *int `json:"terms"`
	SegmentsCount *int `json:"segmentsCount"`
}

type crowdinExportStatus struct {
	Identifier string `json:"identifier"`
	Status     string `json:"status"`
}

func (c *crowdin) ListGlossaries(ctx context.Context) ([]Resource, error) {
	return c.listResources(ctx, "/glossaries", func(r crowdinLanguageResource) *int { return r.Terms })
}

func (c *crowdin) ListMemories(ctx context.Context) ([]Resource, error) {
	return c.listResources(ctx, "/tms", func(r crowdinLanguageResource) *int { return r.SegmentsCount })
}

func (c *crowdin) ExportGlossary(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	content, err := c.export(ctx, "/glossaries/"+url.PathEscape(externalID)+"/exports", "tbx", maxBytes)
	return Export{Format: "tbx", Content: content}, err
}

func (c *crowdin) ExportMemory(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	content, err := c.export(ctx, "/tms/"+url.PathEscape(externalID)+"/exports", "tmx", maxBytes)
	return Export{Format: "tmx", Content: content}, err
}

func (c *crowdin) listResources(ctx context.Context, path string, count func(crowdinLanguageResource) *int) ([]Resource, error) {
	items, err := crowdinList[crowdinLanguageResource](ctx, c, path)
	if err != nil {
		return nil, err
	}
	resources := make([]Resource, 0, len(items))
	for _, item := range items {
		resources = append(resources, crowdinResource(item, count(item)))
	}
	return resources, nil
}

func crowdinResource(r crowdinLanguageResource, count *int) Resource {
	resource := Resource{
		ExternalID:    strconv.Itoa(r.ID),
		Name:          r.Name,
		TargetLocales: []string{},
		Count:         count,
	}
	if r.LanguageID != "" {
		source := r.LanguageID
		resource.SourceLocale = &source
	}
	for _, language := range r.LanguageIDs {
		if language != r.LanguageID {
			resource.TargetLocales = append(resource.TargetLocales, language)
		}
	}
	return resource
}

// export starts a Crowdin export, waits for it, and downloads the file. Crowdin
// hands back a pre-signed URL, which is fetched without the API token.
func (c *crowdin) export(ctx context.Context, exportsPath, format string, maxBytes int64) ([]byte, error) {
	var started struct {
		Data crowdinExportStatus `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodPost, exportsPath, map[string]string{"format": format}, &started); err != nil {
		return nil, err
	}
	status := started.Data
	if status.Identifier == "" {
		return nil, fmt.Errorf("crowdin: export started without an identifier")
	}
	statusPath := exportsPath + "/" + url.PathEscape(status.Identifier)
	for status.Status != crowdinExportFinished {
		switch status.Status {
		case "failed":
			return nil, &ProviderError{Status: http.StatusBadGateway, Message: "Crowdin: the export failed"}
		case "canceled":
			return nil, &ProviderError{Status: http.StatusBadGateway, Message: "Crowdin: the export was canceled"}
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(c.pollEvery):
		}
		var polled struct {
			Data crowdinExportStatus `json:"data"`
		}
		if err := c.doJSON(ctx, http.MethodGet, statusPath, nil, &polled); err != nil {
			return nil, err
		}
		status = polled.Data
	}

	var download struct {
		Data struct {
			URL string `json:"url"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodGet, statusPath+"/download", nil, &download); err != nil {
		return nil, err
	}
	downloadURL, err := exportDownloadURL(download.Data.URL)
	if err != nil {
		return nil, fmt.Errorf("crowdin: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, downloadURL.String(), nil)
	if err != nil {
		return nil, err
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return nil, &ProviderError{Status: res.StatusCode, Message: "Could not download the Crowdin export"}
	}
	return readExportFile(res, "Crowdin", maxBytes)
}

func (c *crowdin) doJSON(ctx context.Context, method, path string, body any, out any) error {
	if c.apiErr != nil {
		return c.apiErr
	}
	return refusedBy("Crowdin", c.api.JSON(ctx, method, path, body, out))
}

func crowdinGet[T any](ctx context.Context, c *crowdin, path string) (T, error) {
	return crowdinSend[T](ctx, c, http.MethodGet, path, nil)
}

func crowdinSend[T any](ctx context.Context, c *crowdin, method, path string, payload any) (T, error) {
	if c.apiErr != nil {
		var zero T
		return zero, c.apiErr
	}
	item, err := tmsapi.CrowdinSend[T](ctx, c.api, method, path, payload)
	return item, refusedBy("Crowdin", err)
}

// crowdinList reads a whole collection. path can have a query.
func crowdinList[T any](ctx context.Context, c *crowdin, path string) ([]T, error) {
	if c.apiErr != nil {
		return nil, c.apiErr
	}
	items, err := tmsapi.CrowdinList[T](ctx, c.api, path)
	return items, refusedBy("Crowdin", err)
}

func crowdinIntID(raw, field string) (int, error) {
	id, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || id <= 0 {
		return 0, fmt.Errorf("crowdin: invalid %s %q", field, raw)
	}
	return id, nil
}

func crowdinCanonicalID(raw, field string) (int, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw[0] == '0' {
		return 0, fmt.Errorf("crowdin: invalid %s %q", field, raw)
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] < '0' || raw[i] > '9' {
			return 0, fmt.Errorf("crowdin: invalid %s %q", field, raw)
		}
	}
	return crowdinIntID(raw, field)
}

func crowdinIntIDs(values []string, field string) ([]int, error) {
	if len(values) == 0 {
		return nil, nil
	}
	ids := make([]int, 0, len(values))
	seen := map[int]bool{}
	for _, value := range values {
		id, err := crowdinIntID(value, field)
		if err != nil {
			return nil, err
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
	}
	return ids, nil
}

func crowdinUsesPerUserAuth(authMode string) bool {
	switch strings.ToLower(strings.TrimSpace(authMode)) {
	case "oauth", "pat":
		return true
	default:
		return false
	}
}

// crowdinError keeps Crowdin's own message: {"error":{"code":401,"message":"..."}}.
