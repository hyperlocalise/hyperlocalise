package smartling

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/locales"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	glossaryImportStatusPending    = "PENDING"
	glossaryImportStatusInProgress = "IN_PROGRESS"
	glossaryImportStatusSuccessful = "SUCCESSFUL"
	glossaryImportStatusFailed     = "FAILED"
)

var (
	glossaryImportPollInterval = time.Second
	glossaryImportMaxPolls     = 120
	glossarySearchPageLimit    = 100
	glossarySearchMaxPages     = 1000
)

// GlossarySummary is one glossary from the v3 search API.
type GlossarySummary struct {
	GlossaryUID string   `json:"glossaryUid"`
	Name        string   `json:"name"`
	Description string   `json:"description,omitempty"`
	LocaleIDs   []string `json:"localeIds"`
}

// GlossarySearchInput lists glossaries on an account.
type GlossarySearchInput struct {
	AccountUID string
	Query      string
}

// GlossaryCreateInput creates a glossary on an account.
type GlossaryCreateInput struct {
	AccountUID  string
	Name        string
	Description string
	LocaleIDs   []string
}

// GlossaryCreateResult is the created glossary identity.
type GlossaryCreateResult struct {
	GlossaryUID string `json:"glossaryUid"`
	Name        string `json:"name"`
	AccountUID  string `json:"accountUid,omitempty"`
}

// GlossaryImportInput uploads Smartling's official glossary import file.
type GlossaryImportInput struct {
	AccountUID  string
	GlossaryUID string
	FilePath    string
	MediaType   string
	ArchiveMode bool
}

// GlossaryExportFormat is an official Smartling glossary export file type.
type GlossaryExportFormat string

const (
	GlossaryExportFormatCSV  GlossaryExportFormat = "csv"
	GlossaryExportFormatXLSX GlossaryExportFormat = "xlsx"
	GlossaryExportFormatTBX  GlossaryExportFormat = "tbx"
)

// GlossaryExportInput downloads official Smartling glossary CSV, XLSX, or TBX.
type GlossaryExportInput struct {
	AccountUID  string
	GlossaryUID string
	Format      GlossaryExportFormat
	LocaleIDs   []string
	TbxVersion  string
}

// GlossaryExportResult summarizes an official glossary export.
type GlossaryExportResult struct {
	Bytes       int    `json:"bytes"`
	ContentType string `json:"contentType,omitempty"`
}

// GlossaryImportResult summarizes a completed glossary import.
type GlossaryImportResult struct {
	ImportUID    string `json:"importUid"`
	ImportStatus string `json:"importStatus"`
}

type glossaryCreatePayload struct {
	GlossaryUID  string `json:"glossaryUid"`
	AccountUID   string `json:"accountUid"`
	Name         string `json:"name"`
	GlossaryName string `json:"glossaryName"`
}

type glossaryGetPayload struct {
	GlossaryUID  string   `json:"glossaryUid"`
	AccountUID   string   `json:"accountUid"`
	Name         string   `json:"name"`
	GlossaryName string   `json:"glossaryName"`
	Description  string   `json:"description"`
	LocaleIDs    []string `json:"localeIds"`
}

type glossaryImportUploadPayload struct {
	GlossaryImport struct {
		GlossaryUID  string `json:"glossaryUid"`
		ImportUID    string `json:"importUid"`
		ImportStatus string `json:"importStatus"`
	} `json:"glossaryImport"`
}

type glossaryImportStatusPayload struct {
	GlossaryUID  string `json:"glossaryUid"`
	ImportUID    string `json:"importUid"`
	ImportStatus string `json:"importStatus"`
}

// SearchGlossaries posts POST /glossary-api/v3/accounts/{accountUid}/glossaries/search.
func (c *HTTPClient) SearchGlossaries(ctx context.Context, in GlossarySearchInput) ([]GlossarySummary, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return nil, fmt.Errorf("smartling glossary list: account uid is required")
	}

	glossaries, err := tmsapi.SmartlingGlossarySearch[GlossarySummary](ctx, c.api, accountUID, strings.TrimSpace(in.Query),
		tmsapi.List{Limit: glossarySearchPageLimit, MaxPages: glossarySearchMaxPages})
	if err != nil {
		return nil, fmt.Errorf("smartling glossary list: %w", err)
	}
	return glossaries, nil
}

