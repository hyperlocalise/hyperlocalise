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
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/atomicfile"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
	"github.com/hyperlocalise/hyperlocalise/internal/pathguard"
	"github.com/hyperlocalise/hyperlocalise/pkg/hyperlocaliseapi"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"golang.org/x/sync/errgroup"
)

var (
	hyperlocaliseMaxDownloadBytes int64 = 50 * 1024 * 1024 // 50 MB
	errPullReconstructionSkipped        = errors.New("pull reconstruction skipped")
)

type hyperlocaliseSyncRuntime struct {
	cfg        *config.I18NConfig
	configPath string
	configRoot string
	projectID  string
	apiBaseURL string
	apiKey     string
	client     *hyperlocaliseAPIClient
	// fetchProjectLocaleMapping loads the project's localeCodeMapping from the public API
	// before planning target paths. Runtimes built from config set it.
	fetchProjectLocaleMapping bool
	// mergedLocaleMapping caches the project mapping merged with locales.mapping.
	mergedLocaleMapping map[string]string
}

type hyperlocaliseFilePlan struct {
	Bucket        string            `json:"bucket"`
	SourcePath    string            `json:"sourcePath"`
	CloudPath     string            `json:"cloudPath"`
	SourceHash    string            `json:"sourceHash"`
	FileFormat    string            `json:"fileFormat"`
	SourceLocale  string            `json:"sourceLocale"`
	TargetLocales []string          `json:"targetLocales"`
	TargetPaths   map[string]string `json:"targetPaths"`
	// ImportSettings is the mapping's import settings file, which keys the strings the
	// platform returns for this file.
	ImportSettings string `json:"importSettings,omitempty"`
}

type hyperlocalisePushReport struct {
	Action        string `json:"action"`
	Complete      bool   `json:"complete"`
	PlannedFiles  int    `json:"plannedFiles"`
	UploadedFiles int    `json:"uploadedFiles"`
	FailedItems   int    `json:"failedItems"`
	DryRun        bool   `json:"dryRun"`
	// Translations lists the local translation files uploaded with --translations.
	Translations []hyperlocaliseTranslationImportItem `json:"translations,omitempty"`
	// Warnings lists problems a dry run worked around, such as an unreachable project mapping.
	Warnings []string `json:"warnings,omitempty"`
}

type hyperlocalisePullReport struct {
	Action       string `json:"action"`
	Complete     bool   `json:"complete"`
	PlannedFiles int    `json:"plannedFiles"`
	Downloaded   int    `json:"downloaded"`
	Skipped      int    `json:"skipped"`
	// Missing counts the skipped files the platform has nothing for (404). They fail the run
	// unless --allow-missing is set.
	Missing int `json:"missing"`
	// Untranslated lists the files left out because none of their strings is translated
	// (--skip-untranslated-files). They are counted in Skipped and do not fail the run.
	Untranslated []string `json:"untranslated,omitempty"`
	// Failed counts the files the platform could not export, listed in Failures.
	Failed   int      `json:"failed"`
	Failures []string `json:"failures,omitempty"`
	DryRun   bool     `json:"dryRun"`
	// Warnings lists problems a dry run worked around, such as an unreachable project mapping.
	Warnings []string `json:"warnings,omitempty"`
}

type hyperlocaliseAPIClient struct {
	baseURL string
	// uploadBaseURL is the public API, where push uploads source files. Empty uses baseURL.
	uploadBaseURL string
	apiKey        string
	httpClient    *http.Client
}

type hyperlocaliseAPIError struct {
	StatusCode int
	Body       string
}

func (e *hyperlocaliseAPIError) Error() string {
	return fmt.Sprintf("hyperlocalise api returned %d: %s", e.StatusCode, strings.TrimSpace(e.Body))
}

// hyperlocaliseAPIErrorCode returns the `error` code of an API error response body, or "".
func hyperlocaliseAPIErrorCode(err error) string {
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) {
		return ""
	}
	var body struct {
		Error string `json:"error"`
	}
	if json.Unmarshal([]byte(apiErr.Body), &body) != nil {
		return ""
	}
	return body.Error
}

func isHyperlocaliseNotFound(err error) bool {
	var apiErr *hyperlocaliseAPIError
	return errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound
}

// isHyperlocaliseLocaleNotInProject reports the download's refusal of a locale that is not one of
// the project's target locales (HL-1150). A pull counts it as missing, like a 404.
func isHyperlocaliseLocaleNotInProject(err error) bool {
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) || apiErr.StatusCode != http.StatusBadRequest {
		return false
	}
	var body struct {
		Error string `json:"error"`
	}
	return json.Unmarshal([]byte(apiErr.Body), &body) == nil && body.Error == "locale_not_in_project"
}

// isHyperlocaliseProjectNotNative reports the public API's refusal of an upload to a project
// linked to another TMS.
func isHyperlocaliseProjectNotNative(err error) bool {
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) || apiErr.StatusCode != http.StatusConflict {
		return false
	}
	var body struct {
		Error string `json:"error"`
	}
	return json.Unmarshal([]byte(apiErr.Body), &body) == nil && body.Error == "project_not_native"
}

