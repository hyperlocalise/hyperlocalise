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

	locales := []string{locale}
	if countsAllLocales {
		locales = targetLocales
	}
	result := []fileProgressRow{}
	err = api.readProgress(ctx, actor.organizationID, projectID, branch, locales,
		func(counts string, args *progressArgs) string { return fileProgressSQL(counts, args, locales) },
		func(rows pgx.Rows) error {
			var row fileProgressRow
			var source fileSourceCounts
			if err := rows.Scan(
				&row.SourcePath,
				&source.Words, &source.Phrases,
				&row.Words.Total, &row.Phrases.Total,
				&row.Words.Translated, &row.Phrases.Translated,
				&row.Words.Approved, &row.Phrases.Approved,
			); err != nil {
				return err
			}
			if countsAllLocales {
				row.Source = &source
			}
			row.TranslationProgress, row.ApprovalProgress = wordWeightedProgress(row.Words, row.Phrases)
			result = append(result, row)
			return nil
		})
	if err != nil {
		return nil, err
	}
	return result, nil
}

// fileProgressSQL counts the given locales together, with one row for each file: the path, the
// words and strings of the source, then the words and strings that are there, translated and
// approved. Each string is there once for every locale it applies to.
func fileProgressSQL(counts string, args *progressArgs, locales []string) string {
	targets := args.add(locales) + `::text[]`
	return `
		select f.source_path,
			coalesce(sum(c.words) filter (where c.plural_category = ''), 0)::int,
			coalesce(sum(c.phrases) filter (where c.plural_category = ''), 0)::int,
			sum(c.words * applies.locales)::int, sum(c.phrases * applies.locales)::int,
			sum(c.translated_words)::int, sum(c.translated_phrases)::int,
			sum(c.approved_words)::int, sum(c.approved_phrases)::int
		from (` + counts + `
		) c
		cross join lateral (
			select case when c.plural_category = '' then cardinality(` + targets + `) else (
				select count(*) from unnest(` + targets + `) as locale where plural_category_used(c.plural_category, locale)
			) end as locales
		) applies
		join repository_source_files f on f.id = c.file_id and f.organization_id = $1 and f.project_id = $2
		group by f.source_path
		having sum(c.phrases * applies.locales) > 0
		order by f.source_path collate "C"`
}
