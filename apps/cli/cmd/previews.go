package cmd

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/storybookcapture"
	"github.com/spf13/cobra"
)

const (
	previewBundleSuffix        = ".hlpreview.zip"
	defaultPreviewsOutput      = "hyperlocalise-previews"
	defaultStorybookURL        = "http://localhost:6006"
	previewCaptureConcurrency  = 4
	previewCaptureMaxParallel  = 16
	defaultStorybookTimeout    = 30 * time.Second
	previewCheckPageSize       = 200
	previewUploadConcurrency   = 2 // the public API takes two uploads of a workspace at a time
	previewUploadAttempts      = 6
	previewMaxRetryAfter       = 30 * time.Second
	previewActionCaptured      = "captured"
	previewActionUploaded      = "uploaded"
	previewActionUnchanged     = "unchanged"
	previewActionSkipped       = "skipped"
	previewActionFailed        = "failed"
	previewSourceTypeStorybook = "storybook"
)

type previewsStorybookOptions struct {
	url, staticDir, out, browserPath, sourceInstance, branch string
	stories, excludedStories                                 []string
	upload, strict                                           bool
	concurrency                                              int
	timeout                                                  time.Duration
}

// previewResult is what happened to one capture, or to a story none was made of.
type previewResult struct {
	StoryID  string `json:"storyId"`
	Locale   string `json:"locale,omitempty"`
	Viewport string `json:"viewport,omitempty"`
	Variant  string `json:"variant,omitempty"`
	Path     string `json:"path,omitempty"`
	Digest   string `json:"digest,omitempty"`
	// Action is captured (written, not uploaded), uploaded, unchanged, skipped or failed.
	Action   string                     `json:"action"`
	Code     string                     `json:"code,omitempty"`
	Message  string                     `json:"message,omitempty"`
	Warnings []storybookcapture.Problem `json:"warnings,omitempty"`
	// UnresolvedKeys are shown in the preview but could not be matched to one string.
	UnresolvedKeys []previewUnresolvedKey `json:"unresolvedKeys,omitempty"`

	check previewCheckCapture
}

type previewUnresolvedKey struct {
	Key         string   `json:"key"`
	SourcePath  *string  `json:"sourcePath,omitempty"`
	Reason      string   `json:"reason"`
	SourcePaths []string `json:"sourcePaths,omitempty"`
}

type previewsReport struct {
	Uploaded  int `json:"uploaded"`
	Captured  int `json:"captured"`
	Unchanged int `json:"unchanged"`
	Skipped   int `json:"skipped"`
	Failed    int `json:"failed"`
	Warnings  int `json:"warnings"`
	// OutputDir is where the bundles are.
	OutputDir string          `json:"outputDir"`
	Results   []previewResult `json:"results"`
}

type previewCheckViewport struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// previewCheckCapture is a capture in the shape of the public API's previews/check.
type previewCheckCapture struct {
	SourceType     string               `json:"sourceType"`
	SourceInstance string               `json:"sourceInstance,omitempty"`
	ScreenID       string               `json:"screenId"`
	Locale         string               `json:"locale"`
	Viewport       previewCheckViewport `json:"viewport"`
	Variant        string               `json:"variant"`
	Digest         string               `json:"digest"`
	FitHeight      bool                 `json:"fitHeight"`
}

func newPreviewsCmd() *cobra.Command {
	var g screenshotsGlobalOptions
	cmd := &cobra.Command{
		Use:   "previews",
		Short: "capture HTML previews of your interface",
		Long: `Capture screens as HTML previews that translators see next to a string, with
their draft in place.

Uploading uses a project API key with strings:write in HYPERLOCALISE_API_KEY,
or the env var named by hyperlocalise.api_key_env.`,
		SilenceUsage: true,
	}
	cmd.PersistentFlags().StringVar(&g.configPath, "config", "", "path to i18n config (optional; used for hyperlocalise project and API settings)")
	cmd.PersistentFlags().StringVar(&g.projectID, "project", "", "project id (default: hyperlocalise.project_id or HYPERLOCALISE_PROJECT_ID)")
	cmd.PersistentFlags().StringVar(&g.apiURL, "api-url", "", "public API base URL (default: hyperlocalise.public_api_base_url or the hosted public API)")
	cmd.PersistentFlags().StringVar(&g.output, "output", "text", "output format: text or json")
	cmd.AddCommand(newPreviewsStorybookCmd(&g))
	return cmd
}

