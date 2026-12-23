package lokalise

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

var (
	lokaliseAdminPageLimit = 100
	lokaliseKeysPageLimit  = 500
)

// ProjectListItem is one project from GET /projects.
type ProjectListItem struct {
	ProjectID       string `json:"project_id"`
	Name            string `json:"name"`
	TeamID          int64  `json:"team_id,omitempty"`
	BaseLanguageISO string `json:"base_language_iso,omitempty"`
}

// ProjectStatusInput identifies the project whose translation progress should be read.
type ProjectStatusInput struct {
	ProjectID string
	Branch    string
}

// LanguageProgress is the progress of one project language.
type LanguageProgress struct {
	LanguageISO string `json:"language_iso"`
	Progress    int    `json:"progress"`
	WordsToDo   int64  `json:"words_to_do"`
}

// Branch is a Lokalise project branch.
type Branch struct {
	ID   int64  `json:"branch_id"`
	Name string `json:"name"`
}

// KeyListInput filters the keys listed from a project.
type KeyListInput struct {
	ProjectID string
	Branch    string
	// Keys and Filenames are exact matches, as Lokalise defines them.
	Keys      []string
	Filenames []string
}

// KeyListItem is one translation key without its translations.
type KeyListItem struct {
	ID          int64    `json:"key_id"`
	Name        string   `json:"key_name"`
	Description string   `json:"description,omitempty"`
	Filename    string   `json:"filename,omitempty"`
	Platforms   []string `json:"platforms,omitempty"`
	Tags        []string `json:"tags,omitempty"`
	// PlatformNames and PlatformFilenames are set only when the key's platforms differ. Name and
	// Filename then hold the first value.
	PlatformNames     map[string]string `json:"platform_key_names,omitempty"`
	PlatformFilenames map[string]string `json:"platform_filenames,omitempty"`
}

var lokalisePlatforms = []string{"web", "ios", "android", "other"}

// platformValue holds a Lokalise field that is either one string or one string per platform.
type platformValue struct {
	single      string
	perPlatform map[string]string
}

// forPlatforms returns the first value for the key's platforms, and the value of each platform
// when they are not all the same.
func (v platformValue) forPlatforms(platforms []string) (string, map[string]string) {
	if v.perPlatform == nil {
		return v.single, nil
	}
	if len(platforms) == 0 {
		platforms = lokalisePlatforms
	}
	first, differs := "", false
	values := make(map[string]string, len(platforms))
	for _, platform := range lokalisePlatforms {
		if !slices.Contains(platforms, platform) {
			continue
		}
		value := strings.TrimSpace(v.perPlatform[platform])
		first = firstNonEmpty(first, value)
		values[platform] = value
	}
	for _, value := range values {
		differs = differs || value != first
	}
	if !differs {
		return first, nil
	}
	return first, values
}

func (v *platformValue) UnmarshalJSON(raw []byte) error {
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		*v = platformValue{single: strings.TrimSpace(single)}
		return nil
	}
	var perPlatform map[string]string
	if err := json.Unmarshal(raw, &perPlatform); err != nil {
		return err
	}
	*v = platformValue{perPlatform: perPlatform}
	return nil
}

func (c *HTTPClient) requireProject(action, projectID string) error {
	if err := c.requireToken(action); err != nil {
		return err
	}
	if strings.TrimSpace(projectID) == "" {
		return fmt.Errorf("%s: project id is required", action)
	}
	return nil
}

func (c *HTTPClient) requireToken(action string) error {
	if c == nil || c.httpClient == nil {
		return fmt.Errorf("%s: client is nil", action)
	}
	if strings.TrimSpace(c.apiToken) == "" {
		return fmt.Errorf("%s: api token is required", action)
	}
	return nil
}

// listOffsetPages calls fetch for page 1, 2, ... until a page is not full.
func listOffsetPages(action string, limit int, fetch func(query url.Values) (int, error)) error {
	for page := 1; page <= lokaliseListMaxPages; page++ {
		count, err := fetch(url.Values{"limit": {strconv.Itoa(limit)}, "page": {strconv.Itoa(page)}})
		if err != nil {
			return fmt.Errorf("%s: %w", action, err)
		}
		if count < limit {
			return nil
		}
	}
	return fmt.Errorf("%s: pagination exceeded %d pages", action, lokaliseListMaxPages)
}

