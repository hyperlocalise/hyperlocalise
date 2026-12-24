package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/spf13/cobra"
)

const (
	defaultHyperlocaliseBuildTimeout = 30 * time.Minute
	defaultHyperlocaliseBuildZipPath = "translations.zip"
	hyperlocaliseBuildStatusFinished = "finished"
	hyperlocaliseBuildStatusFailed   = "failed"
)

type syncBuildOptions struct {
	configPath   string
	locales      []string
	sourcePaths  []string
	branch       string
	export       hyperlocaliseExportFlags
	pseudo       bool
	pseudoLocale string
	pseudoText   pseudoTextFlags
	pathTemplate string
	zipPath      string
	timeout      time.Duration
	output       string
}

type hyperlocaliseBuildRequest struct {
	Locales                 []string                  `json:"locales,omitempty"`
	SourcePaths             []string                  `json:"sourcePaths,omitempty"`
	Branch                  string                    `json:"branch,omitempty"`
	ApprovedOnly            bool                      `json:"approvedOnly"`
	SkipUntranslatedStrings bool                      `json:"skipUntranslatedStrings"`
	SkipUntranslatedFiles   bool                      `json:"skipUntranslatedFiles"`
	Pseudo                  *hyperlocaliseBuildPseudo `json:"pseudo,omitempty"`
	PathTemplate            string                    `json:"pathTemplate,omitempty"`
}

// hyperlocaliseBuildPseudo asks for a pseudo-translation instead of the translations.
type hyperlocaliseBuildPseudo struct {
	Locale           string `json:"locale,omitempty"`
	ExpansionPercent int    `json:"expansionPercent"`
	Accents          bool   `json:"accents"`
	Brackets         bool   `json:"brackets"`
}

type hyperlocaliseBuildSkip struct {
	SourcePath string `json:"sourcePath"`
	Locale     string `json:"locale"`
	Reason     string `json:"reason"`
}

type hyperlocaliseBuildFailure struct {
	SourcePath string `json:"sourcePath"`
	Locale     string `json:"locale"`
	Code       string `json:"code"`
	Message    string `json:"message"`
}

type hyperlocaliseBuild struct {
	ID        string `json:"id"`
	Status    string `json:"status"`
	FileCount int    `json:"fileCount"`
	Progress  struct {
		Total int `json:"total"`
		Done  int `json:"done"`
	} `json:"progress"`
	Pseudo   *hyperlocaliseBuildPseudo   `json:"pseudo"`
	Skipped  []hyperlocaliseBuildSkip    `json:"skipped"`
	Failures []hyperlocaliseBuildFailure `json:"failures"`
	Error    *string                     `json:"error"`
}

type hyperlocaliseBuildReport struct {
	Action    string                      `json:"action"`
	Complete  bool                        `json:"complete"`
	BuildID   string                      `json:"buildId"`
	Status    string                      `json:"status"`
	FileCount int                         `json:"fileCount"`
	Zip       string                      `json:"zip,omitempty"`
	Skipped   []hyperlocaliseBuildSkip    `json:"skipped,omitempty"`
	Failures  []hyperlocaliseBuildFailure `json:"failures,omitempty"`
	Error     string                      `json:"error,omitempty"`
}

