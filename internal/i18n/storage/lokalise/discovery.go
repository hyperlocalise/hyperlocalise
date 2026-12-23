package lokalise

import (
	"context"
	"fmt"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

var (
	lokaliseListPageLimit = glossaryLanguagePageLimit
	lokaliseListMaxPages  = lokaliseMaxLanguagePages
)

// LocaleListInput identifies a Lokalise project whose languages should be listed.
type LocaleListInput struct {
	ProjectID string
	Branch    string
}

// LocaleListItem is one project language from GET /projects/{id}/languages.
// Official fields only: lang_id, lang_iso, lang_name. There is no is_default.
type LocaleListItem struct {
	LanguageID   int64  `json:"lang_id"`
	LanguageISO  string `json:"lang_iso"`
	LanguageName string `json:"lang_name,omitempty"`
}

// FileListInput lists files in a Lokalise project.
type FileListInput struct {
	ProjectID      string
	Branch         string
	FilterFilename string
}

// FileListItem is one file from GET /projects/{id}/files.
// Keys with no file association use filename __unassigned__ (file_id may be -1).
type FileListItem struct {
	FileID   int64  `json:"file_id"`
	Filename string `json:"filename"`
	KeyCount int    `json:"key_count"`
}

// ListProjectLanguages pages GET /projects/{id}/languages.
func (c *HTTPClient) ListProjectLanguages(ctx context.Context, in LocaleListInput) ([]LocaleListItem, error) {
	if c == nil || c.httpClient == nil {
		return nil, fmt.Errorf("lokalise locales list: client is nil")
	}
	projectID := strings.TrimSpace(in.ProjectID)
	if projectID == "" {
		return nil, fmt.Errorf("lokalise locales list: project id is required")
	}
	if strings.TrimSpace(c.apiToken) == "" {
		return nil, fmt.Errorf("lokalise locales list: api token is required")
	}

	languages, err := listItems[projectLanguage](ctx, c, "lokalise locales list", tmsapi.LokaliseProject(projectID, in.Branch, "languages"),
		lokaliseListPageLimit, nil, "languages", "items", "data")
	if err != nil {
		return nil, err
	}
	out := make([]LocaleListItem, 0, len(languages))
	for _, lang := range languages {
		out = append(out, LocaleListItem{
			LanguageID:   lang.LanguageID,
			LanguageISO:  strings.TrimSpace(lang.LanguageISO),
			LanguageName: strings.TrimSpace(lang.LanguageName),
		})
	}
	return out, nil
}

// ListFiles pages GET /projects/{id}/files.
func (c *HTTPClient) ListFiles(ctx context.Context, in FileListInput) ([]FileListItem, error) {
	if c == nil || c.httpClient == nil {
		return nil, fmt.Errorf("lokalise files list: client is nil")
	}
	projectID := strings.TrimSpace(in.ProjectID)
	if projectID == "" {
		return nil, fmt.Errorf("lokalise files list: project id is required")
	}
	if strings.TrimSpace(c.apiToken) == "" {
		return nil, fmt.Errorf("lokalise files list: api token is required")
	}

	query := url.Values{}
	if filter := strings.TrimSpace(in.FilterFilename); filter != "" {
		query.Set("filter_filename", filter)
	}
	files, err := listItems[FileListItem](ctx, c, "lokalise files list", tmsapi.LokaliseProject(projectID, in.Branch, "files"),
		lokaliseListPageLimit, query, "files", "items", "data")
	if err != nil {
		return nil, err
	}
	out := make([]FileListItem, 0, len(files))
	for _, file := range files {
		out = append(out, FileListItem{
			FileID:   file.FileID,
			Filename: strings.TrimSpace(file.Filename),
			KeyCount: file.KeyCount,
		})
	}
	return out, nil
}
