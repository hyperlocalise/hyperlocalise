package tmscatalog

import (
	"context"
	"net/http"
	"net/url"
	"strings"
)

// JobContent reads the strings of the job's files. Smartling lists no strings
// without a file, so a job without files has none.
func (s *smartling) JobContent(ctx context.Context, projectID, jobID string) (*JobContent, error) {
	projectID, jobID = strings.TrimSpace(projectID), strings.TrimSpace(jobID)
	if projectID == "" || jobID == "" {
		return nil, nil
	}
	job, err := s.job(ctx, projectID, jobID)
	if err != nil || job == nil {
		return nil, err
	}
	details, err := s.projectDetails(ctx, projectID)
	if err != nil {
		return nil, err
	}
	files, err := smartlingList[smartlingJobFile](ctx, s, smartlingJobPath(projectID, jobID)+"/files", nil, smartlingListPageLimit)
	if err != nil {
		return nil, err
	}
	content := &JobContent{
		ExternalJobID: job.TranslationJobUID,
		SourceLocale:  stringPtr(details.SourceLocaleID),
		TargetLocales: nonNil(job.TargetLocaleIDs),
		Units:         []JobContentUnit{},
	}
	projectPath := smartlingStringsAPI + "/projects/" + url.PathEscape(projectID)
	for _, file := range files {
		fileURI := strings.TrimSpace(file.FileURI)
		if fileURI == "" {
			continue
		}
		query := url.Values{"fileUri": {fileURI}}
		items, err := smartlingList[smartlingListedString](ctx, s, projectPath+"/source-strings", query, smartlingListPageLimit)
		if err != nil {
			return nil, err
		}
		units := make([]JobContentUnit, len(items))
		for index, item := range items {
			live := item.live(fileURI)
			units[index] = JobContentUnit{ID: live.ID, Key: live.Key, SourceText: live.SourceText, Context: trimmedPtr(item.Metadata.Instruction), FileID: &fileURI, Translations: []JobContentTranslation{}}
		}
		for _, locale := range content.TargetLocales {
			newest, err := s.fileTexts(ctx, projectPath, fileURI, locale, smartlingRetrievalPending)
			if err != nil {
				return nil, err
			}
			published, err := s.fileTexts(ctx, projectPath, fileURI, locale, smartlingRetrievalPublished)
			if err != nil {
				return nil, err
			}
			for index := range units {
				id := units[index].ID
				translation := &StringTranslation{Text: newest[id], ExternalID: &id, Approved: newest[id] == published[id]}
				units[index].Translations = append(units[index].Translations, jobContentTranslation(locale, translation)...)
			}
		}
		content.Units = append(content.Units, units...)
	}
	return content, nil
}

// fileTexts is a file's translations into locale, by hashcode.
func (s *smartling) fileTexts(ctx context.Context, projectPath, fileURI, locale, retrieval string) (map[string]string, error) {
	items, err := smartlingList[smartlingStringTranslation](ctx, s, projectPath+"/translations", url.Values{
		"fileUri": {fileURI}, "targetLocaleId": {locale}, "retrievalType": {retrieval},
	}, smartlingListPageLimit)
	if err != nil {
		return nil, err
	}
	texts := make(map[string]string, len(items))
	for _, item := range items {
		if len(item.Translations) > 0 {
			texts[item.Hashcode] = item.Translations[0].Translation
		}
	}
	return texts, nil
}

// saveJobTranslations imports a file per source file and locale. They land in the
// workflow step after translation. The job is not authorized: that starts Smartling's
// workflow, which can cost money, so it stays with the people who run the job.
func (s *smartling) saveJobTranslations(ctx context.Context, projectID, _ string, translations []JobTranslation) ([]JobTranslationFailure, error) {
	failures := []JobTranslationFailure{}
	groups := map[[2]string][]JobTranslation{}
	order := [][2]string{}
	for _, translation := range translations {
		if translation.FileID == "" {
			failures = append(failures, translation.failed("The translation names no Smartling file"))
			continue
		}
		key := [2]string{translation.FileID, translation.Locale}
		if len(groups[key]) == 0 {
			order = append(order, key)
		}
		groups[key] = append(groups[key], translation)
	}
	saved := false
	for _, key := range order {
		writes := make([]TranslationWrite, len(groups[key]))
		for index, translation := range groups[key] {
			writes[index] = TranslationWrite{StringID: translation.StringID, Text: translation.Text}
		}
		refused, err := s.SaveTranslations(ctx, projectID, key[0], key[1], writes)
		if err != nil {
			if !saved && (ctx.Err() != nil || providerStatus(err, http.StatusUnauthorized)) {
				return nil, err
			}
			for _, translation := range groups[key] {
				failures = append(failures, translation.failed(saveFailureMessage(err)))
			}
			continue
		}
		saved = true
		for _, failure := range refused {
			failures = append(failures, JobTranslationFailure{StringID: failure.StringID, Locale: key[1], Message: failure.Message})
		}
	}
	return failures, nil
}
