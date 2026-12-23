package phrase

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// ProjectListItem is one Phrase Strings project.
type ProjectListItem struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Slug       string `json:"slug,omitempty"`
	MainFormat string `json:"main_format,omitempty"`
}

// ProjectInput identifies a Phrase Strings project and the token used to read it.
type ProjectInput struct {
	ProjectID string
	APIToken  string
	Branch    string
}

// ProjectStatusInput selects the locales to report. No locales means every project locale.
type ProjectStatusInput struct {
	ProjectInput
	Locales []string
}

// LocaleProgress is the translation progress of one locale.
type LocaleProgress struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	Code               string `json:"code"`
	KeysTotal          int    `json:"keys_total"`
	KeysUntranslated   int    `json:"keys_untranslated"`
	Unverified         int    `json:"translations_unverified"`
	WordsTotal         int    `json:"words_total"`
	WordsMissing       int    `json:"words_missing"`
	TranslationPercent int    `json:"translation_percent"`
}

// Complete reports whether every key is translated and no translation is unverified.
func (p LocaleProgress) Complete() bool {
	return p.KeysUntranslated == 0 && p.Unverified == 0
}

// Branch is a Phrase Strings branch.
type Branch struct {
	Name      string `json:"name"`
	State     string `json:"state,omitempty"`
	CreatedAt string `json:"created_at,omitempty"`
	MergedAt  string `json:"merged_at,omitempty"`
}

// KeyListInput filters the keys listed from a project with Phrase's q syntax.
type KeyListInput struct {
	ProjectInput
	Query string
}

// KeyListItem is one translation key without its translations.
type KeyListItem struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description,omitempty"`
	Plural      bool     `json:"plural"`
	Tags        []string `json:"tags,omitempty"`
}

func (in ProjectInput) validate(action string) error {
	if strings.TrimSpace(in.ProjectID) == "" {
		return fmt.Errorf("%s: project id is required", action)
	}
	return requirePhraseToken(action, in.APIToken)
}

func (in ProjectInput) path(suffix string) string {
	return "/projects/" + url.PathEscape(strings.TrimSpace(in.ProjectID)) + suffix
}

func (in ProjectInput) branchQuery() url.Values {
	query := url.Values{}
	if branch := strings.TrimSpace(in.Branch); branch != "" {
		query.Set("branch", branch)
	}
	return query
}

func requirePhraseToken(action, token string) error {
	if strings.TrimSpace(token) == "" {
		return fmt.Errorf("%s: api token is required", action)
	}
	return nil
}

// listPages reads page 1, 2, ... of a Phrase Strings collection until a page is not full.
func listPages[T any](ctx context.Context, c *HTTPClient, path, token string, query url.Values) ([]T, error) {
	if query == nil {
		query = url.Values{}
	}
	query.Set("per_page", strconv.Itoa(defaultPageSize))
	out := make([]T, 0)
	for page := 1; ; page++ {
		query.Set("page", strconv.Itoa(page))
		var items []T
		if err := c.doJSON(ctx, http.MethodGet, path+"?"+query.Encode(), strings.TrimSpace(token), nil, &items); err != nil {
			return nil, err
		}
		out = append(out, items...)
		if len(items) < defaultPageSize {
			return out, nil
		}
	}
}

