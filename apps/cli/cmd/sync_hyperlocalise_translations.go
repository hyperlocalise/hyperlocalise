package cmd

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"
)

const (
	hyperlocaliseImportStatusNeedsReview    = "needs_review"
	hyperlocaliseImportStatusApproveChanged = "approve_changed"
	hyperlocaliseImportStatusApproved       = "approved"

	hyperlocaliseTranslationItemPlanned = "planned"
	hyperlocaliseTranslationItemQueued  = "queued"
	hyperlocaliseTranslationItemFailed  = "failed"

	defaultHyperlocaliseImportWaitTimeout = 10 * time.Minute
)

// hyperlocalisePollInterval is how often the CLI polls async imports and builds.
var hyperlocalisePollInterval = 2 * time.Second

// hyperlocaliseTranslationUploadFlags are the options of sync push --translations.
type hyperlocaliseTranslationUploadFlags struct {
	enabled            bool
	importStatus       string
	allowEqualToSource bool
	overwriteApproved  bool
	wait               bool
	waitTimeout        time.Duration
}

// hyperlocaliseTranslationImportItem is one local translation file uploaded by sync push.
type hyperlocaliseTranslationImportItem struct {
	SourcePath string `json:"sourcePath"`
	Locale     string `json:"locale"`
	Path       string `json:"path"`
	ImportID   string `json:"importId,omitempty"`
	Status     string `json:"status"`
	Error      string `json:"error,omitempty"`
}

type hyperlocaliseTranslationImport struct {
	ID     string  `json:"id"`
	Status string  `json:"status"`
	Error  *string `json:"error"`
}

func addHyperlocaliseTranslationUploadFlags(cmd *cobra.Command, flags *hyperlocaliseTranslationUploadFlags) {
	cmd.Flags().BoolVar(&flags.enabled, "translations", false, "also upload existing local translation files for each target locale (native sync only)")
	cmd.Flags().StringVar(&flags.importStatus, "import-status", hyperlocaliseImportStatusNeedsReview, "status of uploaded translations: needs_review, approve_changed, or approved (with --translations)")
	cmd.Flags().BoolVar(&flags.allowEqualToSource, "allow-equal-to-source", false, "import translations identical to the source text (with --translations)")
	cmd.Flags().BoolVar(&flags.overwriteApproved, "overwrite-approved", false, "replace translations that are already approved (with --translations)")
	cmd.Flags().BoolVar(&flags.wait, "wait", false, "wait until the platform has processed each uploaded translation file (with --translations)")
	cmd.Flags().DurationVar(&flags.waitTimeout, "wait-timeout", defaultHyperlocaliseImportWaitTimeout, "how long --wait waits for translation imports")
}

func validateHyperlocaliseTranslationUploadFlags(flags hyperlocaliseTranslationUploadFlags) error {
	switch flags.importStatus {
	case hyperlocaliseImportStatusNeedsReview, hyperlocaliseImportStatusApproveChanged, hyperlocaliseImportStatusApproved:
	default:
		return fmt.Errorf("--import-status must be needs_review, approve_changed, or approved, got %q", flags.importStatus)
	}
	return nil
}

// planTranslationImports lists the local target files of plans that exist, one per locale.
func (rt *hyperlocaliseSyncRuntime) planTranslationImports(plans []hyperlocaliseFilePlan) []hyperlocaliseTranslationImportItem {
	var items []hyperlocaliseTranslationImportItem
	for _, plan := range plans {
		if isHyperlocaliseBinaryFileFormat(plan.FileFormat) {
			continue
		}
		for _, locale := range plan.TargetLocales {
			targetPath := strings.TrimSpace(plan.TargetPaths[locale])
			if targetPath == "" {
				continue
			}
			resolved, err := rt.resolveTargetPath(targetPath)
			if err != nil {
				continue
			}
			if info, err := os.Stat(resolved); err != nil || info.IsDir() {
				continue
			}
			items = append(items, hyperlocaliseTranslationImportItem{
				SourcePath: plan.CloudPath,
				Locale:     locale,
				Path:       targetPath,
				Status:     hyperlocaliseTranslationItemPlanned,
			})
		}
	}
	return items
}

// importTranslations uploads the local translation files of plans. Each file's outcome is in
// its item; the error reports only an interrupted run.
func (rt *hyperlocaliseSyncRuntime) importTranslations(ctx context.Context, plans []hyperlocaliseFilePlan, branch string, flags hyperlocaliseTranslationUploadFlags) ([]hyperlocaliseTranslationImportItem, error) {
	items := rt.planTranslationImports(plans)
	for i := range items {
		item := &items[i]
		resolved, err := rt.resolveTargetPath(item.Path)
		if err != nil {
			item.Status, item.Error = hyperlocaliseTranslationItemFailed, err.Error()
			continue
		}
		imported, err := rt.client.createTranslationImport(ctx, rt.projectID, resolved, *item, branch, flags)
		if err != nil {
			if ctx.Err() != nil {
				return items, ctx.Err()
			}
			item.Status, item.Error = hyperlocaliseTranslationItemFailed, describeHyperlocaliseAPIError(err)
			continue
		}
		item.ImportID = imported.ID
		item.Status = hyperlocaliseTranslationItemQueued
	}

	if !flags.wait {
		return items, nil
	}
	timeout := flags.waitTimeout
	if timeout <= 0 {
		timeout = defaultHyperlocaliseImportWaitTimeout
	}
	waitCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	for i := range items {
		item := &items[i]
		if item.ImportID == "" {
			continue
		}
		final, err := rt.client.waitForTranslationImport(waitCtx, rt.projectID, item.ImportID)
		if err != nil {
			item.Status, item.Error = hyperlocaliseTranslationItemFailed, describeHyperlocaliseAPIError(err)
			continue
		}
		item.Status = final.Status
		if final.Status == hyperlocaliseTranslationItemFailed {
			item.Error = "import failed"
			if final.Error != nil && strings.TrimSpace(*final.Error) != "" {
				item.Error = strings.TrimSpace(*final.Error)
			}
		}
	}
	return items, nil
}

