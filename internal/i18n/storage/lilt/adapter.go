package lilt

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

const (
	AdapterName         = "lilt"
	defaultTokenEnvName = "LILT_API_TOKEN"
)

// documentPrefix starts the name of each document that sync makes. It leaves other documents alone.
const documentPrefix = "hyperlocalise-"

type Config struct {
	// ProjectID and ProjectIDs name LILT projects. A project has one target language.
	ProjectID       string   `json:"projectID,omitempty"`
	ProjectIDs      []string `json:"projectIDs,omitempty"`
	APIToken        string   `json:"-"`
	APITokenEnv     string   `json:"apiTokenEnv,omitempty"`
	TargetLanguages []string `json:"targetLanguages,omitempty"`
	TimeoutSeconds  int      `json:"timeoutSeconds,omitempty"`
	PollIntervalMS  int      `json:"pollIntervalMs,omitempty"`
	MaxPolls        int      `json:"maxPolls,omitempty"`
}

func (c Config) projectIDs() []string {
	ids := make([]string, 0, len(c.ProjectIDs)+1)
	for _, id := range append([]string{c.ProjectID}, c.ProjectIDs...) {
		if id = strings.TrimSpace(id); id != "" && !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return ids
}

type Adapter struct {
	cfg    Config
	client Client
}

func New(raw json.RawMessage) (storage.StorageAdapter, error) {
	cfg, err := ParseConfig(raw)
	if err != nil {
		return nil, err
	}
	client, err := NewHTTPClient(cfg)
	if err != nil {
		return nil, err
	}
	return NewWithClient(cfg, client)
}

func NewWithClient(cfg Config, client Client) (*Adapter, error) {
	if err := validateConfig(cfg); err != nil {
		return nil, err
	}
	if client == nil {
		return nil, fmt.Errorf("lilt adapter: client must not be nil")
	}
	return &Adapter{cfg: cfg, client: client}, nil
}

func ParseConfig(raw json.RawMessage) (Config, error) {
	var cfg Config
	if len(raw) == 0 {
		return cfg, fmt.Errorf("lilt config: must not be empty")
	}
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return cfg, fmt.Errorf("lilt config: decode: %w", err)
	}
	if strings.TrimSpace(cfg.APITokenEnv) == "" {
		cfg.APITokenEnv = defaultTokenEnvName
	}
	if strings.TrimSpace(cfg.APIToken) == "" {
		cfg.APIToken = os.Getenv(cfg.APITokenEnv)
		if strings.TrimSpace(cfg.APIToken) == "" && cfg.APITokenEnv != defaultTokenEnvName {
			cfg.APIToken = os.Getenv(defaultTokenEnvName)
		}
	}
	if cfg.TimeoutSeconds <= 0 {
		cfg.TimeoutSeconds = 30
	}
	if cfg.PollIntervalMS <= 0 {
		cfg.PollIntervalMS = 1000
	}
	if cfg.MaxPolls <= 0 {
		cfg.MaxPolls = 60
	}
	if err := validateConfig(cfg); err != nil {
		return cfg, err
	}
	return cfg, nil
}

func validateConfig(cfg Config) error {
	ids := cfg.projectIDs()
	if len(ids) == 0 {
		return fmt.Errorf("lilt config: projectID or projectIDs is required")
	}
	for _, id := range ids {
		if _, err := strconv.ParseInt(id, 10, 64); err != nil {
			return fmt.Errorf("lilt config: project ID %q is not a number", id)
		}
	}
	if strings.TrimSpace(cfg.APIToken) == "" {
		return fmt.Errorf("lilt config: API token is required (%s)", defaultTokenEnvName)
	}
	return nil
}

func (a *Adapter) Name() string { return AdapterName }

func (a *Adapter) Capabilities() storage.Capabilities {
	return storage.Capabilities{}
}