type hyperlocaliseUploadFileResponse struct {
	File struct {
		ID string `json:"id"`
	} `json:"file"`
}

func newHyperlocaliseSyncRuntime(configPath string) (*hyperlocaliseSyncRuntime, error) {
	cfg, err := config.LoadForCLI(configPath)
	if err != nil {
		return nil, err
	}
	if cfg.Hyperlocalise == nil {
		return nil, fmt.Errorf("hyperlocalise config is required: add top-level \"hyperlocalise\" with project_id and api settings")
	}

	projectID := strings.TrimSpace(cfg.Hyperlocalise.ProjectID)
	if projectID == "" && strings.TrimSpace(cfg.Hyperlocalise.ProjectIDEnv) != "" {
		projectID = strings.TrimSpace(os.Getenv(strings.TrimSpace(cfg.Hyperlocalise.ProjectIDEnv)))
	}
	if projectID == "" {
		return nil, fmt.Errorf("hyperlocalise project id is required: set hyperlocalise.project_id or %s", cfg.Hyperlocalise.ProjectIDEnv)
	}

	apiKeyEnv := strings.TrimSpace(cfg.Hyperlocalise.APIKeyEnv)
	apiKey := strings.TrimSpace(os.Getenv(apiKeyEnv))
	if apiKey == "" {
		return nil, fmt.Errorf("hyperlocalise api key is required: set %s", apiKeyEnv)
	}

	timeout := time.Duration(cfg.Hyperlocalise.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 20 * time.Minute
	}

	apiBaseURL := strings.TrimRight(strings.TrimSpace(cfg.Hyperlocalise.APIBaseURL), "/")
	if err := hyperlocaliseapi.ValidateAPIBaseURL(apiBaseURL); err != nil {
		return nil, err
	}
	uploadBaseURL := strings.TrimRight(strings.TrimSpace(cfg.Hyperlocalise.PublicAPIBaseURL), "/")
	if uploadBaseURL == "" {
		uploadBaseURL = apiBaseURL
	}
	if err := hyperlocaliseapi.ValidateAPIBaseURL(uploadBaseURL); err != nil {
		return nil, fmt.Errorf("public_api_base_url: %w", err)
	}
	configRoot, err := config.ConfigDirectory(configPath)
	if err != nil {
		return nil, fmt.Errorf("resolve hyperlocalise config directory: %w", err)
	}
	return &hyperlocaliseSyncRuntime{
		cfg:                       cfg,
		configPath:                configPath,
		configRoot:                configRoot,
		projectID:                 projectID,
		apiBaseURL:                apiBaseURL,
		apiKey:                    apiKey,
		fetchProjectLocaleMapping: true,
		client: &hyperlocaliseAPIClient{
			baseURL:       apiBaseURL,
			uploadBaseURL: uploadBaseURL,
			apiKey:        apiKey,
			httpClient:    &http.Client{Timeout: timeout},
		},
	}, nil
}

func runHyperlocalisePush(ctx context.Context, rt *hyperlocaliseSyncRuntime, o syncCommonOptions) (hyperlocalisePushReport, error) {
	var (
		mapping  map[string]string
		warnings []string
	)
	if o.translations.enabled {
		// Target paths are only needed to find local translations to upload.
		var err error
		if mapping, warnings, err = rt.planningLocaleMapping(ctx, o.dryRun); err != nil {
			return hyperlocalisePushReport{}, err
		}
	} else {
		mapping = rt.cfg.Locales.Mapping
	}
	plans, err := planHyperlocaliseFilesMapped(rt.cfg, o.locales, true, rt.configRoot, mapping)
	if err != nil {
		return hyperlocalisePushReport{}, err
	}

	report := hyperlocalisePushReport{
		Action:       "push",
		PlannedFiles: len(plans),
		DryRun:       o.dryRun,
		Warnings:     warnings,
	}
	if o.dryRun {
		report.Complete = true
		report.UploadedFiles = len(plans)
		if o.translations.enabled {
			report.Translations = rt.planTranslationImports(plans)
		}
		return report, nil
	}

	var failedItems []string
	uploaded := make(map[string]bool, len(plans))
	for _, plan := range plans {
		if _, uploadErr := rt.client.uploadFileOnBranch(ctx, rt.projectID, rt.configRoot, plan, strings.TrimSpace(o.branch)); uploadErr != nil {
			failedItems = append(failedItems, fmt.Sprintf("%s: %v", plan.SourcePath, uploadErr))
			continue
		}
		uploaded[plan.CloudPath] = true
		report.UploadedFiles++
	}

	if o.translations.enabled {
		uploadedPlans := make([]hyperlocaliseFilePlan, 0, len(plans))
		for _, plan := range plans {
			if uploaded[plan.CloudPath] {
				uploadedPlans = append(uploadedPlans, plan)
			}
		}
		items, importErr := rt.importTranslations(ctx, uploadedPlans, strings.TrimSpace(o.branch), o.translations)
		report.Translations = items
		if importErr != nil {
			report.FailedItems = len(failedItems)
			return report, importErr
		}
		for _, item := range items {
			if item.Error != "" {
				failedItems = append(failedItems, fmt.Sprintf("%s (%s): %s", item.SourcePath, item.Locale, item.Error))
			}
		}
	}

	report.FailedItems = len(failedItems)
	report.Complete = len(failedItems) == 0
	if !report.Complete {
		return report, fmt.Errorf("hyperlocalise push failed for %d item(s): %s", len(failedItems), strings.Join(failedItems, "; "))
	}

	return report, nil
}

