package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/jackc/pgx/v5"
)

// Quality samples: a reviewer checks part of a finished job before it is delivered. A sample is a
// `review` job with the reviewer as its owner, so it is in My jobs, tells them and can be
// reassigned or cancelled like any other job. It is no proofread task: it approves nothing, and
// strings in it can still be given to other tasks.
//
// The strings picked at random give the score. Risky ones, with a low AI estimate, are extra and
// never change it, or the score would say less than the truth about the rest of the job.

const (
	sampleActionSentBack = "sent_back"
	sampleActionRest     = "rest"
	sampleActionMore     = "more"

	// maxSampleStrings is how many random strings one pick takes, about a week of checking.
	maxSampleStrings = 2000
	// maxRiskyStrings is how many risky strings a sample adds.
	maxRiskyStrings = 20
	sampleTitleMax  = 200
)

// samplePercents are the sizes the dialog offers.
var samplePercents = []int{5, 10, 20}

type qualitySamplePerson struct {
	UserID    string  `json:"userId"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
}

type sampleSize struct {
	Percent int `json:"percent"`
	Strings int `json:"strings"`
	Words   int `json:"words"`
}

type sampleMore struct {
	Strings int `json:"strings"`
	Words   int `json:"words"`
}

// sampleChoice is what a new sample of one language can hold.
type sampleChoice struct {
	TargetLocale string       `json:"targetLocale"`
	Sizes        []sampleSize `json:"sizes"`
	RiskyStrings int          `json:"riskyStrings"`
}

type qualitySample struct {
	ID              string               `json:"id"`
	CheckedJobID    string               `json:"checkedJobId"`
	CheckedJobTitle string               `json:"checkedJobTitle"`
	SourceLocale    string               `json:"sourceLocale"`
	TargetLocale    string               `json:"targetLocale"`
	Reviewer        *qualitySamplePerson `json:"reviewer"`
	Translator      *qualitySamplePerson `json:"translator"`
	Status          string               `json:"status"`
	Percent         int                  `json:"percent"`
	RandomStrings   int                  `json:"randomStrings"`
	RiskyStrings    int                  `json:"riskyStrings"`
	CheckedStrings  int                  `json:"checkedStrings"`
	Words           int                  `json:"words"`
	PassMark        float64              `json:"passMark"`
	SeverityPoints  map[string]float64   `json:"severityPoints"`
	DimensionWeight map[string]float64   `json:"dimensionWeights"`
	Score           float64              `json:"score"`
	Passed          bool                 `json:"passed"`
	Errors          map[string]int       `json:"errors"`
	RiskyErrors     map[string]int       `json:"riskyErrors"`
	RiskyChecked    int                  `json:"riskyChecked"`
	StoppedEarly    bool                 `json:"stoppedEarly"`
	Outcome         *string              `json:"outcome"`
	StringsLeft     int                  `json:"stringsLeft"`
	More            *sampleMore          `json:"more"`
	// CanSendBack is whether the checked job is a person's task that is still done.
	CanSendBack bool `json:"canSendBack"`
	// CanCheck and CanManage are what the reader may do with it.
	CanCheck  bool `json:"canCheck"`
	CanManage bool `json:"canManage"`

	organizationID, projectID, jobStatus string
	createdBy                            *string
	finishedAt                           *time.Time
	allChecked                           bool
}

type sampleErrorBody struct {
	qaAnnotationBody
}

type checkedSampleError struct {
	ID          string  `json:"id"`
	Dimension   string  `json:"dimension"`
	Subcategory *string `json:"subcategory"`
	Severity    string  `json:"severity"`
	SpanStart   *int    `json:"spanStart"`
	SpanEnd     *int    `json:"spanEnd"`
	Comment     string  `json:"comment"`
}

type checkedSampleString struct {
	ID       string               `json:"id"`
	Part     string               `json:"part"`
	Source   string               `json:"source"`
	Target   string               `json:"target"`
	Words    int                  `json:"words"`
	Estimate *int                 `json:"estimate"`
	Checked  bool                 `json:"checked"`
	Errors   []checkedSampleError `json:"errors"`
}

func invalidSampleBody(message string) error {
	return projectFailure(http.StatusBadRequest, "invalid_quality_sample", message)
}

// sampleBodyError answers with what the shared checks of an MQM error refused.
func sampleBodyError(err error) error {
	var failure *qaReportError
	if errors.As(err, &failure) {
		return invalidSampleBody(failure.message)
	}
	return err
}

// sampledJob is the finished job a sample is taken from.
type sampledJob struct {
	id, projectID, title, sourceLocale, branch, status string
	createdBy, ownerID, taskStep                       *string
	fileID                                             *string
	locales                                            []string
	external                                           bool
}

// canBeSampled is whether the job is finished translation work of this project.
func (j sampledJob) canBeSampled() bool { return j.status == "succeeded" && !j.external }

func (j sampledJob) canBeSentBack() bool { return j.canBeSampled() && j.taskStep != nil }

func loadSampledJob(ctx context.Context, db dictionaryDB, scope jobScope) (sampledJob, error) {
	var job sampledJob
	var projectID *string
	var locales []byte
	err := db.QueryRow(ctx, `
        select j.id, j.project_id, coalesce(j.input_payload->'metadata'->>'title', ''),
            coalesce(j.input_payload->>'sourceLocale', ''), coalesce(j.input_payload->>'branch', ''), j.status::text,
            j.created_by_user_id::text, case when j.assignee_type = 'agent' then null else j.owner_user_id::text end,
            case when j.assignee_type = 'agent' then null else `+taskStepSQL+` end,
            coalesce(j.input_payload->'targetLocales', '[]'::jsonb),
            exists (select 1 from external_job_details x where x.job_id = j.id)
        from jobs j
        where `+scope.where+` and j.kind in ('translation', 'proofread')`, scope.args...).Scan(
		&job.id, &projectID, &job.title, &job.sourceLocale, &job.branch, &job.status,
		&job.createdBy, &job.ownerID, &job.taskStep, &locales, &job.external)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && projectID == nil) {
		return job, projectJobNotFound()
	}
	if err != nil {
		return job, fmt.Errorf("load sampled job: %w", err)
	}
	job.projectID, job.locales = *projectID, jobPayloadLocales(locales)
	err = db.QueryRow(ctx, `select sf.id::text from jobs j `+taskFileJoinSQL+`
        where j.id = $1 and coalesce(j.input_payload->>'sourceFileId', '') <> '' limit 1`, job.id).Scan(&job.fileID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return job, fmt.Errorf("load file of sampled job: %w", err)
	}
	return job, nil
}

// translatedStringsSQL reads the visible strings of the job in $1, or of its file $2, that have a
// translation in one of the languages $3. The estimate is the AI's for the text as it is now.
const translatedStringsSQL = `
        from project_translation_keys k
        join project_translations t on t.translation_key_id = k.id and t.target_locale = any($3::text[])
            and t.status <> 'rejected' and btrim(t.text) <> ''
        left join translation_quality_estimates e on e.translation_id = t.id
            and e.source_hash = md5(k.source_text) and e.target_hash = md5(t.text)
        where not k.is_hidden
            and case when $2::uuid is null then k.id in (select jk.translation_key_id from translation_job_keys jk where jk.job_id = $1)
                else k.repository_source_file_id = $2::uuid end`

// sampleTotals are a language's translated strings that no string of a sample covers yet.
type sampleTotals struct{ strings, words, risky int }

// size is how many strings a percentage of total takes: at least one, and at most what one pick may.
func (t sampleTotals) size(percent, total int) sampleSize {
	count := min(int(math.Ceil(float64(total)*float64(percent)/100)), t.strings, maxSampleStrings)
	words := 0
	if t.strings > 0 {
		words = int(math.Round(float64(t.words) * float64(count) / float64(t.strings)))
	}
	return sampleSize{Percent: percent, Strings: count, Words: words}
}

// loadSampleTotals counts by language. With a sample, its strings are left out: the ones anybody
// checked, or, with everyPicked, all of them.
func loadSampleTotals(ctx context.Context, db dictionaryDB, job sampledJob, locales []string, threshold float64, sampleID string, everyPicked bool) (map[string]sampleTotals, error) {
	rows, err := db.Query(ctx, `
        select t.target_locale, count(*)::int,
            coalesce(sum(coalesce(k.source_word_count, cardinality(regexp_split_to_array(btrim(k.source_text), '\s+')))), 0)::int,
            (count(*) filter (where e.score < $4::float8))::int
        `+translatedStringsSQL+` and `+pluralFormAppliesSQL("k", "t.target_locale")+`
            and not exists (select 1 from quality_sample_strings ss
                where ss.job_id = $5 and ss.translation_key_id = k.id and ($6 or ss.checked_at is not null))
        group by t.target_locale`, job.id, job.fileID, locales, threshold, sampleID, everyPicked)
	if err != nil {
		return nil, fmt.Errorf("count strings to sample: %w", err)
	}
	defer rows.Close()
	totals := map[string]sampleTotals{}
	for rows.Next() {
		var locale string
		var total sampleTotals
		if err := rows.Scan(&locale, &total.strings, &total.words, &total.risky); err != nil {
			return nil, fmt.Errorf("count strings to sample: %w", err)
		}
		totals[locale] = total
	}
	return totals, rows.Err()
}

func loadSampleScoring(ctx context.Context, db dictionaryDB, organizationID, projectID string) (qaScoringSetting, error) {
	var raw []byte
	if err := db.QueryRow(ctx, `select qa_scoring_policy from projects where id = $1 and organization_id = $2`,
		projectID, organizationID).Scan(&raw); err != nil {
		return qaScoringSetting{}, fmt.Errorf("load scoring of project: %w", err)
	}
	return resolveQaScoringSetting(raw), nil
}

const samplePersonSQL = `case when %[1]s.id is null then null else jsonb_build_object('userId', %[1]s.id,
                'name', coalesce(nullif(trim(concat_ws(' ', %[1]s.first_name, %[1]s.last_name)), ''), %[1]s.email),
                'avatarUrl', %[1]s.avatar_url) end`

// loadSamples reads samples with what the pages show of them. Cancelled ones are left out.
func loadSamples(ctx context.Context, db dictionaryDB, actor projectActor, where string, args ...any) ([]qualitySample, error) {
	rows, err := db.Query(ctx, `
        select s.job_id, s.checked_job_id, coalesce(d.config->>'sampleOfTitle', c.input_payload->'metadata'->>'title', ''), s.organization_id::text, s.project_id, s.target_locale,
            coalesce(c.input_payload->>'sourceLocale', ''), j.status::text, j.created_by_user_id::text,
            `+fmt.Sprintf(samplePersonSQL, "ru")+`, `+fmt.Sprintf(samplePersonSQL, "tu")+`,
            s.percent, s.pass_mark::float8, s.severity_points, s.dimension_weights, s.finished_at,
            coalesce(s.score, 0)::float8, coalesce(s.passed, false), s.stopped_early, s.outcome,
            n.random, n.risky, n.checked, n.risky_checked, n.words,
            coalesce(m.random, '{}'::jsonb), coalesce(m.risky, '{}'::jsonb)
        from quality_samples s
        join jobs j on j.id = s.job_id
        join jobs c on c.id = s.checked_job_id
        left join review_job_details d on d.job_id = s.job_id
        left join users ru on ru.id = j.owner_user_id
        left join users tu on tu.id = c.owner_user_id and c.assignee_type is distinct from 'agent'
        cross join lateral (
            select (count(*) filter (where part = 'random'))::int as random,
                (count(*) filter (where part = 'risky'))::int as risky,
                count(checked_at)::int as checked,
                (count(checked_at) filter (where part = 'risky'))::int as risky_checked,
                coalesce(sum(words) filter (where part = 'random'), 0)::int as words
            from quality_sample_strings where job_id = s.job_id
        ) n
        cross join lateral (
            select jsonb_object_agg(severity, amount) filter (where part = 'random') as random,
                jsonb_object_agg(severity, amount) filter (where part = 'risky') as risky
            from (
                select ss.part, se.mqm_severity as severity, count(*) as amount
                from quality_sample_strings ss join quality_sample_errors se on se.sample_string_id = ss.id
                where ss.job_id = s.job_id group by ss.part, se.mqm_severity
            ) counted
        ) m
        where j.status <> 'cancelled' and `+where+`
        order by s.created_at desc, s.job_id`, args...)
	if err != nil {
		return nil, fmt.Errorf("load quality samples: %w", err)
	}
	defer rows.Close()
	samples := []qualitySample{}
	for rows.Next() {
		var sample qualitySample
		if err := rows.Scan(&sample.ID, &sample.CheckedJobID, &sample.CheckedJobTitle, &sample.organizationID, &sample.projectID, &sample.TargetLocale,
			&sample.SourceLocale, &sample.jobStatus, &sample.createdBy, &sample.Reviewer, &sample.Translator,
			&sample.Percent, &sample.PassMark, &sample.SeverityPoints, &sample.DimensionWeight, &sample.finishedAt,
			&sample.Score, &sample.Passed, &sample.StoppedEarly, &sample.Outcome,
			&sample.RandomStrings, &sample.RiskyStrings, &sample.CheckedStrings, &sample.RiskyChecked, &sample.Words,
			&sample.Errors, &sample.RiskyErrors); err != nil {
			return nil, fmt.Errorf("load quality samples: %w", err)
		}
		sample.allChecked = sample.CheckedStrings == sample.RandomStrings+sample.RiskyStrings
		switch {
		case sample.finishedAt != nil:
			sample.Status = "done"
		case sample.CheckedStrings > 0:
			sample.Status = "checking"
		default:
			sample.Status = "to_do"
		}
		sample.CanManage = actor.mayManageJob(sample.createdBy)
		sample.CanCheck = sample.isOpen() && actor.canWriteJobs() && !actor.isVendor() &&
			(sample.CanManage || (sample.Reviewer != nil && sample.Reviewer.UserID == actor.userID))
		if actor.isVendor() {
			// A vendor learns what is wrong in their work, not who in the workspace said so.
			sample.Reviewer = nil
		}
		samples = append(samples, sample)
	}
	return samples, rows.Err()
}

func (s qualitySample) isOpen() bool {
	return s.finishedAt == nil && s.jobStatus == "waiting_for_review"
}

// isUndecided is whether the sample still holds its language: nobody finished it, or it failed and
// nobody did anything about it.
func (s qualitySample) isUndecided() bool {
	return s.finishedAt == nil || (!s.Passed && s.Outcome == nil)
}

// addSampleRemainder fills what the manager can still do about a finished sample.
func addSampleRemainder(ctx context.Context, db dictionaryDB, sample *qualitySample, job sampledJob) error {
	sample.CanSendBack = job.canBeSentBack()
	if sample.finishedAt == nil {
		return nil
	}
	unchecked, err := loadSampleTotals(ctx, db, job, []string{sample.TargetLocale}, 0, sample.ID, false)
	if err != nil {
		return err
	}
	sample.StringsLeft = unchecked[sample.TargetLocale].strings
	// More strings can't help a sample that has a critical error or was stopped.
	if sample.Outcome != nil || sample.StoppedEarly || sample.Errors["critical"] > 0 || !job.canBeSampled() {
		return nil
	}
	unpicked, err := loadSampleTotals(ctx, db, job, []string{sample.TargetLocale}, 0, sample.ID, true)
	if err != nil {
		return err
	}
	if left := unpicked[sample.TargetLocale]; left.strings > 0 {
		size := left.size(sample.Percent, left.strings+sample.RandomStrings+sample.RiskyStrings)
		sample.More = &sampleMore{Strings: size.Strings, Words: size.Words}
	}
	return nil
}

// jobQualitySamplesHandler answers with the samples of a finished job, the latest for each
// language, and what a manager can start. Asked for a sample's own job, it answers with that one.
func (api *projectAPI) jobQualitySamplesHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	ctx := r.Context()
	own, err := api.readableSample(ctx, actor, jobID)
	if err == nil {
		return map[string]any{"samples": []qualitySample{own}, "choices": []sampleChoice{}, "reviewers": []qualitySamplePerson{}, "translator": own.Translator, "canManage": own.CanManage}, http.StatusOK, nil
	}
	var failure *projectError
	if !errors.As(err, &failure) {
		return nil, 0, err
	}
	job, err := loadSampledJob(ctx, api.pool, orgJobScope(actor, jobID, true))
	if err != nil {
		return nil, 0, err
	}
	return api.samplesAnswer(ctx, actor, job, http.StatusOK)
}

func (api *projectAPI) samplesAnswer(ctx context.Context, actor projectActor, job sampledJob, status int) (any, int, error) {
	all, err := loadSamples(ctx, api.pool, actor, `s.checked_job_id = $1 and s.organization_id = $2`, job.id, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	samples := []qualitySample{}
	taken := map[string]bool{}
	for _, sample := range all {
		if slices.ContainsFunc(samples, func(other qualitySample) bool { return other.TargetLocale == sample.TargetLocale }) {
			continue
		}
		if err := addSampleRemainder(ctx, api.pool, &sample, job); err != nil {
			return nil, 0, err
		}
		samples = append(samples, sample)
		taken[sample.TargetLocale] = sample.isUndecided()
	}
	canManage := actor.canWriteJobs() && actor.mayManageJob(job.createdBy)
	choices := []sampleChoice{}
	if canManage && job.canBeSampled() {
		scoring, err := loadSampleScoring(ctx, api.pool, actor.organizationID, job.projectID)
		if err != nil {
			return nil, 0, err
		}
		totals, err := loadSampleTotals(ctx, api.pool, job, job.locales, scoring.EstimationThreshold, "", false)
		if err != nil {
			return nil, 0, err
		}
		for _, locale := range job.locales {
			total := totals[locale]
			if total.strings == 0 || taken[locale] {
				continue
			}
			choice := sampleChoice{TargetLocale: locale, RiskyStrings: min(total.risky, maxRiskyStrings)}
			for _, percent := range samplePercents {
				size := total.size(percent, total.strings)
				if len(choice.Sizes) == 0 || size.Strings > choice.Sizes[len(choice.Sizes)-1].Strings {
					choice.Sizes = append(choice.Sizes, size)
				}
			}
			choices = append(choices, choice)
		}
	}
	reviewers := []qualitySamplePerson{}
	if len(choices) > 0 {
		if reviewers, err = loadSampleReviewers(ctx, api.pool, actor.organizationID, job, nil); err != nil {
			return nil, 0, err
		}
	}
	var translator *qualitySamplePerson
	if job.ownerID != nil {
		if err := api.pool.QueryRow(ctx, `select `+fmt.Sprintf(samplePersonSQL, "u")+` from users u where u.id = $1::uuid`, *job.ownerID).Scan(&translator); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, fmt.Errorf("load translator of sampled job: %w", err)
		}
	}
	return map[string]any{"samples": samples, "choices": choices, "reviewers": reviewers, "translator": translator, "canManage": canManage}, status, nil
}

// loadSampleReviewers reads who may check a sample of the job: people who can work in its project,
// without whoever did the work. A sample shows strings of the project, so no vendors. With only,
// it answers with that person or nobody.
func loadSampleReviewers(ctx context.Context, db dictionaryDB, organizationID string, job sampledJob, only *string) ([]qualitySamplePerson, error) {
	rows, err := db.Query(ctx, `
        select `+fmt.Sprintf(samplePersonSQL, "u")+`
        from organization_memberships m
        join users u on u.id = m.user_id
        join projects p on p.id = $2 and p.organization_id = $1
        where m.organization_id = $1 and `+activeOrgMembershipSQL+`
            and m.role::text in `+jobWorkerRolesSQL+`
            and m.user_id is distinct from $3::uuid and ($4::uuid is null or m.user_id = $4::uuid)
            and not `+publicauth.VendorTeamMemberSQLFor("m.user_id", "$1")+`
            and (
                m.role::text in ('admin', 'localization_manager')
                or exists (
                    select 1 from team_memberships tm join teams t on t.id = tm.team_id
                    where tm.user_id = m.user_id and t.organization_id = $1
                        and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
                )
                or `+projectGrantAccessSQL("p.id", "m.user_id", "$1")+`
            )
        order by lower(coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email)), u.id`,
		organizationID, job.projectID, job.ownerID, only)
	if err != nil {
		return nil, fmt.Errorf("load sample reviewers: %w", err)
	}
	reviewers, err := pgx.CollectRows(rows, pgx.RowTo[qualitySamplePerson])
	if err != nil {
		return nil, fmt.Errorf("load sample reviewers: %w", err)
	}
	return reviewers, nil
}

// readableSample is a sample by its own job, for anyone who can open its project, and for the
// person who works on the job it checks.
func (api *projectAPI) readableSample(ctx context.Context, actor projectActor, jobID string) (qualitySample, error) {
	samples, err := loadSamples(ctx, api.pool, actor, `s.job_id = $1 and s.organization_id = $2`, jobID, actor.organizationID)
	if err != nil {
		return qualitySample{}, err
	}
	if len(samples) == 0 {
		return qualitySample{}, projectJobNotFound()
	}
	sample := samples[0]
	job, err := loadSampledJob(ctx, api.pool, orgJobScope(actor, sample.CheckedJobID, true))
	if err != nil {
		return qualitySample{}, err
	}
	if err := addSampleRemainder(ctx, api.pool, &sample, job); err != nil {
		return qualitySample{}, err
	}
	return sample, nil
}

type sampleStartBody struct {
	TargetLocale   string `json:"targetLocale"`
	Percent        int    `json:"percent"`
	Risky          bool   `json:"risky"`
	ReviewerUserID string `json:"reviewerUserId"`
	// Title names the reviewer's task in the language of whoever starts it.
	Title string `json:"title"`
	// JobTitle is what the page calls the checked job, which may have no title of its own.
	JobTitle string `json:"jobTitle"`
}

// jobQualitySampleStartHandler picks the strings and gives them to the reviewer.
func (api *projectAPI) jobQualitySampleStartHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body sampleStartBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if body.Percent < 1 || body.Percent > 100 {
		return nil, 0, invalidSampleBody("percent must be from 1 to 100")
	}
	reviewer := nonBlank(body.ReviewerUserID)
	if reviewer == nil {
		return nil, 0, invalidSampleBody("reviewerUserId is required")
	}
	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Two managers can't both start one for the same language.
	scope := orgJobScope(actor, jobID, false)
	locked, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return nil, 0, err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, locked, false); err != nil {
		return nil, 0, err
	}
	job, err := loadSampledJob(ctx, tx, scope)
	if err != nil {
		return nil, 0, err
	}
	if !actor.mayManageJob(job.createdBy) {
		return nil, 0, projectForbidden()
	}
	if !job.canBeSampled() {
		return nil, 0, jobActionUnavailable()
	}
	if !slices.Contains(job.locales, body.TargetLocale) {
		return nil, 0, invalidSampleBody("targetLocale must be a language of the job")
	}
	if err := refuseArchivedProject(ctx, tx, job.projectID); err != nil {
		return nil, 0, err
	}
	if job.ownerID != nil && *job.ownerID == *reviewer {
		return nil, 0, invalidSampleBody("The person who did the work can't check it")
	}
	var allowed []qualitySamplePerson
	if isUUID36(*reviewer) {
		if allowed, err = loadSampleReviewers(ctx, tx, actor.organizationID, job, reviewer); err != nil {
			return nil, 0, err
		}
	}
	if len(allowed) == 0 {
		return nil, 0, projectFailure(http.StatusBadRequest, "owner_not_found", "The reviewer must be able to work in the project")
	}
	earlier, err := loadSamples(ctx, tx, actor, `s.checked_job_id = $1 and s.target_locale = $2`, job.id, body.TargetLocale)
	if err != nil {
		return nil, 0, err
	}
	if len(earlier) > 0 && earlier[0].isUndecided() {
		return nil, 0, projectFailure(http.StatusConflict, "quality_sample_exists", "This language already has a sample")
	}
	scoring, err := loadSampleScoring(ctx, tx, actor.organizationID, job.projectID)
	if err != nil {
		return nil, 0, err
	}

	jobTitle := truncateUTF16Prefix(cmp.Or(strings.TrimSpace(body.JobTitle), job.title), sampleTitleMax)
	title := cmp.Or(strings.TrimSpace(body.Title), "Quality check: "+jobTitle)
	id := "job_" + uuid.NewString()
	payload, err := json.Marshal(map[string]any{
		"sourceLocale": job.sourceLocale, "targetLocales": []string{body.TargetLocale},
		"metadata": map[string]string{"title": truncateUTF16Prefix(title, sampleTitleMax)},
	})
	if err != nil {
		return nil, 0, fmt.Errorf("encode sample job: %w", err)
	}
	// Whoever translated can't be given the check later either.
	if _, err := tx.Exec(ctx, `
        insert into jobs (id, organization_id, project_id, created_by_user_id, owner_user_id, assignee_type, kind, status, input_payload, excluded_user_ids)
        values ($1, $2, $3, $4::uuid, $5::uuid, 'user', 'review', 'waiting_for_review', $6::jsonb, array_remove(array[$7::uuid], null))`,
		id, actor.organizationID, job.projectID, actor.userID, *reviewer, string(payload), job.ownerID); err != nil {
		return nil, 0, fmt.Errorf("insert sample job: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into job_change_events (organization_id, job_id, project_id, kind, type, from_status, to_status, assignee_type, actor_user_id)
        values ($1, $2, $3, 'review', 'job.created', null, 'waiting_for_review', 'user', $4::uuid)`,
		actor.organizationID, id, job.projectID, actor.userID); err != nil {
		return nil, 0, fmt.Errorf("record sample job change: %w", err)
	}
	config, err := json.Marshal(map[string]string{"sampleOfJobId": job.id, "sampleOfTitle": jobTitle})
	if err != nil {
		return nil, 0, fmt.Errorf("encode sample job: %w", err)
	}
	if _, err := tx.Exec(ctx, `insert into review_job_details (job_id, target_locale, config) values ($1, $2, $3::jsonb)`,
		id, body.TargetLocale, string(config)); err != nil {
		return nil, 0, fmt.Errorf("insert sample job details: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into quality_samples (job_id, organization_id, project_id, checked_job_id, target_locale, percent, pass_mark, severity_points, dimension_weights)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		id, actor.organizationID, job.projectID, job.id, body.TargetLocale, body.Percent, scoring.PassThreshold,
		scoring.SeverityPoints, scoring.DimensionWeights); err != nil {
		return nil, 0, fmt.Errorf("insert quality sample: %w", err)
	}
	totals, err := loadSampleTotals(ctx, tx, job, []string{body.TargetLocale}, 0, id, true)
	if err != nil {
		return nil, 0, err
	}
	total := totals[body.TargetLocale]
	picked, err := pickSampleStrings(ctx, tx, job, id, body.TargetLocale, "random", total.size(body.Percent, total.strings).Strings, 0)
	if err != nil {
		return nil, 0, err
	}
	if picked == 0 {
		return nil, 0, projectFailure(http.StatusBadRequest, "no_strings_matched", "This language has no translations to check")
	}
	if body.Risky {
		if _, err := pickSampleStrings(ctx, tx, job, id, body.TargetLocale, "risky", maxRiskyStrings, scoring.EstimationThreshold); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit quality sample: %w", err)
	}
	api.publishJobActivity(ctx, actor, "job_created", id, "review", &job.projectID, map[string]any{"status": "waiting_for_review"})
	return api.samplesAnswer(ctx, actor, job, http.StatusCreated)
}

