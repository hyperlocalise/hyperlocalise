package phrase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/antihax/optional"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	phraseapi "github.com/phrase/phrase-go/v4"
)

const (
	defaultBaseURL  = "https://api.phrase.com/v2"
	maxRetries      = 3
	retryBaseDelay  = 250 * time.Millisecond
	defaultPageSize = 100

	phraseFlatJSONFormat = "simple_json"
)

type HTTPClient struct {
	baseURL      string
	httpClient   *http.Client
	phraseClient *phraseapi.APIClient
}

type LocaleListInput struct {
	ProjectID string
	APIToken  string
	Branch    string
}

type LocaleRef struct {
	ID      string
	Name    string
	Code    string
	Default bool
}

func NewHTTPClient(cfg Config) (*HTTPClient, error) {
	timeout := time.Duration(cfg.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	client := &http.Client{Timeout: timeout}
	return newHTTPClient(defaultBaseURL, client), nil
}

func NewHTTPClientWithBaseURL(cfg Config, baseURL string, client *http.Client) (*HTTPClient, error) {
	if client == nil {
		return nil, fmt.Errorf("phrase http client: client must not be nil")
	}
	if strings.TrimSpace(baseURL) == "" {
		baseURL = defaultBaseURL
	}
	if err := validatePhraseBaseURL(baseURL); err != nil {
		return nil, err
	}
	return newHTTPClient(baseURL, client), nil
}

func validatePhraseBaseURL(baseURL string) error {
	parsed, err := url.Parse(strings.TrimSpace(baseURL))
	if err != nil {
		return fmt.Errorf("phrase http client: invalid base URL: %w", err)
	}
	if parsed.Scheme == "" || parsed.Host == "" {
		return fmt.Errorf("phrase http client: base URL must include scheme and host")
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return fmt.Errorf("phrase http client: base URL must not include userinfo, query, or fragment")
	}
	if parsed.Scheme == "http" && isLoopbackHost(parsed.Hostname()) {
		return nil
	}
	if parsed.Scheme != "https" {
		return fmt.Errorf("phrase http client: base URL must use https")
	}
	if !isAllowedPhraseAPIHost(parsed.Hostname()) {
		return fmt.Errorf("phrase http client: base URL host %q is not an allowed Phrase API host", parsed.Hostname())
	}
	return nil
}

func isLoopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func isAllowedPhraseAPIHost(host string) bool {
	host = strings.TrimSuffix(strings.ToLower(strings.TrimSpace(host)), ".")
	switch {
	case host == "phrase.com" || strings.HasSuffix(host, ".phrase.com"):
		return true
	case host == "memsource.com" || strings.HasSuffix(host, ".memsource.com"):
		return true
	default:
		return false
	}
}

func newHTTPClient(baseURL string, client *http.Client) *HTTPClient {
	baseURL = strings.TrimRight(baseURL, "/")
	cfg := phraseapi.NewConfiguration()
	cfg.BasePath = baseURL
	cfg.HTTPClient = client
	cfg.SetUserAgent("hyperlocalise")
	return &HTTPClient{
		baseURL:      baseURL,
		httpClient:   client,
		phraseClient: phraseapi.NewAPIClient(cfg),
	}
}

func (c *HTTPClient) ListLocales(ctx context.Context, in LocaleListInput) ([]LocaleRef, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return nil, fmt.Errorf("phrase locales list: project id is required")
	}
	if strings.TrimSpace(in.APIToken) == "" {
		return nil, fmt.Errorf("phrase locales list: api token is required")
	}

	authCtx := context.WithValue(ctx, phraseapi.ContextAPIKey, phraseapi.APIKey{Key: strings.TrimSpace(in.APIToken), Prefix: "token"})
	locales := make([]LocaleRef, 0)
	for page := int32(1); ; page++ {
		opts := phraseapi.LocalesListOpts{
			Page:    optional.NewInt32(page),
			PerPage: optional.NewInt32(defaultPageSize),
		}
		if branch := strings.TrimSpace(in.Branch); branch != "" {
			opts.Branch = optional.NewString(branch)
		}

		items, err := c.listLocalesPage(authCtx, strings.TrimSpace(in.ProjectID), &opts)
		if err != nil {
			return nil, err
		}
		for _, item := range items {
			ref := LocaleRef{
				ID:   strings.TrimSpace(item.Id),
				Name: strings.TrimSpace(item.Name),
				Code: strings.TrimSpace(item.Code),
			}
			if item.Default != nil {
				ref.Default = *item.Default
			}
			locales = append(locales, ref)
		}
		if len(items) < defaultPageSize {
			break
		}
	}
	return locales, nil
}