func newPreviewsStorybookCmd(g *screenshotsGlobalOptions) *cobra.Command {
	o := previewsStorybookOptions{out: defaultPreviewsOutput, concurrency: previewCaptureConcurrency, timeout: defaultStorybookTimeout}
	cmd := &cobra.Command{
		Use:   "storybook",
		Short: "capture Storybook stories as HTML previews",
		Long: `Opens each story of a running or built Storybook and writes an HTML preview for
each viewport, language and variant the story asks for.

Your Storybook needs the @hyperlocalise/storybook addon, and the folder you run
this in needs Playwright (npm install --save-dev playwright). Strings are found
by data-i18n-key attributes or by the selectors in parameters.hyperlocalise.

Previews are written to --out. With --upload, only those that changed since the
last upload are sent to the project. A story that fails does not stop the others,
and its last uploaded preview stays.

  hyperlocalise previews storybook --url http://localhost:6006
  hyperlocalise previews storybook --static-dir storybook-static --upload`,
		Args:         cobra.NoArgs,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			return runPreviewsStorybook(cmd.Context(), cmd.OutOrStdout(), cmd.ErrOrStderr(), *g, o)
		},
	}
	flags := cmd.Flags()
	flags.StringVar(&o.url, "url", "", "address of a running Storybook (default "+defaultStorybookURL+")")
	flags.StringVar(&o.staticDir, "static-dir", "", "folder of a built Storybook to serve and capture, instead of --url")
	flags.StringArrayVar(&o.stories, "story", nil, `only stories whose ID or title matches this pattern, such as "checkout--*" (repeatable)`)
	flags.StringArrayVar(&o.excludedStories, "exclude-story", nil, "leave out stories whose ID or title matches this pattern (repeatable)")
	flags.StringVar(&o.out, "out", o.out, "folder to write previews to")
	flags.BoolVar(&o.upload, "upload", false, "upload previews that changed")
	flags.StringVar(&o.branch, "branch", "", "with --upload, version branch of the project (default: its default branch)")
	flags.StringVar(&o.sourceInstance, "source-instance", "", "with --upload, name of this Storybook, when a project gets previews from several")
	flags.BoolVar(&o.strict, "strict", false, "fail when a preview has a warning, such as a missing font")
	flags.IntVar(&o.concurrency, "concurrency", o.concurrency, "stories to capture at once")
	flags.DurationVar(&o.timeout, "timeout", o.timeout, "longest wait for a story to render, and to stop moving")
	flags.StringVar(&o.browserPath, "browser-path", "", "Chromium to use instead of the one Playwright installed")
	cmd.MarkFlagsMutuallyExclusive("url", "static-dir")
	return cmd
}

func (o previewsStorybookOptions) validate() error {
	if o.concurrency < 1 || o.concurrency > previewCaptureMaxParallel {
		return fmt.Errorf("--concurrency must be between 1 and %d", previewCaptureMaxParallel)
	}
	if o.timeout < time.Second {
		return errors.New("--timeout must be at least 1s")
	}
	if !o.upload && (o.branch != "" || o.sourceInstance != "") {
		return errors.New("--branch and --source-instance need --upload")
	}
	return nil
}

