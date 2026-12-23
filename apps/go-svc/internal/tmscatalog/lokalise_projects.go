package tmscatalog

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

// Lokalise projects and the files its keys name, as the web's
// lokalise-provider.ts reads them. Lokalise has no file objects: a file is
// every key that lists the same filename on the same platform.

const (
	lokaliseLocaleParallel = 15
)

var lokalisePlatforms = []string{"web", "ios", "android", "other"}

type lokalise struct {
	api *tmsapi.Lokalise
}

func newLokalise(credentials Credentials, httpClient HTTPDoer) *lokalise {
	return &lokalise{api: tmsapi.NewLokalise(apiConfig(credentials, credentials.BaseURL, httpClient))}
}

type lokaliseProject struct {
	ProjectID       string  `json:"project_id"`
	Name            string  `json:"name"`
	Description     *string `json:"description"`
	ProjectType     *string `json:"project_type"`
	TeamID          *int    `json:"team_id"`
	BaseLanguageID  *int    `json:"base_language_id"`
	BaseLanguageISO *string `json:"base_language_iso"`
}

type lokaliseLanguage struct {
	LangID  int    `json:"lang_id"`
	LangISO string `json:"lang_iso"`
}

type lokaliseKey struct {
	KeyID                  int                      `json:"key_id"`
	Filenames              json.RawMessage          `json:"filenames"`
	IsHidden               bool                     `json:"is_hidden"`
	IsArchived             bool                     `json:"is_archived"`
	ModifiedAt             *string                  `json:"modified_at"`
	TranslationsModifiedAt *string                  `json:"translations_modified_at"`
	Translations           []lokaliseKeyTranslation `json:"translations"`
}

func (l *lokalise) get(ctx context.Context, path string, out any) error {
	return refusedBy("Lokalise", l.api.Get(ctx, path, nil, out))
}

// lokaliseList reads a collection whose items are in field.
func lokaliseList[T any](ctx context.Context, l *lokalise, path, field string, list tmsapi.List) ([]T, error) {
	items, err := tmsapi.LokaliseList[T](ctx, l.api, path, list, field)
	return items, refusedBy("Lokalise", err)
}

func (l *lokalise) ListProjects(ctx context.Context) ([]Project, error) {
	projects, err := lokaliseList[lokaliseProject](ctx, l, "/projects", "projects", tmsapi.List{})
	if err != nil {
		return nil, err
	}
	return mapConcurrent(ctx, projects, lokaliseLocaleParallel, l.projectWithLanguages)
}

