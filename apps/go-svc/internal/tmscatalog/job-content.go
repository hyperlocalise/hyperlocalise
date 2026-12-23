package tmscatalog

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
)

// JobContent is what an agent needs to work on a job: its strings and their
// translations into the job's languages.
type JobContent struct {
	ExternalJobID string           `json:"externalJobId"`
	SourceLocale  *string          `json:"sourceLocale"`
	TargetLocales []string         `json:"targetLocales"`
	Units         []JobContentUnit `json:"units"`
	// Details are facts for the agent run's log.
	Details map[string]any `json:"providerPayload,omitempty"`
}

// JobContentUnit is one string of a job.
type JobContentUnit struct {
	ID           string                  `json:"externalStringId"`
	Key          string                  `json:"key"`
	SourceText   string                  `json:"sourceText"`
	Context      *string                 `json:"context"`
	FileID       *string                 `json:"fileId"`
	Translations []JobContentTranslation `json:"translations"`
}

// JobContentTranslation is a string's text in one of the job's languages.
type JobContentTranslation struct {
	Locale     string  `json:"locale"`
	Text       string  `json:"text"`
	ExternalID *string `json:"externalTranslationId"`
	Approved   bool    `json:"isApproved"`
}

func jobContentTranslation(locale string, translation *StringTranslation) []JobContentTranslation {
	if translation == nil || blank(translation.Text) {
		return []JobContentTranslation{}
	}
	return []JobContentTranslation{{Locale: locale, Text: translation.Text, ExternalID: translation.ExternalID, Approved: translation.Approved}}
}

// JobTranslation is a reviewed translation to save. Only Smartling needs FileID.
type JobTranslation struct {
	StringID string `json:"externalStringId"`
	FileID   string `json:"fileId"`
	Locale   string `json:"locale"`
	Text     string `json:"text"`
}

// JobTranslationFailure is one translation the TMS did not take, and why.
type JobTranslationFailure struct {
	StringID string `json:"externalStringId"`
	Locale   string `json:"locale"`
	Message  string `json:"message"`
}

func (t JobTranslation) failed(message string) JobTranslationFailure {
	return JobTranslationFailure{StringID: t.StringID, Locale: t.Locale, Message: message}
}

// JobContentStore reads a job's content and saves what an agent made of it.
type JobContentStore interface {
	// JobContent returns nil when the project has no such job.
	JobContent(ctx context.Context, projectID, jobID string) (*JobContent, error)
	// saveJobTranslations returns an error only when nothing was saved. Each
	// string is in translations once per locale, with a text.
	saveJobTranslations(ctx context.Context, projectID, jobID string, translations []JobTranslation) ([]JobTranslationFailure, error)
}

// SaveJobTranslations saves translations and marks them reviewed, except in
// Smartling, where its own review still runs. It returns those that were not
// saved, or an error when none were.
func SaveJobTranslations(ctx context.Context, store JobContentStore, projectID, jobID string, translations []JobTranslation) ([]JobTranslationFailure, error) {
	failures := []JobTranslationFailure{}
	accepted := []JobTranslation{}
	positions := map[[2]string]int{}
	for _, translation := range translations {
		translation.StringID = strings.TrimSpace(translation.StringID)
		translation.Locale = strings.TrimSpace(translation.Locale)
		translation.FileID = strings.TrimSpace(translation.FileID)
		switch {
		case translation.StringID == "" || translation.Locale == "":
			failures = append(failures, translation.failed("The translation names no string or language"))
			continue
		case blank(translation.Text):
			// An empty text would clear the string in the TMS.
			failures = append(failures, translation.failed("The translation is empty"))
			continue
		}
		key := [2]string{translation.StringID, translation.Locale}
		if at, ok := positions[key]; ok {
			accepted[at] = translation
			continue
		}
		positions[key] = len(accepted)
		accepted = append(accepted, translation)
	}
	if len(accepted) == 0 {
		return failures, nil
	}
	refused, err := store.saveJobTranslations(ctx, projectID, jobID, accepted)
	if err != nil {
		return nil, err
	}
	return append(failures, refused...), nil
}

// saveEach saves translations one by one, up to parallel at a time.
func saveEach(ctx context.Context, translations []JobTranslation, parallel int, save func(context.Context, JobTranslation) error) ([]JobTranslationFailure, error) {
	errs, err := mapConcurrent(ctx, translations, parallel, func(ctx context.Context, translation JobTranslation) (error, error) {
		return save(ctx, translation), nil
	})
	if err != nil {
		return nil, err
	}
	failures := []JobTranslationFailure{}
	for index, err := range errs {
		if err != nil {
			failures = append(failures, translations[index].failed(saveFailureMessage(err)))
		}
	}
	if len(failures) == len(translations) && providerStatus(errs[0], http.StatusUnauthorized) {
		return nil, errs[0]
	}
	return failures, nil
}

func saveFailureMessage(err error) string {
	var invalid *StringInputError
	var refused *ProviderError
	switch {
	case errors.As(err, &invalid):
		return invalid.Message
	case errors.As(err, &refused):
		return refused.Message
	case errors.Is(err, ErrStringNotFound):
		return "The TMS no longer has this string"
	default:
		// The error can hold the request's address.
		return "The TMS could not be reached"
	}
}

func chunked[T, R any](ctx context.Context, items []T, size, parallel int, fn func(context.Context, []T) ([]R, error)) ([]R, error) {
	pages, err := mapConcurrent(ctx, slices.Collect(slices.Chunk(items, size)), parallel, fn)
	return slices.Concat(pages...), err
}
