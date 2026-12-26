package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"golang.org/x/sync/errgroup"
)

// overviewWaitingItem is an open query the reader asked that nobody has answered since.
type overviewWaitingItem struct {
	overviewBoardItem
	AskedName *string `json:"askedName"`
}

type overviewPersonal struct {
	JobsCompleted overviewMetricSeries `json:"jobsCompleted"`
	// Null when the workspace does not record finished words.
	WordsTranslated *overviewMetricSeries `json:"wordsTranslated"`
	WaitingCount    int                   `json:"waitingCount"`
	Waiting         []overviewWaitingItem `json:"waiting"`
}

func (api *overviewAPI) personalHandler(r *http.Request, actor overviewActor) (any, int, error) {
	now := time.Now()
	since := overviewSince(now)
	personal := overviewPersonal{Waiting: []overviewWaitingItem{}}
	g, ctx := errgroup.WithContext(r.Context())
	g.Go(func() error {
		rows, err := api.queryDayCounts(ctx, `
            select to_char(date_trunc('day', j.completed_at at time zone 'utc'), 'YYYY-MM-DD'), count(*)::int
            from jobs j
            where j.organization_id = $1 and j.owner_user_id = $2::uuid
              and j.status = 'succeeded' and j.completed_at >= $3
            group by 1`, actor.organizationID, actor.userID, since)
		if err != nil {
			return err
		}
		series := fillOverviewDailySeries(rows, now)
		personal.JobsCompleted = overviewMetricSeries{Count: sumOverviewSeries(series), Series: series}
		return nil
	})
	g.Go(func() error {
		var recorded bool
		if err := api.pool.QueryRow(ctx, `select exists(select 1 from reporting_workspaces where organization_id = $1)`,
			actor.organizationID).Scan(&recorded); err != nil || !recorded {
			return err
		}
		rows, err := api.queryDayCounts(ctx, `
            select to_char(s.day, 'YYYY-MM-DD'), round(sum(s.finished_words))::int
            from reporting_daily_by_person s
            where s.organization_id = $1 and s.actor_user_id = $2::uuid
              and s.step = 'translation' and s.day >= ($3::timestamptz at time zone 'utc')::date
            group by 1`, actor.organizationID, actor.userID, since)
		if err != nil {
			return err
		}
		series := fillOverviewDailySeries(rows, now)
		personal.WordsTranslated = &overviewMetricSeries{Count: sumOverviewSeries(series), Series: series}
		return nil
	})
	g.Go(func() error { return api.scanWaitingQueries(ctx, actor, &personal) })
	if err := g.Wait(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"personal": personal}, http.StatusOK, nil
}

func (api *overviewAPI) scanWaitingQueries(ctx context.Context, actor overviewActor, personal *overviewPersonal) error {
	rows, err := api.pool.Query(ctx, `
        select i.id, i.identifier, i.title, p.name, i.target_locale, priority_values.value #>> '{}', i.updated_at,
               `+overviewPersonNameSQL("u")+`, count(*) over ()::int
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        left join users u on u.id = i.assignee_user_id
        `+orgIssuePriorityJoinSQL+`
        where i.organization_id = $1
          and `+formatProjectReadAccessSQL(2, 3, 1)+`
          and i.status in ('open', 'in_progress')
          and i.reporter_user_id = $3::uuid
          and i.assignee_user_id is distinct from $3::uuid
          and not exists (
              select 1 from issue_sheet_comments c
              where c.issue_id = i.id and c.author_user_id is distinct from $3::uuid
                and c.author_kind = 'user'
                and c.created_at > coalesce((
                    select max(mine.created_at) from issue_sheet_comments mine
                    where mine.issue_id = i.id and mine.author_user_id = $3::uuid
                ), i.created_at)
          )
        order by i.updated_at desc, i.id
        limit $4`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, overviewWaitingLimit)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var item overviewWaitingItem
		var updatedAt time.Time
		if err := rows.Scan(&item.ID, &item.Identifier, &item.Title, &item.ProjectName, &item.Locale, &item.Priority,
			&updatedAt, &item.AskedName, &personal.WaitingCount); err != nil {
			return err
		}
		item.UpdatedAt = overviewISO(updatedAt)
		item.Href = overviewIssueHref(actor.organizationSlug, item.Identifier)
		personal.Waiting = append(personal.Waiting, item)
	}
	return rows.Err()
}

