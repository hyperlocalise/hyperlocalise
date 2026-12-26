// Package pontoon syncs translations with Pontoon, on pontoon.mozilla.org or on a server of one's own.
// See https://pontoon.mozilla.org/docs/dev/api/.
package pontoon

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"mime/multipart"
	"net/http"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

const (
	AdapterName         = "pontoon"
	defaultTokenEnvName = "PONTOON_API_TOKEN"
	defaultServerURL    = "https://pontoon.mozilla.org"

	// uploadTranslations approves what sync sends. uploadSuggestions leaves that to a reviewer.
	uploadTranslations = "translations"
	uploadSuggestions  = "suggestions"
)

type Config struct {
	ServerURL string `json:"serverURL,omitempty"`
	// Project is the name in the project's address, and Resource the path of a JSON file in it.
	Project         string            `json:"project"`
	Resource        string            `json:"resource"`
	UploadAs        string            `json:"uploadAs,omitempty"`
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
		return nil, fmt.Errorf("pontoon config: %w", err)
	}
	return newAdapter(cfg), nil
}

func newAdapter(cfg Config) *Adapter {
	header := http.Header{"Authorization": {"Bearer " + cfg.APIToken}, "Accept": {"application/json"}}
	return &Adapter{cfg: cfg, client: remote.NewClient(cfg.ServerURL, header, time.Duration(cfg.TimeoutSeconds)*time.Second)}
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
	cfg.Project, cfg.Resource = strings.Trim(cfg.Project, "/ "), strings.Trim(cfg.Resource, "/ ")
	if cfg.Project == "" || cfg.Resource == "" {
		return cfg, fmt.Errorf("project and resource are required")
	}
	if !strings.EqualFold(path.Ext(cfg.Resource), ".json") {
		return cfg, fmt.Errorf("resource %q must be a JSON file with a text for each key", cfg.Resource)
	}
	switch cfg.UploadAs {
	case "":
		cfg.UploadAs = uploadTranslations
	case uploadTranslations, uploadSuggestions:
	default:
		return cfg, fmt.Errorf("uploadAs must be %s or %s", uploadTranslations, uploadSuggestions)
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

func (a *Adapter) Pull(ctx context.Context, req storage.PullRequest) (storage.PullResult, error) {
	languages, err := a.languages(ctx)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("pontoon pull: %w", err)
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
		return storage.PullResult{}, fmt.Errorf("pontoon pull: %w", err)
	}

	now := time.Now().UTC()
	var warnings remote.Warnings
	entries := []storage.Entry{}
	for _, locale := range slices.Sorted(maps.Keys(codes)) {
		texts, err := a.download(ctx, codes[locale], &warnings)
		if err != nil {
			return storage.PullResult{}, fmt.Errorf("pontoon pull %s: %w", locale, err)
		}
		for key, text := range texts {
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

// Push uploads one file for each language. Pontoon leaves the strings alone that the file doesn't have.
func (a *Adapter) Push(ctx context.Context, req storage.PushRequest) (storage.PushResult, error) {
	byLocale, skipped := remote.Usable(req.Entries)
	result := storage.PushResult{Skipped: skipped}
	if len(byLocale) == 0 {
		return result, nil
	}
	languages, err := a.languages(ctx)
	if err != nil {
		return result, fmt.Errorf("pontoon push: %w", err)
	}
	locales := slices.Sorted(maps.Keys(byLocale))
	codes, err := remote.MatchLocales(locales, a.cfg.LocaleMapping, languages)
	if err != nil {
		return result, fmt.Errorf("pontoon push: %w", err)
	}

	var warnings remote.Warnings
	for _, locale := range locales {
		err := a.pushLocale(ctx, codes[locale], byLocale[locale], &warnings, &result)
		result.Warnings = warnings.List()
		if err != nil {
			return result, fmt.Errorf("pontoon push %s: %w", locale, err)
		}
	}
	slices.SortFunc(result.Applied, remote.CompareIDs)
	slices.SortFunc(result.Skipped, remote.CompareIDs)
	return result, nil
}

func (a *Adapter) pushLocale(ctx context.Context, code string, entries []storage.Entry, warnings *remote.Warnings, result *storage.PushResult) error {
	texts := make(map[string]string, len(entries))
	for _, entry := range entries {
		texts[entry.Key] = entry.Value
	}
	answer, err := a.upload(ctx, code, texts)
	if err != nil {
		return err
	}
	unknown, failed := topLevel(answer.UndefinedKeys), map[string]bool{}
	for _, check := range answer.FailedChecks {
		if len(check.Key) == 1 {
			failed[check.Key[0]] = true
		}
	}
	saved := func(entry storage.Entry) bool { return !unknown[entry.Key] }
	if a.cfg.UploadAs == uploadTranslations && answer.UndefinedKeysCount > len(answer.UndefinedKeys) {
		// The answer names only the first of many unknown keys, so see which texts arrived.
		current, err := a.download(ctx, code, &remote.Warnings{})
		if err != nil {
			return err
		}
		saved = func(entry storage.Entry) bool { return current[entry.Key] == entry.Value }
	}

	for _, entry := range entries {
		switch {
		case a.cfg.UploadAs == uploadSuggestions:
			// A download has no suggestions, so for sync these are not in Pontoon until someone
			// approves them. Pontoon takes the same suggestion only once.
			result.Skipped = append(result.Skipped, entry.ID())
			switch {
			case unknown[entry.Key]:
				warnMissing(warnings)
			case failed[entry.Key]:
				warnings.Add("pontoon_failed_checks", "not suggested, because they fail Pontoon's checks")
			default:
				warnings.Add("pontoon_suggested", "sent as suggestions. A pull brings them once someone approves them in Pontoon")
			}
		case saved(entry):
			result.Applied = append(result.Applied, entry.ID())
		default:
			result.Skipped = append(result.Skipped, entry.ID())
			warnMissing(warnings)
		}
	}
	return nil
}

func warnMissing(warnings *remote.Warnings) {
	warnings.Add("pontoon_missing_string", "not sent, because the resource in Pontoon does not have them. Pontoon reads new strings from the project's repository")
}

// topLevel returns the keys that are not inside a nested object.
func topLevel(keys [][]string) map[string]bool {
	names := map[string]bool{}
	for _, key := range keys {
		if len(key) == 1 {
			names[key[0]] = true
		}
	}
	return names
}

func (a *Adapter) languages(ctx context.Context) ([]string, error) {
	var project struct {
		Locales []string `json:"locales"`
	}
	address := "/api/v2/projects/" + url.PathEscape(a.cfg.Project) + "/?fields=locales"
	if err := a.client.JSON(ctx, http.MethodGet, address, nil, &project); err != nil {
		return nil, fmt.Errorf("read project %s: %w", a.cfg.Project, err)
	}
	return project.Locales, nil
}

// download reads the texts of a language that are approved, pretranslated or fuzzy.
func (a *Adapter) download(ctx context.Context, code string, warnings *remote.Warnings) (map[string]string, error) {
	query := url.Values{"slug": {a.cfg.Project}, "code": {code}, "part": {a.cfg.Resource}}
	var file map[string]json.RawMessage
	err := a.client.JSON(ctx, http.MethodGet, "/translations/?"+query.Encode(), nil, &file)
	if remote.HasStatus(err, http.StatusNotFound) {
		// The answer is a web page, which says nothing useful in a terminal.
		return nil, fmt.Errorf("resource %s is not in the project for %s, or the project is private. Pontoon gives the files of a private project only to people who are signed in on its website", a.cfg.Resource, code)
	}
	if err != nil {
		return nil, fmt.Errorf("download %s: %w", a.cfg.Resource, err)
	}
	texts := make(map[string]string, len(file))
	for key, value := range file {
		var text string
		if err := json.Unmarshal(value, &text); err != nil {
			warnings.Add("pontoon_nested", "not pulled, because sync works with a text for each key, and these are objects")
			continue
		}
		texts[key] = text
	}
	return texts, nil
}

type uploadAnswer struct {
	UndefinedKeys      [][]string `json:"undefined_keys"`
	UndefinedKeysCount int        `json:"undefined_keys_count"`
	FailedChecks       []struct {
		Key []string `json:"key"`
	} `json:"failed_checks"`
}

func (a *Adapter) upload(ctx context.Context, code string, texts map[string]string) (uploadAnswer, error) {
	content, err := json.Marshal(texts)
	if err != nil {
		return uploadAnswer{}, fmt.Errorf("encode file: %w", err)
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for _, field := range [][2]string{{"project", a.cfg.Project}, {"locale", code}, {"resource", a.cfg.Resource}} {
		if err := form.WriteField(field[0], field[1]); err != nil {
			return uploadAnswer{}, fmt.Errorf("encode form: %w", err)
		}
	}
	file, err := form.CreateFormFile("uploadfile", path.Base(a.cfg.Resource))
	if err != nil {
		return uploadAnswer{}, fmt.Errorf("encode form: %w", err)
	}
	if _, err := file.Write(content); err != nil {
		return uploadAnswer{}, fmt.Errorf("encode form: %w", err)
	}
	if err := form.Close(); err != nil {
		return uploadAnswer{}, fmt.Errorf("encode form: %w", err)
	}

	response, err := a.client.Do(ctx, http.MethodPost, "/api/v2/upload/"+a.cfg.UploadAs+"/", form.FormDataContentType(), body.Bytes())
	if err != nil {
		return uploadAnswer{}, fmt.Errorf("upload %s: %w", a.cfg.Resource, err)
	}
	if response.Location != "" {
		return uploadAnswer{}, fmt.Errorf("upload %s: the server sends requests on to %s; use that address in serverURL", a.cfg.Resource, response.Location)
	}
	var answer uploadAnswer
	if err := json.Unmarshal(response.Body, &answer); err != nil {
		return uploadAnswer{}, fmt.Errorf("decode upload answer: %w", err)
	}
	return answer, nil
}
