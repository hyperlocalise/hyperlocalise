package cmd

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	"github.com/hyperlocalise/hyperlocalise/pkg/hyperlocaliseapi"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"github.com/spf13/cobra"
)

const (
	// screenshotMaxBytes matches the public API's upload limit.
	screenshotMaxBytes = 10 * 1024 * 1024
	// screenshotMaxMarkers matches the public API's per-screenshot marker limit.
	screenshotMaxMarkers = 1000
	// screenshotMaxNameRunes matches the public API's name limit.
	screenshotMaxNameRunes = 256
	// screenshotListPageSize is the public API's largest page.
	screenshotListPageSize = 100
	// screenshotMarkersSuffix names the markers file a test run writes beside each image.
	screenshotMarkersSuffix     = ".markers.json"
	defaultScreenshotProjectEnv = "HYPERLOCALISE_PROJECT_ID"
	defaultScreenshotAPIKeyEnv  = "HYPERLOCALISE_API_KEY"
	screenshotNameFromPath      = "path"
	screenshotNameFromFile      = "file"
	screenshotMatchProject      = "project"
	screenshotMatchFilePrefix   = "file:"
	screenshotMatchKeysPrefix   = "keys:"
)

var screenshotUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// screenshotMarkerBox is a marker's box in percent of the image, as the public API takes it.
type screenshotMarkerBox struct {
	Left   float64 `json:"left"`
	Top    float64 `json:"top"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// screenshotMarker picks a string by stringId, or by key (and filePath when the key exists in
// more than one file), in the public API's shape.
type screenshotMarker struct {
	StringID string               `json:"stringId,omitempty"`
	Key      string               `json:"key,omitempty"`
	FilePath string               `json:"filePath,omitempty"`
	Marker   *screenshotMarkerBox `json:"marker,omitempty"`
}

// screenshotMarkersFile is the markers file shape: the public API's `markers` body, plus an
// optional name a test run sets.
type screenshotMarkersFile struct {
	Name    string             `json:"name,omitempty"`
	Markers []screenshotMarker `json:"markers"`
}

type remoteScreenshotMarker struct {
	ID       string               `json:"id"`
	StringID string               `json:"stringId"`
	Key      string               `json:"key"`
	FilePath *string              `json:"filePath"`
	Marker   *screenshotMarkerBox `json:"marker"`
	Source   string               `json:"source"`
}

type remoteScreenshot struct {
	ID          string                   `json:"id"`
	Name        *string                  `json:"name"`
	Filename    string                   `json:"filename"`
	ContentType string                   `json:"contentType"`
	Status      string                   `json:"status"`
	Width       *int                     `json:"width"`
	Height      *int                     `json:"height"`
	ImageURL    *string                  `json:"imageUrl"`
	SHA256      *string                  `json:"sha256"`
	Source      string                   `json:"source"`
	Markers     []remoteScreenshotMarker `json:"markers"`
	CreatedAt   time.Time                `json:"createdAt"`
	UpdatedAt   time.Time                `json:"updatedAt"`
}

type screenshotUploadRequest struct {
	URL     string              `json:"url"`
	Method  string              `json:"method"`
	Headers map[string][]string `json:"headers"`
}

type screenshotsClient struct {
	baseURL    string
	apiKey     string
	projectID  string
	httpClient *http.Client
}

type screenshotsGlobalOptions struct {
	configPath string
	projectID  string
	apiURL     string
	output     string
}

type screenshotsUploadOptions struct {
	match       string
	nameFrom    string
	markersPath string
	dryRun      bool
	autoMatch   bool
	concurrency int
}

// screenshotUploadPlan is one image the upload command sends.
type screenshotUploadPlan struct {
	Path        string             `json:"path"`
	Name        string             `json:"name"`
	ContentType string             `json:"contentType"`
	Markers     []screenshotMarker `json:"-"`
	MarkerCount int                `json:"markers"`
	MarkersFrom string             `json:"markersFrom,omitempty"`
	// Err is why this image cannot be uploaded. The others still are.
	Err error `json:"-"`
}

type screenshotUploadResult struct {
	Path         string `json:"path"`
	Name         string `json:"name"`
	ScreenshotID string `json:"screenshotId,omitempty"`
	// Action is created, replaced, unchanged or failed, or planned under --dry-run.
	Action  string `json:"action"`
	Markers int    `json:"markers"`
	// MatchID is the automatic match or relocation run the upload queued, if any.
	MatchID string `json:"matchId,omitempty"`
	Error   string `json:"error,omitempty"`
}

// screenshotUploadOutcome is what one upload did.
type screenshotUploadOutcome struct {
	id string
	// action is created, replaced or unchanged.
	action  string
	matchID string
}

type screenshotUploadReport struct {
	Action   string `json:"action"`
	Complete bool   `json:"complete"`
	DryRun   bool   `json:"dryRun"`
	Planned  int    `json:"planned"`
	Created  int    `json:"created"`
	Replaced int    `json:"replaced"`
	// Unchanged counts images the project already has under the same name.
	Unchanged int                      `json:"unchanged"`
	Failed    int                      `json:"failed"`
	Results   []screenshotUploadResult `json:"results"`
}

func newScreenshotsCmd() *cobra.Command {
	var g screenshotsGlobalOptions
	cmd := &cobra.Command{
		Use:   "screenshots",
		Short: "upload, list and delete project screenshots",
		Long: `Upload screenshots from CI and bind them to string keys, with no OCR.

Your tests write <name>.png and, optionally, <name>.markers.json side by
side with any tool. "screenshots upload" sends both.

Authentication uses a project API key with files:write (or strings:write)
in HYPERLOCALISE_API_KEY, or the env var named by hyperlocalise.api_key_env.`,
		SilenceUsage: true,
	}
	cmd.PersistentFlags().StringVar(&g.configPath, "config", "", "path to i18n config (optional; used for hyperlocalise project and API settings)")
	cmd.PersistentFlags().StringVar(&g.projectID, "project", "", "project id (default: hyperlocalise.project_id or HYPERLOCALISE_PROJECT_ID)")
	cmd.PersistentFlags().StringVar(&g.apiURL, "api-url", "", "public API base URL (default: hyperlocalise.public_api_base_url or the hosted public API)")
	cmd.PersistentFlags().StringVar(&g.output, "output", "text", "output format: text or json")
	cmd.AddCommand(newScreenshotsUploadCmd(&g))
	cmd.AddCommand(newScreenshotsListCmd(&g))
	cmd.AddCommand(newScreenshotsDeleteCmd(&g))
	cmd.AddCommand(newScreenshotsCoverageCmd(&g))
	return cmd
}

func newScreenshotsUploadCmd(g *screenshotsGlobalOptions) *cobra.Command {
	o := screenshotsUploadOptions{match: screenshotMatchProject, nameFrom: screenshotNameFromPath, concurrency: screenshotUploadDefaultConcurrency}
	cmd := &cobra.Command{
		Use:   "upload <glob>...",
		Short: "upload screenshots and bind them to keys",
		Long: `Uploads every PNG, JPEG or WebP image the globs match.

An image whose name matches a screenshot already in the project replaces that
screenshot's image and keeps its markers. An image that did not change is left
alone. Other images create new screenshots.

Markers come from <image>.markers.json beside each image, or from --markers
when one image is uploaded. Both use the public API's shape:
  {"markers": [{"key": "checkout.pay", "marker": {"left": 10, "top": 20, "width": 30, "height": 5}}]}

--match scopes how keys resolve:
  project          keys resolve across the project (default)
  file:<path>      keys resolve in this source file
  keys:<k1,k2,..>  also bind these keys, without a box`,
		Args:         cobra.MinimumNArgs(1),
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := validateScreenshotsOutput(g.output); err != nil {
				return err
			}
			if o.concurrency < 1 || o.concurrency > screenshotUploadMaxConcurrency {
				return fmt.Errorf("--concurrency must be between 1 and %d", screenshotUploadMaxConcurrency)
			}
			plans, err := planScreenshotUploads(args, o)
			if err != nil {
				return err
			}
			var client *screenshotsClient
			if !o.dryRun {
				client, err = newScreenshotsClient(*g)
				if err != nil {
					return err
				}
			}
			scope, err := parseScreenshotMatch(o.match)
			if err != nil {
				return err
			}
			report, runErr := runScreenshotUploads(cmd.Context(), client, plans, screenshotRunOptions{dryRun: o.dryRun, autoMatch: o.autoMatch, scope: scope, concurrency: o.concurrency})
			if err := writeScreenshotUploadReport(cmd.OutOrStdout(), report, g.output); err != nil {
				return err
			}
			return runErr
		},
	}
	cmd.Flags().StringVar(&o.match, "match", o.match, "key scope: project, file:<path>, or keys:<k1,k2,..>")
	cmd.Flags().StringVar(&o.nameFrom, "name-from", o.nameFrom, "screenshot name: path (relative to the glob base, without extension) or file (file name without extension)")
	cmd.Flags().StringVar(&o.markersPath, "markers", "", "markers file in the public API's shape (one image only)")
	cmd.Flags().BoolVar(&o.dryRun, "dry-run", false, "plan the upload without calling the API")
	cmd.Flags().BoolVar(&o.autoMatch, "auto-match", false, "after creating a screenshot, queue automatic text matching scoped by --match")
	cmd.Flags().IntVar(&o.concurrency, "concurrency", o.concurrency, "images to upload at once")
	return cmd
}

func newScreenshotsListCmd(g *screenshotsGlobalOptions) *cobra.Command {
	var name, key, filePath string
	cmd := &cobra.Command{
		Use:          "list",
		Short:        "list project screenshots",
		Args:         cobra.NoArgs,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if err := validateScreenshotsOutput(g.output); err != nil {
				return err
			}
			if filePath != "" && key == "" {
				return fmt.Errorf("--file-path filters with --key")
			}
			client, err := newScreenshotsClient(*g)
			if err != nil {
				return err
			}
			items, err := client.listAll(cmd.Context(), screenshotListFilter{Name: name, Key: key, FilePath: filePath})
			if err != nil {
				return err
			}
			return writeScreenshotList(cmd.OutOrStdout(), items, g.output)
		},
	}
	cmd.Flags().StringVar(&name, "name", "", "only screenshots with exactly this name")
	cmd.Flags().StringVar(&key, "key", "", "only screenshots marked on this key")
	cmd.Flags().StringVar(&filePath, "file-path", "", "with --key, only markers in this source file")
	return cmd
}

func newScreenshotsDeleteCmd(g *screenshotsGlobalOptions) *cobra.Command {
	var dryRun bool
	cmd := &cobra.Command{
		Use:   "delete <id-or-name>...",
		Short: "delete screenshots by id or name",
		Long: `Deletes screenshots. An argument that is a screenshot id deletes that
screenshot. Any other argument deletes every screenshot with that exact name.`,
		Args:         cobra.MinimumNArgs(1),
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := validateScreenshotsOutput(g.output); err != nil {
				return err
			}
			// A dry run only calls the API to look names up, so ids alone need no API key.
			var client *screenshotsClient
			if !dryRun || slices.ContainsFunc(args, func(target string) bool { return !isScreenshotID(target) }) {
				var err error
				client, err = newScreenshotsClient(*g)
				if err != nil {
					return err
				}
			}
			return runScreenshotDeletes(cmd.Context(), cmd.OutOrStdout(), client, args, dryRun, g.output)
		},
	}
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "list what would be deleted without deleting")
	return cmd
}

type screenshotCoverageCounts struct {
	TotalStrings     int `json:"totalStrings"`
	CoveredStrings   int `json:"coveredStrings"`
	PendingStrings   int `json:"pendingStrings"`
	UncoveredStrings int `json:"uncoveredStrings"`
}

type screenshotCoverageFile struct {
	FilePath *string `json:"filePath"`
	screenshotCoverageCounts
}

type screenshotCoverage struct {
	Branch string `json:"branch"`
	screenshotCoverageCounts
	Files []screenshotCoverageFile `json:"files"`
}

func newScreenshotsCoverageCmd(g *screenshotsGlobalOptions) *cobra.Command {
	var branch string
	var minCovered float64
	cmd := &cobra.Command{
		Use:   "coverage",
		Short: "report which strings have a screenshot",
		Long: `Counts a branch's visible strings. Covered strings have a manual marker,
pending strings have only automatic markers nobody accepted, and the rest are
uncovered. --min-covered fails the command below a percentage, for CI.`,
		Args:         cobra.NoArgs,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if err := validateScreenshotsOutput(g.output); err != nil {
				return err
			}
			if minCovered < 0 || minCovered > 100 {
				return fmt.Errorf("--min-covered must be between 0 and 100")
			}
			client, err := newScreenshotsClient(*g)
			if err != nil {
				return err
			}
			path := client.projectPath("screenshots", "coverage")
			if branch = strings.TrimSpace(branch); branch != "" {
				path += "?" + url.Values{"branch": {branch}}.Encode()
			}
			var response struct {
				Coverage screenshotCoverage `json:"coverage"`
			}
			if err := client.doJSON(cmd.Context(), http.MethodGet, path, nil, &response); err != nil {
				return err
			}
			if err := writeScreenshotCoverage(cmd.OutOrStdout(), response.Coverage, g.output); err != nil {
				return err
			}
			if percent := coveredPercent(response.Coverage.screenshotCoverageCounts); minCovered > 0 && percent < minCovered {
				return fmt.Errorf("screenshot coverage %.1f%% is below --min-covered %.1f%%", percent, minCovered)
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&branch, "branch", "", "branch to count (default main)")
	cmd.Flags().Float64Var(&minCovered, "min-covered", 0, "fail when less than this percent of strings is covered")
	return cmd
}

func coveredPercent(counts screenshotCoverageCounts) float64 {
	if counts.TotalStrings == 0 {
		return 100
	}
	return float64(counts.CoveredStrings) * 100 / float64(counts.TotalStrings)
}

func writeScreenshotCoverage(w io.Writer, coverage screenshotCoverage, output string) error {
	if output == "json" {
		return writeScreenshotJSON(w, coverage)
	}
	for _, file := range coverage.Files {
		path := "(no file)"
		if file.FilePath != nil {
			path = *file.FilePath
		}
		if _, err := fmt.Fprintf(w, "%s\tcovered=%d pending=%d uncovered=%d total=%d\n",
			path, file.CoveredStrings, file.PendingStrings, file.UncoveredStrings, file.TotalStrings); err != nil {
			return err
		}
	}
	_, err := fmt.Fprintf(w, "branch=%s covered=%d pending=%d uncovered=%d total=%d covered_percent=%.1f\n",
		coverage.Branch, coverage.CoveredStrings, coverage.PendingStrings, coverage.UncoveredStrings, coverage.TotalStrings,
		coveredPercent(coverage.screenshotCoverageCounts))
	return err
}

func validateScreenshotsOutput(output string) error {
	switch output {
	case "text", "json":
		return nil
	default:
		return fmt.Errorf("--output must be text or json")
	}
}

// newScreenshotsClient resolves the project, API key and public API host from flags, the i18n
// config when there is one, and the environment.
func newScreenshotsClient(g screenshotsGlobalOptions) (*screenshotsClient, error) {
	settings := config.HyperlocaliseConfig{}
	if cfg, err := loadScreenshotsConfig(g.configPath); err != nil {
		return nil, err
	} else if cfg != nil && cfg.Hyperlocalise != nil {
		settings = *cfg.Hyperlocalise
	}
	projectID := strings.TrimSpace(g.projectID)
	if projectID == "" {
		projectID = strings.TrimSpace(settings.ProjectID)
	}
	projectEnv := cmpOr(strings.TrimSpace(settings.ProjectIDEnv), defaultScreenshotProjectEnv)
	if projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(projectEnv))
	}
	if projectID == "" {
		return nil, fmt.Errorf("project id is required: pass --project or set %s", projectEnv)
	}
	apiKeyEnv := cmpOr(strings.TrimSpace(settings.APIKeyEnv), defaultScreenshotAPIKeyEnv)
	apiKey := strings.TrimSpace(os.Getenv(apiKeyEnv))
	if apiKey == "" {
		return nil, fmt.Errorf("hyperlocalise api key is required: set %s", apiKeyEnv)
	}
	baseURL := strings.TrimSpace(g.apiURL)
	if baseURL == "" {
		baseURL = strings.TrimSpace(settings.PublicAPIBaseURL)
	}
	if baseURL == "" {
		baseURL = config.DefaultHyperlocalisePublicAPIBaseURL
	}
	baseURL = strings.TrimRight(baseURL, "/")
	if err := hyperlocaliseapi.ValidateAPIBaseURL(baseURL); err != nil {
		return nil, err
	}
	timeout := time.Duration(settings.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 5 * time.Minute
	}
	return &screenshotsClient{
		baseURL:    baseURL,
		apiKey:     apiKey,
		projectID:  projectID,
		httpClient: &http.Client{Timeout: timeout},
	}, nil
}

// loadScreenshotsConfig loads the i18n config when --config names one or a default config file
// exists. Screenshots need no config, so a project without one uses flags and env vars.
func loadScreenshotsConfig(configPath string) (*config.I18NConfig, error) {
	if strings.TrimSpace(configPath) == "" {
		found := false
		for _, candidate := range []string{"i18n.yml", "i18n.jsonc"} {
			if _, err := os.Stat(candidate); err == nil {
				found = true
				break
			}
		}
		if !found {
			return nil, nil
		}
	}
	cfg, err := config.LoadForCLI(configPath)
	if err != nil {
		return nil, fmt.Errorf("load config: %w", err)
	}
	return cfg, nil
}

func cmpOr(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}

// planScreenshotUploads resolves the globs to images, names them and reads their markers.
func planScreenshotUploads(patterns []string, o screenshotsUploadOptions) ([]screenshotUploadPlan, error) {
	if o.nameFrom != screenshotNameFromPath && o.nameFrom != screenshotNameFromFile {
		return nil, fmt.Errorf("--name-from must be path or file")
	}
	scope, err := parseScreenshotMatch(o.match)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var plans []screenshotUploadPlan
	for _, pattern := range patterns {
		matches, err := pathresolver.ResolveGlob(pattern)
		if err != nil {
			return nil, fmt.Errorf("resolve %q: %w", pattern, err)
		}
		base := pathresolver.GlobBaseDir(pattern)
		if !strings.ContainsAny(pattern, "*?[") {
			base = filepath.Dir(pattern)
		}
		for _, match := range matches {
			info, err := os.Stat(match)
			if err != nil {
				return nil, fmt.Errorf("read %s: %w", match, err)
			}
			if info.IsDir() || seen[match] {
				continue
			}
			contentType := screenshotContentType(match)
			if contentType == "" {
				continue
			}
			seen[match] = true
			plan := screenshotUploadPlan{
				Path:        match,
				Name:        screenshotNameFor(match, base, o.nameFrom),
				ContentType: contentType,
			}
			if info.Size() <= 0 || info.Size() > screenshotMaxBytes {
				plan.Err = errors.New("screenshots must be between 1 byte and 10 MB")
			}
			plans = append(plans, plan)
		}
	}
	if len(plans) == 0 {
		return nil, fmt.Errorf("no PNG, JPEG or WebP images match %s", strings.Join(patterns, ", "))
	}
	if o.markersPath != "" && len(plans) != 1 {
		return nil, fmt.Errorf("--markers applies to one image, but %d match; write <image>%s beside each image instead", len(plans), screenshotMarkersSuffix)
	}
	names := map[string]string{}
	for i := range plans {
		markersPath := o.markersPath
		if markersPath == "" {
			markersPath = screenshotSidecarPath(plans[i].Path)
			if _, err := os.Stat(markersPath); err != nil {
				markersPath = ""
			}
		}
		if markersPath != "" {
			file, err := readScreenshotMarkersFile(markersPath)
			if err != nil {
				return nil, err
			}
			if name := strings.TrimSpace(file.Name); name != "" {
				plans[i].Name = name
			}
			plans[i].Markers = file.Markers
			plans[i].MarkersFrom = markersPath
		}
		plans[i].Name = truncateScreenshotName(plans[i].Name)
		plans[i].Markers = scope.apply(plans[i].Markers)
		if len(plans[i].Markers) > screenshotMaxMarkers {
			return nil, fmt.Errorf("%s: a screenshot holds at most %d markers, got %d", plans[i].Path, screenshotMaxMarkers, len(plans[i].Markers))
		}
		plans[i].MarkerCount = len(plans[i].Markers)
		if other, dup := names[plans[i].Name]; dup {
			return nil, fmt.Errorf("%s and %s both name a screenshot %q; use --name-from path or set name in the markers file", other, plans[i].Path, plans[i].Name)
		}
		names[plans[i].Name] = plans[i].Path
	}
	return plans, nil
}

func screenshotContentType(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".webp":
		return "image/webp"
	default:
		return ""
	}
}

// screenshotNameFor names a screenshot after its path below the glob base, or its file name.
func screenshotNameFor(path, base, nameFrom string) string {
	name := filepath.Base(path)
	if nameFrom == screenshotNameFromPath {
		if rel, err := filepath.Rel(base, path); err == nil && !strings.HasPrefix(rel, "..") {
			name = rel
		}
	}
	name = filepath.ToSlash(name)
	return strings.TrimSuffix(name, filepath.Ext(name))
}

func truncateScreenshotName(name string) string {
	runes := []rune(strings.TrimSpace(name))
	if len(runes) > screenshotMaxNameRunes {
		runes = runes[:screenshotMaxNameRunes]
	}
	return strings.TrimSpace(string(runes))
}

func screenshotSidecarPath(imagePath string) string {
	return strings.TrimSuffix(imagePath, filepath.Ext(imagePath)) + screenshotMarkersSuffix
}

func readScreenshotMarkersFile(path string) (screenshotMarkersFile, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		return screenshotMarkersFile{}, fmt.Errorf("read markers file: %w", err)
	}
	var file screenshotMarkersFile
	decoder := json.NewDecoder(bytes.NewReader(content))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&file); err != nil {
		return screenshotMarkersFile{}, fmt.Errorf("%s: markers file must be {\"markers\": [...]} in the public API's shape: %w", path, err)
	}
	for i, marker := range file.Markers {
		if err := validateScreenshotMarker(marker); err != nil {
			return screenshotMarkersFile{}, fmt.Errorf("%s: marker %d: %w", path, i, err)
		}
	}
	return file, nil
}

func validateScreenshotMarker(marker screenshotMarker) error {
	hasID := strings.TrimSpace(marker.StringID) != ""
	hasKey := strings.TrimSpace(marker.Key) != ""
	if hasID == hasKey {
		return errors.New("pick a string with stringId or key")
	}
	if hasID && !screenshotUUIDPattern.MatchString(marker.StringID) {
		return errors.New("stringId must be a UUID")
	}
	box := marker.Marker
	if box == nil {
		return nil
	}
	const epsilon = 1e-9
	if box.Left < 0 || box.Top < 0 || box.Width <= 0 || box.Height <= 0 ||
		box.Left+box.Width > 100+epsilon || box.Top+box.Height > 100+epsilon {
		return errors.New("marker is percent left, top, width and height that fit in the image")
	}
	return nil
}

// screenshotMatchScope is how --match resolves keys.
type screenshotMatchScope struct {
	filePath string
	keys     []string
}

func parseScreenshotMatch(value string) (screenshotMatchScope, error) {
	value = strings.TrimSpace(value)
	switch {
	case value == "" || value == screenshotMatchProject:
		return screenshotMatchScope{}, nil
	case strings.HasPrefix(value, screenshotMatchFilePrefix):
		path := strings.TrimSpace(strings.TrimPrefix(value, screenshotMatchFilePrefix))
		if path == "" {
			return screenshotMatchScope{}, fmt.Errorf("--match file:<path> needs a source file path")
		}
		return screenshotMatchScope{filePath: path}, nil
	case strings.HasPrefix(value, screenshotMatchKeysPrefix):
		var keys []string
		for _, key := range strings.Split(strings.TrimPrefix(value, screenshotMatchKeysPrefix), ",") {
			if key = strings.TrimSpace(key); key != "" && !slices.Contains(keys, key) {
				keys = append(keys, key)
			}
		}
		if len(keys) == 0 {
			return screenshotMatchScope{}, fmt.Errorf("--match keys:<k1,k2,..> needs at least one key")
		}
		return screenshotMatchScope{keys: keys}, nil
	default:
		return screenshotMatchScope{}, fmt.Errorf("--match must be project, file:<path>, or keys:<k1,k2,..>")
	}
}

// apply scopes key markers to the --match file and adds a box-less marker for each --match key
// the markers do not already bind.
func (s screenshotMatchScope) apply(markers []screenshotMarker) []screenshotMarker {
	out := make([]screenshotMarker, 0, len(markers)+len(s.keys))
	bound := map[string]bool{}
	for _, marker := range markers {
		if s.filePath != "" && marker.Key != "" && marker.FilePath == "" {
			marker.FilePath = s.filePath
		}
		if marker.Key != "" {
			bound[marker.Key] = true
		}
		out = append(out, marker)
	}
	for _, key := range s.keys {
		if !bound[key] {
			out = append(out, screenshotMarker{Key: key})
		}
	}
	return out
}

const (
	// screenshotUploadDefaultConcurrency keeps a large CI run fast without flooding the API.
	screenshotUploadDefaultConcurrency = 4
	screenshotUploadMaxConcurrency     = 16
)

type screenshotRunOptions struct {
	dryRun      bool
	autoMatch   bool
	scope       screenshotMatchScope
	concurrency int
}

// runScreenshotUploads uploads plans with up to o.concurrency at once. Plans have unique
// names, so no two workers touch the same screenshot. Results keep the plans' order.
func runScreenshotUploads(ctx context.Context, client *screenshotsClient, plans []screenshotUploadPlan, o screenshotRunOptions) (screenshotUploadReport, error) {
	report := screenshotUploadReport{Action: "upload", DryRun: o.dryRun, Planned: len(plans), Results: make([]screenshotUploadResult, len(plans))}
	errs := make([]error, len(plans))
	for i, plan := range plans {
		report.Results[i] = screenshotUploadResult{Path: plan.Path, Name: plan.Name, Markers: len(plan.Markers), Action: "planned"}
		errs[i] = plan.Err
	}
	if !o.dryRun {
		workers := min(max(o.concurrency, 1), len(plans))
		next := make(chan int)
		var wg sync.WaitGroup
		for range workers {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for i := range next {
					outcome, err := client.uploadOne(ctx, plans[i], o)
					result := &report.Results[i]
					result.ScreenshotID = outcome.id
					result.MatchID = outcome.matchID
					result.Action = outcome.action
					errs[i] = err
				}
			}()
		}
		for i := range plans {
			if plans[i].Err == nil {
				next <- i
			}
		}
		close(next)
		wg.Wait()
	}
	var failures []string
	for i := range report.Results {
		result := &report.Results[i]
		if errs[i] != nil {
			result.Action = "failed"
			result.Error = errs[i].Error()
			report.Failed++
			failures = append(failures, fmt.Sprintf("%s: %v", result.Path, errs[i]))
			continue
		}
		switch result.Action {
		case "replaced":
			report.Replaced++
		case "unchanged":
			report.Unchanged++
		case "created":
			report.Created++
		}
	}
	report.Complete = len(failures) == 0
	if len(failures) > 0 {
		return report, fmt.Errorf("screenshots upload failed for %d image(s): %s", len(failures), strings.Join(failures, "; "))
	}
	return report, nil
}

// uploadOne replaces the image of the newest ready screenshot with the plan's name and keeps
// its markers, or creates a screenshot when there is none. It sends no image when the screenshot
// already shows this one. Either way the plan's markers are then set.
//
// On a replacement the API queues a relocation run that moves the kept markers to where their
// text now sits. When the plan carries exact boxes the CLI turns it off, so the run cannot move
// them. --auto-match queues text matching for a new screenshot only; a replaced one gets the
// relocation run instead, and the API runs one at a time per screenshot.
func (c *screenshotsClient) uploadOne(ctx context.Context, plan screenshotUploadPlan, o screenshotRunOptions) (screenshotUploadOutcome, error) {
	content, err := os.ReadFile(plan.Path)
	if err != nil {
		return screenshotUploadOutcome{}, err
	}
	existing, err := c.listAll(ctx, screenshotListFilter{Name: plan.Name, Status: "ready"})
	if err != nil {
		return screenshotUploadOutcome{}, fmt.Errorf("find screenshot %q: %w", plan.Name, err)
	}
	filename := filepath.Base(plan.Path)
	if len(existing) == 0 {
		id, err := c.create(ctx, plan, filename, content)
		outcome := screenshotUploadOutcome{id: id, action: "created"}
		if err != nil || !o.autoMatch {
			return outcome, err
		}
		outcome.matchID, err = c.startMatch(ctx, id, o.scope, plan.Markers)
		return outcome, err
	}
	// The API lists newest first.
	target := existing[0]
	outcome := screenshotUploadOutcome{id: target.ID, action: "unchanged"}
	if !target.shows(content) {
		outcome.action = "replaced"
		relocate := !slices.ContainsFunc(plan.Markers, func(marker screenshotMarker) bool { return marker.Marker != nil })
		outcome.matchID, err = c.replace(ctx, target.ID, filename, plan.ContentType, content, relocate)
		if err != nil {
			return outcome, err
		}
	}
	if markers := markersToRefresh(plan.Markers, target.Markers); len(markers) > 0 {
		if err := c.upsertMarkers(ctx, target.ID, markers); err != nil {
			return outcome, err
		}
	}
	return outcome, nil
}

// shows reports whether this is already the screenshot's image. An API that does not send the
// checksum yet makes every image count as changed.
func (s remoteScreenshot) shows(content []byte) bool {
	sum := sha256.Sum256(content)
	return s.SHA256 != nil && *s.SHA256 == hex.EncodeToString(sum[:])
}

// startMatch queues automatic text matching for the strings --match scopes, leaving out keys
// the markers already place.
func (c *screenshotsClient) startMatch(ctx context.Context, screenshotID string, scope screenshotMatchScope, markers []screenshotMarker) (string, error) {
	body := map[string]any{}
	switch {
	case scope.filePath != "":
		body["filePath"] = scope.filePath
	case len(scope.keys) > 0:
		var keys []string
		for _, key := range scope.keys {
			if !slices.ContainsFunc(markers, func(marker screenshotMarker) bool { return marker.Key == key && marker.Marker != nil }) {
				keys = append(keys, key)
			}
		}
		if len(keys) == 0 {
			return "", nil
		}
		body["keys"] = keys
	}
	var response struct {
		Match struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"match"`
	}
	if err := c.doJSON(ctx, http.MethodPost, c.projectPath("screenshots", screenshotID, "matches"), body, &response); err != nil {
		return "", fmt.Errorf("start automatic match: %w", err)
	}
	if response.Match.Status == "failed" {
		return response.Match.ID, fmt.Errorf("automatic match %s could not be queued", response.Match.ID)
	}
	return response.Match.ID, nil
}

