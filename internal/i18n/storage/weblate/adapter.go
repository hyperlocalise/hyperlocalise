// Package weblate syncs translations with Weblate, on hosted.weblate.org or on a server of one's own.
// See https://docs.weblate.org/en/latest/api.html.
package weblate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

const (
	AdapterName         = "weblate"
	defaultTokenEnvName = "WEBLATE_API_TOKEN"
	defaultServerURL    = "https://hosted.weblate.org"

	stateTranslated = 20
	stateReadOnly   = 100
)

type Config struct {
	ServerURL string `json:"serverURL,omitempty"`
	// Project and Component are the names in the component's address. A component in a category is
	// "category/component".
	Project         string            `json:"project"`
	Component       string            `json:"component"`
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
		return nil, fmt.Errorf("weblate config: %w", err)
	}
	return newAdapter(cfg), nil
}

func newAdapter(cfg Config) *Adapter {
	header := http.Header{"Authorization": {"Token " + cfg.APIToken}, "Accept": {"application/json"}}
	return &Adapter{
		cfg:    cfg,
		client: remote.NewClient(cfg.ServerURL+"/api", header, time.Duration(cfg.TimeoutSeconds)*time.Second),
	}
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
	cfg.Project, cfg.Component = strings.Trim(cfg.Project, "/ "), strings.Trim(cfg.Component, "/ ")
	if cfg.Project == "" || cfg.Component == "" {
		return cfg, fmt.Errorf("project and component are required")
	}
	if cfg.APIToken, err = remote.Token(cfg.APITokenEnv, defaultTokenEnvName); err != nil {
		return cfg, err
	}
	if cfg.TimeoutSeconds <= 0 {
		cfg.TimeoutSeconds = 60
	}
	return cfg, nil
}

func (a *Adapter) Name() string { return AdapterName }

func (a *Adapter) Capabilities() storage.Capabilities { return storage.Capabilities{} }

// component is a Weblate component with the codes of its languages.
type component struct {
	source    string
	languages []string
}

// unit is one string in one language. Its key is Weblate's context.
type unit struct {
	ID      int64    `json:"id"`
	Context string   `json:"context"`
	Source  []string `json:"source"`
	Target  []string `json:"target"`
	State   int      `json:"state"`
}

func (u unit) plural() bool { return len(u.Source) > 1 || len(u.Target) > 1 }

func (a *Adapter) Pull(ctx context.Context, req storage.PullRequest) (storage.PullResult, error) {
	found, err := a.readComponent(ctx)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("weblate pull: %w", err)
	}
	locales := req.Locales
	if len(locales) == 0 {
		locales = a.cfg.TargetLanguages
	}
	if len(locales) == 0 {
		locales = slices.DeleteFunc(slices.Clone(found.languages), func(code string) bool { return code == found.source })
	}
	codes, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, found.languages)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("weblate pull: %w", err)
	}

	now := time.Now().UTC()
	var warnings remote.Warnings
	entries := []storage.Entry{}
	for _, locale := range slices.Sorted(maps.Keys(codes)) {
		units, err := a.readUnits(ctx, codes[locale])
		if err != nil {
			return storage.PullResult{}, fmt.Errorf("weblate pull %s: %w", locale, err)
		}
		for key, item := range units {
			if !remote.HasPrefix(key, req.KeyPrefixes) {
				continue
			}
			if item.plural() {
				warnings.Add("weblate_plural", "not pulled, because Weblate has a text for each plural form and sync has one for each key")
				continue
			}
			if len(item.Target) == 0 || strings.TrimSpace(item.Target[0]) == "" {
				continue
			}
			entries = append(entries, storage.Entry{
				Key:        key,
				Locale:     locale,
				Value:      item.Target[0],
				Provenance: storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated, UpdatedAt: now},
				Remote:     storage.RemoteMeta{Adapter: AdapterName, Revision: strconv.FormatInt(item.ID, 10)},
			})
		}
	}
	slices.SortFunc(entries, func(a, b storage.Entry) int { return remote.CompareIDs(a.ID(), b.ID()) })
	return storage.PullResult{
		Snapshot: storage.CatalogSnapshot{Entries: entries, RetrievedAt: &now},
		Warnings: warnings.List(),
	}, nil
}