// pickSampleStrings adds strings the sample does not have yet, after the ones it has: count of them
// at random, or those with the lowest AI estimate under threshold. They are shown in the order of
// their files, so that neighbours give each other context.
func pickSampleStrings(ctx context.Context, tx pgx.Tx, job sampledJob, sampleID, locale, part string, count int, threshold float64) (int, error) {
	filter, order := "$5::float8 >= 0", "random()"
	if part == "risky" {
		filter, order = "e.score < $5::float8", "e.score, k.id"
	}
	rows, err := tx.Query(ctx, `
        with picked as (
            select k.id, k.repository_source_file_id, k.position, k.key, k.source_text, t.text, e.score
            `+translatedStringsSQL+` and `+pluralFormAppliesSQL("k", "t.target_locale")+` and `+filter+`
                and not exists (select 1 from quality_sample_strings ss where ss.job_id = $4 and ss.translation_key_id = k.id)
            order by `+order+` limit $6
        )
        select p.id::text, p.source_text, p.text, p.score
        from picked p left join repository_source_files f on f.id = p.repository_source_file_id
        order by f.source_path, p.position, p.key, p.id`, job.id, job.fileID, []string{locale}, sampleID, threshold, count)
	if err != nil {
		return 0, fmt.Errorf("pick sample strings: %w", err)
	}
	type pickedString struct {
		id, source, target string
		estimate           *int
	}
	picked, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (pickedString, error) {
		var item pickedString
		err := row.Scan(&item.id, &item.source, &item.target, &item.estimate)
		return item, err
	})
	if err != nil {
		return 0, fmt.Errorf("pick sample strings: %w", err)
	}
	var last int
	if err := tx.QueryRow(ctx, `select coalesce(max(position), 0) from quality_sample_strings where job_id = $1`, sampleID).Scan(&last); err != nil {
		return 0, fmt.Errorf("read sample strings: %w", err)
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"quality_sample_strings"},
		[]string{"job_id", "translation_key_id", "part", "position", "words", "source_text", "target_text", "estimate"},
		pgx.CopyFromSlice(len(picked), func(i int) ([]any, error) {
			item := picked[i]
			keyID, err := uuid.Parse(item.id)
			return []any{sampleID, keyID, part, last + i + 1, countNativeSourceWords(item.source), item.source, item.target, item.estimate}, err
		})); err != nil {
		return 0, fmt.Errorf("insert sample strings: %w", err)
	}
	return len(picked), nil
}

