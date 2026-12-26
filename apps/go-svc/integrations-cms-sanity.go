package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sync/errgroup"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

const (
	sanityPipesSlug = "sanity"
	sanityName      = "Sanity"
	// sanityAPIVersion matches SANITY_API_VERSION in the web app, which imports the same content.
	sanityAPIVersion     = "2025-02-19"
	sanityManageBaseURL  = "https://api.sanity.io/v" + sanityAPIVersion
	sanityMaxFieldName   = 64
	sanityMaxLocale      = 32
	sanitySampleSize     = 100
	sanityMaxRetries     = 5
	sanityRetryBaseDelay = 100 * time.Millisecond
	sanityConcurrency    = 4

	sanityModeDocument = "document"
	sanityModeField    = "field"
	sanityModeNone     = "none"
)

var (
	// The project id becomes part of a host name, so it must not hold anything else.
	sanityProjectIDPattern = regexp.MustCompile(`^[A-Za-z0-9-]+$`)
	sanityDatasetPattern   = regexp.MustCompile(`^~?[a-z0-9][-\w]{0,63}$`)
	sanityFieldNamePattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
	sanityTitleSeparators  = regexp.MustCompile(`[_.\s]+`)
	sanityTitleHumps       = regexp.MustCompile(`([a-z\d])([A-Z])`)
)

func (api *pipesAPI) putSanityToken(r *http.Request, actor pipesActor) (any, int, error) {
	fields := readCMSFields(r)
	token := fields.requiredText("apiToken", cmsMaxSecret)
	if fields.invalid {
		return nil, 0, pipesFailure(http.StatusBadRequest, "sanity_api_token_required", "Paste a Sanity API token with Editor access or higher.")
	}
	// The token is tried before it is saved: a wrong one must not take the place of one that works.
	if _, err := api.sanityManageList(r.Context(), token, "/projects"); err != nil {
		var refusal *cmsRequestError
		if errors.As(err, &refusal) && (refusal.status == http.StatusUnauthorized || refusal.status == http.StatusForbidden) {
			return nil, 0, pipesFailure(http.StatusBadRequest, "sanity_unauthorized", "Sanity refused this API token. Check that you copied all of it and that it hasn't expired, or create a new one in Sanity Manage.")
		}
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, "sanity_unavailable", "Sanity didn't answer, so the token wasn't saved. Try again in a few minutes.")
	}
	status, err := api.upsertAPIKey(r.Context(), actor, sanityPipesSlug, token)
	if err != nil {
		return nil, 0, cmsCredentialError(sanityPipesSlug, sanityName, http.StatusServiceUnavailable, err)
	}
	return map[string]any{"sanity": map[string]bool{
		"connected":            status.Connected,
		"needsReauthorization": status.NeedsReauthorization,
	}}, http.StatusOK, nil
}

func (api *pipesAPI) sanityToken(ctx context.Context, actor pipesActor) (string, error) {
	token, err := api.apiKeyFor(ctx, actor.accountRef(), sanityPipesSlug)
	if err != nil {
		return "", cmsCredentialError(sanityPipesSlug, sanityName, http.StatusServiceUnavailable, err)
	}
	return token, nil
}

// sanityProviderError reports a rejected token; any other failure stays unexpected.
func sanityProviderError(err error) error {
	var failure *cmsRequestError
	if errors.As(err, &failure) && (failure.status == http.StatusUnauthorized || failure.status == http.StatusForbidden) {
		return pipesFailure(http.StatusUnauthorized, "sanity_unauthorized", "Sanity refused the saved token. Paste a new one under Sanity in Integrations.")
	}
	return err
}

func (api *pipesAPI) sanityGet(ctx context.Context, token, endpoint string, retry cmsRetry) ([]byte, error) {
	status, _, body, err := api.cmsGet(ctx, endpoint, http.Header{"Authorization": {"Bearer " + token}}, retry)
	if err != nil {
		return nil, fmt.Errorf("sanity request: %w", err)
	}
	if !isCMSSuccess(status) {
		return nil, &cmsRequestError{status: status, message: "sanity answered with status " + strconv.Itoa(status)}
	}
	return body, nil
}