// ListProjects returns every project the token can read.
func (c *HTTPClient) ListProjects(ctx context.Context, token string) ([]ProjectListItem, error) {
	const action = "phrase projects list"
	if err := requirePhraseToken(action, token); err != nil {
		return nil, err
	}
	projects, err := listPages[ProjectListItem](ctx, c, "/projects", token, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return projects, nil
}

// GetProjectStatus returns translation progress per locale. Phrase only returns statistics for
// one locale at a time, so this sends one request per locale.
func (c *HTTPClient) GetProjectStatus(ctx context.Context, in ProjectStatusInput) ([]LocaleProgress, error) {
	const action = "phrase status"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	refs, err := c.ListLocales(ctx, LocaleListInput(in.ProjectInput))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	refs, err = selectLocales(refs, in.Locales)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}

	out := make([]LocaleProgress, 0, len(refs))
	for _, ref := range refs {
		var details struct {
			Statistics *struct {
				KeysTotal        int `json:"keys_total_count"`
				KeysUntranslated int `json:"keys_untranslated_count"`
				Unverified       int `json:"translations_unverified_count"`
				WordsTotal       int `json:"words_total_count"`
				WordsMissing     int `json:"missing_words_count"`
			} `json:"statistics"`
		}
		path := in.path("/locales/" + url.PathEscape(ref.ID))
		if query := in.branchQuery().Encode(); query != "" {
			path += "?" + query
		}
		if err := c.doJSON(ctx, http.MethodGet, path, strings.TrimSpace(in.APIToken), nil, &details); err != nil {
			return nil, fmt.Errorf("%s: %w", action, err)
		}
		stats := details.Statistics
		if stats == nil {
			return nil, fmt.Errorf("%s: response for locale %s has no statistics", action, ref.Name)
		}
		progress := LocaleProgress{
			ID: ref.ID, Name: ref.Name, Code: ref.Code,
			KeysTotal: stats.KeysTotal, KeysUntranslated: stats.KeysUntranslated, Unverified: stats.Unverified,
			WordsTotal: stats.WordsTotal, WordsMissing: stats.WordsMissing,
		}
		if stats.KeysTotal > 0 {
			progress.TranslationPercent = (stats.KeysTotal - stats.KeysUntranslated) * 100 / stats.KeysTotal
		}
		out = append(out, progress)
	}
	return out, nil
}

// selectLocales keeps the locales named by ID, name or code, and fails on a name that matches none.
func selectLocales(refs []LocaleRef, requested []string) ([]LocaleRef, error) {
	if len(requested) == 0 {
		return refs, nil
	}
	out := make([]LocaleRef, 0, len(requested))
	for _, value := range requested {
		idx := slices.IndexFunc(refs, func(ref LocaleRef) bool {
			return value == ref.ID || strings.EqualFold(value, ref.Name) || strings.EqualFold(value, ref.Code)
		})
		if idx < 0 {
			return nil, fmt.Errorf("locale %q not found in the project", value)
		}
		if !slices.Contains(out, refs[idx]) {
			out = append(out, refs[idx])
		}
	}
	return out, nil
}

// ListBranches returns every branch in the project.
func (c *HTTPClient) ListBranches(ctx context.Context, in ProjectInput) ([]Branch, error) {
	const action = "phrase branches list"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	branches, err := listPages[Branch](ctx, c, in.path("/branches"), in.APIToken, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return branches, nil
}

// CreateBranch creates the branch named by in.Branch, from base when it is set.
func (c *HTTPClient) CreateBranch(ctx context.Context, in ProjectInput, base string) (Branch, error) {
	const action = "phrase branches create"
	if err := in.validate(action); err != nil {
		return Branch{}, err
	}
	payload := map[string]string{"name": strings.TrimSpace(in.Branch)}
	if payload["name"] == "" {
		return Branch{}, fmt.Errorf("%s: name is required", action)
	}
	if base = strings.TrimSpace(base); base != "" {
		payload["base"] = base
	}
	var branch Branch
	if err := c.doJSON(ctx, http.MethodPost, in.path("/branches"), strings.TrimSpace(in.APIToken), payload, &branch); err != nil {
		return Branch{}, fmt.Errorf("%s: %w", action, err)
	}
	return branch, nil
}

// DeleteBranch deletes the branch named by in.Branch.
func (c *HTTPClient) DeleteBranch(ctx context.Context, in ProjectInput) error {
	const action = "phrase branches delete"
	if err := in.validate(action); err != nil {
		return err
	}
	name := strings.TrimSpace(in.Branch)
	if name == "" {
		return fmt.Errorf("%s: name is required", action)
	}
	if err := c.doJSON(ctx, http.MethodDelete, in.path("/branches/"+url.PathEscape(name)), strings.TrimSpace(in.APIToken), nil, nil); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// ListProjectKeys returns the keys that match the query.
func (c *HTTPClient) ListProjectKeys(ctx context.Context, in KeyListInput) ([]KeyListItem, error) {
	const action = "phrase keys list"
	if err := in.validate(action); err != nil {
		return nil, err
	}
	query := in.branchQuery()
	if q := strings.TrimSpace(in.Query); q != "" {
		query.Set("q", q)
	}
	keys, err := listPages[KeyListItem](ctx, c, in.path("/keys"), in.APIToken, query)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return keys, nil
}