// qualitySampleHandler answers with one sample and its strings, for the page that checks them and
// the page that shows the result.
func (api *projectAPI) qualitySampleHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	sample, err := api.readableSample(r.Context(), actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select ss.id::text, ss.part, ss.source_text, ss.target_text, ss.words, ss.estimate, ss.checked_at is not null,
            coalesce((select jsonb_agg(jsonb_build_object('id', se.id, 'dimension', se.mqm_dimension, 'subcategory', se.mqm_subcategory,
                'severity', se.mqm_severity, 'spanStart', se.span_start, 'spanEnd', se.span_end, 'comment', se.comment)
                order by se.created_at, se.id) from quality_sample_errors se where se.sample_string_id = ss.id), '[]'::jsonb)
        from quality_sample_strings ss where ss.job_id = $1 order by ss.position`, sample.ID)
	if err != nil {
		return nil, 0, fmt.Errorf("load sample strings: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (checkedSampleString, error) {
		var item checkedSampleString
		err := row.Scan(&item.ID, &item.Part, &item.Source, &item.Target, &item.Words, &item.Estimate, &item.Checked, &item.Errors)
		return item, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("load sample strings: %w", err)
	}
	return map[string]any{"sample": sample, "strings": items}, http.StatusOK, nil
}

// lockSample locks a sample and its job, so that an answer never lands in a finished sample.
func (api *projectAPI) lockSample(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) (qualitySample, error) {
	job, err := lockActionJob(ctx, tx, orgJobScope(actor, jobID, false))
	if err != nil {
		return qualitySample{}, err
	}
	samples, err := loadSamples(ctx, tx, actor, `s.job_id = $1`, job.ID)
	if err != nil {
		return qualitySample{}, err
	}
	if len(samples) == 0 {
		return qualitySample{}, projectJobNotFound()
	}
	return samples[0], nil
}

// withOpenSample runs change on a sample the actor may check, and commits it.
func (api *projectAPI) withOpenSample(r *http.Request, actor projectActor, change func(ctx context.Context, tx pgx.Tx, sample qualitySample) error) error {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return err
	}
	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	sample, err := api.lockSample(ctx, tx, actor, jobID)
	if err != nil {
		return err
	}
	if !sample.isOpen() {
		return jobActionUnavailable()
	}
	if !sample.CanCheck {
		return projectForbidden()
	}
	if err := change(ctx, tx, sample); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit quality sample: %w", err)
	}
	return nil
}

func sampleStringNotFound() error {
	return projectFailure(http.StatusNotFound, "quality_sample_string_not_found", "String not found")
}

// checkSampleString marks a string as looked at, and answers with its translation.
func checkSampleString(ctx context.Context, tx pgx.Tx, sampleID, rawID string) (string, string, error) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		return "", "", sampleStringNotFound()
	}
	var target string
	err = tx.QueryRow(ctx, `update quality_sample_strings set checked_at = coalesce(checked_at, now())
        where id = $1 and job_id = $2 returning target_text`, id, sampleID).Scan(&target)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", sampleStringNotFound()
	}
	if err != nil {
		return "", "", fmt.Errorf("check sample string: %w", err)
	}
	return id.String(), target, nil
}

func (api *projectAPI) qualitySampleCheckHandler(r *http.Request, actor projectActor) (any, int, error) {
	if err := api.withOpenSample(r, actor, func(ctx context.Context, tx pgx.Tx, sample qualitySample) error {
		_, _, err := checkSampleString(ctx, tx, sample.ID, r.PathValue("stringId"))
		return err
	}); err != nil {
		return nil, 0, err
	}
	return map[string]any{"checked": true}, http.StatusOK, nil
}

// qualitySampleErrorHandler marks an error in a string, which also makes it looked at.
func (api *projectAPI) qualitySampleErrorHandler(r *http.Request, actor projectActor) (any, int, error) {
	var body sampleErrorBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, sampleBodyError(err)
	}
	saved := checkedSampleError{
		Dimension: body.Dimension, Subcategory: qaOptionalString(body.Subcategory), Severity: body.Severity,
		SpanStart: body.SpanStart, SpanEnd: body.SpanEnd,
	}
	if err := api.withOpenSample(r, actor, func(ctx context.Context, tx pgx.Tx, sample qualitySample) error {
		stringID, target, err := checkSampleString(ctx, tx, sample.ID, r.PathValue("stringId"))
		if err != nil {
			return err
		}
		if _, _, err := body.markedTokens(target); err != nil {
			return sampleBodyError(err)
		}
		saved.Comment = strings.ReplaceAll(body.Comment, "\x00", "")
		if err := tx.QueryRow(ctx, `
            insert into quality_sample_errors (sample_string_id, mqm_dimension, mqm_subcategory, mqm_severity, span_start, span_end, comment)
            values ($1, $2, $3, $4, $5, $6, $7) returning id::text`,
			stringID, saved.Dimension, saved.Subcategory, saved.Severity, saved.SpanStart, saved.SpanEnd, saved.Comment).Scan(&saved.ID); err != nil {
			return fmt.Errorf("insert sample error: %w", err)
		}
		return nil
	}); err != nil {
		return nil, 0, err
	}
	return map[string]any{"error": saved}, http.StatusCreated, nil
}

func (api *projectAPI) qualitySampleErrorDeleteHandler(r *http.Request, actor projectActor) (any, int, error) {
	if err := api.withOpenSample(r, actor, func(ctx context.Context, tx pgx.Tx, sample qualitySample) error {
		id, err := uuid.Parse(r.PathValue("errorId"))
		if err != nil {
			return sampleStringNotFound()
		}
		// Removing one that is already gone is no failure.
		if _, err := tx.Exec(ctx, `delete from quality_sample_errors se using quality_sample_strings ss
            where se.id = $1 and ss.id = se.sample_string_id and ss.job_id = $2`, id, sample.ID); err != nil {
			return fmt.Errorf("delete sample error: %w", err)
		}
		return nil
	}); err != nil {
		return nil, 0, err
	}
	return map[string]any{"deleted": true}, http.StatusOK, nil
}

// scoreSample reads what the errors in the random strings cost: 100 × (1 − points ÷ words). A
// critical error fails the sample whatever the score is. The same rule as sample-score.ts.
func scoreSample(ctx context.Context, tx pgx.Tx, sample qualitySample) (float64, bool, error) {
	rows, err := tx.Query(ctx, `
        select se.mqm_severity, se.mqm_dimension, count(*)::int
        from quality_sample_strings ss join quality_sample_errors se on se.sample_string_id = ss.id
        where ss.job_id = $1 and ss.part = 'random' group by 1, 2`, sample.ID)
	if err != nil {
		return 0, false, fmt.Errorf("score sample: %w", err)
	}
	defer rows.Close()
	rules := qaScoringRules{SeverityPoints: sample.SeverityPoints, DimensionWeights: sample.DimensionWeight}
	points, critical := 0.0, false
	for rows.Next() {
		var severity, dimension string
		var count int
		if err := rows.Scan(&severity, &dimension, &count); err != nil {
			return 0, false, fmt.Errorf("score sample: %w", err)
		}
		points += rules.points(severity, dimension) * float64(count)
		critical = critical || severity == "critical"
	}
	if err := rows.Err(); err != nil {
		return 0, false, fmt.Errorf("score sample: %w", err)
	}
	score := qaMqmScore(points, sample.Words)
	return score, !critical && score >= sample.PassMark, nil
}

// qualitySampleFinishHandler ends the check and saves the result. Strings may be left only when the
// sample can't pass any more.
func (api *projectAPI) qualitySampleFinishHandler(r *http.Request, actor projectActor) (any, int, error) {
	var finished qualitySample
	if err := api.withOpenSample(r, actor, func(ctx context.Context, tx pgx.Tx, sample qualitySample) error {
		score, passed, err := scoreSample(ctx, tx, sample)
		if err != nil {
			return err
		}
		if !sample.allChecked && passed {
			return projectFailure(http.StatusConflict, "quality_sample_unchecked", "Check every string before you finish")
		}
		if _, err := tx.Exec(ctx, `update quality_samples set finished_at = now(), stopped_early = $2, score = $3, passed = $4 where job_id = $1`,
			sample.ID, !sample.allChecked, score, passed); err != nil {
			return fmt.Errorf("finish sample: %w", err)
		}
		outcome, err := jobOutcome("marked_done_by_user", "")
		if err != nil {
			return err
		}
		if _, err := updateJobsTracked(ctx, tx, actor.userID, `status = 'succeeded', last_error = null, outcome_payload = $3::jsonb,
            completed_at = now(), updated_at = now()`, `j.id = $1 and j.organization_id = $2`, sample.ID, actor.organizationID, outcome); err != nil {
			return err
		}
		finished = sample
		return insertJobEvent(ctx, tx, actor, sample.ID, "job_marked_done")
	}); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	api.captureJobStatus(ctx, actor, finished.ID, "succeeded")
	api.publishJobActivity(ctx, actor, "job_completed", finished.ID, "review", &finished.projectID, map[string]any{"status": "succeeded"})
	return map[string]any{"finished": true}, http.StatusOK, nil
}

type sampleActionBody struct {
	Action string `json:"action"`
	// Title names the task on the rest, in the language of whoever makes it.
	Title string `json:"title"`
}

// qualitySampleActionHandler does something about a finished sample: sends the checked task back,
// gives the strings nobody checked to the reviewer, or adds more random strings to the sample.
func (api *projectAPI) qualitySampleActionHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body sampleActionBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	sample, err := api.lockSample(ctx, tx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	if !sample.CanManage {
		return nil, 0, projectForbidden()
	}
	scope := orgJobScope(actor, sample.CheckedJobID, false)
	job, err := loadSampledJob(ctx, tx, scope)
	if err != nil {
		return nil, 0, err
	}
	if sample.finishedAt == nil || sample.Outcome != nil {
		return nil, 0, jobActionUnavailable()
	}
	if err := refuseArchivedProject(ctx, tx, job.projectID); err != nil {
		return nil, 0, err
	}
	var restJobs []*newJob
	switch body.Action {
	case sampleActionSentBack:
		if sample.Passed || !job.canBeSentBack() {
			return nil, 0, jobActionUnavailable()
		}
		if _, err := reopenJobTx(ctx, tx, actor, scope); err != nil {
			return nil, 0, err
		}
	case sampleActionRest:
		if sample.Passed {
			return nil, 0, jobActionUnavailable()
		}
		if restJobs, err = createSampleRestJobs(ctx, tx, actor, sample, job, body.Title); err != nil {
			return nil, 0, err
		}
	case sampleActionMore:
		if err := addMoreToSample(ctx, tx, actor, &sample, job); err != nil {
			return nil, 0, err
		}
	default:
		return nil, 0, invalidSampleBody("action must be sent_back, rest or more")
	}
	if body.Action != sampleActionMore {
		if _, err := tx.Exec(ctx, `update quality_samples set outcome = $2, acted_at = now() where job_id = $1`, sample.ID, body.Action); err != nil {
			return nil, 0, fmt.Errorf("save outcome of sample: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit outcome of sample: %w", err)
	}
	if len(restJobs) > 0 {
		if err := api.startNewJobs(ctx, actor, job.projectID, job.sourceLocale, []string{sample.TargetLocale}, restJobs); err != nil {
			return nil, 0, err
		}
	}
	job, err = loadSampledJob(ctx, api.pool, scope)
	if err != nil {
		return nil, 0, err
	}
	return api.samplesAnswer(ctx, actor, job, http.StatusOK)
}

// createSampleRestJobs gives the reviewer a proofread task on every translated string of the
// checked job that nobody looked at, split where a task would hold too many.
func createSampleRestJobs(ctx context.Context, tx pgx.Tx, actor projectActor, sample qualitySample, job sampledJob, title string) ([]*newJob, error) {
	if sample.Reviewer == nil {
		return nil, projectFailure(http.StatusBadRequest, "owner_not_found", "The reviewer is no longer in the workspace")
	}
	rows, err := tx.Query(ctx, `
        select k.id::text `+translatedStringsSQL+` and `+pluralFormAppliesSQL("k", "t.target_locale")+`
            and not exists (select 1 from quality_sample_strings ss
                where ss.job_id = $4 and ss.translation_key_id = k.id and ss.checked_at is not null)
        order by k.repository_source_file_id, k.position, k.key, k.id`, job.id, job.fileID, []string{sample.TargetLocale}, sample.ID)
	if err != nil {
		return nil, fmt.Errorf("select strings nobody checked: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("select strings nobody checked: %w", err)
	}
	if len(ids) == 0 {
		return nil, projectFailure(http.StatusBadRequest, "no_strings_matched", "Every string is already checked")
	}
	title = truncateUTF16Prefix(cmp.Or(strings.TrimSpace(title), "Proofread the rest: "+sample.CheckedJobTitle), sampleTitleMax)
	jobs := []*newJob{}
	for part := range slices.Chunk(ids, maxKeyJobStrings) {
		request := jobCreateRequest{
			title: title, metadata: map[string]string{"title": title}, proofread: true,
			locales: []string{sample.TargetLocale}, ownerID: &sample.Reviewer.UserID, branch: job.branch,
		}
		rest := request.keyJob(job.sourceLocale, nil, "proofread", "", request.ownerID)
		rest.stringIDs = part
		if err := insertNewJob(ctx, tx, actor, job.projectID, request, rest); err != nil {
			return nil, mapJobCreateError(err)
		}
		jobs = append(jobs, rest)
	}
	return jobs, nil
}

// addMoreToSample opens the sample again with as many random strings as before. The score then
// covers all of them.
func addMoreToSample(ctx context.Context, tx pgx.Tx, actor projectActor, sample *qualitySample, job sampledJob) error {
	if err := addSampleRemainder(ctx, tx, sample, job); err != nil {
		return err
	}
	if sample.More == nil {
		return jobActionUnavailable()
	}
	if _, err := pickSampleStrings(ctx, tx, job, sample.ID, sample.TargetLocale, "random", sample.More.Strings, 0); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `update quality_samples set finished_at = null, score = null, passed = null where job_id = $1`, sample.ID); err != nil {
		return fmt.Errorf("open sample again: %w", err)
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `status = 'waiting_for_review', outcome_payload = null,
        completed_at = null, updated_at = now()`, `j.id = $1 and j.organization_id = $2`, sample.ID, actor.organizationID); err != nil {
		return err
	}
	return insertJobEvent(ctx, tx, actor, sample.ID, "job_reopened")
}