func newSyncBuildCmd() *cobra.Command {
	o := syncBuildOptions{
		zipPath: defaultHyperlocaliseBuildZipPath,
		timeout: defaultHyperlocaliseBuildTimeout,
		output:  "text",
	}

	cmd := &cobra.Command{
		Use:   "build",
		Short: "build all translated files on Hyperlocalise and download them as a zip",
		Long: "Starts an export build on Hyperlocalise with the given options, waits until it finishes, " +
			"and downloads the zip of translated files. Native Hyperlocalise sync only.",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if strings.TrimSpace(o.zipPath) == "" {
				return fmt.Errorf("--zip must not be empty")
			}
			if err := o.validatePseudo(cmd); err != nil {
				return err
			}
			rt, err := newHyperlocaliseSyncRuntime(o.configPath, false)
			if err != nil {
				return fmt.Errorf("initialize sync runtime: %w", err)
			}
			report, err := runHyperlocaliseBuild(cmd.Context(), rt, o)
			if writeErr := writeHyperlocaliseBuildReport(cmd.OutOrStdout(), report, o.output); writeErr != nil {
				return fmt.Errorf("write sync build report: %w", writeErr)
			}
			return err
		},
	}

	cmd.Flags().StringVar(&o.configPath, "config", "", "path to i18n config")
	cmd.Flags().StringSliceVar(&o.locales, "locale", nil, "project locale(s) to build; default all target locales")
	cmd.Flags().StringSliceVar(&o.sourcePaths, "source-path", nil, "Hyperlocalise source path(s) to build; default all files on the branch")
	addHyperlocaliseBranchFlag(cmd, &o.branch)
	addHyperlocaliseExportFlags(cmd, &o.export)
	cmd.Flags().BoolVar(&o.pseudo, "pseudo", false, "build a pseudo-translation of the source text, to test layouts before translation")
	cmd.Flags().StringVar(&o.pseudoLocale, "pseudo-locale", "", "locale of the pseudo-translated files; default the source language with region XA, such as en-XA")
	addPseudoTextFlags(cmd, &o.pseudoText, "pseudo-")
	cmd.MarkFlagsMutuallyExclusive("pseudo", "locale")
	cmd.Flags().StringVar(&o.pathTemplate, "path-template", "", "path of each file in the zip, e.g. {{target}}/{{sourcePath}} (the default); tokens: {{sourcePath}}, {{sourceDir}}, {{sourceName}}, {{sourceExt}}, {{target}}, {{androidCode}}, {{iosCode}}, {{twoLetterCode}}, {{underscoreLocale}}")
	cmd.Flags().StringVar(&o.zipPath, "zip", o.zipPath, "file to write the zip to")
	cmd.Flags().DurationVar(&o.timeout, "timeout", o.timeout, "how long to wait for the build to finish")
	cmd.Flags().StringVar(&o.output, "output", o.output, "output format: text or json")
	return cmd
}

// validatePseudo refuses pseudo options that would have no effect or that the server refuses.
func (o syncBuildOptions) validatePseudo(cmd *cobra.Command) error {
	if o.pseudo {
		return o.pseudoText.options().Validate()
	}
	for _, name := range []string{"pseudo-locale", "pseudo-length", "pseudo-no-accents", "pseudo-no-brackets"} {
		if cmd.Flags().Changed(name) {
			return fmt.Errorf("--%s needs --pseudo", name)
		}
	}
	return nil
}

func runHyperlocaliseBuild(ctx context.Context, rt *hyperlocaliseSyncRuntime, o syncBuildOptions) (hyperlocaliseBuildReport, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	report := hyperlocaliseBuildReport{Action: "build"}
	timeout := o.timeout
	if timeout <= 0 {
		timeout = defaultHyperlocaliseBuildTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	request := hyperlocaliseBuildRequest{
		Locales:                 trimNonEmpty(o.locales),
		SourcePaths:             trimNonEmpty(o.sourcePaths),
		Branch:                  strings.TrimSpace(o.branch),
		ApprovedOnly:            o.export.approvedOnly,
		SkipUntranslatedStrings: o.export.skipUntranslatedStrings,
		SkipUntranslatedFiles:   o.export.skipUntranslatedFiles,
		PathTemplate:            strings.TrimSpace(o.pathTemplate),
	}
	if o.pseudo {
		text := o.pseudoText.options()
		request.Pseudo = &hyperlocaliseBuildPseudo{
			Locale:           strings.TrimSpace(o.pseudoLocale),
			ExpansionPercent: text.ExpansionPercent,
			Accents:          text.Accents,
			Brackets:         text.Brackets,
		}
	}
	build, err := rt.client.createBuild(ctx, rt.projectID, request)
	if err != nil {
		return report, fmt.Errorf("start translation build: %s", describeHyperlocaliseAPIError(err))
	}
	report.BuildID = build.ID
	if o.pseudo && build.Pseudo == nil {
		// An older server ignores the option and would send real translations.
		report.Status = build.Status
		return report, fmt.Errorf("this Hyperlocalise server does not support pseudo-translation builds")
	}

	for isHyperlocaliseAsyncPending(build.Status) {
		if err := sleepContext(ctx, hyperlocalisePollInterval); err != nil {
			report.Status = build.Status
			return report, fmt.Errorf("timed out waiting for translation build %s after %s", build.ID, timeout)
		}
		build, err = rt.client.getBuild(ctx, rt.projectID, report.BuildID)
		if err != nil {
			return report, fmt.Errorf("check translation build %s: %s", report.BuildID, describeHyperlocaliseAPIError(err))
		}
	}

	report.Status = build.Status
	report.FileCount = build.FileCount
	report.Skipped = build.Skipped
	report.Failures = build.Failures
	if build.Status != hyperlocaliseBuildStatusFinished {
		message := "build " + build.Status
		if build.Error != nil && strings.TrimSpace(*build.Error) != "" {
			message = strings.TrimSpace(*build.Error)
		}
		report.Error = message
		return report, fmt.Errorf("translation build %s failed: %s", build.ID, message)
	}

	if err := rt.client.downloadBuild(ctx, rt.projectID, build.ID, o.zipPath); err != nil {
		return report, fmt.Errorf("download translation build %s: %s", build.ID, describeHyperlocaliseAPIError(err))
	}
	report.Zip = o.zipPath
	if len(build.Failures) > 0 {
		return report, fmt.Errorf("translation build %s could not export %d file(s)", build.ID, len(build.Failures))
	}
	report.Complete = true
	return report, nil
}

func trimNonEmpty(values []string) []string {
	var out []string
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			out = append(out, value)
		}
	}
	return out
}

