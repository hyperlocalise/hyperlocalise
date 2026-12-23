package tmscatalog

import (
	"context"
	"encoding/json"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

type lokaliseListedKey struct {
	KeyID        int                         `json:"key_id"`
	KeyName      json.RawMessage             `json:"key_name"`
	Filenames    json.RawMessage             `json:"filenames"`
	Description  *string                     `json:"description"`
	Context      *string                     `json:"context"`
	IsHidden     bool                        `json:"is_hidden"`
	IsArchived   bool                        `json:"is_archived"`
	IsPlural     bool                        `json:"is_plural"`
	Translations []lokaliseStringTranslation `json:"translations"`
}

func (k lokaliseListedKey) live(sourceLocale string) LiveString {
	name := ""
	// A key name is per platform, in the same shape as its filenames.
	if names := lokaliseFilenameEntries(k.KeyName); len(names) > 0 {
		name = names[0][1]
	}
	item := LiveString{ID: strconv.Itoa(k.KeyID), Key: name, SourceText: name, Context: firstPtr(k.Context, k.Description)}
	for _, translation := range k.Translations {
		if strings.EqualFold(translation.LanguageISO, sourceLocale) && !blank(string(translation.Translation)) {
			item.SourceText = string(translation.Translation)
		}
	}
	if k.IsPlural {
		item.Type = stringPtr("plural")
	}
	return item
}

// ListStrings lists a file's keys, or the one key file is. A Lokalise file is
// the keys that name it on its platform.
func (l *lokalise) ListStrings(ctx context.Context, projectID string, file File, query StringListQuery) (StringListPage, error) {
	if query.Filter == "has_issues" {
		return StringListPage{}, stringInputError("lokalise_cat_queue_filter_unsupported", "Lokalise does not support filtering the CAT queue by issues.")
	}
	if _, err := l.languageISO(ctx, StringRef{ProjectID: projectID, Locale: query.Locale}); err != nil {
		return StringListPage{}, err
	}
	var project lokaliseProject
	if _, err := l.get(ctx, "/projects/"+url.PathEscape(projectID), &project); err != nil {
		return StringListPage{}, err
	}
	sourceLocale := deref(project.BaseLanguageISO)
	params := url.Values{"include_translations": {"1"}}
	if project.BaseLanguageID != nil {
		params.Set("filter_translation_lang_ids", strconv.Itoa(*project.BaseLanguageID))
	}
	list := func(ctx context.Context, params url.Values) ([]lokaliseListedKey, error) {
		var body struct {
			Keys []lokaliseListedKey `json:"keys"`
		}
		_, err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/keys?"+params.Encode(), &body)
		return body.Keys, err
	}

	if file.ResourceType == "key" {
		params.Set("filter_key_ids", file.ExternalResourceID)
		keys, err := list(ctx, params)
		if notFound(err) || (err == nil && len(keys) == 0) {
			return StringListPage{Strings: []LiveString{}}, nil
		}
		if err != nil {
			return StringListPage{}, err
		}
		return singleString(keys[0].live(sourceLocale), query), nil
	}

	platform, filename, ok := strings.Cut(file.ExternalResourceID, "::")
	if !ok {
		return StringListPage{}, stringInputError("invalid_lokalise_file_id", "Lokalise file identifier is invalid.")
	}
	params.Set("filter_platforms", platform)
	// The filter is a comma-separated list, so a name with a comma can't be asked for.
	if !strings.Contains(filename, ",") {
		params.Set("filter_filenames", filename)
	}
	params.Set("limit", strconv.Itoa(stringScanPageSize))
	return scanStrings(ctx, query, false, func(ctx context.Context, page int) ([]LiveString, bool, error) {
		params.Set("page", strconv.Itoa(page))
		keys, err := list(ctx, params)
		if err != nil {
			return nil, false, err
		}
		found := []LiveString{}
		for _, key := range keys {
			// A key can name the file on another platform only.
			inFile := slices.Contains(lokaliseFilenameEntries(key.Filenames), [2]string{platform, filename})
			if item := key.live(sourceLocale); inFile && item.matches(query.Search) {
				found = append(found, item)
			}
		}
		return found, len(keys) == stringScanPageSize, nil
	})
}

func (l *lokalise) ListProjectStrings(context.Context, string, []string, StringListQuery) (StringListPage, *File, error) {
	return StringListPage{}, nil, ErrUnsupported
}

func (l *lokalise) StringLabels(context.Context, string) ([]StringLabel, error) {
	return []StringLabel{}, nil
}