// markersToRefresh drops box-less markers for strings the screenshot already binds. Sending them
// would clear a box an earlier upload or a person drew.
func markersToRefresh(markers []screenshotMarker, existing []remoteScreenshotMarker) []screenshotMarker {
	out := make([]screenshotMarker, 0, len(markers))
	for _, marker := range markers {
		if marker.Marker == nil && slices.ContainsFunc(existing, func(bound remoteScreenshotMarker) bool {
			if marker.StringID != "" {
				return bound.StringID == marker.StringID
			}
			return bound.Key == marker.Key && (marker.FilePath == "" || (bound.FilePath != nil && *bound.FilePath == marker.FilePath))
		}) {
			continue
		}
		out = append(out, marker)
	}
	return out
}

func (c *screenshotsClient) create(ctx context.Context, plan screenshotUploadPlan, filename string, content []byte) (string, error) {
	body := map[string]any{
		"filename":    filename,
		"contentType": plan.ContentType,
		"byteSize":    len(content),
		"name":        plan.Name,
	}
	if len(plan.Markers) > 0 {
		body["markers"] = plan.Markers
	}
	var created struct {
		Screenshot remoteScreenshot        `json:"screenshot"`
		Upload     screenshotUploadRequest `json:"upload"`
	}
	if err := c.doJSON(ctx, http.MethodPost, c.projectPath("screenshots"), body, &created); err != nil {
		return "", err
	}
	id := created.Screenshot.ID
	if err := c.putObject(ctx, created.Upload, content); err != nil {
		return id, err
	}
	if err := c.doJSON(ctx, http.MethodPost, c.projectPath("screenshots", id, "finalize"), map[string]any{"name": plan.Name}, nil); err != nil {
		return id, err
	}
	return id, nil
}