func hyperlocaliseBuildsPath(projectID string) string {
	return "/v1/projects/" + url.PathEscape(projectID) + "/translations/builds"
}

func (c *hyperlocaliseAPIClient) createBuild(ctx context.Context, projectID string, request hyperlocaliseBuildRequest) (hyperlocaliseBuild, error) {
	payload, err := json.Marshal(request)
	if err != nil {
		return hyperlocaliseBuild{}, err
	}
	var response struct {
		Build hyperlocaliseBuild `json:"build"`
	}
	if err := c.doJSON(ctx, http.MethodPost, hyperlocaliseBuildsPath(projectID), "application/json", bytes.NewReader(payload), &response); err != nil {
		return hyperlocaliseBuild{}, err
	}
	if strings.TrimSpace(response.Build.ID) == "" {
		return hyperlocaliseBuild{}, fmt.Errorf("build response did not include an id")
	}
	return response.Build, nil
}

func (c *hyperlocaliseAPIClient) getBuild(ctx context.Context, projectID, buildID string) (hyperlocaliseBuild, error) {
	var response struct {
		Build hyperlocaliseBuild `json:"build"`
	}
	path := hyperlocaliseBuildsPath(projectID) + "/" + url.PathEscape(buildID)
	if err := c.doJSON(ctx, http.MethodGet, path, "", nil, &response); err != nil {
		return hyperlocaliseBuild{}, err
	}
	return response.Build, nil
}

// downloadBuild streams a finished build's zip to destination, replacing it only once the
// download is complete.
func (c *hyperlocaliseAPIClient) downloadBuild(ctx context.Context, projectID, buildID, destination string) error {
	path := hyperlocaliseBuildsPath(projectID) + "/" + url.PathEscape(buildID) + "/download"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("x-api-key", c.apiKey)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(body)}
	}

	dir := filepath.Dir(destination)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "."+filepath.Base(destination)+".*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer func() { _ = os.Remove(tmpName) }()
	if _, err := io.Copy(tmp, resp.Body); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, destination)
}

func writeHyperlocaliseBuildReport(w io.Writer, report hyperlocaliseBuildReport, output string) error {
	switch strings.ToLower(strings.TrimSpace(output)) {
	case "", "text":
		if _, err := fmt.Fprintf(w, "action=%s complete=%t build_id=%s status=%s file_count=%d skipped=%d failed=%d zip=%s\n",
			report.Action, report.Complete, report.BuildID, report.Status, report.FileCount, len(report.Skipped), len(report.Failures), report.Zip); err != nil {
			return err
		}
		for _, skip := range report.Skipped {
			if _, err := fmt.Fprintf(w, "skipped: %s (%s): %s\n", skip.SourcePath, skip.Locale, skip.Reason); err != nil {
				return err
			}
		}
		for _, failure := range report.Failures {
			if _, err := fmt.Fprintf(w, "failed: %s (%s): %s %s\n", failure.SourcePath, failure.Locale, failure.Code, failure.Message); err != nil {
				return err
			}
		}
		if report.Error != "" {
			if _, err := fmt.Fprintf(w, "error: %s\n", report.Error); err != nil {
				return err
			}
		}
		return nil
	case "json":
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(report)
	default:
		return fmt.Errorf("unsupported output format %q", output)
	}
}