func (c *HTTPClient) listLocalesPage(ctx context.Context, projectID string, opts *phraseapi.LocalesListOpts) ([]phraseapi.Locale, error) {
	attempt := 0
	for {
		locales, resp, err := c.phraseClient.LocalesApi.LocalesList(ctx, projectID, opts)
		if err == nil {
			return locales, nil
		}
		if locales, ok := decodeSuccessfulAPIBody[[]phraseapi.Locale](resp, err); ok {
			return locales, nil
		}
		if !shouldRetry(apiResponseHTTPResponse(resp), err) || attempt >= maxRetries {
			return nil, phraseAPIError("GET", fmt.Sprintf("/projects/%s/locales", projectID), resp, err)
		}
		delay := retryDelay(attempt, apiResponseHTTPResponse(resp))
		attempt++
		if err := sleepWithContext(ctx, delay); err != nil {
			return nil, err
		}
	}
}

func (c *HTTPClient) ListStrings(ctx context.Context, in ListStringsInput) ([]StringTranslation, string, error) {
	locales, err := c.resolveSyncLocales(ctx, in.ProjectID, in.APIToken, in.Locales)
	if err != nil {
		return nil, "", err
	}

	entries := make([]StringTranslation, 0)
	for _, locale := range locales {
		translations, err := c.listTranslations(ctx, in.ProjectID, in.APIToken, locale.id)
		if err != nil {
			return nil, "", err
		}
		for _, tr := range translations {
			// A sync entry holds one value per key, so plural forms are left out.
			if tr.PluralSuffix != "" {
				continue
			}
			entries = append(entries, StringTranslation{Key: tr.Key.Name, Locale: locale.name, Value: tr.Content})
		}
	}

	return entries, time.Now().UTC().Format(time.RFC3339Nano), nil
}

func (c *HTTPClient) UpsertStrings(ctx context.Context, in UpsertStringsInput) (string, error) {
	if len(in.Entries) == 0 {
		return time.Now().UTC().Format(time.RFC3339Nano), nil
	}

	requested := make([]string, 0)
	for _, entry := range in.Entries {
		if !slices.Contains(requested, entry.Locale) {
			requested = append(requested, entry.Locale)
		}
	}
	locales, err := c.resolveSyncLocales(ctx, in.ProjectID, in.APIToken, requested)
	if err != nil {
		return "", err
	}
	localeIDs := make(map[string]string, len(locales))
	translationIDs := make(map[string]string)
	for _, locale := range locales {
		localeIDs[locale.name] = locale.id
		translations, err := c.listTranslations(ctx, in.ProjectID, in.APIToken, locale.id)
		if err != nil {
			return "", err
		}
		for _, tr := range translations {
			if tr.PluralSuffix == "" {
				translationIDs[locale.id+"\x00"+tr.Key.ID] = tr.ID
			}
		}
	}
	keyIDs, err := c.listKeyIDsByName(ctx, in.ProjectID, in.APIToken)
	if err != nil {
		return "", err
	}

	sent := make([]int, 0, len(in.Entries))
	for idx, entry := range in.Entries {
		keyID, resolveErr := c.ensureKey(ctx, in.ProjectID, in.APIToken, keyIDs, entry.Key, entry.Context)
		if resolveErr != nil {
			return "", &partialUpsertError{sentIndexes: sent, cause: resolveErr}
		}
		localeID := localeIDs[entry.Locale]
		if err := c.upsertTranslation(ctx, in.ProjectID, in.APIToken, translationIDs[localeID+"\x00"+keyID], keyID, localeID, entry.Value); err != nil {
			return "", &partialUpsertError{sentIndexes: sent, cause: err}
		}
		sent = append(sent, idx)
	}

	return time.Now().UTC().Format(time.RFC3339Nano), nil
}

// syncFileFormat maps the sync config's file format to the Phrase format for flat key-value JSON.
func syncFileFormat(format string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "", "json", phraseFlatJSONFormat:
		return phraseFlatJSONFormat, nil
	default:
		return "", fmt.Errorf("unsupported fileFormat %q; sync supports json", format)
	}
}

// ExportFile downloads each locale as flat JSON.
func (c *HTTPClient) ExportFile(ctx context.Context, in ExportFileInput) ([]storage.Entry, string, error) {
	format, err := syncFileFormat(in.Format)
	if err != nil {
		return nil, "", err
	}
	locales, err := c.resolveSyncLocales(ctx, in.ProjectID, in.APIToken, in.Locales)
	if err != nil {
		return nil, "", err
	}
	entries := make([]storage.Entry, 0)
	for _, locale := range locales {
		file, err := c.DownloadTranslationFile(ctx, TranslationDownloadInput{
			ProjectID: in.ProjectID, APIToken: in.APIToken, LocaleID: locale.id, FileFormat: format,
		})
		if err != nil {
			return nil, "", err
		}
		var values map[string]string
		if err := json.Unmarshal(file.Content, &values); err != nil {
			return nil, "", fmt.Errorf("decode %s file: %w", locale.name, err)
		}
		for _, key := range slices.Sorted(maps.Keys(values)) {
			entries = append(entries, storage.Entry{Key: key, Locale: locale.name, Value: values[key]})
		}
	}
	return entries, time.Now().UTC().Format(time.RFC3339Nano), nil
}

