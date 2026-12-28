package main

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// How far a job is, by the strings it holds in the languages it is for. A jobs list filters by it
// (project-job-filters.go), and the job lists show the numbers.
const (
	// jobProgressNotStarted: nothing is translated.
	jobProgressNotStarted = "not_started"
	// jobProgressTranslating: some strings are translated.
	jobProgressTranslating = "translating"
	// jobProgressToReview: everything is translated and something is not approved.
	jobProgressToReview = "to_review"
	// jobProgressDone: everything is approved.
	jobProgressDone = "done"
)

var jobProgressValues = []string{jobProgressNotStarted, jobProgressTranslating, jobProgressToReview, jobProgressDone}

// jobStringSQL is true for a string k that progress counts, by the rule of nativeProgressKeysSQL.
const jobStringSQL = `not k.is_hidden and trim(k.source_text) <> ':::' and trim(k.source_text) not like ':::callout%'`

// jobChosenStringsSQL is the strings that job j was made for, when it was made for chosen strings and
// not for a file. PostgreSQL cannot tell how few jobs j there are. "offset 0" makes it read each job's
// strings through the index, where it would read every string there is. The translations of those
// strings are read the same way.
const jobChosenStringsSQL = `
                    select k.id, k.source_text, k.source_word_count, k.plural_target_only, k.plural_category
                    from translation_job_keys jk
                    join project_translation_keys k on k.id = jk.translation_key_id
                    where jk.job_id = j.id and k.project_id = j.project_id and k.organization_id = j.organization_id
                        and ` + jobStringSQL + `
                    offset 0`

// jobCountsSQL is the common table expressions that count the strings of the jobs j (joined as in
// jobRecordFromSQL) that match a condition. Jobs of a connected TMS are left out: we do not have
// their strings. The last one, job_count, has a row for each job with its strings, how many are
// translated and how many are approved, each counted once for each language of the job. It has no row
// for a job without strings.
//
// All jobs are counted together, and a file once for each language, because many jobs share a file.
// A file whose stored progress is up to date is not counted again (translation-progress-counts.go).
func jobCountsSQL(condition string) string {
	return `candidate as materialized (
            select j.id, j.organization_id, j.project_id, j.input_payload, array(
                    select distinct btrim(listed.locale)
                    from jsonb_array_elements_text(case when jsonb_typeof(` + jobTargetLocalesSQL + `) = 'array'
                        then ` + jobTargetLocalesSQL + ` else '[]'::jsonb end) as listed(locale)
                ) as locales
            ` + jobRecordFromSQL + `
            where e.job_id is null and ` + condition + `
        ), target as materialized (
            select j.id as job_id, locale from candidate j cross join unnest(j.locales) as locale
        ), job_file as materialized (
            select j.id as job_id, j.project_id, sf.id as file_id
            from candidate j
            ` + taskFileJoinSQL + `
            where coalesce(j.input_payload->>'sourceFileId', '') <> ''
                and not exists (select 1 from translation_job_keys jk where jk.job_id = j.id)
        ), mark as materialized (
            select distinct file_id, target_locale from translation_progress_marks
            where project_id in (select project_id from job_file) and file_id is not null
        ), counted_project as materialized (
            select project_id from translation_progress_projects
            where rules_version = ` + strconv.Itoa(progressRulesVersion) + ` and project_id in (select project_id from job_file)
        ), file_target as materialized (
            select file.*, file.project_id in (select project_id from counted_project)
                and not exists (select 1 from mark where mark.file_id = file.file_id and mark.target_locale is null)
                and not exists (select 1 from mark where mark.file_id = file.file_id and mark.target_locale = file.locale) as is_counted
            from (select distinct job_file.project_id, job_file.file_id, target.locale from job_file join target using (job_id)) file
        ), file_count as materialized (
            select file.file_id, file.locale,
                sum(c.phrases) filter (where c.target_locale = ''
                    and (c.plural_category = '' or plural_category_used(c.plural_category, file.locale))) as strings,
                sum(c.translated_phrases) as translated, sum(c.approved_phrases) as approved
            from file_target file
            join translation_progress_counts c on c.project_id = file.project_id and c.file_id = file.file_id
                and (c.target_locale = '' or c.target_locale = file.locale)
            where file.is_counted
            group by file.file_id, file.locale
            union all
            select file.file_id, file.locale, count(*),
                count(*) filter (where ` + nativeTranslatedSQL + `), count(*) filter (where ` + nativeApprovedSQL + `)
            from file_target file
            join project_translation_keys k on k.repository_source_file_id = file.file_id and k.project_id = file.project_id
            left join project_translations t on t.translation_key_id = k.id and t.target_locale = file.locale
            where not file.is_counted and ` + jobStringSQL + ` and ` + pluralFormAppliesSQL("k", "file.locale") + `
            group by file.file_id, file.locale
        ), job_count as materialized (
            select job_file.job_id, sum(strings)::int as strings, sum(translated)::int as translated, sum(approved)::int as approved
            from job_file
            join target using (job_id)
            join file_count using (file_id, locale)
            group by job_file.job_id
            having sum(strings) > 0
            union all
            select j.id, counted.strings, counted.translated, counted.approved
            from candidate j
            cross join lateral (
                select count(*)::int as strings, count(*) filter (where ` + nativeTranslatedSQL + `)::int as translated,
                    count(*) filter (where ` + nativeApprovedSQL + `)::int as approved
                from (` + jobChosenStringsSQL + `) k
                cross join unnest(j.locales) as target(locale)
                left join lateral (
                    select status, text from project_translations
                    where translation_key_id = k.id and target_locale = target.locale
                    offset 0
                ) t on true
                where ` + pluralFormAppliesSQL("k", "target.locale") + `
            ) counted
            where counted.strings > 0
        )`
}

