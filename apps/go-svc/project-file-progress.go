package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

const maxFileProgressLocaleLength = 32

type fileProgressRow struct {
	SourcePath          string               `json:"sourcePath"`
	TranslationProgress float64              `json:"translationProgress"`
	ApprovalProgress    float64              `json:"approvalProgress"`
	Words               localeProgressCounts `json:"words"`
	Phrases             localeProgressCounts `json:"phrases"`
	// Source is set when several locales are counted, because the counts above then have each
	// string once for every locale.
	Source *fileSourceCounts `json:"source,omitempty"`
}

// fileSourceCounts is the size of a file, without the plural forms only some locales use.
type fileSourceCounts struct {
	Words   int `json:"words"`
	Phrases int `json:"phrases"`
}

func (api *projectAPI) fileProgressHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveFileProgress(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	// Without a locale, every target locale is counted. A blank one is a mistake.
	locale := strings.TrimSpace(r.URL.Query().Get("locale"))
	if len(locale) > maxFileProgressLocaleLength || (r.URL.Query().Has("locale") && locale == "") {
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
// source file on one branch, for one locale or, when locale is empty, for all
// of the project's target locales together. Hidden strings and callout fences
// are excluded and rejected translations are not translated, matching
// locale-progress.
func (api *projectAPI) fileProgress(ctx context.Context, actor projectActor, projectID, locale, branch string) ([]fileProgressRow, error) {
	var targetLocales []string
	err := api.pool.QueryRow(ctx, `
		select array(select distinct jsonb_array_elements_text(p.target_locales))
		from projects p
		where p.id = $1 and p.organization_id = $2 and p.source = 'native'
			and `+formatProjectReadAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&targetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, projectNotFound()
	}
	if err != nil {
		return nil, fmt.Errorf("get native project for file progress: %w", err)
	}
	countsAllLocales := locale == ""

	pending, err := api.fillNativeSourceWordCounts(ctx, actor.organizationID, projectID)
	if err != nil {
		return nil, err
	}
	defer api.startNativeWordCountSave(ctx, projectID, pending)
	query, args := fileProgressSQL(actor.organizationID, projectID, branch, locale, pending)
	if countsAllLocales {
		query, args = allLocalesFileProgressSQL(actor.organizationID, projectID, branch, targetLocales, pending)
	}
	rows, err := api.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list native file progress: %w", err)
	}
	defer rows.Close()

	result := []fileProgressRow{}
	for rows.Next() {
		var row fileProgressRow
		var source fileSourceCounts
		if err := rows.Scan(
			&row.SourcePath,
			&source.Words, &source.Phrases,
			&row.Words.Total, &row.Phrases.Total,
			&row.Words.Translated, &row.Phrases.Translated,
			&row.Words.Approved, &row.Phrases.Approved,
		); err != nil {
			return nil, fmt.Errorf("scan native file progress: %w", err)
		}
		if countsAllLocales {
			row.Source = &source
		}
		row.TranslationProgress, row.ApprovalProgress = wordWeightedProgress(row.Words, row.Phrases)
		result = append(result, row)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list native file progress: %w", err)
	}
	return result, nil
}

// fileProgressSQL counts one locale, with one row for each file: the path, the words and strings of
// the source, then the words and strings that are there, translated and approved.
func fileProgressSQL(organizationID, projectID, branch, locale string, pending []nativeWordCount) (string, []any) {
	countJoin, args := nativeWordCountJoinSQL(pending, branch, false, []any{organizationID, projectID, branch, locale})
	return `
		with marked as (
			select f.source_path, ` + nativeWordCountSQL + ` as words,
				coalesce(` + nativeTranslatedSQL + `, false) as translated,
				coalesce(` + nativeApprovedSQL + `, false) as approved
			from project_translation_keys k
			join repository_source_files f on f.id = k.repository_source_file_id
				and f.organization_id = k.organization_id
				and f.project_id = k.project_id
			left join project_translations t on t.translation_key_id = k.id
				and t.organization_id = k.organization_id
				and t.project_id = k.project_id
				and t.target_locale = $4` + countJoin + `
			where ` + nativeBranchProgressKeysSQL + `
				and ` + pluralFormAppliesSQL("k", "$4") + `
		)
		select source_path, 0, 0,
			coalesce(sum(words), 0)::int, count(*)::int,
			coalesce(sum(words) filter (where translated), 0)::int, count(*) filter (where translated)::int,
			coalesce(sum(words) filter (where approved), 0)::int, count(*) filter (where approved)::int
		from marked
		group by source_path
		order by source_path collate "C"`, args
}

// allLocalesFileProgressSQL counts all the given locales together, with the columns of
// fileProgressSQL. Totals come from the keys and finished work from the translations, so missing
// translations do not multiply by the number of locales. One locale is faster with fileProgressSQL.
func allLocalesFileProgressSQL(organizationID, projectID, branch string, locales []string, pending []nativeWordCount) (string, []any) {
	countJoin, args := nativeWordCountJoinSQL(pending, branch, false, []any{organizationID, projectID, branch, locales})
	return `
		with totals as (
			select k.repository_source_file_id as file_id,
				coalesce(sum(` + nativeWordCountSQL + `) filter (where not k.plural_target_only), 0) as source_words,
				count(*) filter (where not k.plural_target_only) as source_phrases,
				sum(` + nativeWordCountSQL + ` * applies.locales) as words,
				sum(applies.locales) as phrases
			from project_translation_keys k` + countJoin + `
			cross join lateral (
				select case when k.plural_target_only then (
					select count(*) from unnest($4::text[]) as locale where plural_category_used(k.plural_category, locale)
				) else cardinality($4::text[]) end as locales
			) applies
			where ` + nativeBranchProgressKeysSQL + ` and applies.locales > 0
			group by k.repository_source_file_id
		), done as (
			select marked.file_id,
				sum(words) filter (where translated) as translated_words, count(*) filter (where translated) as translated,
				sum(words) filter (where approved) as approved_words, count(*) filter (where approved) as approved
			from (
				select k.repository_source_file_id as file_id, ` + nativeWordCountSQL + ` as words,
					` + nativeTranslatedSQL + ` as translated, ` + nativeApprovedSQL + ` as approved
				from project_translation_keys k
				join project_translations t on t.translation_key_id = k.id` + countJoin + `
				where ` + nativeBranchProgressKeysSQL + `
					and t.organization_id = $1 and t.project_id = $2
					and t.target_locale = any($4::text[])
					and ` + pluralFormAppliesSQL("k", "t.target_locale") + `
			) marked
			group by marked.file_id
		)
		select f.source_path,
			sum(source_words)::int, sum(source_phrases)::int,
			sum(words)::int, sum(phrases)::int,
			coalesce(sum(translated_words), 0)::int, coalesce(sum(translated), 0)::int,
			coalesce(sum(approved_words), 0)::int, coalesce(sum(approved), 0)::int
		from totals
		join repository_source_files f on f.id = totals.file_id
			and f.organization_id = $1 and f.project_id = $2
		left join done using (file_id)
		group by f.source_path
		order by f.source_path collate "C"`, args
}