// overviewWorkload is what is left of one task the reader owns, over its languages.
type overviewWorkload struct {
	JobID        string `json:"jobId"`
	SourceLocale string `json:"sourceLocale"`
	// Null when some of the strings have no word count yet.
	UntranslatedWords   *int `json:"untranslatedWords"`
	UntranslatedStrings int  `json:"untranslatedStrings"`
	// Translated strings still to approve.
	AwaitingReviewWords   *int `json:"awaitingReviewWords"`
	AwaitingReviewStrings int  `json:"awaitingReviewStrings"`
}

// workloadHandler counts what is left of the reader's own open native tasks named in ?job=. A task
// whose strings are not known (another TMS's, a text or an image) is left out, not returned as 0.
func (api *overviewAPI) workloadHandler(r *http.Request, actor overviewActor) (any, int, error) {
	jobIDs := make([]string, 0, overviewWorkloadJobLimit)
	for _, value := range r.URL.Query()["job"] {
		if id := strings.TrimSpace(value); id != "" && len(jobIDs) < overviewWorkloadJobLimit {
			jobIDs = append(jobIDs, id)
		}
	}
	workload := make([]overviewWorkload, 0, len(jobIDs))
	if len(jobIDs) == 0 {
		return map[string]any{"workload": workload}, http.StatusOK, nil
	}
	rows, err := api.pool.Query(r.Context(), `
        with task as (
            select j.id, j.organization_id, j.project_id, j.input_payload, p.source_locale
            from jobs j
            join projects p on p.id = j.project_id and p.organization_id = j.organization_id
            where j.organization_id = $1 and j.owner_user_id = $2::uuid and j.id = any($3)
              and j.status in (`+overviewOpenJobStatusesSQL+`)
              and not exists (select 1 from external_job_details x where x.job_id = j.id)
        ), task_key as (
            select task.id as job_id, jk.translation_key_id as key_id
            from task join translation_job_keys jk on jk.job_id = task.id
            union
            select j.id, fk.id
            from task
            join jobs j on j.id = task.id
            `+taskFileJoinSQL+`
            join project_translation_keys fk on fk.repository_source_file_id = sf.id
            where coalesce(j.input_payload->>'sourceFileId', '') <> ''
              and not exists (select 1 from translation_job_keys jk where jk.job_id = j.id)
        ), marked as (
            select task.id, task.source_locale, k.source_word_count as words,
                   coalesce(`+nativeTranslatedSQL+`, false) as translated,
                   coalesce(`+nativeApprovedSQL+`, false) as approved
            from task
            join task_key on task_key.job_id = task.id
            join project_translation_keys k on k.id = task_key.key_id and k.project_id = task.project_id
            cross join lateral (
                select distinct btrim(locale) as locale
                from jsonb_array_elements_text(coalesce(task.input_payload->'targetLocales', '[]'::jsonb)) as target(locale)
            ) target
            left join project_translations t on t.translation_key_id = k.id
                and t.organization_id = task.organization_id and t.project_id = task.project_id
                and t.target_locale = target.locale
            where k.is_hidden = false
              and `+pluralFormAppliesSQL("k", "target.locale")+`
              and `+editorCatExcludeCalloutFenceSQL("k")+`
        )
        select id, coalesce(source_locale, ''),
               case when bool_or(words is null and not translated) then null
                    else coalesce(sum(words) filter (where not translated), 0)::int end,
               count(*) filter (where not translated)::int,
               case when bool_or(words is null and translated and not approved) then null
                    else coalesce(sum(words) filter (where translated and not approved), 0)::int end,
               count(*) filter (where translated and not approved)::int
        from marked
        group by id, source_locale`,
		actor.organizationID, actor.userID, jobIDs)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var item overviewWorkload
		if err := rows.Scan(&item.JobID, &item.SourceLocale, &item.UntranslatedWords, &item.UntranslatedStrings,
			&item.AwaitingReviewWords, &item.AwaitingReviewStrings); err != nil {
			return nil, 0, err
		}
		workload = append(workload, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"workload": workload}, http.StatusOK, nil
}
