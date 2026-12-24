package tmscatalog

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const lokaliseKeysPageLimit = 500

func (l *lokalise) JobContent(ctx context.Context, projectID, jobID string) (*JobContent, error) {
	projectID = strings.TrimSpace(projectID)
	task, err := l.task(ctx, projectID, jobID)
	if err != nil || task == nil {
		return nil, err
	}
	content := &JobContent{ExternalJobID: strconv.FormatInt(task.TaskID, 10), SourceLocale: trimmedPtr(task.SourceLanguageISO), TargetLocales: []string{}}
	keyIDs := []int64{}
	for _, language := range task.Languages {
		if locale := strings.TrimSpace(language.LanguageISO); locale != "" {
			content.TargetLocales = append(content.TargetLocales, locale)
		}
		keyIDs = append(keyIDs, language.Keys...)
	}
	if len(content.TargetLocales) == 0 {
		return nil, stringInputError("lokalise_task_missing_target_language", "The Lokalise task has no target language.")
	}
	if content.SourceLocale == nil {
		var project lokaliseProject
		if err := l.get(ctx, "/projects/"+url.PathEscape(projectID), &project); err != nil {
			return nil, err
		}
		content.SourceLocale = trimmedPtr(project.BaseLanguageISO)
	}
	keys, err := l.taskKeys(ctx, projectID, keyIDs)
	if err != nil {
		return nil, err
	}
	content.Units = make([]JobContentUnit, len(keys))
	for index, key := range keys {
		live := key.live(deref(content.SourceLocale))
		unit := JobContentUnit{ID: live.ID, Key: live.Key, SourceText: live.SourceText, Context: live.Context, Translations: []JobContentTranslation{}}
		if files := lokaliseFilenameEntries(key.Filenames); len(files) > 0 {
			unit.FileID = &files[0][1]
		}
		for _, locale := range content.TargetLocales {
			for at := range key.Translations {
				if !strings.EqualFold(strings.TrimSpace(key.Translations[at].LanguageISO), locale) {
					continue
				}
				translation := key.Translations[at].mapped()
				translation.Approved = translation.Approved && !key.IsHidden && !key.IsArchived
				unit.Translations = append(unit.Translations, jobContentTranslation(locale, translation)...)
			}
		}
		content.Units[index] = unit
	}
	return content, nil
}

// taskKeys reads the keys with ids, or all of the project's when a task names none.
func (l *lokalise) taskKeys(ctx context.Context, projectID string, ids []int64) ([]lokaliseListedKey, error) {
	pages := func(ctx context.Context, params url.Values) ([]lokaliseListedKey, error) {
		params.Set("include_translations", "1")
		return lokaliseList[lokaliseListedKey](ctx, l, "/projects/"+url.PathEscape(projectID)+"/keys", "keys", tmsapi.List{Query: params, Limit: lokaliseKeysPageLimit})
	}
	if len(ids) == 0 {
		return pages(ctx, url.Values{})
	}
	slices.Sort(ids)
	return chunked(ctx, slices.Compact(ids), stringScanPageSize, 1, func(ctx context.Context, ids []int64) ([]lokaliseListedKey, error) {
		names := make([]string, len(ids))
		for index, id := range ids {
			names[index] = strconv.FormatInt(id, 10)
		}
		return pages(ctx, url.Values{"filter_key_ids": {strings.Join(names, ",")}})
	})
}

type lokaliseKeyError struct {
	Message string `json:"message"`
	KeyID   int    `json:"key_id"`
	Key     struct {
		KeyID int `json:"key_id"`
	} `json:"key"`
}

// lokaliseKeyErrors is a list, or an object keyed by position.
type lokaliseKeyErrors []lokaliseKeyError

func (e *lokaliseKeyErrors) UnmarshalJSON(raw []byte) error {
	var list []lokaliseKeyError
	if json.Unmarshal(raw, &list) != nil {
		var keyed map[string]lokaliseKeyError
		if err := json.Unmarshal(raw, &keyed); err != nil {
			return err
		}
		list = slices.Collect(maps.Values(keyed))
	}
	*e = list
	return nil
}

// saveJobTranslations saves translations as reviewed, several keys a request.
func (l *lokalise) saveJobTranslations(ctx context.Context, projectID, _ string, translations []JobTranslation) ([]JobTranslationFailure, error) {
	failures := []JobTranslationFailure{}
	byKey := map[int][]JobTranslation{}
	keyIDs := []int{}
	for _, translation := range translations {
		id, err := lokaliseKeyID(StringRef{StringID: translation.StringID})
		if err != nil {
			failures = append(failures, translation.failed(saveFailureMessage(err)))
			continue
		}
		if len(byKey[id]) == 0 {
			keyIDs = append(keyIDs, id)
		}
		byKey[id] = append(byKey[id], translation)
	}
	saved := false
	for chunk := range slices.Chunk(keyIDs, stringScanPageSize) {
		refused, err := l.updateKeys(ctx, projectID, chunk, byKey)
		if err != nil {
			if !saved && providerStatus(err, http.StatusUnauthorized, http.StatusForbidden) {
				return nil, err
			}
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				return nil, err
			}
		}
		saved = saved || err == nil
		for _, id := range chunk {
			message, failed := refused[id]
			if err != nil {
				message, failed = saveFailureMessage(err), true
			}
			if !failed {
				continue
			}
			for _, translation := range byKey[id] {
				failures = append(failures, translation.failed(message))
			}
		}
	}
	return failures, nil
}

// updateKeys returns the keys Lokalise refused, which it answers with a 200.
func (l *lokalise) updateKeys(ctx context.Context, projectID string, keyIDs []int, byKey map[int][]JobTranslation) (map[int]string, error) {
	keyTexts := make(map[int][]string, len(keyIDs))
	for _, id := range keyIDs {
		for _, translation := range byKey[id] {
			keyTexts[id] = append(keyTexts[id], translation.Text)
		}
	}
	plural, err := l.pluralKeys(ctx, projectID, keyTexts)
	if err != nil {
		return nil, err
	}
	keys := make([]map[string]any, len(keyIDs))
	for index, id := range keyIDs {
		texts := []map[string]any{}
		for _, translation := range byKey[id] {
			texts = append(texts, map[string]any{"language_iso": translation.Locale, "translation": lokaliseTranslationValue(translation.Text, plural[id]), "is_unverified": false, "is_reviewed": true})
		}
		keys[index] = map[string]any{"key_id": id, "translations": texts}
	}
	var body struct {
		Keys []struct {
			KeyID int `json:"key_id"`
		} `json:"keys"`
		Errors lokaliseKeyErrors `json:"errors"`
	}
	if err := l.send(ctx, http.MethodPut, "/projects/"+url.PathEscape(projectID)+"/keys", map[string]any{"keys": keys}, &body); err != nil {
		return nil, err
	}
	const unexplained = "Lokalise did not save the translation"
	refused := map[int]string{}
	for _, id := range keyIDs {
		refused[id] = unexplained
	}
	for _, key := range body.Keys {
		delete(refused, key.KeyID)
	}
	for _, failure := range body.Errors {
		if id := max(failure.Key.KeyID, failure.KeyID); id != 0 {
			refused[id] = firstNonBlank(failure.Message, unexplained)
		}
	}
	return refused, nil
}
