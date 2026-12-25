package smartling

import (
	"cmp"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	translationsLimit              = 500
	glossaryLimit                  = 500
	maxDownloadBytes         int64 = 50 * 1024 * 1024 // 50 MB
	defaultHTTPTimeout             = 30 * time.Second
	defaultFileUploadTimeout       = 30 * time.Minute
)

type HTTPClient struct {
	// api is the client shared with go-svc.
	api            *tmsapi.Smartling
	http           *http.Client
	timeout        time.Duration
	userIdentifier string
	userSecret     string

	tokenMu           sync.Mutex
	cachedAccessToken string
	tokenExpiresAt    time.Time
}

func NewHTTPClient(cfg Config) (*HTTPClient, error) {
	timeout := time.Duration(cfg.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = defaultHTTPTimeout
	}
	return newHTTPClient(cfg, &http.Client{Timeout: timeout}), nil
}

func newHTTPClient(cfg Config, httpClient *http.Client) *HTTPClient {
	c := &HTTPClient{
		http:           httpClient,
		timeout:        httpClient.Timeout,
		userIdentifier: cfg.UserIdentifier,
		userSecret:     cfg.UserSecret,
	}
	c.api = tmsapi.NewSmartling(tmsapi.Config{
		HTTP: httpClient,
		Auth: c.authorization,
		// Smartling asks clients to slow down and try again after a 429.
		Retries:   tmsapi.SyncMaxRetries,
		RetryWhen: tmsapi.RetryLimited,
	})
	return c
}

// authorization signs a request in, with a new token once the last one is about to expire.
func (c *HTTPClient) authorization(ctx context.Context) (name, value string, err error) {
	token, err := c.accessToken(ctx)
	return "Authorization", "Bearer " + token, err
}