func runHyperlocalisePull(ctx context.Context, rt *hyperlocaliseSyncRuntime, o syncCommonOptions) (hyperlocalisePullReport, error) {
	mapping, warnings, err := rt.planningLocaleMapping(ctx, o.dryRun)
	if err != nil {
		return hyperlocalisePullReport{}, err
	}
	plans, err := planHyperlocaliseFilesMapped(rt.cfg, o.locales, false, rt.configRoot, mapping)
	if err != nil {
		return hyperlocalisePullReport{}, err
	}

	report := hyperlocalisePullReport{
		Action:       "pull",
		PlannedFiles: len(plans),
		DryRun:       o.dryRun,
		Warnings:     warnings,
	}

	var jobs []hyperlocalisePullJob
	for _, plan := range plans {
		for _, locale := range plan.TargetLocales {
			targetPath := strings.TrimSpace(plan.TargetPaths[locale])
			if targetPath == "" {
				report.Skipped++
				continue
			}
			resolvedTargetPath, err := rt.resolveTargetPath(targetPath)
			if err != nil {
				report.Complete = false
				return report, fmt.Errorf("target path for source %q locale %q: %w", plan.SourcePath, locale, err)
			}
			if o.dryRun {
				report.Downloaded++
				continue
			}
			jobs = append(jobs, hyperlocalisePullJob{
				plan:               plan,
				locale:             locale,
				targetPath:         targetPath,
				resolvedTargetPath: resolvedTargetPath,
			})
		}
	}

	download := hyperlocaliseDownloadOptions{
		Branch:                  strings.TrimSpace(o.branch),
		ApprovedOnly:            o.export.approvedOnly,
		SkipUntranslatedStrings: o.export.skipUntranslatedStrings,
		SkipUntranslatedFiles:   o.export.skipUntranslatedFiles,
	}
	outcomes := make([]hyperlocalisePullOutcome, len(jobs))
	group, groupCtx := errgroup.WithContext(ctx)
	group.SetLimit(max(1, o.concurrency))
	for i := range jobs {
		group.Go(func() error {
			if groupCtx.Err() != nil {
				return nil
			}
			outcome, err := rt.pullOne(groupCtx, jobs[i], download)
			outcomes[i] = outcome
			return err
		})
	}
	fatalErr := group.Wait()

	var missing, failures []string
	for _, outcome := range outcomes {
		switch {
		case outcome.downloaded:
			report.Downloaded++
		case outcome.missing != "":
			report.Skipped++
			missing = append(missing, outcome.missing)
		case outcome.untranslated != "":
			report.Skipped++
			report.Untranslated = append(report.Untranslated, outcome.untranslated)
		case outcome.failure != "":
			failures = append(failures, outcome.failure)
		case outcome.skipped:
			report.Skipped++
		}
	}
	report.Missing = len(missing)
	report.Failed = len(failures)
	report.Failures = failures
	if fatalErr != nil {
		report.Complete = false
		return report, fatalErr
	}

	var problems []string
	if len(failures) > 0 {
		problems = append(problems, fmt.Sprintf("hyperlocalise pull failed for %d file(s): %s", len(failures), strings.Join(failures, "; ")))
	}
	if len(missing) > 0 && !o.allowMissing {
		// The platform has no file for this source and locale: not uploaded (404), or the locale
		// is not one of the project's (400 locale_not_in_project). Passing would leave stale or no
		// targets in CI.
		problems = append(problems, fmt.Sprintf("hyperlocalise pull found no translation for %d file(s): %s (pass --allow-missing to skip them)",
			len(missing), strings.Join(missing, "; ")))
	}
	if len(problems) > 0 {
		return report, errors.New(strings.Join(problems, "; "))
	}
	report.Complete = true
	return report, nil
}

type hyperlocalisePullJob struct {
	plan               hyperlocaliseFilePlan
	locale             string
	targetPath         string
	resolvedTargetPath string
}

// hyperlocalisePullOutcome is the result of one file and locale of a pull. At most one of its
// fields is set; a fatal error stops the pull instead.
type hyperlocalisePullOutcome struct {
	downloaded bool
	skipped    bool
	// missing names a file the platform has nothing for.
	missing string
	// untranslated names a file left out because none of its strings is translated
	// (--skip-untranslated-files).
	untranslated string
	// failure describes a file that could not be exported, for example a format that cannot
	// leave out untranslated strings. The pull goes on with the other files and fails at the end.
	failure string
}