// jobProgressCondition narrows the jobs j that match every condition to those as far as one of the
// values in the text array argument.
func jobProgressCondition(conditions []string, argument int) string {
	return `j.id = any(array(
            with ` + jobCountsSQL(strings.Join(conditions, "\n            and ")) + `
            select job_id from job_count
            where case
                when translated = 0 then '` + jobProgressNotStarted + `'
                when translated < strings then '` + jobProgressTranslating + `'
                when approved < strings then '` + jobProgressToReview + `'
                else '` + jobProgressDone + `' end = any($` + strconv.Itoa(argument) + `::text[])))`
}

// jobNumbers is what a job list shows about a job's strings.
type jobNumbers struct {
	JobID string `json:"jobId"`
	// Source words, counted once however many languages the job is for.
	Words int `json:"words"`
	// Strings, each counted once for each language, as are the two below.
	Strings           int `json:"strings"`
	TranslatedStrings int `json:"translatedStrings"`
	ApprovedStrings   int `json:"approvedStrings"`
	// Comment threads on the job's strings or file, in its languages, that nobody resolved.
	OpenComments int `json:"openComments"`
}

// jobNumbersHandler answers the numbers of the jobs named by job=<id>, which may repeat. Jobs the
// actor may not open are left out, and so are jobs of a connected TMS, whose strings we do not have.
// The lists ask for it apart, so that they do not wait for it. Closed to vendors, who have no list with these columns.
func (api *projectAPI) jobNumbersHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobIDs := r.URL.Query()["job"]
	if len(jobIDs) > jobListMaxLimit {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_job_query", fmt.Sprintf("Expected at most %d jobs", jobListMaxLimit))
	}
	numbers := make([]jobNumbers, 0, len(jobIDs))
	if len(jobIDs) == 0 {
		return map[string]any{"numbers": numbers}, http.StatusOK, nil
	}
	visible, args := jobPagesVisibleSQL(actor)
	args = append(args, jobIDs)
	asked := "$" + strconv.Itoa(len(args))
	// Words are read from the job's source strings, so a string counts once. A project has far fewer
	// comments than strings, so the open ones of the jobs' projects are read once, not looked for
	// string by string.
	err := queryWithoutJIT(r.Context(), api.pool, `
        with `+jobCountsSQL("j.id = any("+asked+") and "+visible)+`, job_string as materialized (
            select j.id as job_id, k.* from candidate j cross join lateral (`+jobChosenStringsSQL+`) k
        ), file as materialized (
            select file.*, file.project_id in (select project_id from counted_project)
                and not exists (select 1 from mark where mark.file_id = file.file_id and mark.target_locale is null) as is_counted
            from (select distinct project_id, file_id from job_file) file
        ), file_words as (
            select file.file_id, c.words::bigint as words, '{}'::text[] as uncounted
            from file
            join translation_progress_counts c on c.project_id = file.project_id and c.file_id = file.file_id
                and c.target_locale = '' and c.plural_category = ''
            where file.is_counted
            union all
            select file.file_id, sum(k.source_word_count), array_agg(k.source_text) filter (where k.source_word_count is null)
            from file
            join project_translation_keys k on k.repository_source_file_id = file.file_id and k.project_id = file.project_id
            where not file.is_counted and not k.plural_target_only and `+jobStringSQL+`
            group by file.file_id
        ), job_words as (
            select job_file.job_id, words, uncounted from job_file join file_words using (file_id)
            union all
            select k.job_id, sum(k.source_word_count), array_agg(k.source_text) filter (where k.source_word_count is null)
            from job_string k
            where not k.plural_target_only
            group by k.job_id
        ), open_comment as materialized (
            select c.id, c.target_locale, c.translation_key_id, coalesce(c.repository_source_file_id, k.repository_source_file_id) as file_id
            from project_translation_comments c
            left join project_translation_keys k on k.id = c.translation_key_id
            where c.project_id in (select project_id from candidate) and c.organization_id = $1
                and c.parent_id is null and c.resolved_at is null and k.is_hidden is not true
                and `+editorCatShownCommentSQL+`
        ), job_comments as (
            select job_id, count(*)::int as comments
            from (
                select job_file.job_id
                from job_file
                join target using (job_id)
                join open_comment c on c.file_id = job_file.file_id and c.target_locale = target.locale
                union all
                select k.job_id
                from job_string k
                join target using (job_id)
                join open_comment c on c.translation_key_id = k.id and c.target_locale = target.locale
            ) commented
            group by job_id
        )
        select j.id, coalesce(job_words.words, 0)::int, coalesce(job_words.uncounted, '{}'), coalesce(job_count.strings, 0),
            coalesce(job_count.translated, 0), coalesce(job_count.approved, 0), coalesce(job_comments.comments, 0)
        from candidate j
        left join job_count on job_count.job_id = j.id
        left join job_words on job_words.job_id = j.id
        left join job_comments on job_comments.job_id = j.id
        where job_count.strings > 0 or j.id in (select job_id from job_file)`, args, func(rows pgx.Rows) error {
		var item jobNumbers
		var uncounted []string
		if err := rows.Scan(&item.JobID, &item.Words, &uncounted, &item.Strings, &item.TranslatedStrings, &item.ApprovedStrings, &item.OpenComments); err != nil {
			return err
		}
		for _, text := range uncounted {
			item.Words += countNativeSourceWords(text)
		}
		numbers = append(numbers, item)
		return nil
	})
	if err != nil {
		return nil, 0, fmt.Errorf("count job strings: %w", err)
	}
	return map[string]any{"numbers": numbers}, http.StatusOK, nil
}

// queryWithoutJIT gives each row of a query to scan. Counting the strings of each job looks expensive
// to PostgreSQL, and compiling such a query took over a second, for an answer that takes milliseconds.
// The setting ends with the batch, which is one transaction and one round trip.
func queryWithoutJIT(ctx context.Context, db dictionaryPool, sql string, args []any, scan func(pgx.Rows) error) error {
	batch := &pgx.Batch{}
	batch.Queue(`select set_config('jit', 'off', true)`)
	batch.Queue(sql, args...).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			if err := scan(rows); err != nil {
				return err
			}
		}
		return rows.Err()
	})
	return db.SendBatch(ctx, batch).Close()
}
