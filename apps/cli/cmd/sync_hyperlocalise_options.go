package cmd

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"github.com/spf13/cobra"
)

// defaultHyperlocalisePullConcurrency is how many files a native pull downloads at once.
const defaultHyperlocalisePullConcurrency = 4

// hyperlocaliseExportFlags are the export options of a native pull or build.
type hyperlocaliseExportFlags struct {
	approvedOnly            bool
	skipUntranslatedStrings bool
	skipUntranslatedFiles   bool
}

// hyperlocaliseDownloadOptions are the query options of a translation download.
type hyperlocaliseDownloadOptions struct {
	Branch                  string
	ApprovedOnly            bool
	SkipUntranslatedStrings bool
	SkipUntranslatedFiles   bool
}

func (o hyperlocaliseDownloadOptions) apply(query url.Values) {
	if branch := strings.TrimSpace(o.Branch); branch != "" {
		query.Set("branch", branch)
	}
	if o.ApprovedOnly {
		query.Set("approvedOnly", strconv.FormatBool(true))
	}
	if o.SkipUntranslatedStrings {
		query.Set("skipUntranslatedStrings", strconv.FormatBool(true))
	}
	if o.SkipUntranslatedFiles {
		query.Set("skipUntranslatedFiles", strconv.FormatBool(true))
	}
}

func addHyperlocaliseBranchFlag(cmd *cobra.Command, branch *string) {
	cmd.Flags().StringVar(branch, "branch", "", "Hyperlocalise version branch to sync (native sync only); empty is main")
}

func addHyperlocaliseExportFlags(cmd *cobra.Command, flags *hyperlocaliseExportFlags) {
	cmd.Flags().BoolVar(&flags.approvedOnly, "approved-only", false, "export only approved translations; other strings count as untranslated (native sync only)")
	cmd.Flags().BoolVar(&flags.skipUntranslatedStrings, "skip-untranslated-strings", false, "leave untranslated strings out of exported files instead of writing source text; JSON, JSONC and YAML only (native sync only)")
	cmd.Flags().BoolVar(&flags.skipUntranslatedFiles, "skip-untranslated-files", false, "skip files with no translated strings instead of writing them (native sync only)")
}

// localeMapping returns the project's localeCodeMapping merged with locales.mapping, which
// wins. It is fetched once per runtime.
func (rt *hyperlocaliseSyncRuntime) localeMapping(ctx context.Context) (map[string]string, error) {
	if rt.mergedLocaleMapping != nil {
		return rt.mergedLocaleMapping, nil
	}
	merged := map[string]string{}
	if rt.fetchProjectLocaleMapping {
		projectMapping, err := rt.client.getProjectLocaleMapping(ctx, rt.projectID)
		if err != nil {
			return nil, fmt.Errorf("load project locale mapping: %w", err)
		}
		for locale, code := range projectMapping {
			code = strings.TrimSpace(code)
			if code == "" {
				continue
			}
			// The server mapping names folders and files: reject codes such as ".." that
			// would write outside the locale folder.
			if err := config.ValidateLocaleMappingCode(code); err != nil {
				return nil, fmt.Errorf("project locale mapping for %q: %w", locale, err)
			}
			merged[locale] = code
		}
	}
	if rt.cfg != nil {
		for locale, code := range rt.cfg.Locales.Mapping {
			if strings.TrimSpace(code) != "" {
				merged[locale] = strings.TrimSpace(code)
			}
		}
	}
	rt.mergedLocaleMapping = merged
	return merged, nil
}

// planningLocaleMapping returns the locale mapping for planning target paths. A dry run makes
// no changes, so it must not need working credentials: when the project mapping cannot be
// loaded it falls back to locales.mapping and returns a warning instead of failing.
func (rt *hyperlocaliseSyncRuntime) planningLocaleMapping(ctx context.Context, dryRun bool) (map[string]string, []string, error) {
	mapping, err := rt.localeMapping(ctx)
	if err == nil || !dryRun {
		return mapping, nil, err
	}
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) && !isNetworkError(err) {
		// Invalid server mapping codes and other local errors still fail a dry run.
		return nil, nil, err
	}
	fallback := map[string]string{}
	if rt.cfg != nil {
		for locale, code := range rt.cfg.Locales.Mapping {
			if code = strings.TrimSpace(code); code != "" {
				fallback[locale] = code
			}
		}
	}
	warning := fmt.Sprintf("dry run: %v; planned with locales.mapping only", err)
	return fallback, []string{warning}, nil
}

// isNetworkError reports whether err is a transport failure rather than an API response.
func isNetworkError(err error) bool {
	var urlErr *url.Error
	return errors.As(err, &urlErr)
}

// getProjectLocaleMapping reads localeCodeMapping from GET /v1/projects/{projectId} on the
// public API. An API without the route, or a project without the field, has no mapping.
func (c *hyperlocaliseAPIClient) getProjectLocaleMapping(ctx context.Context, projectID string) (map[string]string, error) {
	var response struct {
		Project struct {
			LocaleCodeMapping map[string]string `json:"localeCodeMapping"`
		} `json:"project"`
	}
	err := c.doJSONAt(ctx, c.publicBaseURL(), http.MethodGet, "/v1/projects/"+url.PathEscape(projectID), "", nil, &response)
	if err != nil {
		if isHyperlocaliseStatus(err, http.StatusNotFound, http.StatusMethodNotAllowed) && hyperlocaliseAPIErrorCode(err) != "project_not_found" {
			return nil, nil
		}
		return nil, err
	}
	return response.Project.LocaleCodeMapping, nil
}

func (c *hyperlocaliseAPIClient) publicBaseURL() string {
	if c.uploadBaseURL != "" {
		return c.uploadBaseURL
	}
	return c.baseURL
}

func isHyperlocaliseStatus(err error, statuses ...int) bool {
	var apiErr *hyperlocaliseAPIError
	if !errors.As(err, &apiErr) {
		return false
	}
	return slices.Contains(statuses, apiErr.StatusCode)
}

// targetLocaleDirNames lists the target locales and their mapped codes: the directory names
// under which a source glob finds translations rather than sources.
func targetLocaleDirNames(targets []string, mapping map[string]string) []string {
	return pathresolver.LocaleDirNames(targets, mapping)
}