// Push changes the translations of strings that Weblate has. It first adds the other strings to the
// source language, which gives them to every language.
func (a *Adapter) Push(ctx context.Context, req storage.PushRequest) (storage.PushResult, error) {
	byLocale, skipped := remote.Usable(req.Entries)
	result := storage.PushResult{Skipped: skipped}
	if len(byLocale) == 0 {
		return result, nil
	}
	found, err := a.readComponent(ctx)
	if err != nil {
		return result, fmt.Errorf("weblate push: %w", err)
	}
	locales := slices.Sorted(maps.Keys(byLocale))
	codes, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, found.languages)
	if err != nil {
		return result, fmt.Errorf("weblate push: %w", err)
	}

	push := pusher{adapter: a, source: found.source, unaddable: map[string]bool{}, result: &result}
	for _, locale := range locales {
		if err := push.locale(ctx, codes[locale], byLocale[locale]); err != nil {
			err = fmt.Errorf("weblate push %s: %w", locale, err)
			result.Warnings = push.warnings.List()
			return result, err
		}
	}
	result.Warnings = push.warnings.List()
	slices.SortFunc(result.Applied, remote.CompareIDs)
	slices.SortFunc(result.Skipped, remote.CompareIDs)
	if len(result.Applied) == 0 && push.refusal != nil {
		return result, fmt.Errorf("weblate push: %w", push.refusal)
	}
	return result, nil
}

type pusher struct {
	adapter  *Adapter
	source   string
	warnings remote.Warnings
	// unaddable has the keys that Weblate refused to add.
	unaddable map[string]bool
	// refusal is the first answer that said no to a string.
	refusal error
	result  *storage.PushResult
}

func (p *pusher) skip(entry storage.Entry, code, message string) {
	p.warnings.Add(code, message)
	p.result.Skipped = append(p.result.Skipped, entry.ID())
}

func (p *pusher) locale(ctx context.Context, code string, entries []storage.Entry) error {
	units, err := p.adapter.readUnits(ctx, code)
	if err != nil {
		return err
	}
	added := false
	for _, entry := range entries {
		if _, exists := units[entry.Key]; exists || p.unaddable[entry.Key] || strings.TrimSpace(entry.Source) == "" {
			continue
		}
		err := p.adapter.addUnit(ctx, p.source, entry.Key, entry.Source)
		if remote.HasStatus(err, http.StatusBadRequest, http.StatusForbidden) {
			p.refuse(err)
			p.unaddable[entry.Key] = true
			if remote.HasStatus(err, http.StatusForbidden) {
				// Nobody may add strings here, so don't ask again for each of them.
				for _, other := range entries {
					p.unaddable[other.Key] = true
				}
				break
			}
			continue
		}
		if err != nil {
			return err
		}
		added = true
	}
	if added {
		if units, err = p.adapter.readUnits(ctx, code); err != nil {
			return err
		}
	}

	for _, entry := range entries {
		item, exists := units[entry.Key]
		switch {
		case !exists && strings.TrimSpace(entry.Source) == "":
			p.skip(entry, "weblate_missing_source_text", "not added to Weblate, because the source locale file does not have them")
			continue
		case !exists:
			reason := "Weblate did not show them after they were added"
			if p.refusal != nil {
				reason = p.refusal.Error()
			}
			p.skip(entry, "weblate_string_not_added", "not added. Turn on \"Manage strings\" and \"Edit base file\" in the component, or add them in its repository. Weblate said: "+reason)
			continue
		case item.plural():
			p.skip(entry, "weblate_plural", "not sent, because Weblate has a text for each plural form and sync has one for each key")
			continue
		case item.State == stateReadOnly:
			p.skip(entry, "weblate_read_only", "not sent, because they are read-only in Weblate")
			continue
		}
		if entry.Source != "" && item.Source[0] != entry.Source {
			p.warnings.Add("weblate_source_differs", "the source text in Weblate is not the one in your source file. Sync only sends translations, so change it in Weblate or its repository")
		}
		err := p.adapter.translate(ctx, item.ID, entry.Value)
		if remote.HasStatus(err, http.StatusBadRequest, http.StatusForbidden) {
			p.refuse(err)
			p.skip(entry, "weblate_refused", "refused by Weblate: "+err.Error())
			continue
		}
		if err != nil {
			return err
		}
		p.result.Applied = append(p.result.Applied, entry.ID())
	}
	return nil
}