func (api *pipesAPI) sanityManageList(ctx context.Context, token, path string) ([]map[string]any, error) {
	body, err := api.sanityGet(ctx, token, sanityManageBaseURL+path, cmsRetry{})
	if err != nil {
		return nil, err
	}
	value, ok := cmsDecode(body)
	if !ok {
		return nil, errors.New("sanity returned invalid JSON")
	}
	return cmsObjects(value), nil
}

func (api *pipesAPI) listSanityProjects(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.sanityToken(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	records, err := api.sanityManageList(r.Context(), token, "/projects")
	if err != nil {
		return nil, 0, sanityProviderError(err)
	}
	type project struct {
		ID          string `json:"id"`
		DisplayName string `json:"displayName"`
	}
	projects := []project{}
	for _, record := range records {
		id := cmsFirstString(record, "", "id", "projectId")
		if id == "" {
			continue
		}
		name := strings.TrimSpace(cmsString(record, "displayName"))
		if name == "" {
			name = id
		}
		projects = append(projects, project{ID: id, DisplayName: name})
	}
	return map[string]any{"projects": projects}, http.StatusOK, nil
}

func (api *pipesAPI) listSanityDatasets(r *http.Request, actor pipesActor) (any, int, error) {
	projectID, ok := cmsTrimmed(r.PathValue("projectId"), cmsMaxResourceID)
	if !ok || !sanityProjectIDPattern.MatchString(projectID) {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_sanity_project_id", "Sanity project id is invalid.")
	}
	token, err := api.sanityToken(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	records, err := api.sanityManageList(r.Context(), token, "/projects/"+url.PathEscape(projectID)+"/datasets")
	if err != nil {
		return nil, 0, sanityProviderError(err)
	}
	type dataset struct {
		Name string `json:"name"`
	}
	datasets := []dataset{}
	for _, record := range records {
		if name := strings.TrimSpace(cmsString(record, "name")); name != "" {
			datasets = append(datasets, dataset{Name: name})
		}
	}
	return map[string]any{"datasets": datasets}, http.StatusOK, nil
}

// sanityContent queries one dataset.
type sanityContent struct {
	api                       *pipesAPI
	token, projectID, dataset string
}

// sanityContentFor checks the route before it reads the token.
func (api *pipesAPI) sanityContentFor(r *http.Request, actor pipesActor) (sanityContent, error) {
	projectID, projectOK := cmsTrimmed(r.PathValue("projectId"), cmsMaxResourceID)
	dataset, datasetOK := cmsTrimmed(r.PathValue("dataset"), cmsMaxResourceID)
	if !projectOK || !datasetOK || !sanityProjectIDPattern.MatchString(projectID) || !sanityDatasetPattern.MatchString(dataset) {
		return sanityContent{}, pipesFailure(http.StatusBadRequest, "invalid_sanity_dataset", "Sanity dataset is invalid.")
	}
	token, err := api.sanityToken(r.Context(), actor)
	if err != nil {
		return sanityContent{}, err
	}
	return sanityContent{api: api, token: token, projectID: projectID, dataset: dataset}, nil
}

// fetch runs a GROQ query over published documents, with one optional string parameter.
func (c sanityContent) fetch(ctx context.Context, query, param, value string) (any, error) {
	values := url.Values{"query": {query}, "perspective": {"published"}, "returnQuery": {"false"}}
	if param != "" {
		encoded, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		values.Set("$"+param, string(encoded))
	}
	endpoint := "https://" + c.projectID + ".api.sanity.io/v" + sanityAPIVersion + "/data/query/" + url.PathEscape(c.dataset) + "?" + values.Encode()
	body, err := c.api.sanityGet(ctx, c.token, endpoint, cmsRetry{
		attempts: sanityMaxRetries,
		network:  true,
		status: func(status int) bool {
			return status == http.StatusTooManyRequests || status == http.StatusBadGateway || status == http.StatusServiceUnavailable
		},
		delay: func(attempt int, _ http.Header) time.Duration {
			return sanityRetryBaseDelay<<attempt + time.Duration(rand.Int64N(int64(sanityRetryBaseDelay)))
		},
	})
	if err != nil {
		return nil, err
	}
	decoded, ok := cmsDecode(body)
	if !ok {
		return nil, errors.New("sanity returned invalid JSON")
	}
	return cmsObject(decoded)["result"], nil
}

func (api *pipesAPI) listSanityTypes(r *http.Request, actor pipesActor) (any, int, error) {
	content, err := api.sanityContentFor(r, actor)
	if err != nil {
		return nil, 0, err
	}
	result, err := content.fetch(r.Context(), `array::unique(*[defined(_type) && !(_id in path("drafts.**"))]._type)`, "", "")
	if err != nil {
		return nil, 0, sanityProviderError(err)
	}
	typeNames := []string{}
	names, _ := result.([]any)
	for _, entry := range names {
		if name, ok := entry.(string); ok && !isSanityHelperType(name) {
			typeNames = append(typeNames, name)
		}
	}
	return map[string]any{"typeNames": typeNames}, http.StatusOK, nil
}

// sanityCatalog names the document type and fields that hold a Studio's locales.
type sanityCatalog struct {
	documentType, tagField, titleField string
}

type sanityLocale struct {
	Tag   string `json:"tag"`
	Title string `json:"title"`
}

// sanityQueryText reads an optional query parameter, which must not be blank when it is sent.
func sanityQueryText(query url.Values, key, fallback string, limit int) (string, bool) {
	if !query.Has(key) {
		return fallback, true
	}
	return cmsTrimmed(query.Get(key), limit)
}

func readSanityCatalog(query url.Values) (sanityCatalog, bool) {
	documentType, typeOK := sanityQueryText(query, "localeType", "locale", cmsMaxResourceID)
	tagField, tagOK := sanityQueryText(query, "tagField", "tag", sanityMaxFieldName)
	titleField, titleOK := sanityQueryText(query, "titleField", "name", sanityMaxFieldName)
	ok := typeOK && tagOK && titleOK
	for _, name := range []string{documentType, tagField, titleField} {
		// Field names are written into the query, so they must be plain names.
		ok = ok && sanityFieldNamePattern.MatchString(name)
	}
	return sanityCatalog{documentType: documentType, tagField: tagField, titleField: titleField}, ok
}

func (api *pipesAPI) listSanityLocales(r *http.Request, actor pipesActor) (any, int, error) {
	catalog, ok := readSanityCatalog(r.URL.Query())
	if !ok {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_sanity_locale_catalog", "Locale catalog query is invalid.")
	}
	content, err := api.sanityContentFor(r, actor)
	if err != nil {
		return nil, 0, err
	}
	locales, err := content.locales(r.Context(), catalog)
	if err != nil {
		return nil, 0, sanityProviderError(err)
	}
	return map[string]any{
		"locales":   locales,
		"languages": sanityLocaleTags(locales),
		"source":    sanityLocaleSource(len(locales), 0),
	}, http.StatusOK, nil
}

func sanityLocaleTags(locales []sanityLocale) []string {
	tags := make([]string, 0, len(locales))
	for _, locale := range locales {
		tags = append(tags, locale.Tag)
	}
	return tags
}

func sanityLocaleSource(catalog, inferred int) string {
	switch {
	case catalog > 0:
		return "catalog"
	case inferred > 0:
		return "inferred"
	}
	return "none"
}

func (c sanityContent) locales(ctx context.Context, catalog sanityCatalog) ([]sanityLocale, error) {
	result, err := c.fetch(ctx, fmt.Sprintf(`*[_type == $documentType && defined(%[1]s) && !(_id in path("drafts.**"))] | order(%[1]s asc) {
    "tag": %[1]s,
    "title": coalesce(%[2]s, %[1]s)
  }`, catalog.tagField, catalog.titleField), "documentType", catalog.documentType)
	if err != nil {
		return nil, err
	}
	locales := []sanityLocale{}
	seen := map[string]struct{}{}
	for _, row := range cmsObjects(result) {
		tag := strings.TrimSpace(cmsString(row, "tag"))
		if _, dup := seen[tag]; dup || tag == "" {
			continue
		}
		seen[tag] = struct{}{}
		title := strings.TrimSpace(cmsString(row, "title"))
		if title == "" {
			title = tag
		}
		locales = append(locales, sanityLocale{Tag: tag, Title: title})
	}
	collator := collate.New(language.English)
	slices.SortStableFunc(locales, func(a, b sanityLocale) int { return collator.CompareString(a.Tag, b.Tag) })
	return locales, nil
}

type sanityDocumentType struct {
	Name      string   `json:"name"`
	Title     string   `json:"title"`
	I18nMode  string   `json:"i18nMode"`
	Languages []string `json:"languages"`
}

func (api *pipesAPI) listSanityDocumentTypes(r *http.Request, actor pipesActor) (any, int, error) {
	query := r.URL.Query()
	catalog, catalogOK := readSanityCatalog(query)
	sourceLocale, sourceOK := sanityQueryText(query, "sourceLocale", "", sanityMaxLocale)
	if !catalogOK || !sourceOK {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_sanity_document_types", "Document type query is invalid.")
	}
	content, err := api.sanityContentFor(r, actor)
	if err != nil {
		return nil, 0, err
	}
	selected := uniqueSanityNames(strings.Split(query.Get("typeNames"), ","))
	result, err := content.documentTypes(r.Context(), selected, catalog, sourceLocale)
	if err != nil {
		return nil, 0, sanityProviderError(err)
	}
	return result, http.StatusOK, nil
}

// uniqueSanityNames trims names and drops blanks and repeats, keeping their order.
func uniqueSanityNames(values []string) []string {
	unique := []string{}
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" && !slices.Contains(unique, value) {
			unique = append(unique, value)
		}
	}
	return unique
}

