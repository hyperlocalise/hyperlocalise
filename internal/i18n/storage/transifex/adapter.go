// Package transifex syncs translations with Transifex through its API v3. See
// https://developers.transifex.com/reference/api-introduction.
package transifex

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

const (
	AdapterName         = "transifex"
	defaultTokenEnvName = "TRANSIFEX_API_TOKEN"

	// The formats of the resources that sync works with. A resource of the first kind comes from a JSON
	// file, one of the second kind only from the API.
	formatJSON     = "KEYVALUEJSON"
	formatFileless = "FILELESS"
)

type Config struct {
	// Organization, Project and Resource are the names in the resource's address.
	Organization    string            `json:"organization"`
	Project         string            `json:"project"`
	Resource        string            `json:"resource"`
	APIToken        string            `json:"-"`
	APITokenEnv     string            `json:"apiTokenEnv,omitempty"`
	TargetLanguages []string          `json:"targetLanguages,omitempty"`
	LocaleMapping   map[string]string `json:"localeMapping,omitempty"`
	TimeoutSeconds  int               `json:"timeoutSeconds,omitempty"`
	PollIntervalMS  int               `json:"pollIntervalMs,omitempty"`
	MaxPolls        int               `json:"maxPolls,omitempty"`
}

type Adapter struct {
	cfg    Config
	client *client
}

func New(raw json.RawMessage) (storage.StorageAdapter, error) {
	cfg, err := ParseConfig(raw)
	if err != nil {
		return nil, fmt.Errorf("transifex config: %w", err)
	}
	return newAdapter(cfg, apiBaseURL), nil
}

func newAdapter(cfg Config, baseURL string) *Adapter {
	return &Adapter{cfg: cfg, client: newClient(cfg, baseURL)}
}

func ParseConfig(raw json.RawMessage) (Config, error) {
	var cfg Config
	if err := remote.DecodeConfig(raw, &cfg); err != nil {
		return cfg, err
	}
	for name, value := range map[string]*string{"organization": &cfg.Organization, "project": &cfg.Project, "resource": &cfg.Resource} {
		*value = strings.TrimSpace(*value)
		if *value == "" || strings.ContainsAny(*value, ":/?#% ") {
			return cfg, fmt.Errorf("%s is required, as it is in the address of the resource", name)
		}
	}
	var err error
	if cfg.APIToken, err = remote.Token(cfg.APITokenEnv, defaultTokenEnvName); err != nil {
		return cfg, err
	}
	if cfg.TimeoutSeconds <= 0 {
		cfg.TimeoutSeconds = 60
	}
	if cfg.PollIntervalMS <= 0 {
		cfg.PollIntervalMS = 1000
	}
	if cfg.MaxPolls <= 0 {
		cfg.MaxPolls = 120
	}
	return cfg, nil
}

func (a *Adapter) Name() string { return AdapterName }

func (a *Adapter) Capabilities() storage.Capabilities { return storage.Capabilities{} }

// catalog reads and writes the translations of a resource in one language.
type catalog interface {
	// read returns the translated texts by key.
	read(ctx context.Context, language string, warnings *remote.Warnings) (map[string]string, error)
	// write returns the keys that it saved. It adds a warning for each of the others.
	write(ctx context.Context, language string, entries []storage.Entry, warnings *remote.Warnings) (map[string]bool, error)
}

func (a *Adapter) open(ctx context.Context) (catalog, []string, error) {
	format, err := a.client.resourceFormat(ctx)
	if err != nil {
		return nil, nil, err
	}
	languages, err := a.client.languages(ctx)
	if err != nil {
		return nil, nil, err
	}
	switch format {
	case formatJSON:
		return &fileCatalog{client: a.client}, languages, nil
	case formatFileless:
		return &stringCatalog{client: a.client}, languages, nil
	default:
		return nil, nil, fmt.Errorf("resource %s has the format %s; sync works with %s (JSON files) and %s", a.cfg.Resource, format, formatJSON, formatFileless)
	}
}

func (a *Adapter) Pull(ctx context.Context, req storage.PullRequest) (storage.PullResult, error) {
	texts, languages, err := a.open(ctx)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("transifex pull: %w", err)
	}
	locales := req.Locales
	if len(locales) == 0 {
		locales = a.cfg.TargetLanguages
	}
	if len(locales) == 0 {
		locales = languages
	}
	codes, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, languages)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("transifex pull: %w", err)
	}

	now := time.Now().UTC()
	var warnings remote.Warnings
	entries := []storage.Entry{}
	for _, locale := range slices.Sorted(maps.Keys(codes)) {
		translations, err := texts.read(ctx, codes[locale], &warnings)
		if err != nil {
			return storage.PullResult{}, fmt.Errorf("transifex pull %s: %w", locale, err)
		}
		for key, text := range translations {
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
	return storage.PullResult{
		Snapshot: storage.CatalogSnapshot{Entries: entries, RetrievedAt: &now},
		Warnings: warnings.List(),
	}, nil
}

func (a *Adapter) Push(ctx context.Context, req storage.PushRequest) (storage.PushResult, error) {
	byLocale, skipped := remote.Usable(req.Entries)
	result := storage.PushResult{Skipped: skipped}
	if len(byLocale) == 0 {
		return result, nil
	}
	texts, languages, err := a.open(ctx)
	if err != nil {
		return result, fmt.Errorf("transifex push: %w", err)
	}
	locales := slices.Sorted(maps.Keys(byLocale))
	codes, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, languages)
	if err != nil {
		return result, fmt.Errorf("transifex push: %w", err)
	}

	var warnings remote.Warnings
	for _, locale := range locales {
		saved, err := texts.write(ctx, codes[locale], byLocale[locale], &warnings)
		result.Warnings = warnings.List()
		for _, entry := range byLocale[locale] {
			switch {
			case saved[entry.Key]:
				result.Applied = append(result.Applied, entry.ID())
			case err == nil:
				result.Skipped = append(result.Skipped, entry.ID())
			}
		}
		if err != nil {
			return result, fmt.Errorf("transifex push %s: %w", locale, err)
		}
	}
	slices.SortFunc(result.Applied, remote.CompareIDs)
	slices.SortFunc(result.Skipped, remote.CompareIDs)
	return result, nil
}
