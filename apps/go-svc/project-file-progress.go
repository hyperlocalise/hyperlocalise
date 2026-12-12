package main

import (
	"context"
	"fmt"
	"net/http"
	"sort"
	"strings"
)

const maxFileProgressLocaleLength = 32

type fileProgressRow struct {
	SourcePath          string               `json:"sourcePath"`
	TranslationProgress float64              `json:"translationProgress"`
	ApprovalProgress    float64              `json:"approvalProgress"`
	Phrases             localeProgressCounts `json:"phrases"`
}

type fileProgressStats struct {
	words   localeProgressCounts
	phrases localeProgressCounts
}

func (api *projectAPI) fileProgressHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveFileProgress(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	locale := strings.TrimSpace(r.URL.Query().Get("locale"))
	if locale == "" || len(locale) > maxFileProgressLocaleLength {
		return nil, 0, invalidProjectPayload()
	}
	branch, err := parseProgressBranch(r)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.fileProgress(r.Context(), actor, projectID, locale, branch)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"files": rows}, http.StatusOK, nil
}

// fileProgress returns word-weighted translation and approval progress per
// source file on one branch for one locale. Hidden strings and callout fences
// are excluded and rejected translations are not translated, matching
// locale-progress.
func (api *projectAPI) fileProgress(ctx context.Context, actor projectActor, projectID, locale, branch string) ([]fileProgressRow, error) {
	var exists bool
	if err := api.pool.QueryRow(ctx, `
		select exists(
			select 1 from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
		)`,
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&exists); err != nil {
		return nil, fmt.Errorf("get native project for file progress: %w", err)
	}
	if !exists {
		return nil, projectNotFound()
	}

	if err := api.fillNativeSourceWordCounts(ctx, actor.organizationID, projectID); err != nil {
		return nil, err
	}
	// Totals are summed per file in Postgres from the stored word counts.
	rows, err := api.pool.Query(ctx, `
		with marked as (
			select f.source_path, coalesce(k.source_word_count, 0) as words,
				coalesce(`+nativeTranslatedSQL+`, false) as translated,
				coalesce(`+nativeApprovedSQL+`, false) as approved
			from project_translation_keys k
			join repository_source_files f on f.id = k.repository_source_file_id
				and f.organization_id = k.organization_id
				and f.project_id = k.project_id
			left join project_translations t on t.translation_key_id = k.id
				and t.organization_id = k.organization_id
				and t.project_id = k.project_id
				and t.target_locale = $3
			where k.organization_id = $1 and k.project_id = $2 and k.is_hidden = false
				and k.branch_name = $4
				and `+pluralFormAppliesSQL("k", "$3")+`
				and `+editorCatExcludeCalloutFenceSQL("k")+`
		)
		select source_path,
			coalesce(sum(words), 0)::int, count(*)::int,
			coalesce(sum(words) filter (where translated), 0)::int, count(*) filter (where translated)::int,
			coalesce(sum(words) filter (where approved), 0)::int, count(*) filter (where approved)::int
		from marked
		group by source_path`,
		actor.organizationID, projectID, locale, branch)
	if err != nil {
		return nil, fmt.Errorf("list native file progress: %w", err)
	}
	defer rows.Close()

	statsByPath := make(map[string]*fileProgressStats)
	for rows.Next() {
		var sourcePath string
		stats := &fileProgressStats{}
		if err := rows.Scan(
			&sourcePath,
			&stats.words.Total, &stats.phrases.Total,
			&stats.words.Translated, &stats.phrases.Translated,
			&stats.words.Approved, &stats.phrases.Approved,
		); err != nil {
			return nil, fmt.Errorf("scan native file progress: %w", err)
		}
		statsByPath[sourcePath] = stats
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list native file progress: %w", err)
	}

	result := make([]fileProgressRow, 0, len(statsByPath))
	for sourcePath, stats := range statsByPath {
		// Strings with no countable words (numbers, placeholders) still count as work.
		basis := stats.words
		if basis.Total == 0 {
			basis = stats.phrases
		}
		result = append(result, fileProgressRow{
			SourcePath:          sourcePath,
			TranslationProgress: progressPercent(basis.Translated, basis.Total),
			ApprovalProgress:    progressPercent(basis.Approved, basis.Total),
			Phrases:             stats.phrases,
		})
	}
	sort.Slice(result, func(i, j int) bool { return result[i].SourcePath < result[j].SourcePath })
	return result, nil
}