func (rt *hyperlocaliseSyncRuntime) pullOne(ctx context.Context, job hyperlocalisePullJob, download hyperlocaliseDownloadOptions) (hyperlocalisePullOutcome, error) {
	plan, locale := job.plan, job.locale
	label := plan.SourcePath + " (" + locale + ")"

	if isHyperlocaliseWholeFileFormat(plan.FileFormat) {
		content, err := rt.client.downloadFileVariant(ctx, rt.projectID, plan.CloudPath, locale, download.Branch)
		switch {
		case err == nil:
			if err := writeFileAtomic(job.resolvedTargetPath, content); err != nil {
				return hyperlocalisePullOutcome{}, fmt.Errorf("write target file %q: %w", job.resolvedTargetPath, err)
			}
			return hyperlocalisePullOutcome{downloaded: true}, nil
		case hyperlocaliseAPIErrorCode(err) == "branch_not_found":
			return hyperlocalisePullOutcome{}, fmt.Errorf("branch %q not found in the project: %w", download.Branch, err)
		case hyperlocaliseAPIErrorCode(err) == "file_untranslated":
			return hyperlocalisePullOutcome{untranslated: label}, nil
		case isHyperlocaliseNotFound(err):
			return hyperlocalisePullOutcome{missing: label}, nil
		default:
			return hyperlocalisePullOutcome{}, fmt.Errorf("download file variant for source %q locale %q: %w", plan.SourcePath, locale, err)
		}
	}

	// The server writes the translations into the source file, keeping its format,
	// nesting and key order, so the file is written as it comes.
	content, err := rt.client.downloadTranslationExportWithOptions(ctx, rt.projectID, plan.CloudPath, locale, download)
	if err != nil {
		switch code := hyperlocaliseAPIErrorCode(err); {
		case code == "branch_not_found":
			return hyperlocalisePullOutcome{}, fmt.Errorf("branch %q not found in the project: %w", download.Branch, err)
		case code == "file_untranslated":
			return hyperlocalisePullOutcome{untranslated: label}, nil
		case code == "skip_untranslated_strings_unsupported":
			return hyperlocalisePullOutcome{failure: label + ": --skip-untranslated-strings is not supported for this file format (JSON, JSONC and YAML only)"}, nil
		case isHyperlocaliseNotFound(err):
			return hyperlocalisePullOutcome{missing: label}, nil
		case isHyperlocaliseLocaleNotInProject(err):
			return hyperlocalisePullOutcome{missing: plan.SourcePath + " (" + locale + ": not a project language)"}, nil
		default:
			return hyperlocalisePullOutcome{}, fmt.Errorf("download translation for source %q locale %q: %w", plan.SourcePath, locale, err)
		}
	}
	exported := content
	if pullNeedsReconstruction(job.targetPath, content) {
		exported, err = rt.reconstructPullFile(plan, locale, job.targetPath, content)
	}
	if errors.Is(err, errPullReconstructionSkipped) {
		return hyperlocalisePullOutcome{skipped: true}, nil
	}
	if err != nil {
		return hyperlocalisePullOutcome{}, fmt.Errorf("reconstruct translation for source %q locale %q: %w", plan.SourcePath, locale, err)
	}
	if err := writeFileAtomic(job.resolvedTargetPath, exported); err != nil {
		return hyperlocalisePullOutcome{}, fmt.Errorf("write target file %q: %w", job.resolvedTargetPath, err)
	}
	return hyperlocalisePullOutcome{downloaded: true}, nil
}

func (rt *hyperlocaliseSyncRuntime) resolveTargetPath(targetPath string) (string, error) {
	trimmed := strings.TrimSpace(targetPath)
	if trimmed == "" {
		return "", fmt.Errorf("target path is empty")
	}
	if strings.TrimSpace(rt.configRoot) == "" {
		return "", fmt.Errorf("config root is not configured")
	}

	candidate := trimmed
	if !filepath.IsAbs(candidate) {
		candidate = filepath.Join(rt.configRoot, candidate)
	}
	if err := pathguard.EnsureUnderRoot(rt.configRoot, candidate); err != nil {
		return "", err
	}
	return candidate, nil
}

// pullNeedsReconstruction reports whether a download is flat key/value JSON for a file that
// is not JSON, as servers older than the source-format download send: the file is then
// rebuilt from the local source. A JSON target is always the server's file.
func pullNeedsReconstruction(targetPath string, content []byte) bool {
	if pullAcceptsRawPrefilledExport(targetPath) {
		return false
	}
	var entries map[string]string
	return json.Unmarshal(content, &entries) == nil
}

func pullAcceptsRawPrefilledExport(targetPath string) bool {
	switch strings.ToLower(filepath.Ext(targetPath)) {
	case ".json", ".jsonc":
		return true
	default:
		return false
	}
}

func pullAcceptsReconstructedNativeExport(format string) bool {
	return format == "html"
}