// CreateGlossary posts POST /glossary-api/v3/accounts/{accountUid}/glossaries.
func (c *HTTPClient) CreateGlossary(ctx context.Context, in GlossaryCreateInput) (GlossaryCreateResult, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return GlossaryCreateResult{}, fmt.Errorf("smartling glossary create: account uid is required")
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return GlossaryCreateResult{}, fmt.Errorf("smartling glossary create: glossary name is required")
	}
	localeIDs := normalizeGlossaryLocaleIDs(in.LocaleIDs)
	if len(localeIDs) == 0 {
		return GlossaryCreateResult{}, fmt.Errorf("smartling glossary create: at least one locale is required")
	}

	body := map[string]any{
		"glossaryName": name,
		"localeIds":    localeIDs,
	}
	if description := strings.TrimSpace(in.Description); description != "" {
		body["description"] = description
	}

	var payload glossaryCreatePayload
	if err := c.call(ctx, "smartling glossary create", http.MethodPost, tmsapi.SmartlingGlossaryV3.Account(accountUID, "glossaries"), body, &payload); err != nil {
		return GlossaryCreateResult{}, err
	}
	glossaryUID := strings.TrimSpace(payload.GlossaryUID)
	if glossaryUID == "" {
		return GlossaryCreateResult{}, fmt.Errorf("smartling glossary create: missing glossary uid in response")
	}
	resultName := strings.TrimSpace(payload.Name)
	if resultName == "" {
		resultName = strings.TrimSpace(payload.GlossaryName)
	}
	return GlossaryCreateResult{
		GlossaryUID: glossaryUID,
		Name:        resultName,
		AccountUID:  strings.TrimSpace(payload.AccountUID),
	}, nil
}

// GetGlossary reads GET /glossary-api/v3/accounts/{accountUid}/glossaries/{glossaryUid}.
func (c *HTTPClient) GetGlossary(ctx context.Context, accountUID, glossaryUID string) (GlossarySummary, error) {
	accountUID = strings.TrimSpace(accountUID)
	if accountUID == "" {
		return GlossarySummary{}, fmt.Errorf("smartling glossary get: account uid is required")
	}
	glossaryUID = strings.TrimSpace(glossaryUID)
	if glossaryUID == "" {
		return GlossarySummary{}, fmt.Errorf("smartling glossary get: glossary uid is required")
	}

	var payload glossaryGetPayload
	if err := c.api.Glossary(ctx, accountUID, glossaryUID, &payload); err != nil {
		return GlossarySummary{}, fmt.Errorf("smartling glossary get: %w", err)
	}
	name := strings.TrimSpace(payload.Name)
	if name == "" {
		name = strings.TrimSpace(payload.GlossaryName)
	}
	return GlossarySummary{
		GlossaryUID: strings.TrimSpace(payload.GlossaryUID),
		Name:        name,
		Description: strings.TrimSpace(payload.Description),
		LocaleIDs:   normalizeGlossaryLocaleIDs(payload.LocaleIDs),
	}, nil
}

// ExportGlossary downloads official Smartling glossary CSV, XLSX, or TBX.
func (c *HTTPClient) ExportGlossary(ctx context.Context, in GlossaryExportInput) (GlossaryExportResult, []byte, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: account uid is required")
	}
	glossaryUID := strings.TrimSpace(in.GlossaryUID)
	if glossaryUID == "" {
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: glossary uid is required")
	}
	format, err := normalizeGlossaryExportFormat(in.Format)
	if err != nil {
		return GlossaryExportResult{}, nil, err
	}
	localeIDs := normalizeGlossaryLocaleIDs(in.LocaleIDs)
	if len(localeIDs) == 0 {
		glossary, err := c.GetGlossary(ctx, accountUID, glossaryUID)
		if err != nil {
			return GlossaryExportResult{}, nil, err
		}
		localeIDs = glossary.LocaleIDs
	}
	if len(localeIDs) == 0 {
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: at least one locale is required")
	}
	tbxVersion, err := normalizeGlossaryExportTbxVersion(format, in.TbxVersion)
	if err != nil {
		return GlossaryExportResult{}, nil, err
	}

	resp, err := c.api.ExportGlossary(ctx, accountUID, glossaryUID, tmsapi.SmartlingGlossaryExport{
		Format: strings.ToUpper(string(format)), TBXVersion: tbxVersion, Locales: localeIDs,
	})
	if err != nil {
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	contentType := resp.Header.Get("Content-Type")
	if strings.HasPrefix(strings.ToLower(contentType), "application/json") {
		errorBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: server returned JSON instead of a file: %s", strings.TrimSpace(string(errorBody)))
	}
	content, err := readLimitedResponseBody(resp.Body, maxDownloadBytes)
	if err != nil {
		return GlossaryExportResult{}, nil, fmt.Errorf("smartling glossary export: %w", err)
	}
	return GlossaryExportResult{Bytes: len(content), ContentType: contentType}, content, nil
}