func (c *screenshotsClient) replace(ctx context.Context, screenshotID, filename, contentType string, content []byte, relocate bool) (string, error) {
	var created struct {
		Replacement struct {
			ID       string `json:"id"`
			Filename string `json:"filename"`
		} `json:"replacement"`
		Upload screenshotUploadRequest `json:"upload"`
	}
	body := map[string]any{"filename": filename, "contentType": contentType, "byteSize": len(content)}
	if err := c.doJSON(ctx, http.MethodPost, c.projectPath("screenshots", screenshotID, "replacement"), body, &created); err != nil {
		return "", err
	}
	if err := c.putObject(ctx, created.Upload, content); err != nil {
		return "", err
	}
	var finalized struct {
		Match *struct {
			ID string `json:"id"`
		} `json:"match"`
	}
	if err := c.doJSON(ctx, http.MethodPost,
		c.projectPath("screenshots", screenshotID, "replacement", created.Replacement.ID, "finalize"),
		map[string]any{"filename": created.Replacement.Filename, "relocate": relocate}, &finalized); err != nil {
		return "", err
	}
	if finalized.Match != nil {
		return finalized.Match.ID, nil
	}
	return "", nil
}

func (c *screenshotsClient) upsertMarkers(ctx context.Context, screenshotID string, markers []screenshotMarker) error {
	return c.doJSON(ctx, http.MethodPost, c.projectPath("screenshots", screenshotID, "markers"), map[string]any{"markers": markers}, nil)
}