func (rt *hyperlocaliseSyncRuntime) reconstructPullFile(plan hyperlocaliseFilePlan, locale, targetPath string, prefilledJSON []byte) ([]byte, error) {
	var prefilled map[string]string
	if err := json.Unmarshal(prefilledJSON, &prefilled); err != nil {
		if pullAcceptsReconstructedNativeExport(plan.FileFormat) {
			return prefilledJSON, nil
		}
		return nil, fmt.Errorf("parse translation export JSON: %w", err)
	}

	resolvedTargetPath, err := runsvc.ResolveExportPath(rt.configRoot, targetPath)
	if err != nil {
		return nil, fmt.Errorf("resolve target path %q: %w", targetPath, err)
	}

	if len(prefilled) == 0 && pullAcceptsRawPrefilledExport(resolvedTargetPath) {
		return prefilledJSON, nil
	}

	sourcePath, err := runsvc.ResolveExportPath(rt.configRoot, plan.SourcePath)
	if err != nil {
		if pullAcceptsRawPrefilledExport(resolvedTargetPath) {
			return prefilledJSON, nil
		}
		return nil, errPullReconstructionSkipped
	}
	if _, err := os.Stat(sourcePath); err != nil {
		if os.IsNotExist(err) {
			if pullAcceptsRawPrefilledExport(resolvedTargetPath) {
				return prefilledJSON, nil
			}
			return nil, errPullReconstructionSkipped
		}
		return nil, fmt.Errorf("stat source file %q: %w", plan.SourcePath, err)
	}

	return runsvc.ExportPrefilledTarget(runsvc.ExportInput{
		TargetPath:     resolvedTargetPath,
		SourcePath:     sourcePath,
		SourceLocale:   plan.SourceLocale,
		TargetLocale:   locale,
		Prefilled:      prefilled,
		ProjectRoot:    rt.configRoot,
		ImportSettings: plan.ImportSettings,
	})
}

func planHyperlocaliseFiles(cfg *config.I18NConfig, localeFilter []string, configRoot string) ([]hyperlocaliseFilePlan, error) {
	return planHyperlocaliseFilesWithOptions(cfg, localeFilter, true, configRoot)
}

func planHyperlocaliseFilesWithOptions(cfg *config.I18NConfig, localeFilter []string, hashSources bool, configRoot string) ([]hyperlocaliseFilePlan, error) {
	return planHyperlocaliseFilesMapped(cfg, localeFilter, hashSources, configRoot, cfg.Locales.Mapping)
}

// planHyperlocaliseFilesMapped plans the files of a sync, writing the mapped code of each target
// locale into its local target path. Target locales stay the project's locales.
func planHyperlocaliseFilesMapped(cfg *config.I18NConfig, localeFilter []string, hashSources bool, configRoot string, mapping map[string]string) ([]hyperlocaliseFilePlan, error) {
	targetLocales, err := resolveHyperlocaliseTargetLocales(cfg.Locales.Targets, localeFilter)
	if err != nil {
		return nil, err
	}

	bucketNames := make([]string, 0, len(cfg.Buckets))
	for name := range cfg.Buckets {
		bucketNames = append(bucketNames, name)
	}
	sort.Strings(bucketNames)

	// Sources under a target locale's directory are translations, not sources, whether the
	// directory is named for the locale or its mapped code.
	ignoredLocaleDirs := targetLocaleDirNames(cfg.Locales.Targets, mapping)

	plans := make([]hyperlocaliseFilePlan, 0)
	cloudSources := make(map[string]string)
	for _, bucketName := range bucketNames {
		bucket := cfg.Buckets[bucketName]
		for _, fileMapping := range bucket.Files {
			if err := config.ValidateCloudPathMapping(fileMapping); err != nil {
				return nil, fmt.Errorf("bucket %q cloud_path: %w", bucketName, err)
			}
			sourcePattern := pathresolver.ResolveSourcePath(fileMapping.From, cfg.Locales.Source)
			sourcePaths, err := resolveSourcePathsForStatus(configRoot, sourcePattern)
			if err != nil {
				return nil, fmt.Errorf("resolve source paths for %q: %w", sourcePattern, err)
			}
			for _, resolvedSourcePath := range sourcePaths {
				if shouldIgnoreSourcePathForStatus(resolvedSourcePath, configRoot, ignoredLocaleDirs) {
					continue
				}
				fileFormat := inferHyperlocaliseFileFormat(resolvedSourcePath)
				if fileFormat == "" {
					return nil, fmt.Errorf("unsupported source file format for %q", resolvedSourcePath)
				}
				sourcePath, err := relativizeConfigPath(configRoot, resolvedSourcePath)
				if err != nil {
					return nil, fmt.Errorf("relativize source path %q: %w", resolvedSourcePath, err)
				}
				cloudPath := sourcePath
				if fileMapping.CloudPath != "" {
					cloudPath = pathresolver.ResolveSourcePath(fileMapping.CloudPath, cfg.Locales.Source)
					if strings.ContainsAny(sourcePattern, "*?[") {
						resolvedPattern, err := resolveConfigRelativePath(configRoot, sourcePattern)
						if err != nil {
							return nil, err
						}
						relative, err := filepath.Rel(globBaseDirForStatus(resolvedPattern), resolvedSourcePath)
						if err != nil {
							return nil, err
						}
						cloudPath = filepath.ToSlash(filepath.Join(globBaseDirForStatus(cloudPath), relative))
					}
				}
				if err := config.ValidateCloudSourcePathLength(cloudPath); err != nil {
					return nil, fmt.Errorf("bucket %q cloud path %q: %w", bucketName, cloudPath, err)
				}
				if previous, exists := cloudSources[cloudPath]; exists && previous != sourcePath {
					return nil, fmt.Errorf("cloud path %q maps to both %q and %q", cloudPath, previous, sourcePath)
				}
				cloudSources[cloudPath] = sourcePath
				sourceHash := ""
				if hashSources {
					sourceHash, err = sha256File(resolvedSourcePath)
					if err != nil {
						return nil, fmt.Errorf("hash source file %q: %w", resolvedSourcePath, err)
					}
				}
				targetPaths := make(map[string]string, len(targetLocales))
				for _, locale := range targetLocales {
					targetPattern := pathresolver.ResolveTargetPathMapped(fileMapping.To, cfg.Locales.Source, locale, mapping)
					resolvedTargetPath, err := resolveTargetPathForStatus(configRoot, sourcePattern, targetPattern, resolvedSourcePath)
					if err != nil {
						return nil, fmt.Errorf("resolve target path for source %q: %w", resolvedSourcePath, err)
					}
					targetPath, err := relativizeConfigPath(configRoot, resolvedTargetPath)
					if err != nil {
						return nil, fmt.Errorf("relativize target path %q: %w", resolvedTargetPath, err)
					}
					targetPaths[locale] = targetPath
				}
				plans = append(plans, hyperlocaliseFilePlan{
					Bucket:         bucketName,
					SourcePath:     sourcePath,
					CloudPath:      cloudPath,
					SourceHash:     sourceHash,
					FileFormat:     fileFormat,
					SourceLocale:   cfg.Locales.Source,
					TargetLocales:  append([]string(nil), targetLocales...),
					TargetPaths:    targetPaths,
					ImportSettings: strings.TrimSpace(fileMapping.ImportSettings),
				})
			}
		}
	}

	return plans, nil
}