func runPreviewsStorybook(ctx context.Context, stdout, stderr io.Writer, g screenshotsGlobalOptions, o previewsStorybookOptions) error {
	if err := validateScreenshotsOutput(g.output); err != nil {
		return err
	}
	if err := o.validate(); err != nil {
		return err
	}
	filter, err := storybookcapture.NewFilter(o.stories, o.excludedStories)
	if err != nil {
		return err
	}
	// Missing credentials show before minutes of capturing, not after.
	var client *previewsClient
	if o.upload {
		shared, err := newScreenshotsClient(g)
		if err != nil {
			return err
		}
		client = &previewsClient{screenshotsClient: shared, branch: strings.TrimSpace(o.branch), sourceInstance: strings.TrimSpace(o.sourceInstance), sleep: sleepContext}
	}
	storybookURL := cmp.Or(o.url, defaultStorybookURL)
	if o.staticDir != "" {
		served, stop, err := serveStaticStorybook(o.staticDir)
		if err != nil {
			return err
		}
		defer stop()
		storybookURL = served
	}
	stories, err := storybookcapture.Discover(ctx, &http.Client{Timeout: 30 * time.Second}, storybookURL, filter)
	if err != nil {
		return err
	}
	if len(stories) == 0 {
		return errors.New("storybook has no stories that match")
	}
	directory, err := os.Getwd()
	if err != nil {
		return err
	}

	results, err := captureStorybook(ctx, storybookcapture.Options{
		URL: storybookURL, ProjectDir: directory, BrowserPath: o.browserPath, Concurrency: o.concurrency,
		Timeout: o.timeout, CapturedAt: time.Now(), Stderr: stderr,
	}, stories, o.out, stderr)
	if err != nil {
		return err
	}
	if client != nil {
		if err := client.uploadChanged(ctx, results); err != nil {
			return err
		}
	}
	report := newPreviewsReport(o.out, results)
	if g.output == "json" {
		err = writeScreenshotJSON(stdout, report)
	} else {
		err = writePreviewsReport(stdout, report)
	}
	switch {
	case err != nil:
		return err
	case report.Failed > 0:
		return fmt.Errorf("%d of %d previews failed", report.Failed, len(report.Results))
	case o.strict && report.Warnings > 0:
		return fmt.Errorf("%d warnings, and --strict is set", report.Warnings)
	}
	return nil
}

