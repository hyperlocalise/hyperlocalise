package lokalise

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

// maxExportWait is how long to wait for Lokalise to build a large export.
const maxExportWait = 10 * time.Minute

// exportOptions is the body of files/download and files/async-download.
type exportOptions struct {
	Format            string   `json:"format"`
	OriginalFilenames bool     `json:"original_filenames"`
	BundleStructure   string   `json:"bundle_structure,omitempty"`
	AllPlatforms      bool     `json:"all_platforms,omitempty"`
	FilterLangs       []string `json:"filter_langs,omitempty"`
}

// exportBundle asks for an export and returns the address of its ZIP file, or ""
// when the answer has none, and Lokalise's warning about a big project.
//
// files/download refuses projects with 10,000 or more key-language pairs. Those
// go through files/async-download and a background process.
func (c *HTTPClient) exportBundle(ctx context.Context, projectID string, options exportOptions) (bundleURL, warning string, err error) {
	var response struct {
		BundleURL string `json:"bundle_url"`
	}
	header, err := c.tms.JSON(ctx, tmsapi.Request{
		Method: http.MethodPost,
		Path:   lokaliseProjectPath(projectID, "files", "download"),
		JSON:   options,
	}, &response)
	if tooBigForDownload(err) {
		bundleURL, err = c.exportBundleAsync(ctx, projectID, options)
		return bundleURL, "", err
	}
	if err != nil {
		return "", "", err
	}
	return strings.TrimSpace(response.BundleURL), header.Get("X-Response-Too-Big"), nil
}

func tooBigForDownload(err error) bool {
	var refused *tmsapi.Error
	if !errors.As(err, &refused) {
		return false
	}
	return refused.Status == http.StatusRequestEntityTooLarge ||
		refused.Status == http.StatusBadRequest && strings.Contains(strings.ToLower(refused.Message), "async")
}

func (c *HTTPClient) exportBundleAsync(ctx context.Context, projectID string, options exportOptions) (string, error) {
	var started struct {
		ProcessID string `json:"process_id"`
	}
	if err := c.tms.Send(ctx, http.MethodPost, lokaliseProjectPath(projectID, "files", "async-download"), options, &started); err != nil {
		return "", err
	}
	if strings.TrimSpace(started.ProcessID) == "" {
		return "", errors.New("lokalise did not return a process id for the export")
	}

	ctx, cancel := context.WithTimeout(ctx, maxExportWait)
	defer cancel()
	for {
		var response struct {
			Process struct {
				Status  string `json:"status"`
				Message string `json:"message"`
				Details struct {
					DownloadURL string `json:"download_url"`
				} `json:"details"`
			} `json:"process"`
		}
		if err := c.tms.Get(ctx, lokaliseProjectPath(projectID, "processes", started.ProcessID), nil, &response); err != nil {
			return "", fmt.Errorf("check export %s: %w", started.ProcessID, err)
		}
		process := response.Process
		switch {
		case isQueuedProcessSuccessStatus(process.Status):
			return strings.TrimSpace(process.Details.DownloadURL), nil
		case !isQueuedProcessInProgressStatus(process.Status):
			return "", fmt.Errorf("export %s ended with status %q: %s", started.ProcessID, process.Status, process.Message)
		}
		if err := sleepWithContext(ctx, lokaliseQueuedProcessPollInterval); err != nil {
			return "", fmt.Errorf("export %s is still %s: %w", started.ProcessID, process.Status, err)
		}
	}
}