func resolveHyperlocaliseTargetLocales(configured, requested []string) ([]string, error) {
	if len(requested) == 0 {
		return append([]string(nil), configured...), nil
	}

	allowed := make(map[string]struct{}, len(configured))
	for _, locale := range configured {
		allowed[locale] = struct{}{}
	}

	targets := make([]string, 0, len(requested))
	seen := map[string]struct{}{}
	for _, locale := range requested {
		locale = strings.TrimSpace(locale)
		if locale == "" {
			continue
		}
		if _, ok := allowed[locale]; !ok {
			return nil, fmt.Errorf("locale %q is not configured in locales.targets", locale)
		}
		if _, ok := seen[locale]; ok {
			continue
		}
		seen[locale] = struct{}{}
		targets = append(targets, locale)
	}
	if len(targets) == 0 {
		return nil, fmt.Errorf("at least one target locale is required")
	}
	return targets, nil
}

func inferHyperlocaliseFileFormat(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".json":
		return "json"
	case ".jsonc":
		return "jsonc"
	case ".yaml", ".yml":
		return "yaml"
	case ".arb":
		return "arb"
	case ".xlf", ".xlif", ".xliff":
		return "xliff"
	case ".po", ".pot":
		return "po"
	case ".ts":
		return "qt-ts"
	case ".html", ".htm":
		return "html"
	case ".md":
		return "markdown"
	case ".mdx":
		return "mdx"
	case ".adoc", ".asciidoc", ".asc":
		return "asciidoc"
	case ".strings":
		return "strings"
	case ".stringsdict":
		return "stringsdict"
	case ".xcstrings":
		return "xcstrings"
	case ".csv":
		return "csv"
	case ".tsv":
		return "tsv"
	case ".toml":
		return "toml"
	case ".ftl":
		return "fluent"
	case ".properties":
		return "properties"
	case ".ini":
		return "ini"
	case ".srt":
		return "srt"
	case ".vtt":
		return "vtt"
	case ".sbv":
		return "sbv"
	case ".svg":
		return "svg"
	case ".png":
		return "png"
	case ".jpg", ".jpeg":
		return "jpeg"
	case ".webp":
		return "webp"
	case ".docx":
		return "docx"
	case ".xlsx":
		return "xlsx"
	case ".xls":
		return "xls"
	case ".pptx":
		return "pptx"
	default:
		return ""
	}
}

func isHyperlocaliseImageFileFormat(format string) bool {
	switch format {
	case "png", "jpeg", "webp":
		return true
	default:
		return false
	}
}

func isHyperlocaliseOfficeFileFormat(format string) bool {
	switch format {
	case "docx", "xlsx", "xls", "pptx":
		return true
	default:
		return false
	}
}

func isHyperlocaliseDocumentFileFormat(format string) bool {
	switch format {
	case "markdown", "mdx", "asciidoc":
		return true
	default:
		return false
	}
}