// ListProjects returns every project the token can read.
func (c *HTTPClient) ListProjects(ctx context.Context) ([]ProjectListItem, error) {
	const action = "lokalise projects list"
	if err := c.requireToken(action); err != nil {
		return nil, err
	}
	out := make([]ProjectListItem, 0)
	err := listOffsetPages(action, lokaliseAdminPageLimit, func(query url.Values) (int, error) {
		var resp struct {
			Projects []ProjectListItem `json:"projects"`
		}
		_, err := c.doLokaliseJSON(ctx, http.MethodGet, c.baseURL+"/projects?"+query.Encode(), &resp)
		out = append(out, resp.Projects...)
		return len(resp.Projects), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// GetProjectStatus returns the progress of every language in the project.
func (c *HTTPClient) GetProjectStatus(ctx context.Context, in ProjectStatusInput) ([]LanguageProgress, error) {
	const action = "lokalise status"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return nil, err
	}
	var resp struct {
		Statistics *struct {
			Languages []LanguageProgress `json:"languages"`
		} `json:"statistics"`
	}
	endpoint := c.baseURL + "/projects/" + lokaliseProjectPathSegment(in.ProjectID, in.Branch)
	if _, err := c.doLokaliseJSON(ctx, http.MethodGet, endpoint, &resp); err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	if resp.Statistics == nil {
		return nil, fmt.Errorf("%s: response has no statistics", action)
	}
	return resp.Statistics.Languages, nil
}

func (c *HTTPClient) branchesURL(projectID string) string {
	return c.baseURL + "/projects/" + url.PathEscape(strings.TrimSpace(projectID)) + "/branches"
}

// ListBranches returns every branch in the project.
func (c *HTTPClient) ListBranches(ctx context.Context, projectID string) ([]Branch, error) {
	const action = "lokalise branches list"
	if err := c.requireProject(action, projectID); err != nil {
		return nil, err
	}
	out := make([]Branch, 0)
	err := listOffsetPages(action, lokaliseAdminPageLimit, func(query url.Values) (int, error) {
		var resp struct {
			Branches []Branch `json:"branches"`
		}
		_, err := c.doLokaliseJSON(ctx, http.MethodGet, c.branchesURL(projectID)+"?"+query.Encode(), &resp)
		out = append(out, resp.Branches...)
		return len(resp.Branches), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// CreateBranch creates a project branch.
func (c *HTTPClient) CreateBranch(ctx context.Context, projectID, name string) (Branch, error) {
	const action = "lokalise branches create"
	if err := c.requireProject(action, projectID); err != nil {
		return Branch{}, err
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return Branch{}, fmt.Errorf("%s: name is required", action)
	}
	var resp struct {
		Branch Branch `json:"branch"`
	}
	if _, err := c.doLokaliseJSONBody(ctx, http.MethodPost, c.branchesURL(projectID), map[string]string{"name": name}, &resp); err != nil {
		return Branch{}, fmt.Errorf("%s: %w", action, err)
	}
	return resp.Branch, nil
}

// FindBranch returns the branch with exactly this name.
func (c *HTTPClient) FindBranch(ctx context.Context, projectID, name string) (Branch, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return Branch{}, fmt.Errorf("lokalise branches: name is required")
	}
	branches, err := c.ListBranches(ctx, projectID)
	if err != nil {
		return Branch{}, err
	}
	for _, branch := range branches {
		if branch.Name == name {
			return branch, nil
		}
	}
	return Branch{}, fmt.Errorf("lokalise branch %q not found", name)
}

// DeleteBranch deletes a project branch by ID.
func (c *HTTPClient) DeleteBranch(ctx context.Context, projectID string, branchID int64) error {
	const action = "lokalise branches delete"
	if err := c.requireProject(action, projectID); err != nil {
		return err
	}
	if branchID <= 0 {
		return fmt.Errorf("%s: branch id must be positive", action)
	}
	var resp struct {
		Deleted bool `json:"branch_deleted"`
	}
	if _, err := c.doLokaliseJSON(ctx, http.MethodDelete, c.branchesURL(projectID)+"/"+strconv.FormatInt(branchID, 10), &resp); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	if !resp.Deleted {
		return fmt.Errorf("%s: Lokalise did not delete branch %d", action, branchID)
	}
	return nil
}

// ListProjectKeys returns the keys that match the filters.
func (c *HTTPClient) ListProjectKeys(ctx context.Context, in KeyListInput) ([]KeyListItem, error) {
	const action = "lokalise keys list"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return nil, err
	}
	query := url.Values{"pagination": {"cursor"}, "limit": {strconv.Itoa(lokaliseKeysPageLimit)}}
	if len(in.Keys) > 0 {
		query.Set("filter_keys", strings.Join(in.Keys, ","))
	}
	if len(in.Filenames) > 0 {
		query.Set("filter_filenames", strings.Join(in.Filenames, ","))
	}
	endpoint := c.baseURL + "/projects/" + lokaliseProjectPathSegment(in.ProjectID, in.Branch) + "/keys?"

	out := make([]KeyListItem, 0)
	seen := map[string]struct{}{}
	for {
		var resp struct {
			Keys []struct {
				ID          int64         `json:"key_id"`
				Name        platformValue `json:"key_name"`
				Filenames   platformValue `json:"filenames"`
				Description string        `json:"description"`
				Platforms   []string      `json:"platforms"`
				Tags        []string      `json:"tags"`
			} `json:"keys"`
		}
		cursor, err := c.doLokaliseJSON(ctx, http.MethodGet, endpoint+query.Encode(), &resp)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", action, err)
		}
		for _, key := range resp.Keys {
			item := KeyListItem{ID: key.ID, Description: key.Description, Platforms: key.Platforms, Tags: key.Tags}
			item.Name, item.PlatformNames = key.Name.forPlatforms(key.Platforms)
			item.Filename, item.PlatformFilenames = key.Filenames.forPlatforms(key.Platforms)
			out = append(out, item)
		}
		if cursor == "" {
			return out, nil
		}
		if _, repeated := seen[cursor]; repeated {
			return nil, fmt.Errorf("%s: pagination repeated cursor %q", action, cursor)
		}
		seen[cursor] = struct{}{}
		query.Set("cursor", cursor)
	}
}