// ImportFile uploads one flat JSON file per locale and waits until Phrase has processed it.
func (c *HTTPClient) ImportFile(ctx context.Context, in ImportFileInput) (string, error) {
	format, err := syncFileFormat(in.Format)
	if err != nil {
		return "", err
	}
	byLocale := make(map[string]map[string]string)
	for _, entry := range filterEntries(in.Entries) {
		if byLocale[entry.Locale] == nil {
			byLocale[entry.Locale] = map[string]string{}
		}
		byLocale[entry.Locale][entry.Key] = entry.Value
	}
	if len(byLocale) == 0 {
		return time.Now().UTC().Format(time.RFC3339Nano), nil
	}
	locales, err := c.resolveSyncLocales(ctx, in.ProjectID, in.APIToken, slices.Sorted(maps.Keys(byLocale)))
	if err != nil {
		return "", err
	}
	for _, locale := range locales {
		if err := c.importLocaleEntries(ctx, in, format, locale.id, byLocale[locale.name]); err != nil {
			return "", fmt.Errorf("import %s: %w", locale.name, err)
		}
	}
	return time.Now().UTC().Format(time.RFC3339Nano), nil
}

func (c *HTTPClient) importLocaleEntries(ctx context.Context, in ImportFileInput, format, localeID string, values map[string]string) error {
	file, err := os.CreateTemp("", "hyperlocalise-phrase-*.json")
	if err != nil {
		return fmt.Errorf("create upload file: %w", err)
	}
	defer func() {
		_ = os.Remove(file.Name())
	}()
	if err := errors.Join(json.NewEncoder(file).Encode(values), file.Close()); err != nil {
		return fmt.Errorf("write upload file: %w", err)
	}
	upload, err := c.UploadSourceFile(ctx, SourceUploadInput{
		ProjectID: in.ProjectID, APIToken: in.APIToken, LocaleID: localeID, FileFormat: format, FilePath: file.Name(),
		UpdateTranslations: true, SkipUploadTags: true,
	})
	if err != nil {
		return err
	}
	_, err = c.WaitForUpload(ctx, UploadWaitInput{ProjectID: in.ProjectID, APIToken: in.APIToken, UploadID: upload.ID})
	return err
}