func (c *hyperlocaliseAPIClient) createTranslationImport(ctx context.Context, projectID, localPath string, item hyperlocaliseTranslationImportItem, branch string, flags hyperlocaliseTranslationUploadFlags) (hyperlocaliseTranslationImport, error) {
	content, err := os.ReadFile(localPath)
	if err != nil {
		return hyperlocaliseTranslationImport{}, err
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	fields := [][2]string{
		{"sourcePath", item.SourcePath},
		{"locale", item.Locale},
		{"status", flags.importStatus},
		{"allowEqualToSource", strconv.FormatBool(flags.allowEqualToSource)},
		{"overwriteApproved", strconv.FormatBool(flags.overwriteApproved)},
	}
	if branch != "" {
		fields = append(fields, [2]string{"branch", branch})
	}
	for _, field := range fields {
		if err := writer.WriteField(field[0], field[1]); err != nil {
			return hyperlocaliseTranslationImport{}, err
		}
	}
	partHeader := make(textproto.MIMEHeader)
	partHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, escapeQuotes(filepath.Base(localPath))))
	partHeader.Set("Content-Type", contentTypeForPath(localPath))
	part, err := writer.CreatePart(partHeader)
	if err != nil {
		return hyperlocaliseTranslationImport{}, err
	}
	if _, err := part.Write(content); err != nil {
		return hyperlocaliseTranslationImport{}, err
	}
	if err := writer.Close(); err != nil {
		return hyperlocaliseTranslationImport{}, err
	}

	var response struct {
		Import hyperlocaliseTranslationImport `json:"import"`
	}
	path := "/v1/projects/" + url.PathEscape(projectID) + "/translations/imports"
	if err := c.doJSONAt(ctx, c.publicBaseURL(), http.MethodPost, path, writer.FormDataContentType(), bytes.NewReader(body.Bytes()), &response); err != nil {
		return hyperlocaliseTranslationImport{}, err
	}
	if strings.TrimSpace(response.Import.ID) == "" {
		return hyperlocaliseTranslationImport{}, fmt.Errorf("translation import response did not include an id")
	}
	return response.Import, nil
}

func (c *hyperlocaliseAPIClient) waitForTranslationImport(ctx context.Context, projectID, importID string) (hyperlocaliseTranslationImport, error) {
	path := "/v1/projects/" + url.PathEscape(projectID) + "/translations/imports/" + url.PathEscape(importID)
	for {
		var response struct {
			Import hyperlocaliseTranslationImport `json:"import"`
		}
		if err := c.doJSONAt(ctx, c.publicBaseURL(), http.MethodGet, path, "", nil, &response); err != nil {
			return hyperlocaliseTranslationImport{}, err
		}
		if !isHyperlocaliseAsyncPending(response.Import.Status) {
			return response.Import, nil
		}
		if err := sleepContext(ctx, hyperlocalisePollInterval); err != nil {
			return hyperlocaliseTranslationImport{}, fmt.Errorf("timed out waiting for translation import %s: %w", importID, err)
		}
	}
}

// isHyperlocaliseAsyncPending reports whether an import or build status is not final yet.
func isHyperlocaliseAsyncPending(status string) bool {
	switch status {
	case "", "queued", "running", "pending", "processing":
		return true
	default:
		return false
	}
}

func sleepContext(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// describeHyperlocaliseAPIError returns an API error's code and message when the body has
// them, else the error.
func describeHyperlocaliseAPIError(err error) string {
	code := hyperlocaliseAPIErrorCode(err)
	if code == "" {
		return err.Error()
	}
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) {
		return code
	}
	return fmt.Sprintf("%s (HTTP %d)", code, apiErr.StatusCode)
}

func writeHyperlocaliseTranslationImportLines(w io.Writer, items []hyperlocaliseTranslationImportItem) error {
	for _, item := range items {
		line := fmt.Sprintf("translation status=%s source=%s locale=%s path=%s", item.Status, item.SourcePath, item.Locale, item.Path)
		if item.ImportID != "" {
			line += " import_id=" + item.ImportID
		}
		if item.Error != "" {
			line += " error=" + strconv.Quote(item.Error)
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return err
		}
	}
	return nil
}