func (l *lokalise) GetProject(ctx context.Context, externalID string) (*Project, error) {
	externalID = strings.TrimSpace(externalID)
	if externalID == "" {
		return nil, nil
	}
	var project lokaliseProject
	if err := l.get(ctx, "/projects/"+url.PathEscape(externalID), &project); err != nil {
		var providerErr *ProviderError
		if errors.As(err, &providerErr) && providerErr.Status == http.StatusNotFound {
			return nil, nil
		}
		return nil, err
	}
	out, err := l.projectWithLanguages(ctx, project)
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (l *lokalise) projectWithLanguages(ctx context.Context, project lokaliseProject) (Project, error) {
	projectURL := lokaliseProjectURL(project.ProjectID)
	out := Project{
		ExternalID:    project.ProjectID,
		Name:          project.Name,
		TargetLocales: []string{},
		URL:           &projectURL,
		IsActive:      true,
		Metadata: map[string]any{
			"projectType":    project.ProjectType,
			"teamId":         project.TeamID,
			"description":    project.Description,
			"baseLanguageId": project.BaseLanguageID,
		},
	}
	languages, err := l.languages(ctx, project.ProjectID)
	if err != nil {
		var providerErr *ProviderError
		if errors.As(err, &providerErr) && (providerErr.Status == http.StatusUnauthorized || providerErr.Status == http.StatusForbidden) {
			return Project{}, err
		}
		out.Metadata["syncWarning"] = err.Error()
		return out, nil
	}
	out.SourceLocale = trimmedPtr(project.BaseLanguageISO)
	out.TargetLocales = lokaliseTargets(project.BaseLanguageID, out.SourceLocale, languages)
	return out, nil
}

func (l *lokalise) languages(ctx context.Context, projectID string) ([]lokaliseLanguage, error) {
	return lokaliseList[lokaliseLanguage](ctx, l, "/projects/"+url.PathEscape(projectID)+"/languages", "languages", tmsapi.List{})
}

func lokaliseTargets(baseLanguageID *int, sourceLocale *string, languages []lokaliseLanguage) []string {
	targets := []string{}
	for _, language := range languages {
		switch {
		case baseLanguageID != nil:
			if language.LangID == *baseLanguageID {
				continue
			}
		case sourceLocale != nil:
			if strings.TrimSpace(language.LangISO) == *sourceLocale {
				continue
			}
		default:
			continue
		}
		if iso := strings.TrimSpace(language.LangISO); iso != "" {
			targets = append(targets, iso)
		}
	}
	return targets
}

// ListBranches: the web app lists no Lokalise branches.
func (l *lokalise) ListBranches(context.Context, string) ([]Branch, error) {
	return []Branch{}, nil
}

// ListFiles groups keys by the filename they name per platform.
func (l *lokalise) ListFiles(ctx context.Context, project Project, _ string, _ int) ([]File, error) {
	projectID := strings.TrimSpace(project.ExternalID)
	if projectID == "" {
		return nil, errors.New("lokalise: invalid project id")
	}
	keys, err := l.keys(ctx, projectID, false, 0)
	if err != nil {
		return nil, err
	}
	sourceLocale := project.SourceLocale
	targetLocales := project.TargetLocales
	if sourceLocale == nil || len(targetLocales) == 0 {
		languages, err := l.languages(ctx, projectID)
		if err != nil {
			return nil, err
		}
		baseLanguageID, _ := project.Metadata["baseLanguageId"].(*int)
		if sourceLocale == nil && baseLanguageID != nil {
			for _, language := range languages {
				if language.LangID == *baseLanguageID {
					sourceLocale = stringPtr(language.LangISO)
				}
			}
		}
		if len(targetLocales) == 0 {
			targetLocales = lokaliseTargets(baseLanguageID, sourceLocale, languages)
		}
	}

	type discovered struct {
		platform, filename string
		revision           *string
	}
	order := []string{}
	files := map[string]*discovered{}
	for _, key := range keys {
		revision := firstPtr(key.TranslationsModifiedAt, key.ModifiedAt)
		for _, entry := range lokaliseFilenameEntries(key.Filenames) {
			resourceID := entry[0] + "::" + entry[1]
			if existing, ok := files[resourceID]; ok {
				existing.revision = laterRevision(existing.revision, revision)
				continue
			}
			files[resourceID] = &discovered{platform: entry[0], filename: entry[1], revision: revision}
			order = append(order, resourceID)
		}
	}

	projectURL := lokaliseProjectURL(projectID)
	out := make([]File, 0, len(order))
	for _, resourceID := range order {
		file := files[resourceID]
		out = append(out, File{
			ExternalResourceID: resourceID,
			ResourceType:       "file",
			SourcePath:         lokaliseSourcePath(sourceLocale, file.platform, file.filename),
			DisplayName:        file.filename,
			Format:             inferFormat(file.filename),
			Revision:           file.revision,
			ExternalURL:        &projectURL,
			SyncState:          "synced",
			SourceLocale:       sourceLocale,
			TargetLocales:      targetLocales,
		})
	}
	return out, nil
}

// keys lists a project's keys, up to maxKeys when it is above 0.
func (l *lokalise) keys(ctx context.Context, projectID string, withTranslations bool, maxKeys int) ([]lokaliseKey, error) {
	translations := "0"
	if withTranslations {
		translations = "1"
	}
	keys, err := tmsapi.LokaliseKeys[lokaliseKey](ctx, l.api, tmsapi.LokaliseProject(projectID, ""), tmsapi.List{
		Query: url.Values{"include_translations": {translations}}, StopAfter: maxKeys,
	})
	if err != nil {
		return nil, refusedBy("Lokalise", err)
	}
	if maxKeys > 0 && len(keys) > maxKeys {
		keys = keys[:maxKeys]
	}
	return keys, nil
}

// FileProgress: the web app reads per-file progress from Crowdin only.
func (l *lokalise) FileProgress(context.Context, string, string) ([]FileProgress, error) {
	return []FileProgress{}, nil
}

// HiddenFileIDs: the web app reads hidden files from Crowdin only.
func (l *lokalise) HiddenFileIDs(context.Context, string) ([]string, error) {
	return []string{}, nil
}

// lokaliseFilenameEntries reads a key's filenames, a string for every platform
// or an object per platform, as [platform, filename] pairs.
func lokaliseFilenameEntries(raw json.RawMessage) [][2]string {
	byPlatform := map[string]string{}
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		for _, platform := range lokalisePlatforms {
			byPlatform[platform] = single
		}
	} else {
		_ = json.Unmarshal(raw, &byPlatform)
	}
	entries := [][2]string{}
	for _, platform := range lokalisePlatforms {
		if filename := strings.TrimSpace(byPlatform[platform]); filename != "" {
			entries = append(entries, [2]string{platform, filename})
		}
	}
	return entries
}

func lokaliseSourcePath(sourceLocale *string, platform, filename string) string {
	platform, filename = strings.TrimSpace(platform), strings.TrimSpace(filename)
	if sourceLocale != nil && strings.TrimSpace(*sourceLocale) != "" {
		return "locales/" + strings.TrimSpace(*sourceLocale) + "/" + platform + "/" + filename
	}
	return "files/" + platform + "/" + filename
}

func lokaliseProjectURL(projectID string) string {
	return "https://app.lokalise.com/project/" + encodeURIComponent(projectID) + "/"
}

func inferFormat(filename string) *string {
	dot := strings.LastIndex(filename, ".")
	if dot <= 0 || dot == len(filename)-1 {
		return nil
	}
	return stringPtr(strings.ToLower(filename[dot+1:]))
}

// laterRevision keeps the later of two timestamps, as strings compare for
// Lokalise's fixed "2006-01-02 15:04:05 (Etc/UTC)" format.
func laterRevision(current, next *string) *string {
	if current == nil {
		return next
	}
	if next != nil && *next > *current {
		return next
	}
	return current
}