// putObject sends the image to the signed upload URL. The URL carries its own authorization,
// so the API key is never sent to object storage.
func (c *screenshotsClient) putObject(ctx context.Context, upload screenshotUploadRequest, content []byte) error {
	target, err := url.Parse(upload.URL)
	if err != nil || (target.Scheme != "https" && (target.Scheme != "http" || !isLoopbackURLHost(target.Hostname()))) {
		return fmt.Errorf("upload URL must use https")
	}
	method := cmpOr(upload.Method, http.MethodPut)
	req, err := http.NewRequestWithContext(ctx, method, upload.URL, bytes.NewReader(content))
	if err != nil {
		return err
	}
	for name, values := range upload.Headers {
		for _, value := range values {
			req.Header.Add(name, value)
		}
	}
	req.ContentLength = int64(len(content))
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("upload image: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("upload image returned %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func isLoopbackURLHost(host string) bool {
	return host == "localhost" || strings.HasSuffix(host, ".localhost") || host == "127.0.0.1" || host == "::1"
}

type screenshotListFilter struct {
	Name     string
	Key      string
	FilePath string
	Status   string
}

// listAll pages through the project's screenshots, newest first.
func (c *screenshotsClient) listAll(ctx context.Context, filter screenshotListFilter) ([]remoteScreenshot, error) {
	var items []remoteScreenshot
	for offset := 0; ; offset += screenshotListPageSize {
		query := url.Values{}
		for name, value := range map[string]string{"name": filter.Name, "key": filter.Key, "filePath": filter.FilePath, "status": filter.Status} {
			if value != "" {
				query.Set(name, value)
			}
		}
		query.Set("limit", fmt.Sprint(screenshotListPageSize))
		query.Set("offset", fmt.Sprint(offset))
		var page struct {
			Screenshots []remoteScreenshot `json:"screenshots"`
			Pagination  struct {
				Total int `json:"total"`
			} `json:"pagination"`
		}
		if err := c.doJSON(ctx, http.MethodGet, c.projectPath("screenshots")+"?"+query.Encode(), nil, &page); err != nil {
			return nil, err
		}
		items = append(items, page.Screenshots...)
		if len(page.Screenshots) < screenshotListPageSize || len(items) >= page.Pagination.Total {
			return items, nil
		}
	}
}

func (c *screenshotsClient) delete(ctx context.Context, screenshotID string) error {
	return c.doJSON(ctx, http.MethodDelete, c.projectPath("screenshots", screenshotID), nil, nil)
}

func (c *screenshotsClient) projectPath(segments ...string) string {
	parts := []string{"/v1/projects", url.PathEscape(c.projectID)}
	for _, segment := range segments {
		parts = append(parts, url.PathEscape(segment))
	}
	return strings.Join(parts, "/")
}

func (c *screenshotsClient) doJSON(ctx context.Context, method, path string, body, out any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("x-api-key", c.apiKey)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		payload, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(payload)}
	}
	if out == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("decode hyperlocalise response: %w", err)
	}
	return nil
}

