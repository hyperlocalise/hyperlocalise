package tmscatalog

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

const (
	crowdinContentParallel = 5
	// crowdinContentStrings is how many strings one translations request names.
	crowdinContentStrings = 100
	crowdinSaveParallel   = 10
)

func (c *crowdin) JobContent(ctx context.Context, projectID, jobID string) (*JobContent, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	id, taskErr := crowdinIntID(jobID, "taskId")
	if projectErr != nil || taskErr != nil {
		return nil, nil //nolint:nilerr // an ID Crowdin never gives out is a job that does not exist
	}
	task, err := crowdinGet[crowdinTask](ctx, c, "/projects/"+strconv.Itoa(project)+"/tasks/"+strconv.Itoa(id))
	if notFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	targets := mapCrowdinTask(task).TargetLocales
	if len(targets) == 0 {
		return nil, stringInputError("crowdin_task_missing_target_language", "The Crowdin task has no target language.")
	}
	items, details, err := c.taskStrings(ctx, project, task)
	if err != nil {
		return nil, err
	}
	content := &JobContent{
		ExternalJobID: strconv.Itoa(task.ID),
		SourceLocale:  trimmedPtr(task.SourceLanguageID),
		TargetLocales: targets,
		Units:         make([]JobContentUnit, len(items)),
		Details:       details,
	}
	positions := make(map[int]int, len(items))
	for index, item := range items {
		live := item.live()
		unit := JobContentUnit{ID: live.ID, Key: live.Key, SourceText: item.agentText(), Context: live.Context, Translations: []JobContentTranslation{}}
		if item.FileID != nil {
			unit.FileID = optionalID(*item.FileID)
		}
		content.Units[index] = unit
		positions[item.ID] = index
	}
	for _, locale := range targets {
		approved, err := c.approvedTranslations(ctx, project, locale, items)
		if err != nil {
			return nil, err
		}
		translations, err := chunked(ctx, items, crowdinContentStrings, crowdinContentParallel, func(ctx context.Context, items []crowdinSourceString) ([]crowdinTranslation, error) {
			ids := make([]string, len(items))
			for index, item := range items {
				ids[index] = strconv.Itoa(item.ID)
			}
			return crowdinList[crowdinTranslation](ctx, c, "/projects/"+strconv.Itoa(project)+"/languages/"+url.PathEscape(locale)+"/translations?stringIds="+strings.Join(ids, ","))
		})
		if err != nil {
			return nil, err
		}
		for _, translation := range translations {
			index, ok := positions[translation.StringID]
			if !ok || blank(deref(translation.Text)) {
				continue
			}
			content.Units[index].Translations = append(content.Units[index].Translations, JobContentTranslation{
				Locale:     locale,
				Text:       *translation.Text,
				ExternalID: optionalID(translation.TranslationID),
				Approved:   approved[translation.TranslationID],
			})
		}
	}
	return content, nil
}

// agentText is the string's text, or one form of a plural one.
func (s crowdinSourceString) agentText() string {
	var forms map[string]string
	if json.Unmarshal(s.Text, &forms) != nil || len(forms) == 0 {
		return s.live().SourceText
	}
	for _, form := range []string{"one", "other"} {
		if text, ok := forms[form]; ok {
			return text
		}
	}
	return s.live().SourceText
}

// taskStrings asks for the task's strings, then for the strings and the files
// the task names: Crowdin can answer the first with none.
func (c *crowdin) taskStrings(ctx context.Context, project int, task crowdinTask) ([]crowdinSourceString, map[string]any, error) {
	path := "/projects/" + strconv.Itoa(project) + "/strings"
	details := map[string]any{"fileIds": task.FileIDs, "stringIds": task.StringIDs, "stringPullStrategy": "taskId"}
	items, err := crowdinList[crowdinSourceString](ctx, c, path+"?taskId="+strconv.Itoa(task.ID))
	if err != nil || len(items) > 0 {
		return items, details, err
	}
	if len(task.StringIDs) > 0 {
		details["stringPullStrategy"] = "stringIds"
		items, err = chunked(ctx, uniqueInts(task.StringIDs), 1, crowdinSaveParallel, func(ctx context.Context, ids []int) ([]crowdinSourceString, error) {
			item, err := crowdinGet[crowdinSourceString](ctx, c, path+"/"+strconv.Itoa(ids[0]))
			if notFound(err) {
				return nil, nil
			}
			return []crowdinSourceString{item}, err
		})
		if err != nil || len(items) > 0 {
			return items, details, err
		}
	}
	if len(task.FileIDs) > 0 {
		counts := map[string]int{}
		details["stringPullStrategy"], details["stringPullCountsByFileId"] = "fileIds", counts
		for _, fileID := range uniqueInts(task.FileIDs) {
			found, err := crowdinList[crowdinSourceString](ctx, c, path+"?fileId="+strconv.Itoa(fileID))
			if err != nil {
				return nil, nil, err
			}
			counts[strconv.Itoa(fileID)] = len(found)
			items = append(items, found...)
		}
		if len(items) > 0 {
			return items, details, nil
		}
	}
	details["stringPullStrategy"] = "none"
	return items, details, nil
}

