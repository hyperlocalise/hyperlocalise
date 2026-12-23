package tmscatalog

import (
	"context"
	"net/http"
	"net/url"
	"strings"
)

// job returns nil when the project has no such job.
func (p *phraseStrings) job(ctx context.Context, projectID, jobID string) (*phraseJob, error) {
	projectID, jobID = strings.TrimSpace(projectID), strings.TrimSpace(jobID)
	if projectID == "" || jobID == "" {
		return nil, nil
	}
	var job phraseJob
	path := phraseJobsPath(projectID) + "/" + url.PathEscape(jobID) + "?omit_translation_keys=false"
	if err := p.client.doJSON(ctx, http.MethodGet, path, nil, &job); err != nil {
		if phraseNotFound(err) {
			return nil, nil
		}
		return nil, err
	}
	return &job, nil
}

// ref names a key of the job, on the job's branch.
func (j phraseJob) ref(projectID, keyID string) StringRef {
	ref := StringRef{ProjectID: strings.TrimSpace(projectID), StringID: keyID}
	if j.Branch != nil && !blank(j.Branch.Name) {
		ref.ResourceID = phraseScopedID(j.Branch.Name, keyID)
	}
	return ref
}

func (p *phraseStrings) JobContent(ctx context.Context, projectID, jobID string) (*JobContent, error) {
	job, err := p.job(ctx, projectID, jobID)
	if err != nil || job == nil {
		return nil, err
	}
	jobLocales, err := p.jobLocales(ctx, projectID, jobID)
	if phraseNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if len(jobLocales) == 0 {
		return nil, stringInputError("phrase_job_missing_target_language", "The Phrase job has no target language.")
	}
	ref := job.ref(projectID, "")
	source := job.SourceLocale
	if source == nil {
		locales, err := phraseStringsList[phraseLocale](ctx, p.client, phraseStringsPath(ref, "/locales"))
		if err != nil {
			return nil, err
		}
		for index := range locales {
			if locales[index].Default {
				source = &locales[index]
			}
		}
	}
	content := &JobContent{ExternalJobID: job.ID, TargetLocales: []string{}}
	sourceID := ""
	if source != nil {
		content.SourceLocale, sourceID = stringPtr(phraseLocaleIdentifier(*source)), source.ID
	}
	for _, locale := range jobLocales {
		content.TargetLocales = append(content.TargetLocales, phraseLocaleIdentifier(locale.Locale))
	}

	ids := make([]string, len(job.Keys))
	for index, key := range job.Keys {
		ids[index] = key.ID
	}
	content.Units, err = chunked(ctx, ids, stringScanPageSize, 1, func(ctx context.Context, ids []string) ([]JobContentUnit, error) {
		params := url.Values{"q": {"ids:" + strings.Join(ids, ",")}}
		if branch := phraseBranch(ref); branch != "" {
			params.Set("branch", branch)
		}
		keys, err := phraseStringsList[phraseListedKey](ctx, p.client, "/projects/"+url.PathEscape(ref.ProjectID)+"/keys?"+params.Encode())
		if err != nil {
			return nil, err
		}
		sourceTexts, err := p.sourceTexts(ctx, ref, sourceID, keys)
		if err != nil {
			return nil, err
		}
		units := make([]JobContentUnit, len(keys))
		for index, key := range keys {
			live := key.live(sourceTexts)
			units[index] = JobContentUnit{ID: live.ID, Key: live.Key, SourceText: live.SourceText, Context: live.Context, Translations: []JobContentTranslation{}}
		}
		for index, locale := range jobLocales {
			translations, err := p.localeTranslations(ctx, ref, locale.Locale.ID, keys)
			if err != nil {
				return nil, err
			}
			for at := range units {
				units[at].Translations = append(units[at].Translations, jobContentTranslation(content.TargetLocales[index], translations[units[at].ID].mapped())...)
			}
		}
		return units, nil
	})
	return content, err
}

// saveJobTranslations saves each translation as verified.
func (p *phraseStrings) saveJobTranslations(ctx context.Context, projectID, jobID string, translations []JobTranslation) ([]JobTranslationFailure, error) {
	job, err := p.job(ctx, projectID, jobID)
	if err != nil {
		return nil, err
	}
	if job == nil {
		return nil, ErrJobNotFound
	}
	locales, err := phraseStringsList[phraseLocale](ctx, p.client, phraseStringsPath(job.ref(projectID, ""), "/locales"))
	if err != nil {
		return nil, err
	}
	return saveEach(ctx, translations, phraseJobParallel, func(ctx context.Context, translation JobTranslation) error {
		locale, err := matchPhraseLocale(locales, translation.Locale)
		if err != nil {
			return err
		}
		_, err = p.saveKeyTranslation(ctx, job.ref(projectID, translation.StringID), locale, translation.Text)
		return err
	})
}
