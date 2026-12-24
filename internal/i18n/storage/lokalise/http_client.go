package lokalise

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

type HTTPClient struct {
	// tms is the client shared with go-svc.
	tms *tmsapi.Lokalise
	// keys is the same client without a cap on the response, for pages of keys
	// with all their translations.
	keys     *tmsapi.Lokalise
	apiToken string
	// httpClient downloads bundles, which are not on the API's host.
	httpClient *http.Client
}

func NewHTTPClient(cfg Config) (*HTTPClient, error) {
	timeout := time.Duration(cfg.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	httpClient := &http.Client{Timeout: timeout}
	return NewHTTPClientWithBaseURL(cfg, cfg.APIBaseURL, httpClient)
}

func NewHTTPClientWithBaseURL(cfg Config, baseURL string, httpClient *http.Client) (*HTTPClient, error) {
	if httpClient == nil {
		return nil, fmt.Errorf("lokalise http client: client must not be nil")
	}
	if strings.TrimSpace(baseURL) != "" {
		if err := validateBaseURL(baseURL); err != nil {
			return nil, err
		}
	}

	apiToken := strings.TrimSpace(cfg.APIToken)
	apiCfg := tmsapi.Config{
		BaseURL: baseURL,
		HTTP:    httpClient,
		Auth:    tmsapi.HeaderAuth("X-Api-Token", apiToken),
		// Lokalise allows six requests a second for each token.
		Retries:   tmsapi.SyncMaxRetries,
		RetryWhen: tmsapi.RetrySafely,
	}
	keys := tmsapi.NewLokalise(apiCfg)
	apiCfg.MaxJSONBytes = lokaliseMaxJSONBodyBytes

	return &HTTPClient{
		tms:        tmsapi.NewLokalise(apiCfg),
		keys:       keys,
		apiToken:   apiToken,
		httpClient: httpClient,
	}, nil
}

// lokaliseProjectPath is the path of a project given as an ID or as "id:branch",
// where the branch can be escaped already.
func lokaliseProjectPath(projectID string, segments ...string) string {
	if unescaped, err := url.PathUnescape(projectID); err == nil {
		projectID = unescaped
	}
	return tmsapi.LokaliseProject(projectID, "", segments...)
}

func validateBaseURL(baseURL string) error {
	parsed, err := url.Parse(strings.TrimSpace(baseURL))
	if err != nil {
		return fmt.Errorf("lokalise http client: invalid base URL: %w", err)
	}
	if parsed.Scheme == "" || parsed.Host == "" {
		return fmt.Errorf("lokalise http client: base URL must include scheme and host")
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return fmt.Errorf("lokalise http client: base URL must not include userinfo, query, or fragment")
	}
	if parsed.Scheme == "https" {
		return nil
	}
	if parsed.Scheme == "http" && isLoopbackHost(parsed.Hostname()) {
		return nil
	}
	return fmt.Errorf("lokalise http client: base URL must use https")
}

func isLoopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// remoteKey is a key as Lokalise lists it.
type remoteKey struct {
	ID           int64               `json:"key_id"`
	Name         keyName             `json:"key_name"`
	Description  string              `json:"description"`
	IsPlural     bool                `json:"is_plural"`
	Translations []remoteTranslation `json:"translations"`
}

type remoteTranslation struct {
	LanguageISO string          `json:"language_iso"`
	Translation translationText `json:"translation"`
}

// keyName reads a name given as a string or as one name for each platform.
type keyName string

func (n *keyName) UnmarshalJSON(raw []byte) error {
	var name string
	if json.Unmarshal(raw, &name) == nil {
		*n = keyName(strings.TrimSpace(name))
		return nil
	}
	var platforms map[string]string
	if err := json.Unmarshal(raw, &platforms); err != nil {
		return fmt.Errorf("unsupported key name: %s", raw)
	}
	for _, platform := range []string{"web", "ios", "android", "other"} {
		if name := strings.TrimSpace(platforms[platform]); name != "" {
			*n = keyName(name)
			return nil
		}
	}
	return nil
}

// translationText reads a text, or the forms of a plural as their JSON.
type translationText string

func (t *translationText) UnmarshalJSON(raw []byte) error {
	var text string
	if json.Unmarshal(raw, &text) != nil {
		text = string(raw)
	}
	*t = translationText(text)
	return nil
}

func (c *HTTPClient) listRemoteKeys(ctx context.Context, projectID string, withTranslations bool) ([]remoteKey, error) {
	query := url.Values{}
	if withTranslations {
		query.Set("include_translations", "1")
	}
	return tmsapi.LokaliseKeys[remoteKey](ctx, c.keys, lokaliseProjectPath(projectID), tmsapi.List{Query: query})
}

func (c *HTTPClient) ListKeys(ctx context.Context, in ListKeysInput) ([]KeyTranslation, string, error) {
	revision := time.Now().UTC().Format(time.RFC3339Nano)
	requestedLocales := make([]string, 0, len(in.Locales))
	for _, locale := range in.Locales {
		if trimmed := strings.TrimSpace(locale); trimmed != "" {
			requestedLocales = append(requestedLocales, trimmed)
		}
	}

	keys, err := c.listRemoteKeys(ctx, in.ProjectID, true)
	if err != nil {
		return nil, "", fmt.Errorf("list keys: %w", err)
	}
	count := make(map[keyName]int, len(keys))
	for _, key := range keys {
		count[key.Name]++
	}

	out := make([]KeyTranslation, 0)
	for _, key := range keys {
		if key.Name == "" {
			continue
		}
		// A description is a note for translators. Local files don't have it, so
		// it only counts where it tells two keys of the same name apart.
		keyContext := ""
		if count[key.Name] > 1 {
			keyContext = key.Description
		}
		for _, tr := range key.Translations {
			languageISO := strings.TrimSpace(tr.LanguageISO)
			if languageISO == "" {
				continue
			}
			locale := languageISO
			if len(requestedLocales) > 0 {
				matched := matchRequestedLocale(languageISO, requestedLocales)
				if matched == "" {
					continue
				}
				locale = matched
			}
			value := string(tr.Translation)
			if strings.TrimSpace(value) == "" || key.IsPlural && tmsapi.EmptyPlural(value) {
				continue
			}
			out = append(out, KeyTranslation{
				Key:     string(key.Name),
				Context: keyContext,
				Locale:  locale,
				Value:   value,
			})
		}
	}

	return out, revision, nil
}

// keyTranslation is a translation to save. Translation is a string, or the forms
// of a plural.
type keyTranslation struct {
	LanguageISO string `json:"language_iso"`
	Translation any    `json:"translation"`
}

type keyCreate struct {
	KeyName      string           `json:"key_name"`
	Description  string           `json:"description,omitempty"`
	Platforms    []string         `json:"platforms"`
	IsPlural     bool             `json:"is_plural,omitempty"`
	Translations []keyTranslation `json:"translations"`
}

// keyUpdate has the translations only: Lokalise also changes the name and the
// platforms of a key when they are sent.
type keyUpdate struct {
	KeyID        int64            `json:"key_id"`
	Translations []keyTranslation `json:"translations"`
}

func (c *HTTPClient) UpsertTranslations(ctx context.Context, in UpsertTranslationsInput) (string, error) {
	groups := groupEntriesByKey(in.Entries)
	if len(groups) == 0 {
		return time.Now().UTC().Format(time.RFC3339Nano), nil
	}

	remote, err := c.listRemoteKeys(ctx, in.ProjectID, false)
	if err != nil {
		return "", fmt.Errorf("list existing keys: %w", err)
	}
	byName := make(map[string][]remoteKey, len(remote))
	for _, key := range remote {
		byName[string(key.Name)] = append(byName[string(key.Name)], key)
	}

	var creates []keyCreate
	var updates []keyUpdate
	var refused []string
	for _, group := range groups {
		key, found, err := findRemoteKey(byName[group.Key], group.Context)
		switch {
		case err != nil:
			refused = append(refused, fmt.Sprintf("%s: %v", group.Key, err))
		case found:
			updates = append(updates, keyUpdate{KeyID: key.ID, Translations: group.payload(key.IsPlural)})
		default:
			creates = append(creates, buildKeyCreate(group))
		}
	}

	path := lokaliseProjectPath(in.ProjectID, "keys")
	chunkSize := upsertChunkSize()
	for _, chunk := range chunkSlice(updates, chunkSize) {
		messages, err := c.sendKeys(ctx, http.MethodPut, path, chunk)
		if err != nil {
			return "", fmt.Errorf("bulk update keys: %w", err)
		}
		refused = append(refused, messages...)
	}
	for _, chunk := range chunkSlice(creates, chunkSize) {
		messages, err := c.sendKeys(ctx, http.MethodPost, path, chunk)
		if err != nil {
			return "", fmt.Errorf("create keys: %w", err)
		}
		refused = append(refused, messages...)
	}
	if len(refused) > 0 {
		return "", refusedKeysError(refused)
	}

	return time.Now().UTC().Format(time.RFC3339Nano), nil
}

// sendKeys saves keys and returns what Lokalise says about each key it refused.
// It answers 200 even when it refuses some of them.
func (c *HTTPClient) sendKeys(ctx context.Context, method, path string, keys any) ([]string, error) {
	var response struct {
		// Errors is a list, or {} without any errors.
		Errors json.RawMessage `json:"errors"`
	}
	if err := c.keys.Send(ctx, method, path, map[string]any{"keys": keys}, &response); err != nil {
		return nil, err
	}
	return refusedKeys(strings.TrimSpace(string(response.Errors))), nil
}

// refusedKeys reads what Lokalise lists as errors. It keeps a list that it can't
// read as it is, so that no refusal gets lost.
func refusedKeys(raw string) []string {
	switch raw {
	case "", "{}", "null":
		return nil
	}
	var items []struct {
		Message string  `json:"message"`
		KeyID   int64   `json:"key_id"`
		KeyName keyName `json:"key_name"`
		Key     struct {
			KeyID   int64   `json:"key_id"`
			KeyName keyName `json:"key_name"`
		} `json:"key"`
	}
	if json.Unmarshal([]byte(raw), &items) != nil {
		return []string{raw}
	}
	messages := make([]string, 0, len(items))
	for _, item := range items {
		name := string(item.Key.KeyName)
		if name == "" {
			name = string(item.KeyName)
		}
		if id := max(item.Key.KeyID, item.KeyID); name == "" && id > 0 {
			name = fmt.Sprintf("key %d", id)
		}
		if name == "" {
			name = "unnamed key"
		}
		messages = append(messages, name+": "+item.Message)
	}
	return messages
}

func refusedKeysError(refused []string) error {
	const shown = 10
	total := len(refused)
	more := ""
	if total > shown {
		more = fmt.Sprintf("; and %d more", total-shown)
		refused = refused[:shown]
	}
	return fmt.Errorf("lokalise refused %d keys: %s%s", total, strings.Join(refused, "; "), more)
}

// findRemoteKey picks the key with this description. An entry without a context
// means the only key of that name, whatever its description is.
func findRemoteKey(keys []remoteKey, keyContext string) (remoteKey, bool, error) {
	for _, key := range keys {
		if key.Description == keyContext {
			return key, true, nil
		}
	}
	if strings.TrimSpace(keyContext) != "" || len(keys) == 0 {
		return remoteKey{}, false, nil
	}
	if len(keys) == 1 {
		return keys[0], true, nil
	}
	return remoteKey{}, false, errors.New("the project has more than one key with this name")
}

type groupedKey struct {
	Key     string
	Context string
	// Texts are the translations by language code.
	Texts map[string]string
}

// groupEntriesByKey collects the translations of each key, sorted by key.
func groupEntriesByKey(entries []KeyTranslation) []groupedKey {
	type id struct{ key, context string }
	byKey := make(map[id]groupedKey)
	for _, entry := range entries {
		key := strings.TrimSpace(entry.Key)
		locale := strings.TrimSpace(entry.Locale)
		if key == "" || locale == "" || strings.TrimSpace(entry.Value) == "" {
			continue
		}
		group, ok := byKey[id{key, entry.Context}]
		if !ok {
			group = groupedKey{Key: key, Context: entry.Context, Texts: make(map[string]string)}
			byKey[id{key, entry.Context}] = group
		}
		languageISO := toLokaliseLanguageISO(locale)
		for known := range group.Texts {
			if normalizeLocaleCode(known) == normalizeLocaleCode(languageISO) {
				delete(group.Texts, known)
			}
		}
		group.Texts[languageISO] = entry.Value
	}

	groups := make([]groupedKey, 0, len(byKey))
	for _, group := range byKey {
		groups = append(groups, group)
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].Key != groups[j].Key {
			return groups[i].Key < groups[j].Key
		}
		return groups[i].Context < groups[j].Context
	})
	return groups
}

// payload is the group's translations, sorted by language. Lokalise takes a
// plural key's translation as an object with its forms.
func (g groupedKey) payload(plural bool) []keyTranslation {
	languages := slices.Sorted(maps.Keys(g.Texts))
	translations := make([]keyTranslation, 0, len(languages))
	for _, language := range languages {
		translation := keyTranslation{LanguageISO: language, Translation: g.Texts[language]}
		if plural {
			if forms, ok := tmsapi.PluralForms(g.Texts[language]); ok {
				translation.Translation = forms
			}
		}
		translations = append(translations, translation)
	}
	return translations
}

// isPlural reports whether every translation has plural forms.
func (g groupedKey) isPlural() bool {
	for _, text := range g.Texts {
		if _, ok := tmsapi.PluralForms(text); !ok {
			return false
		}
	}
	return true
}

func buildKeyCreate(group groupedKey) keyCreate {
	plural := group.isPlural()
	return keyCreate{
		KeyName:      group.Key,
		Description:  strings.TrimSpace(group.Context),
		Platforms:    []string{"web"},
		IsPlural:     plural,
		Translations: group.payload(plural),
	}
}