type phraseKey struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type phraseTranslation struct {
	ID           string `json:"id"`
	Content      string `json:"content"`
	PluralSuffix string `json:"plural_suffix"`
	Key          struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"key"`
}

// syncLocale pairs the locale name used locally with the Phrase locale ID.
type syncLocale struct {
	name string
	id   string
}

// resolveSyncLocales matches requested locales by name, code or ID. With none requested it returns
// every project locale.
func (c *HTTPClient) resolveSyncLocales(ctx context.Context, projectID, token string, requested []string) ([]syncLocale, error) {
	refs, err := c.ListLocales(ctx, LocaleListInput{ProjectID: projectID, APIToken: token})
	if err != nil {
		return nil, fmt.Errorf("list locales: %w", err)
	}
	if len(requested) == 0 {
		out := make([]syncLocale, 0, len(refs))
		for _, ref := range refs {
			out = append(out, syncLocale{name: firstNonEmpty(ref.Name, ref.Code, ref.ID), id: ref.ID})
		}
		return out, nil
	}
	out := make([]syncLocale, 0, len(requested))
	for _, name := range requested {
		id := ""
		for _, field := range []func(LocaleRef) string{
			func(ref LocaleRef) string { return ref.Name },
			func(ref LocaleRef) string { return ref.Code },
			func(ref LocaleRef) string { return ref.ID },
		} {
			idx := slices.IndexFunc(refs, func(ref LocaleRef) bool { return strings.EqualFold(field(ref), strings.TrimSpace(name)) })
			if idx >= 0 {
				id = refs[idx].ID
				break
			}
		}
		if id == "" {
			return nil, fmt.Errorf("locale %q not found in phrase project", name)
		}
		out = append(out, syncLocale{name: name, id: id})
	}
	return out, nil
}

func (c *HTTPClient) listKeyIDsByName(ctx context.Context, projectID, token string) (map[string]string, error) {
	out := make(map[string]string)
	for page := 1; ; page++ {
		var keys []phraseKey
		path := fmt.Sprintf("/projects/%s/keys?page=%d&per_page=%d", url.PathEscape(projectID), page, defaultPageSize)
		if err := c.doJSON(ctx, http.MethodGet, path, token, nil, &keys); err != nil {
			return nil, fmt.Errorf("list keys: %w", err)
		}
		for _, key := range keys {
			out[key.Name] = key.ID
		}
		if len(keys) < defaultPageSize {
			return out, nil
		}
	}
}

func (c *HTTPClient) listTranslations(ctx context.Context, projectID, token, localeID string) ([]phraseTranslation, error) {
	all := make([]phraseTranslation, 0)
	page := 1
	for {
		var pageItems []phraseTranslation
		path := fmt.Sprintf("/projects/%s/locales/%s/translations?page=%d&per_page=%d", url.PathEscape(projectID), url.PathEscape(localeID), page, defaultPageSize)
		if err := c.doJSON(ctx, http.MethodGet, path, token, nil, &pageItems); err != nil {
			return nil, fmt.Errorf("list translations: %w", err)
		}
		all = append(all, pageItems...)
		if len(pageItems) < defaultPageSize {
			break
		}
		page++
	}
	return all, nil
}

func (c *HTTPClient) ensureKey(ctx context.Context, projectID, token string, existing map[string]string, name, description string) (string, error) {
	if id, ok := existing[name]; ok {
		return id, nil
	}
	payload := map[string]any{"name": name}
	if description != "" {
		payload["description"] = description
	}
	var key phraseKey
	if err := c.doJSON(ctx, http.MethodPost, fmt.Sprintf("/projects/%s/keys", url.PathEscape(projectID)), token, payload, &key); err != nil {
		return "", fmt.Errorf("create key: %w", err)
	}
	existing[name] = key.ID
	return key.ID, nil
}

func (c *HTTPClient) upsertTranslation(ctx context.Context, projectID, token, translationID, keyID, localeID, value string) error {
	path := fmt.Sprintf("/projects/%s/translations", url.PathEscape(projectID))
	if translationID != "" {
		return c.doJSON(ctx, http.MethodPatch, path+"/"+url.PathEscape(translationID), token, map[string]any{"content": value}, nil)
	}
	payload := map[string]any{"key_id": keyID, "locale_id": localeID, "content": value}
	return c.doJSON(ctx, http.MethodPost, path, token, payload, nil)
}

func (c *HTTPClient) doJSON(ctx context.Context, method, path, token string, payload any, out any) error {
	var bodyBytes []byte
	contentType := ""
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		bodyBytes = encoded
		contentType = "application/json"
	}

	return c.doRequest(ctx, method, path, token, contentType, bodyBytes, out)
}

func (c *HTTPClient) doRequest(ctx context.Context, method, path, token, contentType string, bodyBytes []byte, out any) error {
	attempt := 0
	for {
		var body io.Reader
		if len(bodyBytes) > 0 {
			body = bytes.NewReader(bodyBytes)
		}
		req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", "token "+token)
		req.Header.Set("Accept", "application/json")
		if contentType != "" {
			req.Header.Set("Content-Type", contentType)
		}

		resp, err := c.httpClient.Do(req)
		if err != nil {
			if !shouldRetry(nil, err) || attempt >= maxRetries {
				return err
			}
			delay := retryDelay(attempt, nil)
			attempt++
			if err := sleepWithContext(ctx, delay); err != nil {
				return err
			}
			continue
		}

		rawBody, readErr := io.ReadAll(resp.Body)
		closeErr := resp.Body.Close()
		if readErr != nil {
			return readErr
		}
		if closeErr != nil {
			return closeErr
		}

		if shouldRetry(resp, nil) && attempt < maxRetries {
			delay := retryDelay(attempt, resp)
			attempt++
			if err := sleepWithContext(ctx, delay); err != nil {
				return err
			}
			continue
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return fmt.Errorf("phrase API %s %s failed: status=%d body=%s", method, path, resp.StatusCode, strings.TrimSpace(string(rawBody)))
		}
		if out != nil && len(rawBody) > 0 {
			if err := json.Unmarshal(rawBody, out); err != nil {
				return fmt.Errorf("decode response: %w", err)
			}
		}
		return nil
	}
}

func shouldRetry(resp *http.Response, err error) bool {
	if err != nil {
		var netErr net.Error
		return errors.As(err, &netErr)
	}
	if resp == nil {
		return false
	}
	return resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= http.StatusInternalServerError
}

func retryDelay(attempt int, resp *http.Response) time.Duration {
	if resp != nil {
		retryAfter := strings.TrimSpace(resp.Header.Get("Retry-After"))
		if retryAfter != "" {
			if seconds, err := strconv.Atoi(retryAfter); err == nil && seconds > 0 {
				return time.Duration(seconds) * time.Second
			}
		}
	}
	factor := math.Pow(2, float64(attempt))
	return time.Duration(float64(retryBaseDelay) * factor)
}

func sleepWithContext(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