func uniqueInts(ids []int) []int {
	ids = slices.Clone(ids)
	slices.Sort(ids)
	return slices.Compact(ids)
}

// approvedTranslations are the approved translation ids of the strings, read by
// file, or by string in a project without files.
func (c *crowdin) approvedTranslations(ctx context.Context, projectID int, locale string, items []crowdinSourceString) (map[int]bool, error) {
	filters := []string{}
	for _, item := range items {
		if item.FileID == nil {
			filters = append(filters, "stringId="+strconv.Itoa(item.ID))
		} else {
			filters = append(filters, "fileId="+strconv.Itoa(*item.FileID))
		}
	}
	slices.Sort(filters)
	approvals, err := chunked(ctx, slices.Compact(filters), 1, crowdinSaveParallel, func(ctx context.Context, filter []string) ([]crowdinApproval, error) {
		return crowdinList[crowdinApproval](ctx, c, "/projects/"+strconv.Itoa(projectID)+"/approvals?languageId="+url.QueryEscape(locale)+"&"+filter[0])
	})
	if err != nil {
		return nil, err
	}
	approved := make(map[int]bool, len(approvals))
	for _, approval := range approvals {
		approved[approval.TranslationID] = true
	}
	return approved, nil
}

// saveJobTranslations adds and approves each translation by its string. Importing a
// file instead would need one in the source file's own format.
func (c *crowdin) saveJobTranslations(ctx context.Context, projectID, _ string, translations []JobTranslation) ([]JobTranslationFailure, error) {
	return saveEach(ctx, translations, crowdinSaveParallel, func(ctx context.Context, translation JobTranslation) error {
		project, stringID, err := crowdinStringIDs(projectID, translation.StringID)
		if err != nil {
			return err
		}
		path := "/projects/" + strconv.Itoa(project)
		saved, err := crowdinSend[crowdinSavedTranslation](ctx, c, http.MethodPost, path+"/translations", map[string]any{
			"stringId": stringID, "languageId": translation.Locale, "text": translation.Text,
		})
		if providerStatus(err, http.StatusBadRequest) {
			// Crowdin refuses a text the string already has.
			existing, listErr := crowdinList[crowdinSavedTranslation](ctx, c, path+"/translations?stringId="+strconv.Itoa(stringID)+"&languageId="+url.QueryEscape(translation.Locale))
			if listErr != nil {
				return listErr
			}
			for _, candidate := range existing {
				if candidate.Text == translation.Text {
					saved, err = candidate, nil
				}
			}
		}
		if err != nil {
			return crowdinSaveError(err)
		}
		return c.approve(ctx, path, saved.ID)
	})
}

func (c *crowdin) approve(ctx context.Context, projectPath string, translationID int) error {
	err := c.doJSON(ctx, http.MethodPost, projectPath+"/approvals", map[string]any{"translationId": translationID}, nil)
	if providerStatus(err, http.StatusForbidden) {
		// The connection may translate but not proofread, so the translation waits for review.
		return nil
	}
	if providerStatus(err, http.StatusBadRequest) {
		approvals, listErr := crowdinList[crowdinApproval](ctx, c, projectPath+"/approvals?translationId="+strconv.Itoa(translationID))
		if listErr == nil && len(approvals) > 0 {
			return nil
		}
	}
	return err
}