func (a *Adapter) Pull(ctx context.Context, req storage.PullRequest) (storage.PullResult, error) {
	projects, err := a.readyProjects(ctx)
	if err != nil {
		return storage.PullResult{}, fmt.Errorf("lilt pull: %w", err)
	}
	locales := req.Locales
	if len(locales) == 0 {
		locales = a.cfg.TargetLanguages
	}
	if len(locales) == 0 {
		for _, project := range projects {
			locales = append(locales, project.targetTag())
		}
	}

	now := time.Now().UTC()
	entries := []storage.Entry{}
	for _, locale := range locales {
		project, err := projectFor(projects, locale)
		if err != nil {
			return storage.PullResult{}, fmt.Errorf("lilt pull: %w", err)
		}
		units, err := a.readUnits(ctx, project, false)
		if err != nil {
			return storage.PullResult{}, fmt.Errorf("lilt pull %s: %w", locale, err)
		}
		for key, item := range units {
			if strings.TrimSpace(item.Target) == "" {
				continue
			}
			entries = append(entries, storage.Entry{
				Key:        key,
				Locale:     locale,
				Value:      item.Target,
				Provenance: storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated, UpdatedAt: now},
				Remote:     storage.RemoteMeta{Adapter: AdapterName},
			})
		}
	}
	slices.SortFunc(entries, func(a, b storage.Entry) int { return compareIDs(a.ID(), b.ID()) })
	return storage.PullResult{Snapshot: storage.CatalogSnapshot{Entries: entries, RetrievedAt: &now}}, nil
}

// Push changes the segments of strings that LILT has, and uploads the other strings as a new XLIFF
// document in the project of their language.
func (a *Adapter) Push(ctx context.Context, req storage.PushRequest) (storage.PushResult, error) {
	result := storage.PushResult{}
	byLocale := map[string][]storage.Entry{}
	missingSource := 0
	for _, entry := range req.Entries {
		usable := strings.TrimSpace(entry.Key) != "" && strings.TrimSpace(entry.Locale) != "" &&
			strings.TrimSpace(entry.Value) != "" && entry.Context == ""
		if usable && strings.TrimSpace(entry.Source) == "" {
			missingSource++
			usable = false
		}
		if !usable {
			result.Skipped = append(result.Skipped, entry.ID())
			continue
		}
		byLocale[entry.Locale] = append(byLocale[entry.Locale], entry)
	}
	if missingSource > 0 {
		result.Warnings = append(result.Warnings, storage.Warning{
			Code:    "lilt_missing_source_text",
			Message: fmt.Sprintf("%d string(s) were not sent, because the source locale file does not have them", missingSource),
		})
	}
	slices.SortFunc(result.Skipped, compareIDs)
	if len(byLocale) == 0 {
		return result, nil
	}

	projects, err := a.readyProjects(ctx)
	if err != nil {
		return result, fmt.Errorf("lilt push: %w", err)
	}
	for _, locale := range slices.Sorted(maps.Keys(byLocale)) {
		// Before any write, so that a missing project does not leave half of the languages sent.
		if _, err := projectFor(projects, locale); err != nil {
			return result, fmt.Errorf("lilt push: %w", err)
		}
	}
	for _, locale := range slices.Sorted(maps.Keys(byLocale)) {
		project, _ := projectFor(projects, locale)
		applied, err := a.pushLocale(ctx, project, byLocale[locale])
		result.Applied = append(result.Applied, applied...)
		if err != nil {
			return result, fmt.Errorf("lilt push %s: %w", locale, err)
		}
	}
	slices.SortFunc(result.Applied, compareIDs)
	return result, nil
}

func (a *Adapter) pushLocale(ctx context.Context, project Project, entries []storage.Entry) ([]storage.EntryID, error) {
	known, err := a.readUnits(ctx, project, true)
	if hasStatus(err, http.StatusBadRequest) {
		// LILT gives no segment IDs to an organization that hides personal data. A new document works.
		known, err = nil, nil
	}
	if err != nil {
		return nil, err
	}

	applied := make([]storage.EntryID, 0, len(entries))
	uploads := make([]unit, 0, len(entries))
	uploaded := make([]storage.EntryID, 0, len(entries))
	for _, entry := range entries {
		item, ok := known[entry.Key]
		if !ok || item.Source != entry.Source || len(item.SegmentIDs) != 1 {
			uploads = append(uploads, unit{Key: entry.Key, Source: entry.Source, Target: entry.Value})
			uploaded = append(uploaded, entry.ID())
			continue
		}
		if err := a.client.UpdateSegment(ctx, item.SegmentIDs[0], entry.Value); err != nil {
			return applied, err
		}
		applied = append(applied, entry.ID())
	}
	if len(uploads) == 0 {
		return applied, nil
	}

	slices.SortFunc(uploads, func(a, b unit) int { return strings.Compare(a.Key, b.Key) })
	name := fmt.Sprintf("%s%s-%s.xliff", documentPrefix, project.targetTag(), time.Now().UTC().Format("20060102T150405"))
	data := writeXLIFF(name, project.sourceTag(), project.targetTag(), uploads)
	document, err := a.client.UploadDocument(ctx, project.ID, name, data)
	if err != nil {
		return applied, err
	}
	if err := a.waitForImport(ctx, project.ID, document.ID); err != nil {
		return applied, err
	}
	return append(applied, uploaded...), nil
}