func isHyperlocaliseBinaryFileFormat(format string) bool {
	return isHyperlocaliseImageFileFormat(format) || isHyperlocaliseOfficeFileFormat(format)
}

func isHyperlocaliseWholeFileFormat(format string) bool {
	return isHyperlocaliseBinaryFileFormat(format) || isHyperlocaliseDocumentFileFormat(format)
}

func sha256File(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer func() { _ = file.Close() }()

	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// uploadFileOnBranch uploads a source file to a native version branch; empty is main.
func (c *hyperlocaliseAPIClient) uploadFileOnBranch(ctx context.Context, projectID, configRoot string, plan hyperlocaliseFilePlan, branch string) (string, error) {
	resolvedSourcePath, err := runsvc.ResolveExportPath(configRoot, plan.SourcePath)
	if err != nil {
		return "", fmt.Errorf("resolve source path %q: %w", plan.SourcePath, err)
	}
	content, err := os.ReadFile(resolvedSourcePath)
	if err != nil {
		return "", err
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if err := writer.WriteField("projectId", projectID); err != nil {
		return "", err
	}
	_ = writer.WriteField("sourcePath", plan.CloudPath)
	_ = writer.WriteField("sourceHash", plan.SourceHash)
	if branch != "" {
		_ = writer.WriteField("branch", branch)
	}
	_ = writer.WriteField("commitSha", os.Getenv("GITHUB_SHA"))
	_ = writer.WriteField("workflowRunId", os.Getenv("GITHUB_RUN_ID"))

	partHeader := make(textproto.MIMEHeader)
	partHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, escapeQuotes(filepath.Base(plan.SourcePath))))
	partHeader.Set("Content-Type", contentTypeForPath(plan.SourcePath))
	part, err := writer.CreatePart(partHeader)
	if err != nil {
		return "", err
	}
	if _, err := part.Write(content); err != nil {
		return "", err
	}
	if err := writer.Close(); err != nil {
		return "", err
	}

	var response hyperlocaliseUploadFileResponse
	uploadBaseURL := c.uploadBaseURL
	if uploadBaseURL == "" {
		uploadBaseURL = c.baseURL
	}
	err = c.doJSONAt(ctx, uploadBaseURL, http.MethodPost, "/v1/files", writer.FormDataContentType(), bytes.NewReader(body.Bytes()), &response)
	if isHyperlocaliseProjectNotNative(err) && uploadBaseURL != c.baseURL {
		// The public API takes uploads for native projects only; the web app's API also takes
		// them for projects linked to another TMS.
		err = c.doJSON(ctx, http.MethodPost, "/v1/files", writer.FormDataContentType(), bytes.NewReader(body.Bytes()), &response)
	}
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(response.File.ID) == "" {
		return "", fmt.Errorf("upload response did not include file id")
	}
	return response.File.ID, nil
}

// downloadTranslationExport downloads a file's translations for a locale, written into the
// stored source file in its own format.
func (c *hyperlocaliseAPIClient) downloadTranslationExport(ctx context.Context, projectID, sourcePath, locale string) ([]byte, error) {
	return c.downloadTranslationExportWithOptions(ctx, projectID, sourcePath, locale, hyperlocaliseDownloadOptions{})
}

// downloadTranslationExportWithOptions downloads a file's translations for a locale with the
// export options: branch, approved-only, and leaving out untranslated strings or files.
func (c *hyperlocaliseAPIClient) downloadTranslationExportWithOptions(ctx context.Context, projectID, sourcePath, locale string, options hyperlocaliseDownloadOptions) ([]byte, error) {
	query := url.Values{}
	query.Set("sourcePath", sourcePath)
	query.Set("locale", locale)
	options.apply(query)

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodGet,
		c.baseURL+"/v1/projects/"+url.PathEscape(projectID)+"/translations/download?"+query.Encode(),
		nil,
	)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-api-key", c.apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(body)}
	}

	content, err := io.ReadAll(io.LimitReader(resp.Body, hyperlocaliseMaxDownloadBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > hyperlocaliseMaxDownloadBytes {
		return nil, fmt.Errorf("downloaded translation export exceeds maximum size of %d bytes", hyperlocaliseMaxDownloadBytes)
	}
	return content, nil
}

func (c *hyperlocaliseAPIClient) downloadFileVariant(ctx context.Context, projectID, sourcePath, locale, branch string) ([]byte, error) {
	query := url.Values{}
	query.Set("sourcePath", sourcePath)
	query.Set("locale", locale)
	if branch = strings.TrimSpace(branch); branch != "" {
		query.Set("branch", branch)
	}

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodGet,
		c.baseURL+"/v1/projects/"+url.PathEscape(projectID)+"/files/download?"+query.Encode(),
		nil,
	)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-api-key", c.apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(body)}
	}

	content, err := io.ReadAll(io.LimitReader(resp.Body, hyperlocaliseMaxDownloadBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > hyperlocaliseMaxDownloadBytes {
		return nil, fmt.Errorf("downloaded file variant exceeds maximum size of %d bytes", hyperlocaliseMaxDownloadBytes)
	}
	return content, nil
}

func (c *hyperlocaliseAPIClient) doJSON(ctx context.Context, method, path, contentType string, body io.Reader, out any) error {
	return c.doJSONAt(ctx, c.baseURL, method, path, contentType, body, out)
}

func (c *hyperlocaliseAPIClient) doJSONAt(ctx context.Context, baseURL, method, path, contentType string, body io.Reader, out any) error {
	req, err := http.NewRequestWithContext(ctx, method, baseURL+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("x-api-key", c.apiKey)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return &hyperlocaliseAPIError{StatusCode: resp.StatusCode, Body: string(body)}
	}
	if out == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("decode hyperlocalise response: %w", err)
	}
	return nil
}