// serveStaticStorybook serves a built Storybook on this computer only.
func serveStaticStorybook(directory string) (string, func(), error) {
	if _, err := os.Stat(filepath.Join(directory, "index.json")); err != nil {
		return "", nil, fmt.Errorf("%s is not a built Storybook: %w", directory, err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", nil, err
	}
	server := &http.Server{Handler: http.FileServer(http.Dir(directory)), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = server.Serve(listener) }()
	return "http://" + listener.Addr().String(), func() { _ = server.Close() }, nil
}

// captureStorybook writes each capture to its file and returns what happened, in a stable order.
func captureStorybook(ctx context.Context, options storybookcapture.Options, stories []storybookcapture.Story, out string, progress io.Writer) ([]previewResult, error) {
	var results []previewResult
	cleaned := map[string]bool{}
	seen := map[string]bool{}
	note := func(storyID string) {
		if !seen[storyID] {
			seen[storyID] = true
			_, _ = fmt.Fprintf(progress, "[%d/%d] %s\n", len(seen), len(stories), storyID)
		}
	}
	err := storybookcapture.Run(ctx, options, stories, storybookcapture.Handler{
		Captured: func(capture storybookcapture.Capture) error {
			note(capture.StoryID)
			directory := filepath.Join(out, previewFileName(capture.StoryID))
			if !cleaned[capture.StoryID] {
				cleaned[capture.StoryID] = true
				if err := removePreviews(directory); err != nil {
					return err
				}
			}
			result := newPreviewResult(capture)
			result.Path = filepath.Join(directory, previewFileName(result.Locale)+"-"+result.Viewport+"-"+previewFileName(result.Variant)+previewBundleSuffix)
			if err := os.MkdirAll(directory, 0o755); err != nil {
				return err
			}
			if err := os.WriteFile(result.Path, capture.Archive, 0o644); err != nil {
				return err
			}
			results = append(results, result)
			return nil
		},
		Skipped: func(storyID, reason string) error {
			note(storyID)
			message := "turned off in parameters.hyperlocalise"
			if reason == "no_strings" {
				message = "no element has a string key"
			}
			results = append(results, previewResult{StoryID: storyID, Action: previewActionSkipped, Code: reason, Message: message})
			return nil
		},
		Failed: func(failure storybookcapture.Failure) error {
			note(failure.StoryID)
			message := failure.Message
			if failure.Target != "" {
				message = failure.Target + ": " + message
			}
			results = append(results, previewResult{StoryID: failure.StoryID, Action: previewActionFailed, Code: failure.Code, Message: message})
			return nil
		},
	})
	slices.SortStableFunc(results, func(a, b previewResult) int {
		return cmp.Or(cmp.Compare(a.StoryID, b.StoryID), cmp.Compare(a.Path, b.Path), cmp.Compare(a.Message, b.Message))
	})
	return results, err
}

func newPreviewResult(capture storybookcapture.Capture) previewResult {
	manifest := capture.Manifest
	return previewResult{
		StoryID: capture.StoryID, Locale: manifest.Locale, Variant: manifest.Source.Variant,
		Viewport: fmt.Sprintf("%dx%d", manifest.Viewport.Width, manifest.Viewport.Height),
		Digest:   capture.Digest, Action: previewActionCaptured, Warnings: capture.Problems,
		check: previewCheckCapture{
			SourceType: previewSourceTypeStorybook, ScreenID: manifest.Source.ScreenID, Locale: manifest.Locale,
			Viewport: previewCheckViewport{Width: manifest.Viewport.Width, Height: manifest.Viewport.Height},
			Variant:  manifest.Source.Variant, Digest: capture.Digest, FitHeight: capture.FitHeight,
		},
	}
}

var previewUnsafeFileCharacters = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

func previewFileName(name string) string {
	return strings.TrimLeft(previewUnsafeFileCharacters.ReplaceAllString(name, "_"), ".")
}

// removePreviews deletes a story's previews of an earlier run, whose sizes and languages can differ.
func removePreviews(directory string) error {
	paths, err := filepath.Glob(filepath.Join(directory, "*"+previewBundleSuffix))
	if err != nil {
		return err
	}
	for _, path := range paths {
		if err := os.Remove(path); err != nil {
			return err
		}
	}
	return nil
}

type previewsClient struct {
	*screenshotsClient
	branch, sourceInstance string
	sleep                  func(context.Context, time.Duration) error
}

// uploadChanged sends the captures the project does not have yet and records it in results.
func (c *previewsClient) uploadChanged(ctx context.Context, results []previewResult) error {
	var captured []*previewResult
	for i := range results {
		if results[i].Action == previewActionCaptured {
			captured = append(captured, &results[i])
		}
	}
	var changed []*previewResult
	for page := range slices.Chunk(captured, previewCheckPageSize) {
		statuses, err := c.check(ctx, page)
		if err != nil {
			return err
		}
		for i, result := range page {
			if statuses[i] == "unchanged" {
				result.Action = previewActionUnchanged
			} else {
				changed = append(changed, result)
			}
		}
	}

	next := make(chan *previewResult)
	var workers sync.WaitGroup
	for range min(previewUploadConcurrency, len(changed)) {
		workers.Go(func() {
			for result := range next {
				unresolved, err := c.upload(ctx, result)
				if err != nil {
					result.Action, result.Code, result.Message = previewActionFailed, "upload_failed", err.Error()
					continue
				}
				result.Action, result.UnresolvedKeys = previewActionUploaded, unresolved
			}
		})
	}
	for _, result := range changed {
		next <- result
	}
	close(next)
	workers.Wait()
	return ctx.Err()
}

func (c *previewsClient) query(extra url.Values) string {
	if c.branch != "" {
		extra.Set("branch", c.branch)
	}
	if len(extra) == 0 {
		return ""
	}
	return "?" + extra.Encode()
}

func (c *previewsClient) check(ctx context.Context, page []*previewResult) ([]string, error) {
	captures := make([]previewCheckCapture, len(page))
	for i, result := range page {
		captures[i] = result.check
		captures[i].SourceInstance = c.sourceInstance
	}
	body, err := json.Marshal(map[string]any{"captures": captures})
	if err != nil {
		return nil, err
	}
	var answer struct {
		Captures []struct {
			Status string `json:"status"`
		} `json:"captures"`
	}
	if err := c.send(ctx, c.projectPath("previews", "check")+c.query(url.Values{}), "application/json", body, &answer); err != nil {
		return nil, fmt.Errorf("check previews: %w", err)
	}
	if len(answer.Captures) != len(page) {
		return nil, errors.New("check previews: the answer does not match the request")
	}
	statuses := make([]string, len(page))
	for i, capture := range answer.Captures {
		statuses[i] = capture.Status
	}
	return statuses, nil
}

func (c *previewsClient) upload(ctx context.Context, result *previewResult) ([]previewUnresolvedKey, error) {
	raw, err := os.ReadFile(result.Path)
	if err != nil {
		return nil, err
	}
	query := url.Values{}
	if c.sourceInstance != "" {
		query.Set("sourceInstance", c.sourceInstance)
	}
	if result.check.FitHeight {
		query.Set("fitHeight", "true")
	}
	var answer struct {
		Preview struct {
			Unresolved []previewUnresolvedKey `json:"unresolved"`
		} `json:"preview"`
	}
	if err := c.send(ctx, c.projectPath("previews")+c.query(query), "application/zip", raw, &answer); err != nil {
		return nil, err
	}
	return answer.Preview.Unresolved, nil
}

// send posts body, and waits and tries again while the service is busy or unreachable. Both
// routes give the same result when they are called twice.
func (c *previewsClient) send(ctx context.Context, path, contentType string, body []byte, out any) error {
	wait := time.Second
	for attempt := 1; ; attempt++ {
		retryAfter, err := c.post(ctx, path, contentType, body, out)
		if err == nil || ctx.Err() != nil {
			return err
		}
		var apiErr *hyperlocaliseAPIError
		refused := errors.As(err, &apiErr) && apiErr.StatusCode != http.StatusTooManyRequests && apiErr.StatusCode < 500
		if refused || attempt == previewUploadAttempts {
			return err
		}
		if err := c.sleep(ctx, min(cmp.Or(retryAfter, wait), previewMaxRetryAfter)); err != nil {
			return err
		}
		wait *= 2
	}
}

func (c *previewsClient) post(ctx context.Context, path, contentType string, body []byte, out any) (time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-api-key", c.apiKey)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		seconds, _ := strconv.Atoi(resp.Header.Get("Retry-After"))
		payload, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return time.Duration(max(seconds, 0)) * time.Second, &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(payload)}
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return 0, fmt.Errorf("decode hyperlocalise response: %w", err)
	}
	return 0, nil
}