// readUnits reads the strings that sync sent to a project, by key. LILT documents can't be replaced,
// so a string whose source text changed is in several. The newest one counts.
func (a *Adapter) readUnits(ctx context.Context, project Project, withSegmentIDs bool) (map[string]unit, error) {
	documents := slices.Clone(project.Documents)
	slices.SortFunc(documents, func(a, b Document) int { return cmp.Compare(a.ID, b.ID) })
	byKey := map[string]unit{}
	for _, document := range documents {
		if !document.ImportSucceeded || !strings.HasPrefix(document.Name, documentPrefix) {
			continue
		}
		data, err := a.client.DownloadDocument(ctx, document.ID, withSegmentIDs)
		if err != nil {
			return nil, err
		}
		units, err := parseXLIFF(data)
		if err != nil {
			return nil, fmt.Errorf("document %d: %w", document.ID, err)
		}
		for _, item := range units {
			byKey[item.Key] = item
		}
	}
	return byKey, nil
}

// readyProjects reads the configured projects once LILT has finished with the documents of sync.
func (a *Adapter) readyProjects(ctx context.Context) ([]Project, error) {
	var projects []Project
	err := a.poll(ctx, func() (bool, error) {
		var err error
		projects, err = a.client.Projects(ctx, a.cfg.projectIDs())
		for _, project := range projects {
			for _, document := range project.Documents {
				if document.busy() && strings.HasPrefix(document.Name, documentPrefix) {
					return false, err
				}
			}
		}
		return true, err
	})
	return projects, err
}

func (a *Adapter) waitForImport(ctx context.Context, projectID, documentID int64) error {
	return a.poll(ctx, func() (bool, error) {
		projects, err := a.client.Projects(ctx, []string{strconv.FormatInt(projectID, 10)})
		if err != nil {
			return false, err
		}
		for _, project := range projects {
			for _, document := range project.Documents {
				if document.ID != documentID || document.busy() {
					continue
				}
				if !document.ImportSucceeded {
					return false, fmt.Errorf("LILT could not import document %d: %s", documentID, document.ImportErrorMessage)
				}
				return true, nil
			}
		}
		return false, nil
	})
}

func (a *Adapter) poll(ctx context.Context, done func() (bool, error)) error {
	polls := max(a.cfg.MaxPolls, 1)
	for attempt := range polls {
		if ok, err := done(); ok || err != nil {
			return err
		}
		if attempt == polls-1 {
			break
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Duration(a.cfg.PollIntervalMS) * time.Millisecond):
		}
	}
	return fmt.Errorf("LILT is still working on a document after %d checks. Try again later, or raise maxPolls", polls)
}

func (p Project) sourceTag() string { return cmp.Or(p.SourceLanguageTag, p.SourceLanguage) }
func (p Project) targetTag() string { return cmp.Or(p.TargetLanguageTag, p.TargetLanguage) }

// projectFor finds the project of a locale. A locale without a region also fits a project with one,
// and the other way round, but fr-CA never fits fr-FR.
func projectFor(projects []Project, locale string) (Project, error) {
	normalize := func(tag string) string {
		return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(tag), "_", "-"))
	}
	language := func(tag string) string {
		base, _, _ := strings.Cut(tag, "-")
		return base
	}
	wanted := normalize(locale)
	var exact, related []Project
	for _, project := range projects {
		tag := normalize(project.targetTag())
		switch {
		case tag == wanted:
			exact = append(exact, project)
		case language(tag) == language(wanted) && (tag == language(tag) || wanted == language(wanted)):
			related = append(related, project)
		}
	}
	found := exact
	if len(found) == 0 {
		found = related
	}
	switch len(found) {
	case 0:
		return Project{}, fmt.Errorf("none of the configured LILT projects translates to %s; a LILT project has one target language, so list one for each in projectIDs", locale)
	case 1:
		return found[0], nil
	default:
		return Project{}, fmt.Errorf("LILT projects %d and %d both translate to %s; keep one of them in projectIDs", found[0].ID, found[1].ID, locale)
	}
}

func compareIDs(a, b storage.EntryID) int {
	return cmp.Or(strings.Compare(a.Locale, b.Locale), strings.Compare(a.Key, b.Key), strings.Compare(a.Context, b.Context))
}