func isScreenshotID(target string) bool {
	return screenshotUUIDPattern.MatchString(strings.TrimSpace(target))
}

func runScreenshotDeletes(ctx context.Context, w io.Writer, client *screenshotsClient, targets []string, dryRun bool, output string) error {
	type deleted struct {
		ID     string `json:"id"`
		Name   string `json:"name,omitempty"`
		DryRun bool   `json:"dryRun"`
	}
	var ids []deleted
	for _, target := range targets {
		target = strings.TrimSpace(target)
		if isScreenshotID(target) {
			ids = append(ids, deleted{ID: target, DryRun: dryRun})
			continue
		}
		items, err := client.listAll(ctx, screenshotListFilter{Name: target})
		if err != nil {
			return fmt.Errorf("find screenshot %q: %w", target, err)
		}
		if len(items) == 0 {
			return fmt.Errorf("no screenshot is named %q", target)
		}
		for _, item := range items {
			ids = append(ids, deleted{ID: item.ID, Name: target, DryRun: dryRun})
		}
	}
	if !dryRun {
		for _, item := range ids {
			if err := client.delete(ctx, item.ID); err != nil {
				return fmt.Errorf("delete screenshot %s: %w", item.ID, err)
			}
		}
	}
	if output == "json" {
		return writeScreenshotJSON(w, map[string]any{"action": "delete", "dryRun": dryRun, "screenshots": ids})
	}
	for _, item := range ids {
		if _, err := fmt.Fprintf(w, "deleted id=%s name=%q dry_run=%t\n", item.ID, item.Name, item.DryRun); err != nil {
			return err
		}
	}
	return nil
}