func newPreviewsReport(out string, results []previewResult) previewsReport {
	report := previewsReport{OutputDir: out, Results: results}
	for _, result := range results {
		switch result.Action {
		case previewActionUploaded:
			report.Uploaded++
		case previewActionCaptured:
			report.Captured++
		case previewActionUnchanged:
			report.Unchanged++
		case previewActionSkipped:
			report.Skipped++
		case previewActionFailed:
			report.Failed++
		}
		report.Warnings += len(result.Warnings) + len(result.UnresolvedKeys)
	}
	return report
}

func writePreviewsReport(w io.Writer, report previewsReport) error {
	var text strings.Builder
	for _, result := range report.Results {
		fmt.Fprintf(&text, "%s story=%s", result.Action, result.StoryID)
		if result.Path != "" {
			fmt.Fprintf(&text, " locale=%s viewport=%s variant=%s path=%s", result.Locale, result.Viewport, result.Variant, result.Path)
		}
		if result.Message != "" {
			fmt.Fprintf(&text, " reason=%s message=%q", result.Code, result.Message)
		}
		text.WriteByte('\n')
		for _, warning := range result.Warnings {
			fmt.Fprintf(&text, "  warning %s: %s\n", warning.Code, warning.Message)
		}
		for _, key := range result.UnresolvedKeys {
			if len(key.SourcePaths) > 0 {
				fmt.Fprintf(&text, "  warning key_%s: %q is in several files (%s); set sourcePath\n", key.Reason, key.Key, strings.Join(key.SourcePaths, ", "))
			} else {
				fmt.Fprintf(&text, "  warning key_%s: %q is not in the project\n", key.Reason, key.Key)
			}
		}
	}
	fmt.Fprintf(&text, "previews uploaded=%d captured=%d unchanged=%d skipped=%d failed=%d warnings=%d\n",
		report.Uploaded, report.Captured, report.Unchanged, report.Skipped, report.Failed, report.Warnings)
	_, err := io.WriteString(w, text.String())
	return err
}
