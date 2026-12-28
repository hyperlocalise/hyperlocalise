// Package tolgee syncs translations with Tolgee, on app.tolgee.io or on a server of one's own. See
// https://docs.tolgee.io/api.
package tolgee

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

const (
	AdapterName         = "tolgee"
	defaultTokenEnvName = "TOLGEE_API_KEY"
	defaultServerURL    = "https://app.tolgee.io"

	// personalTokenPrefix starts a token of a person, who can have many projects. A project API key
	// belongs to one project.
	personalTokenPrefix = "tgpat_"

	// keysPerRequest keeps one import, which Tolgee saves in one transaction, small.
	keysPerRequest = 1000
)

type Config struct {
	ServerURL string `json:"serverURL,omitempty"`
	ProjectID string `json:"projectID,omitempty"`
	// Namespace and Branch are Tolgee's own ways to split a project. Empty means its default ones.
	Namespace       string            `json:"namespace,omitempty"`
	Branch          string            `json:"branch,omitempty"`
	APIToken        string            `json:"-"`
	APITokenEnv     string            `json:"apiTokenEnv,omitempty"`
	TargetLanguages []string          `json:"targetLanguages,omitempty"`
	LocaleMapping   map[string]string `json:"localeMapping,omitempty"`
	TimeoutSeconds  int               `json:"timeoutSeconds,omitempty"`
}

type Adapter struct {
	cfg    Config
	client *remote.Client
}

func New(raw json.RawMessage) (storage.StorageAdapter, error) {
	cfg, err := ParseConfig(raw)
	if err != nil {
		return nil, fmt.Errorf("tolgee config: %w", err)
	}
	return newAdapter(cfg), nil
}

func newAdapter(cfg Config) *Adapter {
	base := cfg.ServerURL + "/v2/projects"
	if cfg.ProjectID != "" {
		base += "/" + url.PathEscape(cfg.ProjectID)
	}
	header := http.Header{"X-Api-Key": {cfg.APIToken}, "Accept": {"application/json"}}
	return &Adapter{cfg: cfg, client: remote.NewClient(base, header, time.Duration(cfg.TimeoutSeconds)*time.Second)}
}

func ParseConfig(raw json.RawMessage) (Config, error) {
	var cfg Config
	if err := remote.DecodeConfig(raw, &cfg); err != nil {
		return cfg, err
	}
	var err error
	if cfg.ServerURL, err = remote.ServerURL(cfg.ServerURL, defaultServerURL); err != nil {
		return cfg, err
	}
	if cfg.APIToken, err = remote.Token(cfg.APITokenEnv, defaultTokenEnvName); err != nil {
		return cfg, err
	}
	cfg.ProjectID = strings.TrimSpace(cfg.ProjectID)
	if cfg.ProjectID == "" && strings.HasPrefix(cfg.APIToken, personalTokenPrefix) {
		return cfg, fmt.Errorf("projectID is required with a personal access token")
	}
	if cfg.TimeoutSeconds <= 0 {
		cfg.TimeoutSeconds = 60
	}
	return cfg, nil
}

func (a *Adapter) Name() string { return AdapterName }

func (a *Adapter) Capabilities() storage.Capabilities { return storage.Capabilities{} }

type language struct {
	Tag  string `json:"tag"`
	Base bool   `json:"base"`
}

type importTranslation struct {
	Text       string `json:"text"`
	Resolution string `json:"resolution"`
}

type importKey struct {
	Name         string                       `json:"name"`
	Namespace    string                       `json:"namespace,omitempty"`
	Translations map[string]importTranslation `json:"translations"`
}

type importRequest struct {
	Keys                      []importKey `json:"keys"`
	Branch                    string      `json:"branch,omitempty"`
	OverrideMode              string      `json:"overrideMode"`
	ErrorOnUnresolvedConflict bool        `json:"errorOnUnresolvedConflict"`
}

type importResult struct {
	UnresolvedConflicts []struct {
		KeyName  string `json:"keyName"`
		Language string `json:"language"`
	} `json:"unresolvedConflicts"`
}

func (a *Adapter) Pull(ctx context.Context, req storage.PullRequest) (storage.PullResult, error) {
	languages, err := a.languages(ctx)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("tolgee pull: %w", err)
	}
	locales := req.Locales
	if len(locales) == 0 {
		locales = a.cfg.TargetLanguages
	}
	if len(locales) == 0 {
		for _, item := range languages {
			if !item.Base {
				locales = append(locales, item.Tag)
			}
		}
	}
	tags, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, tagsOf(languages))
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("tolgee pull: %w", err)
	}
	texts, err := a.texts(ctx, slices.Collect(maps.Values(tags)))
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("tolgee pull: %w", err)
	}

	now := time.Now().UTC()
	entries := []storage.Entry{}
	for locale, tag := range tags {
		for key, text := range texts[tag] {
			if strings.TrimSpace(text) == "" || !remote.HasPrefix(key, req.KeyPrefixes) {
				continue
			}
			entries = append(entries, storage.Entry{
				Key:        key,
				Locale:     locale,
				Value:      text,
				Provenance: storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated, UpdatedAt: now},
				Remote:     storage.RemoteMeta{Adapter: AdapterName},
			})
		}
	}
	slices.SortFunc(entries, func(a, b storage.Entry) int { return remote.CompareIDs(a.ID(), b.ID()) })
	return storage.PullResult{Snapshot: storage.CatalogSnapshot{Entries: entries, RetrievedAt: &now}}, nil
}