func writeScreenshotUploadReport(w io.Writer, report screenshotUploadReport, output string) error {
	if output == "json" {
		return writeScreenshotJSON(w, report)
	}
	for _, result := range report.Results {
		line := fmt.Sprintf("%s path=%s name=%q markers=%d", result.Action, result.Path, result.Name, result.Markers)
		if result.ScreenshotID != "" {
			line += " id=" + result.ScreenshotID
		}
		if result.MatchID != "" {
			line += " match=" + result.MatchID
		}
		if result.Error != "" {
			line += fmt.Sprintf(" error=%q", result.Error)
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return err
		}
	}
	_, err := fmt.Fprintf(w, "action=%s complete=%t planned=%d created=%d replaced=%d unchanged=%d failed=%d dry_run=%t\n",
		report.Action, report.Complete, report.Planned, report.Created, report.Replaced, report.Unchanged, report.Failed, report.DryRun)
	return err
}

func writeScreenshotList(w io.Writer, items []remoteScreenshot, output string) error {
	if output == "json" {
		if items == nil {
			items = []remoteScreenshot{}
		}
		return writeScreenshotJSON(w, map[string]any{"screenshots": items})
	}
	for _, item := range items {
		name := ""
		if item.Name != nil {
			name = *item.Name
		}
		if _, err := fmt.Fprintf(w, "%s\t%s\t%s\t%s\tmarkers=%d\n", item.ID, item.Status, name, item.Filename, len(item.Markers)); err != nil {
			return err
		}
	}
	return nil
}

func writeScreenshotJSON(w io.Writer, value any) error {
	encoder := json.NewEncoder(w)
	encoder.SetIndent("", "  ")
	return encoder.Encode(value)
}