// ImportGlossary uploads, confirms, and polls a glossary CSV, XLSX, or TBX import.
func (c *HTTPClient) ImportGlossary(ctx context.Context, in GlossaryImportInput) (GlossaryImportResult, error) {
	accountUID := strings.TrimSpace(in.AccountUID)
	if accountUID == "" {
		return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: account uid is required")
	}
	glossaryUID := strings.TrimSpace(in.GlossaryUID)
	if glossaryUID == "" {
		return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: glossary uid is required")
	}
	filePath := strings.TrimSpace(in.FilePath)
	if filePath == "" {
		return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: file path is required")
	}
	if _, err := os.Stat(filePath); err != nil {
		if os.IsNotExist(err) {
			return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: file %q does not exist", filePath)
		}
		return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: stat file %q: %w", filePath, err)
	}

	mediaType, err := glossaryImportMediaType(filePath, in.MediaType)
	if err != nil {
		return GlossaryImportResult{}, err
	}

	var uploadPayload glossaryImportUploadPayload
	if err := c.postForm(ctx, "smartling glossary import", tmsapi.SmartlingGlossaryV3.Account(accountUID, "glossaries", glossaryUID, "import"), map[string]string{
		"importFileName":      filepath.Base(filePath),
		"importFileMediaType": mediaType,
		"archiveMode":         fmt.Sprintf("%t", in.ArchiveMode),
	}, "importFile", filePath, &uploadPayload); err != nil {
		return GlossaryImportResult{}, err
	}
	importUID := strings.TrimSpace(uploadPayload.GlossaryImport.ImportUID)
	if importUID == "" {
		return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: missing import uid in response")
	}

	importPath := tmsapi.SmartlingGlossaryV3.Account(accountUID, "glossaries", glossaryUID, "import", importUID)
	if err := c.call(ctx, "smartling glossary import confirm", http.MethodPost, importPath+"/confirm", map[string]any{}, nil); err != nil {
		return GlossaryImportResult{}, err
	}

	for attempt := 0; attempt < glossaryImportMaxPolls; attempt++ {
		var statusPayload glossaryImportStatusPayload
		if err := c.call(ctx, "smartling glossary import status", http.MethodGet, importPath, nil, &statusPayload); err != nil {
			return GlossaryImportResult{}, err
		}
		switch strings.ToUpper(strings.TrimSpace(statusPayload.ImportStatus)) {
		case glossaryImportStatusSuccessful:
			return GlossaryImportResult{
				ImportUID:    importUID,
				ImportStatus: statusPayload.ImportStatus,
			}, nil
		case glossaryImportStatusFailed:
			return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: import %s failed", importUID)
		case glossaryImportStatusPending, glossaryImportStatusInProgress:
			if err := tmsapi.Sleep(ctx, glossaryImportPollInterval); err != nil {
				return GlossaryImportResult{}, err
			}
		default:
			if err := tmsapi.Sleep(ctx, glossaryImportPollInterval); err != nil {
				return GlossaryImportResult{}, err
			}
		}
	}
	return GlossaryImportResult{}, fmt.Errorf("smartling glossary import: timed out waiting for import %s", importUID)
}

func normalizeGlossaryLocaleIDs(values []string) []string {
	return locales.NormalizeList(values)
}

func normalizeGlossaryExportFormat(format GlossaryExportFormat) (GlossaryExportFormat, error) {
	normalized := GlossaryExportFormat(strings.ToLower(strings.TrimSpace(string(format))))
	switch normalized {
	case GlossaryExportFormatCSV, GlossaryExportFormatXLSX, GlossaryExportFormatTBX:
		return normalized, nil
	case "":
		return "", fmt.Errorf("smartling glossary export: format is required")
	default:
		return "", fmt.Errorf("smartling glossary export: unsupported format %q; expected csv, xlsx, or tbx", format)
	}
}

func normalizeGlossaryExportTbxVersion(format GlossaryExportFormat, version string) (string, error) {
	trimmed := strings.ToLower(strings.TrimSpace(version))
	if format != GlossaryExportFormatTBX {
		if trimmed != "" {
			return "", fmt.Errorf("smartling glossary export: tbx version is only valid for tbx format")
		}
		return "", nil
	}
	switch trimmed {
	case "", "v3", "tbxcorestructv03":
		return "TBXcoreStructV03", nil
	case "v2", "tbxcorestructv02":
		return "TBXcoreStructV02", nil
	default:
		return "", fmt.Errorf("smartling glossary export: unsupported tbx version %q; expected v2 or v3", version)
	}
}

func glossaryImportMediaType(path, override string) (string, error) {
	if mediaType := strings.TrimSpace(override); mediaType != "" {
		return mediaType, nil
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".csv":
		return "text/csv", nil
	case ".tbx", ".xml":
		return "text/xml", nil
	case ".xlsx":
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nil
	default:
		return "", fmt.Errorf("smartling glossary import: unsupported file type %q; expected .csv, .xlsx, or .tbx", filepath.Ext(path))
	}
}