func writeFileAtomic(path string, content []byte) error {
	return atomicfile.WriteFile(path, content, atomicfile.Options{CreateDirs: true})
}

func writeHyperlocalisePushReport(w io.Writer, report hyperlocalisePushReport, output string) error {
	switch strings.ToLower(strings.TrimSpace(output)) {
	case "", "text":
		_, err := fmt.Fprintf(
			w,
			"action=%s complete=%t planned_files=%d uploaded_files=%d failed_items=%d dry_run=%t\n",
			report.Action,
			report.Complete,
			report.PlannedFiles,
			report.UploadedFiles,
			report.FailedItems,
			report.DryRun,
		)
		if err != nil {
			return err
		}
		if err := writeHyperlocaliseTranslationImportLines(w, report.Translations); err != nil {
			return err
		}
		return writeHyperlocaliseWarningLines(w, report.Warnings)
	case "json":
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(report)
	case "md", "markdown":
		_, err := fmt.Fprintf(
			w,
			"## Hyperlocalise Push\n\n- Complete: `%t`\n- Planned files: `%d`\n- Uploaded files: `%d`\n- Failed items: `%d`\n",
			report.Complete,
			report.PlannedFiles,
			report.UploadedFiles,
			report.FailedItems,
		)
		return err
	default:
		return fmt.Errorf("unsupported output format %q", output)
	}
}

func writeHyperlocalisePullReport(w io.Writer, report hyperlocalisePullReport, output string) error {
	switch strings.ToLower(strings.TrimSpace(output)) {
	case "", "text":
		_, err := fmt.Fprintf(
			w,
			"action=%s complete=%t planned_files=%d downloaded=%d skipped=%d missing=%d dry_run=%t\n",
			report.Action,
			report.Complete,
			report.PlannedFiles,
			report.Downloaded,
			report.Skipped,
			report.Missing,
			report.DryRun,
		)
		if err != nil {
			return err
		}
		for _, item := range report.Untranslated {
			if _, err := fmt.Fprintf(w, "untranslated: %s\n", item); err != nil {
				return err
			}
		}
		for _, item := range report.Failures {
			if _, err := fmt.Fprintf(w, "failed: %s\n", item); err != nil {
				return err
			}
		}
		return writeHyperlocaliseWarningLines(w, report.Warnings)
	case "json":
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(report)
	case "md", "markdown":
		_, err := fmt.Fprintf(
			w,
			"## Hyperlocalise Pull\n\n- Complete: `%t`\n- Planned files: `%d`\n- Downloaded: `%d`\n- Skipped: `%d`\n- Missing: `%d`\n- Untranslated: `%d`\n- Failed: `%d`\n",
			report.Complete,
			report.PlannedFiles,
			report.Downloaded,
			report.Skipped,
			report.Missing,
			len(report.Untranslated),
			report.Failed,
		)
		if err != nil {
			return err
		}
		for _, item := range report.Failures {
			if _, err := fmt.Fprintf(w, "  - Failed: `%s`\n", item); err != nil {
				return err
			}
		}
		return nil
	default:
		return fmt.Errorf("unsupported output format %q", output)
	}
}

func contentTypeForPath(path string) string {
	if strings.EqualFold(filepath.Ext(path), ".ts") {
		return "text/xml"
	}
	if contentType := mime.TypeByExtension(filepath.Ext(path)); contentType != "" {
		return contentType
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".md", ".mdx":
		return "text/markdown"
	case ".adoc", ".asciidoc", ".asc":
		return "text/asciidoc"
	case ".po", ".pot", ".strings", ".stringsdict", ".ftl", ".properties", ".ini", ".sbv":
		return "text/plain"
	case ".toml":
		return "application/toml"
	case ".tsv":
		return "text/tab-separated-values"
	case ".svg":
		return "image/svg+xml"
	case ".srt":
		return "application/x-subrip"
	case ".vtt":
		return "text/vtt"
	case ".xcstrings":
		return "application/json"
	default:
		return "application/octet-stream"
	}
}

func escapeQuotes(value string) string {
	return strings.ReplaceAll(value, `"`, `\"`)
}

func writeHyperlocaliseWarningLines(w io.Writer, warnings []string) error {
	for _, warning := range warnings {
		if _, err := fmt.Fprintf(w, "warning: %s\n", warning); err != nil {
			return err
		}
	}
	return nil
}