func (p *pusher) refuse(err error) {
	if p.refusal == nil {
		p.refusal = err
	}
}

func (a *Adapter) readComponent(ctx context.Context) (component, error) {
	path := a.path("components")
	var settings struct {
		Template       string `json:"template"`
		SourceLanguage struct {
			Code string `json:"code"`
		} `json:"source_language"`
	}
	if err := a.client.JSON(ctx, http.MethodGet, path, nil, &settings); err != nil {
		return component{}, fmt.Errorf("read component %s/%s: %w", a.cfg.Project, a.cfg.Component, err)
	}
	if settings.Template == "" {
		return component{}, fmt.Errorf("component %s/%s has no monolingual base language file, so its strings have no keys to sync by", a.cfg.Project, a.cfg.Component)
	}
	found := component{source: settings.SourceLanguage.Code}
	type translation struct {
		Language struct {
			Code string `json:"code"`
		} `json:"language"`
	}
	err := readPages(ctx, a.client, path+"translations/?page_size=1000", func(item translation) {
		found.languages = append(found.languages, item.Language.Code)
	})
	if err != nil {
		return component{}, fmt.Errorf("read languages: %w", err)
	}
	return found, nil
}

func (a *Adapter) readUnits(ctx context.Context, code string) (map[string]unit, error) {
	units := map[string]unit{}
	path := a.path("translations") + url.PathEscape(code) + "/units/?page_size=1000"
	err := readPages(ctx, a.client, path, func(item unit) {
		if item.Context != "" && len(item.Source) > 0 {
			units[item.Context] = item
		}
	})
	if err != nil {
		return nil, fmt.Errorf("read strings: %w", err)
	}
	return units, nil
}

func (a *Adapter) addUnit(ctx context.Context, sourceCode, key, text string) error {
	path := a.path("translations") + url.PathEscape(sourceCode) + "/units/"
	body := map[string]any{"key": key, "value": []string{text}}
	if err := a.client.JSON(ctx, http.MethodPost, path, body, nil); err != nil {
		return fmt.Errorf("add %q: %w", key, err)
	}
	return nil
}

func (a *Adapter) translate(ctx context.Context, id int64, text string) error {
	body := map[string]any{"state": stateTranslated, "target": []string{text}}
	if err := a.client.JSON(ctx, http.MethodPatch, fmt.Sprintf("/units/%d/", id), body, nil); err != nil {
		return fmt.Errorf("translate string %d: %w", id, err)
	}
	return nil
}

// path starts the address of the component in a collection. Weblate wants the slash of a category
// escaped twice.
func (a *Adapter) path(collection string) string {
	name := url.PathEscape(url.PathEscape(a.cfg.Component))
	return "/" + collection + "/" + url.PathEscape(a.cfg.Project) + "/" + name + "/"
}

// readPages calls add for each item of a list. Weblate will stop to count pages, so this only follows
// the addresses that it gives.
func readPages[T any](ctx context.Context, client *remote.Client, path string, add func(T)) error {
	seen := map[string]bool{}
	for path != "" {
		if seen[path] {
			return errors.New("the server repeats a page")
		}
		seen[path] = true
		var page struct {
			Next    string `json:"next"`
			Results []T    `json:"results"`
		}
		if err := client.JSON(ctx, http.MethodGet, path, nil, &page); err != nil {
			return err
		}
		for _, item := range page.Results {
			add(item)
		}
		next, err := client.NextPath(page.Next)
		if err != nil {
			return err
		}
		path = next
	}
	return nil
}
