package tmscatalog

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

type phraseListedKey struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	DataType    *string `json:"data_type"`
}

func (k phraseListedKey) live(sourceTexts map[string]string) LiveString {
	return LiveString{
		ID:         k.ID,
		Key:        k.Name,
		SourceText: firstNonBlank(sourceTexts[k.ID], k.Name),
		Context:    trimmedPtr(k.Description),
		Type:       k.DataType,
	}
}

// localeTranslations reads a locale's translations of keys, by key ID. A plural
// key has one per form; the last is what StringTranslation shows too.
func (p *phraseStrings) localeTranslations(ctx context.Context, ref StringRef, localeID string, keys []phraseListedKey) (map[string]*phraseTranslation, error) {
	byKey := map[string]*phraseTranslation{}
	if localeID == "" || len(keys) == 0 {
		return byKey, nil
	}
	ids := make([]string, len(keys))
	for i, key := range keys {
		ids[i] = key.ID
	}
	params := url.Values{"locale_id": {localeID}, "q": {"key.id:" + strings.Join(ids, ",")}}
	if branch := phraseBranch(ref); branch != "" {
		params.Set("branch", branch)
	}
	translations, err := phraseStringsList[phraseTranslation](ctx, p.client, "/projects/"+url.PathEscape(ref.ProjectID)+"/translations?"+params.Encode())
	if err != nil {
		return nil, err
	}
	for i := range translations {
		if !blank(deref(translations[i].Content)) {
			byKey[translations[i].Key.ID] = &translations[i]
		}
	}
	return byKey, nil
}

// sourceTexts reads the source locale's text of keys, by key ID.
func (p *phraseStrings) sourceTexts(ctx context.Context, ref StringRef, sourceLocaleID string, keys []phraseListedKey) (map[string]string, error) {
	translations, err := p.localeTranslations(ctx, ref, sourceLocaleID, keys)
	if err != nil {
		return nil, err
	}
	texts := make(map[string]string, len(translations))
	for id, translation := range translations {
		texts[id] = *translation.Content
	}
	return texts, nil
}

// ListStrings lists the keys an upload brought in, or the one key file is.
func (p *phraseStrings) ListStrings(ctx context.Context, projectID string, file File, query StringListQuery) (StringListPage, error) {
	if query.Filter == "has_issues" {
		return StringListPage{}, stringInputError("phrase_cat_queue_filter_unsupported", "Phrase does not support filtering the CAT queue by issues.")
	}
	ref := StringRef{ProjectID: strings.TrimSpace(projectID), Locale: query.Locale, ResourceID: file.ExternalResourceID, SourcePath: file.SourcePath}
	locales, err := phraseStringsList[phraseLocale](ctx, p.client, phraseStringsPath(ref, "/locales"))
	if err != nil {
		return StringListPage{}, err
	}
	if _, err := matchPhraseLocale(locales, query.Locale); err != nil {
		return StringListPage{}, err
	}
	sourceLocaleID := ""
	for _, locale := range locales {
		if locale.Default {
			sourceLocaleID = locale.ID
		}
	}
	resourceID := file.ExternalResourceID
	if _, id, ok := strings.Cut(resourceID, "::"); ok {
		resourceID = id
	}

	if file.ResourceType == "key" {
		var key phraseListedKey
		err := p.client.doJSON(ctx, http.MethodGet, phraseStringsPath(ref, "/keys/"+url.PathEscape(resourceID)), nil, &key)
		if notFound(err) {
			return StringListPage{Strings: []LiveString{}}, nil
		}
		if err != nil {
			return StringListPage{}, err
		}
		texts, err := p.sourceTexts(ctx, ref, sourceLocaleID, []phraseListedKey{key})
		if err != nil {
			return StringListPage{}, err
		}
		return singleString(key.live(texts), query), nil
	}

	payload := map[string]string{"q": "uploads:" + resourceID}
	if branch := phraseBranch(ref); branch != "" {
		payload["branch"] = branch
	}
	return scanStrings(ctx, query, blank(query.Search), func(ctx context.Context, page int) ([]LiveString, bool, error) {
		var keys []phraseListedKey
		path := "/projects/" + url.PathEscape(ref.ProjectID) + "/keys/search?page=" + strconv.Itoa(page) + "&per_page=" + strconv.Itoa(stringScanPageSize)
		if err := p.client.doJSON(ctx, http.MethodPost, path, payload, &keys); err != nil {
			return nil, false, err
		}
		texts, err := p.sourceTexts(ctx, ref, sourceLocaleID, keys)
		if err != nil {
			return nil, false, err
		}
		found := []LiveString{}
		for _, key := range keys {
			if item := key.live(texts); item.matches(query.Search) {
				found = append(found, item)
			}
		}
		return found, len(keys) == stringScanPageSize, nil
	})
}

func (p *phraseStrings) ListProjectStrings(context.Context, string, []string, StringListQuery) (StringListPage, *File, error) {
	return StringListPage{}, nil, ErrUnsupported
}

func (p *phraseStrings) StringLabels(context.Context, string) ([]StringLabel, error) {
	return []StringLabel{}, nil
}