// Push saves translations, and makes the keys that Tolgee doesn't have. A key without a text in the
// base language also gets the source text, so that translators can see what they translate.
func (a *Adapter) Push(ctx context.Context, req storage.PushRequest) (storage.PushResult, error) {
	byLocale, skipped := remote.Usable(req.Entries)
	result := storage.PushResult{Skipped: skipped}
	if len(byLocale) == 0 {
		return result, nil
	}
	languages, err := a.languages(ctx)
	if err != nil {
		return result, fmt.Errorf("tolgee push: %w", err)
	}
	tags, err := remote.MatchLocales(slices.Sorted(maps.Keys(byLocale)), a.cfg.LocaleMapping, tagsOf(languages))
	if err != nil {
		return result, fmt.Errorf("tolgee push: %w", err)
	}
	base := ""
	for _, item := range languages {
		if item.Base {
			base = item.Tag
		}
	}
	texts, err := a.texts(ctx, []string{base})
	if err != nil {
		return result, fmt.Errorf("tolgee push: %w", err)
	}

	var warnings remote.Warnings
	keys := map[string]map[string]importTranslation{}
	pushed := map[string][]storage.Entry{}
	for locale, entries := range byLocale {
		for _, entry := range entries {
			if hasOffset(entry.Value) {
				warnings.Add("tolgee_plural_offset", "not sent, because Tolgee drops the offset of an ICU plural")
				result.Skipped = append(result.Skipped, entry.ID())
				continue
			}
			if keys[entry.Key] == nil {
				keys[entry.Key] = map[string]importTranslation{}
			}
			current := texts[base][entry.Key]
			switch {
			case strings.TrimSpace(entry.Source) == "" || hasOffset(entry.Source):
			case current == "":
				if _, exists := keys[entry.Key][base]; !exists {
					keys[entry.Key][base] = importTranslation{Text: entry.Source, Resolution: "OVERRIDE"}
				}
			case a.NormalText(entry.Source) != a.NormalText(current):
				warnings.Add("tolgee_source_differs", "the source text in Tolgee is not the one in your source file. Sync only sends translations, so change it in Tolgee")
			}
			keys[entry.Key][tags[locale]] = importTranslation{Text: entry.Value, Resolution: "OVERRIDE"}
			pushed[entry.Key] = append(pushed[entry.Key], entry)
		}
	}
	result.Warnings = warnings.List()

	for names := range slices.Chunk(slices.Sorted(maps.Keys(keys)), keysPerRequest) {
		body := importRequest{Branch: a.cfg.Branch, OverrideMode: "RECOMMENDED"}
		for _, name := range names {
			body.Keys = append(body.Keys, importKey{Name: name, Namespace: a.cfg.Namespace, Translations: keys[name]})
		}
		var imported importResult
		if err := a.client.JSON(ctx, http.MethodPost, "/single-step-import-resolvable", body, &imported); err != nil {
			return result, fmt.Errorf("tolgee push: save translations: %w", err)
		}
		refused := map[[2]string]bool{}
		for _, conflict := range imported.UnresolvedConflicts {
			refused[[2]string{conflict.KeyName, conflict.Language}] = true
		}
		for _, name := range names {
			for _, entry := range pushed[name] {
				if refused[[2]string{name, tags[entry.Locale]}] {
					result.Conflicts = append(result.Conflicts, storage.Conflict{
						ID:         entry.ID(),
						Reason:     "tolgee_protected_translation",
						LocalValue: entry.Value,
						LocalState: entry.Provenance.State,
					})
					continue
				}
				result.Applied = append(result.Applied, entry.ID())
			}
		}
	}
	slices.SortFunc(result.Applied, remote.CompareIDs)
	slices.SortFunc(result.Skipped, remote.CompareIDs)
	return result, nil
}

func (a *Adapter) languages(ctx context.Context) ([]language, error) {
	var page struct {
		Embedded struct {
			Languages []language `json:"languages"`
		} `json:"_embedded"`
	}
	if err := a.client.JSON(ctx, http.MethodGet, "/languages?size=1000", nil, &page); err != nil {
		return nil, fmt.Errorf("read languages: %w", err)
	}
	return page.Embedded.Languages, nil
}

func tagsOf(languages []language) []string {
	tags := make([]string, 0, len(languages))
	for _, item := range languages {
		tags = append(tags, item.Tag)
	}
	return tags
}

// texts reads the texts of each language by key.
func (a *Adapter) texts(ctx context.Context, tags []string) (map[string]map[string]string, error) {
	texts := map[string]map[string]string{}
	if len(tags) == 0 {
		return texts, nil
	}
	slices.Sort(tags)
	escaped := make([]string, 0, len(tags))
	for _, tag := range tags {
		escaped = append(escaped, url.PathEscape(tag))
	}
	// Without a delimiter the answer is flat. If it is left out, Tolgee splits keys at dots.
	query := url.Values{"structureDelimiter": {""}, "ns": {a.cfg.Namespace}}
	if a.cfg.Branch != "" {
		query.Set("branch", a.cfg.Branch)
	}
	path := "/translations/" + strings.Join(escaped, ",") + "?" + query.Encode()
	if err := a.client.JSON(ctx, http.MethodGet, path, nil, &texts); err != nil {
		return nil, fmt.Errorf("read translations: %w", err)
	}
	return texts, nil
}