// call sends one request and decodes the response data into out when out is not nil.
func (c *HTTPClient) call(ctx context.Context, action, method, path string, payload, out any) error {
	if err := c.api.Data(ctx, tmsapi.Request{Method: method, Path: path, JSON: payload}, out); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// listItems reads a collection of the project or account at path.
func listItems[T any](ctx context.Context, c *HTTPClient, action, path string, list tmsapi.List) ([]T, error) {
	items, err := tmsapi.SmartlingList[T](ctx, c.api, path, list)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return items, nil
}

// SourceUploadInput contains the parameters for uploading a source file to Smartling.
type SourceUploadInput struct {
	ProjectID  string
	FileURI    string
	FilePath   string
	FileType   string
	Authorize  bool
	Directives map[string]string
}

// SourceUploadResult contains the results of a source file upload to Smartling.
type SourceUploadResult struct {
	OverWritten bool `json:"overWritten"`
	StringCount int  `json:"stringCount"`
	WordCount   int  `json:"wordCount"`
}

// SourceDownloadInput contains the parameters for downloading an original source file from Smartling.
type SourceDownloadInput struct {
	ProjectID string
	FileURI   string
}

// SourceDownloadResult contains the results of a source file download from Smartling.
type SourceDownloadResult struct {
	FileURI string
	Content []byte
}

// UploadSourceFile uploads a source file to Smartling.
func (c *HTTPClient) UploadSourceFile(ctx context.Context, in SourceUploadInput) (SourceUploadResult, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return SourceUploadResult{}, fmt.Errorf("smartling upload: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return SourceUploadResult{}, fmt.Errorf("smartling upload: file uri is required")
	}
	if strings.TrimSpace(in.FilePath) == "" {
		return SourceUploadResult{}, fmt.Errorf("smartling upload: file path is required")
	}
	if strings.TrimSpace(in.FileType) == "" {
		return SourceUploadResult{}, fmt.Errorf("smartling upload: file type is required")
	}

	params := map[string]string{
		"fileUri":   in.FileURI,
		"fileType":  in.FileType,
		"authorize": fmt.Sprintf("%t", in.Authorize),
	}
	for key, value := range in.Directives {
		field := CanonicalDirectiveField(key)
		if field == "" {
			continue
		}
		params[field] = value
	}

	var result SourceUploadResult
	if err := c.postForm(ctx, "smartling upload file", tmsapi.SmartlingFiles.Project(in.ProjectID, "file"), params, "file", in.FilePath, &result); err != nil {
		return SourceUploadResult{}, err
	}
	return result, nil
}

// DownloadSourceFile downloads the original source file content from Smartling.
func (c *HTTPClient) DownloadSourceFile(ctx context.Context, in SourceDownloadInput) (SourceDownloadResult, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return SourceDownloadResult{}, fmt.Errorf("smartling source download: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return SourceDownloadResult{}, fmt.Errorf("smartling source download: file uri is required")
	}

	content, err := c.download("download source file", func() (*http.Response, error) {
		return c.api.SourceFile(ctx, in.ProjectID, strings.TrimSpace(in.FileURI))
	})
	if err != nil {
		return SourceDownloadResult{}, err
	}

	return SourceDownloadResult{
		FileURI: strings.TrimSpace(in.FileURI),
		Content: content,
	}, nil
}

// postForm sends params, and the file at filePath when there is one, as a multipart form. The file
// is streamed, because it can be large.
func (c *HTTPClient) postForm(ctx context.Context, action, path string, params map[string]string, fileField, filePath string, out any) error {
	request := tmsapi.Request{Method: http.MethodPost, Path: path}
	var file *os.File
	if filePath != "" {
		opened, err := os.Open(filePath)
		if err != nil {
			return fmt.Errorf("%s: open file: %w", action, err)
		}
		defer func() { _ = opened.Close() }()
		file = opened
		request.HTTP = c.fileUploadHTTPClient()
	}

	pr, pw := io.Pipe()
	form := multipart.NewWriter(pw)
	request.Stream, request.ContentType = pr, form.FormDataContentType()
	written := make(chan error, 1)
	go func() {
		err := writeForm(form, params, fileField, file)
		_ = pw.CloseWithError(err)
		written <- err
	}()

	err := c.api.Data(ctx, request, out)
	if err != nil {
		// Stops writeForm when Smartling refused before it read everything.
		_ = pr.CloseWithError(err)
	}
	if writeErr := <-written; err == nil {
		err = writeErr
	}
	if err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

func writeForm(form *multipart.Writer, params map[string]string, fileField string, file *os.File) error {
	for name, value := range params {
		if err := form.WriteField(name, value); err != nil {
			return fmt.Errorf("write form field %s: %w", name, err)
		}
	}
	if file != nil {
		part, err := form.CreateFormFile(fileField, filepath.Base(file.Name()))
		if err != nil {
			return fmt.Errorf("create form file: %w", err)
		}
		if _, err := io.Copy(part, file); err != nil {
			return fmt.Errorf("copy file to form: %w", err)
		}
	}
	return form.Close()
}

// ListTranslations returns the translations of one file, or of every file in the project when
// FileURI is empty. Smartling returns nothing unless a file or hashcodes are given.
func (c *HTTPClient) ListTranslations(ctx context.Context, in ListTranslationsInput) ([]StringTranslation, string, error) {
	revision := time.Now().UTC().Format(time.RFC3339Nano)
	if len(in.Locales) == 0 {
		return nil, revision, nil
	}
	fileURIs := []string{strings.TrimSpace(in.FileURI)}
	if fileURIs[0] == "" {
		files, err := c.ListFiles(ctx, FileListInput{ProjectID: in.ProjectID})
		if err != nil {
			return nil, "", err
		}
		fileURIs = fileURIs[:0]
		for _, file := range files {
			fileURIs = append(fileURIs, file.FileURI)
		}
	}

	entries := make([]StringTranslation, 0)
	errs := make([]error, 0)
	for _, locale := range in.Locales {
		trimmedLocale := strings.TrimSpace(locale)
		if trimmedLocale == "" {
			continue
		}
		for _, fileURI := range fileURIs {
			translations, err := c.listFileTranslations(ctx, in.ProjectID, fileURI, trimmedLocale)
			if err != nil {
				errs = append(errs, err)
				continue
			}
			entries = append(entries, translations...)
		}
	}
	if len(errs) > 0 {
		return entries, revision, errors.Join(errs...)
	}
	return entries, revision, nil
}

func (c *HTTPClient) ExportFile(ctx context.Context, in ExportFileInput) ([]storage.Entry, string, error) {
	revision := time.Now().UTC().Format(time.RFC3339Nano)
	if len(in.Locales) == 0 {
		return nil, revision, nil
	}

	entries := make([]storage.Entry, 0)
	errs := make([]error, 0)
	for _, locale := range in.Locales {
		trimmedLocale := strings.TrimSpace(locale)
		if trimmedLocale == "" {
			continue
		}
		content, err := c.downloadFile(ctx, in.ProjectID, trimmedLocale, in.FileURI, "")
		if err != nil {
			errs = append(errs, err)
			continue
		}
		localeEntries, err := decodeFileContent(content, trimmedLocale, in.FileType)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		entries = append(entries, localeEntries...)
	}

	if len(errs) > 0 {
		return entries, revision, errors.Join(errs...)
	}
	return entries, revision, nil
}

// ImportFile imports translations into an uploaded source file, one flat JSON file per locale. It
// never changes the source file.
func (c *HTTPClient) ImportFile(ctx context.Context, in ImportFileInput) (string, error) {
	fileType := strings.TrimSpace(in.FileType)
	if fileType != "" && !strings.EqualFold(fileType, "json") {
		return "", fmt.Errorf("smartling import: unsupported file type %q; sync supports json", fileType)
	}
	byLocale := make(map[string]map[string]string)
	for _, entry := range filterEntries(in.Entries) {
		if byLocale[entry.Locale] == nil {
			byLocale[entry.Locale] = map[string]string{}
		}
		byLocale[entry.Locale][entry.Key] = entry.Value
	}
	for _, locale := range slices.Sorted(maps.Keys(byLocale)) {
		if err := c.importLocaleEntries(ctx, in.ProjectID, in.FileURI, locale, byLocale[locale]); err != nil {
			return "", fmt.Errorf("import %s: %w", locale, err)
		}
	}
	return time.Now().UTC().Format(time.RFC3339Nano), nil
}

func (c *HTTPClient) importLocaleEntries(ctx context.Context, projectID, fileURI, locale string, values map[string]string) error {
	file, err := os.CreateTemp("", "hyperlocalise-smartling-*.json")
	if err != nil {
		return fmt.Errorf("create import file: %w", err)
	}
	defer func() {
		_ = os.Remove(file.Name())
	}()
	if err := errors.Join(json.NewEncoder(file).Encode(values), file.Close()); err != nil {
		return fmt.Errorf("write import file: %w", err)
	}
	_, err = c.ImportTranslationFile(ctx, TranslationImportInput{
		ProjectID: projectID, FileURI: fileURI, FilePath: file.Name(), FileType: "json",
		LocaleID: locale, TranslationState: TranslationStatePublished, Overwrite: true,
	})
	return err
}

func (c *HTTPClient) authenticate(ctx context.Context) (string, error) {
	var session struct {
		AccessToken string `json:"accessToken"`
		ExpiresIn   int    `json:"expiresIn"`
	}
	err := c.api.Data(ctx, tmsapi.Request{
		Method:   http.MethodPost,
		Path:     string(tmsapi.SmartlingAuth) + "/authenticate",
		JSON:     map[string]string{"userIdentifier": c.userIdentifier, "userSecret": c.userSecret},
		Unsigned: true,
	}, &session)
	if err != nil {
		return "", fmt.Errorf("smartling authenticate: %w", err)
	}
	if strings.TrimSpace(session.AccessToken) == "" {
		return "", fmt.Errorf("smartling authenticate: response has no access token")
	}

	c.tokenMu.Lock()
	defer c.tokenMu.Unlock()
	c.cachedAccessToken = session.AccessToken
	c.tokenExpiresAt = time.Time{}
	if session.ExpiresIn > 0 {
		c.tokenExpiresAt = time.Now().UTC().Add(time.Duration(session.ExpiresIn) * time.Second).Add(-time.Minute)
	}
	return session.AccessToken, nil
}

func (c *HTTPClient) accessToken(ctx context.Context) (string, error) {
	c.tokenMu.Lock()
	cached := c.cachedAccessToken
	expiresAt := c.tokenExpiresAt
	c.tokenMu.Unlock()

	now := time.Now().UTC()
	if strings.TrimSpace(cached) != "" {
		if expiresAt.IsZero() || now.Before(expiresAt) {
			return cached, nil
		}
	}
	return c.authenticate(ctx)
}

func (c *HTTPClient) listFileTranslations(ctx context.Context, projectID, fileURI, locale string) ([]StringTranslation, error) {
	items, err := listItems[smartlingStringTranslation](ctx, c, fmt.Sprintf("list translations %s %q", locale, fileURI),
		tmsapi.SmartlingStrings.Project(projectID, "translations"),
		tmsapi.List{Query: url.Values{"fileUri": {fileURI}, "targetLocaleId": {locale}}, Limit: translationsLimit})
	if err != nil {
		return nil, err
	}
	out := make([]StringTranslation, 0, len(items))
	for _, item := range items {
		key, value := item.key(fileURI), item.value()
		if key == "" || value == "" {
			continue
		}
		out = append(out, StringTranslation{Key: key, Locale: locale, Value: value})
	}
	return out, nil
}

type smartlingStringTranslation struct {
	Keys []struct {
		FileURI string `json:"fileUri"`
		Key     string `json:"key"`
	} `json:"keys"`
	StringText       string `json:"stringText"`
	ParsedStringText string `json:"parsedStringText"`
	Translations     []struct {
		Translation string `json:"translation"`
		PluralForm  string `json:"pluralForm"`
	} `json:"translations"`
}

// key returns the string's key in the file. Files without keys use the source text.
func (t smartlingStringTranslation) key(fileURI string) string {
	for _, key := range t.Keys {
		if key.FileURI == fileURI && strings.TrimSpace(key.Key) != "" {
			return strings.TrimSpace(key.Key)
		}
	}
	return cmp.Or(strings.TrimSpace(t.ParsedStringText), strings.TrimSpace(t.StringText))
}

// value skips plural forms, because a sync entry holds one value per key.
func (t smartlingStringTranslation) value() string {
	for _, translation := range t.Translations {
		if translation.PluralForm == "" {
			return translation.Translation
		}
	}
	return ""
}

func (c *HTTPClient) fileUploadTimeout() time.Duration {
	timeout := defaultFileUploadTimeout
	if c.timeout > timeout {
		timeout = c.timeout
	}
	return timeout
}

func (c *HTTPClient) fileUploadHTTPClient() *http.Client {
	timeout := c.fileUploadTimeout()
	if c.http != nil && c.http.Timeout == timeout {
		return c.http
	}
	var transport http.RoundTripper
	if c.http != nil {
		transport = c.http.Transport
	}
	return &http.Client{Timeout: timeout, Transport: transport}
}

func (c *HTTPClient) downloadFile(ctx context.Context, projectID, locale, fileURI, retrievalType string) ([]byte, error) {
	query := url.Values{"fileUri": {fileURI}}
	if retrievalType != "" {
		query.Set("retrievalType", retrievalType)
	}
	return c.download("download file "+locale, func() (*http.Response, error) {
		return c.api.Do(ctx, tmsapi.Request{Method: http.MethodGet, Path: tmsapi.SmartlingFiles.Project(projectID, "locales", locale, "file"), Query: query})
	})
}

func (c *HTTPClient) download(action string, send func() (*http.Response, error)) ([]byte, error) {
	resp, err := send()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	defer func() { _ = resp.Body.Close() }()
	return readLimitedResponseBody(resp.Body, maxDownloadBytes)
}

func readLimitedResponseBody(body io.Reader, maxBytes int64) ([]byte, error) {
	content, err := io.ReadAll(io.LimitReader(body, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > maxBytes {
		return nil, fmt.Errorf("response body exceeds maximum size of %d bytes", maxBytes)
	}
	return content, nil
}

// TranslationDownloadInput contains the parameters for downloading a translated file from Smartling.
type TranslationDownloadInput struct {
	ProjectID     string
	FileURI       string
	LocaleID      string
	RetrievalType string
}

// TranslationDownloadResult contains the results of a translation file download from Smartling.
type TranslationDownloadResult struct {
	LocaleID string
	Content  []byte
}

const (
	TranslationStatePublished       = "PUBLISHED"
	TranslationStatePostTranslation = "POST_TRANSLATION"
)

// TranslationImportInput contains the parameters for importing a translated file into Smartling.
type TranslationImportInput struct {
	ProjectID        string
	FileURI          string
	FilePath         string
	FileType         string
	LocaleID         string
	TranslationState string
	Overwrite        bool
}

// TranslationImportResult contains the results of a translation file import.
type TranslationImportResult struct {
	WordCount   int `json:"wordCount"`
	StringCount int `json:"stringCount"`
}

type translationImportErrorItem struct {
	FileURI        string   `json:"fileUri"`
	ImportKey      string   `json:"importKey"`
	StringHashcode string   `json:"stringHashcode"`
	Messages       []string `json:"messages"`
}

type translationImportPayload struct {
	WordCount               int                          `json:"wordCount"`
	StringCount             int                          `json:"stringCount"`
	TranslationImportErrors []translationImportErrorItem `json:"translationImportErrors"`
}

func normalizeTranslationImportState(state string) (string, error) {
	normalized := strings.ToUpper(strings.TrimSpace(state))
	switch normalized {
	case TranslationStatePublished, TranslationStatePostTranslation:
		return normalized, nil
	default:
		return "", fmt.Errorf("smartling import: translationState must be PUBLISHED or POST_TRANSLATION")
	}
}

func (p translationImportPayload) result() (TranslationImportResult, error) {
	if len(p.TranslationImportErrors) == 0 {
		return TranslationImportResult{WordCount: p.WordCount, StringCount: p.StringCount}, nil
	}
	first := p.TranslationImportErrors[0]
	msg := strings.Join(first.Messages, "; ")
	if strings.TrimSpace(msg) == "" {
		msg = "import failed"
	}
	if key := strings.TrimSpace(first.ImportKey); key != "" {
		msg = fmt.Sprintf("first key=%s: %s", key, msg)
	}
	return TranslationImportResult{}, fmt.Errorf("smartling import: %d string error(s); %s", len(p.TranslationImportErrors), msg)
}

// ImportTranslationFile imports a pre-translated locale file for an existing source file URI.
func (c *HTTPClient) ImportTranslationFile(ctx context.Context, in TranslationImportInput) (TranslationImportResult, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return TranslationImportResult{}, fmt.Errorf("smartling import: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return TranslationImportResult{}, fmt.Errorf("smartling import: file uri is required")
	}
	if strings.TrimSpace(in.FilePath) == "" {
		return TranslationImportResult{}, fmt.Errorf("smartling import: file path is required")
	}
	if strings.TrimSpace(in.FileType) == "" {
		return TranslationImportResult{}, fmt.Errorf("smartling import: file type is required")
	}
	if strings.TrimSpace(in.LocaleID) == "" {
		return TranslationImportResult{}, fmt.Errorf("smartling import: locale id is required")
	}
	state, err := normalizeTranslationImportState(in.TranslationState)
	if err != nil {
		return TranslationImportResult{}, err
	}

	params := map[string]string{
		"fileUri":          strings.TrimSpace(in.FileURI),
		"fileType":         strings.TrimSpace(in.FileType),
		"translationState": state,
	}
	if in.Overwrite {
		params["overwrite"] = "true"
	}

	path := tmsapi.SmartlingFiles.Project(in.ProjectID, "locales", in.LocaleID, "file", "import")
	var payload translationImportPayload
	if err := c.postForm(ctx, "smartling import file", path, params, "file", in.FilePath, &payload); err != nil {
		return TranslationImportResult{}, err
	}
	return payload.result()
}

// DownloadTranslationFile downloads a translated file from Smartling for a specific locale.
func (c *HTTPClient) DownloadTranslationFile(ctx context.Context, in TranslationDownloadInput) (TranslationDownloadResult, error) {
	if strings.TrimSpace(in.ProjectID) == "" {
		return TranslationDownloadResult{}, fmt.Errorf("smartling download: project id is required")
	}
	if strings.TrimSpace(in.FileURI) == "" {
		return TranslationDownloadResult{}, fmt.Errorf("smartling download: file uri is required")
	}
	if strings.TrimSpace(in.LocaleID) == "" {
		return TranslationDownloadResult{}, fmt.Errorf("smartling download: locale id is required")
	}

	retrievalType, err := NormalizeRetrievalType(in.RetrievalType)
	if err != nil {
		return TranslationDownloadResult{}, err
	}

	content, err := c.downloadFile(ctx, strings.TrimSpace(in.ProjectID), strings.TrimSpace(in.LocaleID), strings.TrimSpace(in.FileURI), retrievalType)
	if err != nil {
		return TranslationDownloadResult{}, err
	}

	return TranslationDownloadResult{LocaleID: in.LocaleID, Content: content}, nil
}

func decodeFileContent(content []byte, locale string, fileType string) ([]storage.Entry, error) {
	fileType = strings.ToLower(strings.TrimSpace(fileType))
	if fileType == "" {
		fileType = "json"
	}
	if fileType != "json" {
		return nil, fmt.Errorf("decode file content for %s: unsupported file type %q", locale, fileType)
	}

	// Try flat map first (one locale per file).
	var flat map[string]string
	if err := json.Unmarshal(content, &flat); err == nil {
		entries := make([]storage.Entry, 0, len(flat))
		for key, value := range flat {
			entries = append(entries, storage.Entry{Key: key, Locale: locale, Value: value})
		}
		return entries, nil
	}

	// Fall back to nested locale-keyed map.
	var nested map[string]map[string]string
	if err := json.Unmarshal(content, &nested); err != nil {
		return nil, fmt.Errorf("decode file content for %s: %w", locale, err)
	}
	localeItems, ok := nested[locale]
	if !ok {
		return nil, fmt.Errorf("decode file content for %s: locale not found in nested map", locale)
	}
	entries := make([]storage.Entry, 0, len(localeItems))
	for key, value := range localeItems {
		entries = append(entries, storage.Entry{Key: key, Locale: locale, Value: value})
	}
	return entries, nil
}

// GlossaryDownloadRequest identifies the Smartling glossary to export.
type GlossaryDownloadRequest struct {
	AccountUID  string
	GlossaryUID string
	Languages   []string
}

// GlossaryDownloadResult summarizes a Smartling glossary CSV export.
type GlossaryDownloadResult struct {
	Entries int
}

type smartlingGlossaryEntry struct {
	EntryUID string `json:"entryUid"`
	// Term is the entry's term in the glossary's first language that wasn't asked
	// for. Smartling answers it as one of the translations.
	Term         string                         `json:"-"`
	Definition   string                         `json:"definition"`
	PartOfSpeech string                         `json:"partOfSpeech"`
	LabelUIDs    []string                       `json:"labelUids"`
	Archived     bool                           `json:"archived"`
	Translations []smartlingGlossaryTranslation `json:"translations"`
}

type smartlingGlossaryTranslation struct {
	LocaleID string `json:"localeId"`
	Term     string `json:"term"`
	Notes    string `json:"notes"`
}

func (c *HTTPClient) listGlossaryEntries(ctx context.Context, accountUID, glossaryUID string, requested []string) ([]smartlingGlossaryEntry, error) {
	const action = "list glossary entries"
	var glossary GlossarySummary
	if err := c.api.Glossary(ctx, accountUID, glossaryUID, &glossary); err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	found, err := tmsapi.SmartlingGlossaryEntries[smartlingGlossaryEntry](ctx, c.api, accountUID, glossaryUID, glossary.LocaleIDs, tmsapi.List{Limit: glossaryLimit})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	// The requested languages come last, because they are wanted as translations.
	termLocales := slices.Clone(glossary.LocaleIDs)
	slices.SortStableFunc(termLocales, func(left, right string) int {
		rank := func(locale string) int {
			if slices.Contains(requested, locale) {
				return 1
			}
			return 0
		}
		return rank(left) - rank(right)
	})
	entries := make([]smartlingGlossaryEntry, 0, len(found))
	for _, entry := range found {
		if entry.Archived {
			continue
		}
		entries = append(entries, entry.splitTerm(termLocales))
	}
	return entries, nil
}

// splitTerm takes the term in the first of these languages that has one out of the
// translations.
func (e smartlingGlossaryEntry) splitTerm(localeIDs []string) smartlingGlossaryEntry {
	for _, localeID := range localeIDs {
		index := slices.IndexFunc(e.Translations, func(translation smartlingGlossaryTranslation) bool {
			return translation.LocaleID == localeID && strings.TrimSpace(translation.Term) != ""
		})
		if index >= 0 {
			e.Term = e.Translations[index].Term
			e.Translations = slices.Delete(slices.Clone(e.Translations), index, index+1)
			break
		}
	}
	return e
}

var smartlingGlossaryCSVHeader = []string{
	"account_uid",
	"glossary_uid",
	"entry_uid",
	"term",
	"definition",
	"part_of_speech",
	"label_uids",
	"translation_locale",
	"translation_term",
	"translation_notes",
	"translation_definition",
}

// WriteGlossaryCSV downloads Smartling glossary terms and writes them as stable CSV.
func (c *HTTPClient) WriteGlossaryCSV(ctx context.Context, req GlossaryDownloadRequest, w io.Writer) (GlossaryDownloadResult, error) {
	if strings.TrimSpace(req.AccountUID) == "" {
		return GlossaryDownloadResult{}, fmt.Errorf("smartling glossary download: account uid is required")
	}
	if strings.TrimSpace(req.GlossaryUID) == "" {
		return GlossaryDownloadResult{}, fmt.Errorf("smartling glossary download: glossary uid is required")
	}
	if w == nil {
		return GlossaryDownloadResult{}, fmt.Errorf("smartling glossary download: writer is nil")
	}

	entries, err := c.listGlossaryEntries(ctx, req.AccountUID, req.GlossaryUID, splitLocales(req.Languages))
	if err != nil {
		return GlossaryDownloadResult{}, err
	}

	rows := smartlingGlossaryCSVRows(req.AccountUID, req.GlossaryUID, entries, req.Languages)

	writer := csv.NewWriter(w)
	if err := writer.Write(smartlingGlossaryCSVHeader); err != nil {
		return GlossaryDownloadResult{}, fmt.Errorf("write smartling glossary csv header: %w", err)
	}
	for _, row := range rows {
		if err := writer.Write(csvsafe.EscapeRow(row)); err != nil {
			return GlossaryDownloadResult{}, fmt.Errorf("write smartling glossary csv row: %w", err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return GlossaryDownloadResult{}, fmt.Errorf("flush smartling glossary csv: %w", err)
	}

	return GlossaryDownloadResult{Entries: len(rows)}, nil
}

// splitLocales reads a list whose items can be comma-separated lists.
func splitLocales(values []string) []string {
	var out []string
	for _, value := range values {
		for _, part := range strings.Split(value, ",") {
			if locale := strings.TrimSpace(part); locale != "" {
				out = append(out, locale)
			}
		}
	}
	return out
}

func smartlingGlossaryCSVRows(accountUID, glossaryUID string, entries []smartlingGlossaryEntry, locales []string) [][]string {
	localeSet := make(map[string]struct{}, len(locales))
	for _, locale := range splitLocales(locales) {
		localeSet[locale] = struct{}{}
	}

	sortedEntries := slices.Clone(entries)
	slices.SortStableFunc(sortedEntries, func(left, right smartlingGlossaryEntry) int {
		if left.Term != right.Term {
			return cmp.Compare(left.Term, right.Term)
		}
		return cmp.Compare(left.EntryUID, right.EntryUID)
	})

	var rows [][]string
	for _, entry := range sortedEntries {
		translations := slices.Clone(entry.Translations)
		slices.SortStableFunc(translations, func(left, right smartlingGlossaryTranslation) int {
			return cmp.Compare(left.LocaleID, right.LocaleID)
		})

		wroteTranslation := false
		for _, translation := range translations {
			if len(localeSet) > 0 {
				if _, ok := localeSet[translation.LocaleID]; !ok {
					continue
				}
			}
			rows = append(rows, smartlingGlossaryCSVRow(accountUID, glossaryUID, entry, &translation))
			wroteTranslation = true
		}

		if !wroteTranslation && len(localeSet) == 0 {
			rows = append(rows, smartlingGlossaryCSVRow(accountUID, glossaryUID, entry, nil))
		}
	}
	return rows
}

func smartlingGlossaryCSVRow(accountUID, glossaryUID string, entry smartlingGlossaryEntry, translation *smartlingGlossaryTranslation) []string {
	row := []string{
		accountUID,
		glossaryUID,
		entry.EntryUID,
		entry.Term,
		entry.Definition,
		entry.PartOfSpeech,
		strings.Join(entry.LabelUIDs, ","),
		"",
		"",
		"",
		"",
	}
	if translation != nil {
		row[7] = translation.LocaleID
		row[8] = translation.Term
		row[9] = translation.Notes
	}
	return row
}