func sortedSanityTags(values []string) []string {
	tags := uniqueSanityNames(values)
	collator := collate.New(language.English)
	slices.SortStableFunc(tags, collator.CompareString)
	return tags
}

func (c sanityContent) documentTypes(ctx context.Context, selected []string, catalog sanityCatalog, sourceLocale string) (map[string]any, error) {
	locales, err := c.locales(ctx, catalog)
	if err != nil {
		return nil, err
	}
	catalogTags := sanityLocaleTags(locales)
	linked, err := c.linkedTranslations(ctx)
	if err != nil {
		return nil, err
	}

	detected := make([]*sanityDocumentType, len(selected))
	group, groupCtx := errgroup.WithContext(ctx)
	group.SetLimit(sanityConcurrency)
	for i, name := range selected {
		if isSanityHelperType(name) {
			continue
		}
		group.Go(func() error {
			linkedLanguages, isLinked := linked[name]
			mode, languages, err := c.detectType(groupCtx, name, linkedLanguages, isLinked)
			if err != nil {
				return err
			}
			// A Studio's own locale list is the only valid choice when it has one.
			if mode != sanityModeNone && len(catalogTags) > 0 {
				languages = catalogTags
			}
			detected[i] = &sanityDocumentType{Name: name, Title: sanityTypeTitle(name), I18nMode: mode, Languages: languages}
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return nil, err
	}

	types := []sanityDocumentType{}
	found := []string{}
	languagesByType := map[string][]string{}
	for _, entry := range detected {
		if entry == nil {
			continue
		}
		types = append(types, *entry)
		languagesByType[entry.Name] = entry.Languages
		found = append(found, entry.Languages...)
	}
	languages := sortedSanityTags(found)
	source := sanityLocaleSource(len(catalogTags), len(languages))
	if len(catalogTags) > 0 {
		languages = catalogTags
	}
	result := map[string]any{"types": types, "languages": languages, "localeSource": source}
	if unsupported := unsupportedSanityTypes(sourceLocale, selected, languages, languagesByType); len(unsupported) > 0 {
		result["unsupportedSourceTypes"] = unsupported
	}
	return result, nil
}

// linkedTranslations maps each type in the translation metadata documents to its languages.
func (c sanityContent) linkedTranslations(ctx context.Context) (map[string][]string, error) {
	rows, err := c.fetch(ctx, `*[_type == "translation.metadata"]{ translations[]{ _key, language, "type": value->_type } }`, "", "")
	if err != nil {
		return nil, err
	}
	linked := map[string][]string{}
	for _, row := range cmsObjects(rows) {
		for _, translation := range cmsObjects(row["translations"]) {
			name := strings.TrimSpace(cmsString(translation, "type"))
			if name == "" {
				continue
			}
			languages := linked[name]
			if tag := sanityEntryLanguage(translation); tag != "" {
				languages = append(languages, tag)
			}
			linked[name] = languages
		}
	}
	return linked, nil
}

// detectType finds how a type is localized and which languages its documents use.
func (c sanityContent) detectType(ctx context.Context, name string, linkedLanguages []string, isLinked bool) (string, []string, error) {
	query := `*[_type == $type && defined(language)].language`
	if !isLinked {
		query = fmt.Sprintf(`*[_type == $type && defined(language)][0...%d].language`, sanitySampleSize)
	}
	rows, err := c.fetch(ctx, query, "type", name)
	if err != nil {
		return "", nil, err
	}
	languages := slices.Clone(linkedLanguages)
	entries, _ := rows.([]any)
	hasLanguageField := false
	for _, entry := range entries {
		tag, ok := entry.(string)
		if !ok {
			tag = cmsString(cmsObject(entry), "language")
		}
		if strings.TrimSpace(tag) != "" {
			hasLanguageField = true
			languages = append(languages, tag)
		}
	}
	if isLinked || hasLanguageField {
		return sanityModeDocument, sortedSanityTags(languages), nil
	}

	samples, err := c.fetch(ctx, fmt.Sprintf(`*[_type == $type][0...%d]`, sanitySampleSize), "type", name)
	if err != nil {
		return "", nil, err
	}
	localized := false
	fieldLanguages := []string{}
	for _, document := range cmsObjects(samples) {
		for _, value := range document {
			items, _ := value.([]any)
			for i, item := range items {
				if tag := sanityLocalizedEntryLanguage(item); tag != "" {
					localized = localized || i == 0
					fieldLanguages = append(fieldLanguages, tag)
				}
			}
		}
	}
	if !localized {
		return sanityModeNone, []string{}, nil
	}
	return sanityModeField, sortedSanityTags(fieldLanguages), nil
}

func sanityEntryLanguage(entry map[string]any) string {
	if tag := strings.TrimSpace(cmsString(entry, "language")); tag != "" {
		return tag
	}
	return strings.TrimSpace(cmsString(entry, "_key"))
}

// sanityLocalizedEntryLanguage is the language of an internationalized-array entry, or empty for
// anything else.
func sanityLocalizedEntryLanguage(value any) string {
	entry := cmsObject(value)
	if _, hasValue := entry["value"]; !hasValue || !strings.HasPrefix(cmsString(entry, "_type"), "internationalizedArray") {
		return ""
	}
	return sanityEntryLanguage(entry)
}

func isSanityHelperType(name string) bool {
	name = strings.TrimSpace(name)
	return name == "" || name == "locale" || name == "translation.metadata" ||
		strings.HasPrefix(name, "sanity.") || strings.HasPrefix(name, "assist.") || strings.HasPrefix(name, "media.")
}

// sanityTypeTitle turns a schema name into a label, such as landingPage into Landing Page.
func sanityTypeTitle(name string) string {
	spaced := sanityTitleSeparators.ReplaceAllString(name, " ")
	words := strings.Fields(sanityTitleHumps.ReplaceAllString(spaced, "$1 $2"))
	if len(words) == 0 {
		return name
	}
	for i, word := range words {
		runes := []rune(word)
		words[i] = strings.ToUpper(string(runes[0])) + string(runes[1:])
	}
	return strings.Join(words, " ")
}

// unsupportedSanityTypes lists the selected types that do not have the source locale.
func unsupportedSanityTypes(sourceLocale string, selected, languages []string, languagesByType map[string][]string) []string {
	if sourceLocale == "" {
		return nil
	}
	if resolved := resolveCMSLocale(sourceLocale, languages); resolved != "" {
		sourceLocale = resolved
	}
	var unsupported []string
	for _, name := range selected {
		available, ok := languagesByType[name]
		if !ok {
			available = languages
		}
		if len(available) > 0 && resolveCMSLocale(sourceLocale, available) == "" {
			unsupported = append(unsupported, name)
		}
	}
	return unsupported
}
