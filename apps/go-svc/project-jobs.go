package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

const (
	jobListDefaultLimit = 50
	jobListMinLimit     = 1
	jobListMaxLimit     = 100
	jsMaxSafeInteger    = 1<<53 - 1
)

var (
	jobKindValues         = []string{"translation", "research", "review", "proofread", "sync", "asset_management"}
	jobTypeValues         = []string{"string", "file", "keys"}
	jobStatusValues       = []string{"queued", "running", "succeeded", "failed", "waiting_for_review", "cancelled"}
	jobRelationshipValues = []string{"assigned", "created", "available"}

	jsDecimalLiteralPattern = regexp.MustCompile(`^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
)

type jobListQuery struct {
	kind, jobType, status, relationship string
	open, triage                        bool
	limit                               int
	// Set to read every job in steps of limit: the ones after this job ID, in the order of their IDs.
	// Empty for the first step.
	after *string
	// One pattern per typed word (name-search.go). Empty without a search.
	namePatterns []string
	fields       []jobFieldFilter
	sort         *jobSort
	plan         jobPlanFilter
}

type jobQueryIssue struct {
	Path    []any  `json:"path"`
	Message string `json:"message"`
}

// parseJobListQuery preserves Hono's Zod boolean coercion for API parity:
// any non-empty string, including "false", evaluates to true.
func parseJobListQuery(values url.Values) (jobListQuery, error) {
	query := jobListQuery{limit: jobListDefaultLimit}
	var issues []jobQueryIssue
	parseEnum := func(key string, allowed []string, dest *string) {
		raw := values[key]
		if len(raw) == 0 {
			return
		}
		if len(raw) == 1 && slices.Contains(allowed, raw[0]) {
			*dest = raw[0]
			return
		}
		issues = append(issues, jobQueryIssue{Path: []any{key}, Message: "Invalid option: expected one of " + quotedJobQueryOptions(allowed)})
	}
	parseEnum("kind", jobKindValues, &query.kind)
	parseEnum("type", jobTypeValues, &query.jobType)
	parseEnum("status", jobStatusValues, &query.status)
	query.open = coerceJobQueryBool(values["open"])
	query.triage = coerceJobQueryBool(values["triage"])
	parseEnum("relationship", jobRelationshipValues, &query.relationship)
	if raw := values["limit"]; len(raw) > 0 {
		value := math.NaN()
		if len(raw) == 1 {
			value = jsNumber(raw[0])
		}
		limit, limitIssues := validateJobListLimit(value)
		query.limit = limit
		issues = append(issues, limitIssues...)
	}
	if raw := values["after"]; len(raw) > 0 {
		if len(raw) > 1 || len(raw[0]) > jobParamMaxLength {
			issues = append(issues, jobQueryIssue{Path: []any{"after"}, Message: "Expected one job id"})
		}
		query.after = &raw[0]
	}
	if patterns := nameSearchPatterns(values.Get("search")); len(patterns) > 0 {
		query.namePatterns = patterns
	}
	var ok bool
	if query.fields, ok = parseJobFieldFilters(values["field"]); !ok {
		issues = append(issues, jobQueryIssue{Path: []any{"field"}, Message: "Expected a field id and a value, as <id>:<value>"})
	}
	if query.sort, ok = parseJobSort(values.Get("sortField")); !ok {
		issues = append(issues, jobQueryIssue{Path: []any{"sortField"}, Message: "Expected a column or a field id"})
	}
	plan, planIssues := parseJobPlanFilter(values)
	query.plan = plan
	issues = append(issues, planIssues...)
	if len(issues) > 0 {
		return jobListQuery{}, projectFailureDetails(http.StatusBadRequest, "invalid_job_query", "Invalid job query parameters", map[string]any{"issues": issues})
	}
	return query, nil
}

func quotedJobQueryOptions(options []string) string {
	quoted := make([]string, len(options))
	for i, option := range options {
		quoted[i] = strconv.Quote(option)
	}
	return strings.Join(quoted, "|")
}

func coerceJobQueryBool(raw []string) bool {
	return len(raw) > 1 || (len(raw) == 1 && raw[0] != "")
}

func validateJobListLimit(value float64) (int, []jobQueryIssue) {
	issue := func(message string) jobQueryIssue {
		return jobQueryIssue{Path: []any{"limit"}, Message: message}
	}
	switch {
	case math.IsNaN(value):
		return 0, []jobQueryIssue{issue("Invalid input: expected number, received NaN")}
	case math.IsInf(value, 1):
		return 0, []jobQueryIssue{issue("Invalid input: expected number, received Infinity")}
	case math.IsInf(value, -1):
		return 0, []jobQueryIssue{issue("Invalid input: expected number, received -Infinity")}
	case value != math.Trunc(value):
		return 0, []jobQueryIssue{issue("Invalid input: expected int, received number")}
	}
	var issues []jobQueryIssue
	if value > jsMaxSafeInteger {
		issues = append(issues, issue("Too big: expected int to be <="+strconv.Itoa(jsMaxSafeInteger)))
	}
	if value < -jsMaxSafeInteger {
		issues = append(issues, issue("Too small: expected int to be >=-"+strconv.Itoa(jsMaxSafeInteger)))
	}
	if value < jobListMinLimit {
		issues = append(issues, issue("Too small: expected number to be >="+strconv.Itoa(jobListMinLimit)))
	}
	if value > jobListMaxLimit {
		issues = append(issues, issue("Too big: expected number to be <="+strconv.Itoa(jobListMaxLimit)))
	}
	if len(issues) > 0 {
		return 0, issues
	}
	return int(value), nil
}

func jsNumber(raw string) float64 {
	value := trimDictionaryInput(raw)
	switch value {
	case "":
		return 0
	case "Infinity", "+Infinity":
		return math.Inf(1)
	case "-Infinity":
		return math.Inf(-1)
	}
	if len(value) > 2 && value[0] == '0' {
		base := 0
		switch value[1] {
		case 'x', 'X':
			base = 16
		case 'o', 'O':
			base = 8
		case 'b', 'B':
			base = 2
		}
		if base != 0 {
			return jsRadixNumber(value[2:], base)
		}
	}
	if !jsDecimalLiteralPattern.MatchString(value) {
		return math.NaN()
	}
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil && !errors.Is(err, strconv.ErrRange) {
		return math.NaN()
	}
	return parsed
}

func jsRadixNumber(digits string, base int) float64 {
	var result float64
	for _, r := range digits {
		digit, err := strconv.ParseUint(string(r), base, 8)
		if err != nil {
			return math.NaN()
		}
		result = result*float64(base) + float64(digit)
	}
	return result
}

const (
	jobParamMaxLength = 128
	jobTriageLookback = 7 * 24 * time.Hour
)

const jobRecordColumnsSQL = `j.id, j.organization_id::text, j.project_id, j.created_by_user_id::text, j.owner_user_id::text,
            j.assignee_type::text, j.kind::text, t.type::text, j.status::text, j.input_payload, t.outcome_kind::text,
            j.outcome_payload, j.last_error, j.workflow_run_id, j.interaction_id::text, j.context_snapshot,
            r.criteria, r.target_locale, r.config, s.connector_kind, s.direction, s.external_identifiers,
            a.asset_type, a.operation, a.config, e.provider_kind::text, e.external_job_id, e.external_task_id,
            e.external_status, e.title, e.due_date, e.target_locales, e.assigned_users, e.external_url,
            e.sync_state, e.provider_payload, e.linked_job_id, j.created_at, j.updated_at, j.completed_at, j.due_at, p.name,
            case when t.type = 'keys' then (select count(*)::int from translation_job_keys jk
                join project_translation_keys jkk on jkk.id = jk.translation_key_id and not jkk.is_hidden
                where jk.job_id = j.id) end, j.after_job_id, ` + taskaudience.VendorTeamSQL + `::text,
            j.assignment_mode::text, j.auto_strategy::text, j.claim_within_hours, ` + taskAudienceJSONSQL + `,
            j.generation_provenance->'model',
            (select jta.answered_at from job_task_answers jta
                where jta.job_id = j.id and jta.user_id = j.owner_user_id and jta.answer = 'accepted'),
            j.is_urgent, ` + urgentFileCountSQL

// urgentFileCountSQL counts the files marked as urgent that the job still has strings of.
const urgentFileCountSQL = `case when cardinality(j.urgent_source_file_ids) = 0 then 0 else (
                select count(distinct jkf.repository_source_file_id)::int from translation_job_keys jk
                join project_translation_keys jkf on jkf.id = jk.translation_key_id and not jkf.is_hidden
                where jk.job_id = j.id and jkf.repository_source_file_id = any(j.urgent_source_file_ids)) end`

const jobRecordFromSQL = `from jobs j
        left join translation_job_details t on t.job_id = j.id
        left join review_job_details r on r.job_id = j.id
        left join sync_job_details s on s.job_id = j.id
        left join asset_management_job_details a on a.job_id = j.id
        left join external_job_details e on e.job_id = j.id
        left join projects p on p.id = j.project_id and p.organization_id = j.organization_id`

type jobRecord struct {
	ID              string  `json:"id"`
	OrganizationID  string  `json:"organizationId"`
	ProjectID       *string `json:"projectId"`
	CreatedByUserID *string `json:"createdByUserId"`
	OwnerUserID     *string `json:"ownerUserId"`
	// The vendor team the task was given to; its managers hand it on (vendor-access.go).
	OwnerTeamID             *string         `json:"ownerTeamId"`
	AssigneeType            *string         `json:"assigneeType"`
	Kind                    string          `json:"kind"`
	Type                    *string         `json:"type"`
	Status                  string          `json:"status"`
	InputPayload            json.RawMessage `json:"inputPayload"`
	OutcomeKind             *string         `json:"outcomeKind"`
	OutcomePayload          json.RawMessage `json:"outcomePayload"`
	LastError               *string         `json:"lastError"`
	WorkflowRunID           *string         `json:"workflowRunId"`
	InteractionID           *string         `json:"interactionId"`
	ContextSnapshot         json.RawMessage `json:"contextSnapshot"`
	ReviewCriteria          *string         `json:"reviewCriteria"`
	ReviewTargetLocale      *string         `json:"reviewTargetLocale"`
	ReviewConfig            json.RawMessage `json:"reviewConfig"`
	SyncConnectorKind       *string         `json:"syncConnectorKind"`
	SyncDirection           *string         `json:"syncDirection"`
	SyncExternalIdentifiers json.RawMessage `json:"syncExternalIdentifiers"`
	AssetType               *string         `json:"assetType"`
	AssetOperation          *string         `json:"assetOperation"`
	AssetConfig             json.RawMessage `json:"assetConfig"`
	ExternalProviderKind    *string         `json:"externalProviderKind"`
	ExternalJobID           *string         `json:"externalJobId"`
	ExternalTaskID          *string         `json:"externalTaskId"`
	ExternalStatus          *string         `json:"externalStatus"`
	ExternalTitle           *string         `json:"externalTitle"`
	ExternalDueDate         *string         `json:"externalDueDate"`
	DueAt                   *string         `json:"dueAt"`
	// Whether a manager marked the whole job as urgent, and how many of its files they marked.
	Urgent          bool `json:"urgent"`
	UrgentFileCount int  `json:"urgentFileCount"`
	// Whether the job failed but needs nobody any more (job-failure.go).
	FailureSettled          bool            `json:"failureSettled"`
	ExternalTargetLocales   json.RawMessage `json:"externalTargetLocales"`
	ExternalAssignedUsers   json.RawMessage `json:"externalAssignedUsers"`
	ExternalURL             *string         `json:"externalUrl"`
	ExternalSyncState       *string         `json:"externalSyncState"`
	ExternalProviderPayload json.RawMessage `json:"externalProviderPayload"`
	LinkedJobID             *string         `json:"linkedJobId"`
	CreatedAt               string          `json:"createdAt"`
	UpdatedAt               string          `json:"updatedAt"`
	CompletedAt             *string         `json:"completedAt"`
	// Set on key jobs: how many keys the job holds.
	KeyCount *int `json:"keyCount,omitempty"`
	// The job a task comes after; while that job is unfinished the task waits as queued.
	AfterJobID *string `json:"afterJobId"`
	// direct (one owner), claim (anyone eligible in Audience takes it) or auto (the platform
	// gives it to one of them when it opens). See task-audience.go.
	AssignmentMode string `json:"assignmentMode"`
	// With auto: least_busy, round_robin or first.
	AutoStrategy *string `json:"autoStrategy,omitempty"`
	// With an audience: hours after opening when its maker hears nobody has it yet.
	ClaimWithinHours *int `json:"claimWithinHours,omitempty"`
	// Who may claim the task: people and teams, with names and role filters. Empty for direct.
	Audience json.RawMessage `json:"audience"`
	// Set on a job's own page: whether the reader may claim the task now.
	ClaimableByMe *bool `json:"claimableByMe,omitempty"`
	// When the owner accepted the task. Null while they have not answered, and for a job that is not
	// a task for people.
	OwnerAcceptedAt *string `json:"ownerAcceptedAt"`
	// Set on a job's own page, for someone who reaches it through its project: who declined the task
	// and why, latest first.
	DeclinedBy []taskDecline `json:"declinedBy,omitempty"`
	// Set in lists and on a job's own page, for someone who reaches it through its project: the name of the
	// person who has it, or else of its vendor team. Not everyone may list who can have a job.
	OwnerName *string `json:"ownerName,omitempty"`
	// Set on a job's own page: how many unfinished jobs come right after this one, so Cancel can
	// offer to skip this step or cancel the later steps too.
	LaterOpenJobCount *int `json:"laterOpenJobCount,omitempty"`
	// Set on a job's own page: the first of those jobs, and who has each.
	NextJobs []nextJob `json:"nextJobs,omitempty"`
	// Set on the page of an open task for a person: what Mark done would stop on.
	DoneChecks *jobDoneChecks `json:"doneChecks,omitempty"`
	// Set on a job's own page: the file the job is on, as the editor names it.
	TaskFile *jobTaskFile `json:"taskFile,omitempty"`
	// Set on the page of a job on chosen strings: the files they are in, urgent ones first.
	Files []jobFile `json:"files,omitempty"`
	// What generated the job's translations: provider, model and credentialSource (byok or gateway).
	// Null until the job has run. A job that pinned its model also names it in its input metadata.
	GenerationModel json.RawMessage `json:"generationModel"`
	// Values of the workspace's own fields, by field id (project-custom-fields.go). Never sent to a
	// vendor.
	CustomFieldValues customfield.StoredValues `json:"customFieldValues,omitempty"`
	jobSourceFileDisplay
}

type jobWithProjectRecord struct {
	jobRecord
	ProjectName *string `json:"projectName"`
}

func projectJobNotFound() error {
	return projectFailure(http.StatusNotFound, "job_not_found", "Job not found")
}

func jobProjectIDParam(raw string) (string, bool) {
	projectID := normalizeDictionaryProjectID(raw)
	return projectID, projectID != "" && utf16Length(projectID) <= jobParamMaxLength
}

func jobIDParam(raw string) (string, bool) {
	jobID := trimDictionaryInput(raw)
	return jobID, jobID != "" && utf16Length(jobID) <= jobParamMaxLength
}

// requireAccessibleNativeProject restricts access to native projects,
// excluding encoded provider IDs and external_tms provider projects.
// requireReadableNativeProject is requireAccessibleNativeProject that also opens to project
// access grants (project-access.go). What a grant-only person may change is checked where it
// is changed: the project action runner in the web app for workflow actions.
func (api *projectAPI) requireReadableNativeProject(ctx context.Context, actor projectActor, projectID string) error {
	return api.requireNativeProjectWith(ctx, actor, projectID, formatProjectReadAccessSQL(3, 4, 2))
}

func (api *projectAPI) requireAccessibleNativeProject(ctx context.Context, actor projectActor, projectID string) error {
	return api.requireNativeProjectWith(ctx, actor, projectID, formatQaProjectTeamAccessSQL(3, 4, 2))
}

func (api *projectAPI) requireNativeProjectWith(ctx context.Context, actor projectActor, projectID, accessSQL string) error {
	exists, err := api.nativeProjectExistsWith(ctx, actor, projectID, accessSQL)
	if err != nil {
		return err
	}
	if !exists {
		return projectNotFound()
	}
	return nil
}

// reachesProjectThroughTeam is false for someone who reaches a native project only through grants.
func (api *projectAPI) reachesProjectThroughTeam(ctx context.Context, actor projectActor, projectID string) (bool, error) {
	return api.nativeProjectExistsWith(ctx, actor, projectID, formatQaProjectTeamAccessSQL(3, 4, 2))
}

func (api *projectAPI) nativeProjectExistsWith(ctx context.Context, actor projectActor, projectID, accessSQL string) (bool, error) {
	if strings.HasPrefix(projectID, "ext:") {
		return false, nil
	}
	var exists bool
	if err := api.pool.QueryRow(ctx, `
        select exists(
            select 1 from projects p
            where p.id = $1 and p.organization_id = $2 and p.source = 'native'
                and `+accessSQL+`
        )`,
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&exists); err != nil {
		return false, fmt.Errorf("check native job project: %w", err)
	}
	return exists, nil
}

func (api *projectAPI) projectJobParams(r *http.Request, actor projectActor) (projectID, jobID string, err error) {
	projectID, projectOK := jobProjectIDParam(r.PathValue("projectId"))
	jobID, jobOK := jobIDParam(r.PathValue("jobId"))
	if !projectOK || !jobOK {
		return "", "", projectJobNotFound()
	}
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return "", "", err
	}
	return projectID, jobID, nil
}

func (api *projectAPI) liveProjectJobID(r *http.Request) (liveProjectID, string, bool) {
	project, ok := parseLiveProjectID(r.PathValue("projectId"))
	if !ok {
		return liveProjectID{}, "", false
	}
	jobID := strings.TrimSpace(r.PathValue("jobId"))
	if encoded, encodedOK := parseLiveJobID(jobID); encodedOK {
		if encoded.providerKind != project.providerKind || encoded.externalProjectID != project.externalProjectID {
			return liveProjectID{}, "", true
		}
		return project, encoded.externalJobID, true
	}
	if jobID == "" {
		return liveProjectID{}, "", true
	}
	return project, jobID, true
}

// jobNameSearchSQL is the text a search looks in: the name the job lists show (getJobName in the
// web app's job-row.tsx), its file and its id. The shown name is cut, so long source text is too.
// The file is looked up only when the job does not carry its name.
func jobNameSearchSQL(actor projectActor) string {
	fields := []string{
		"e.title",
		"j.input_payload->'metadata'->>'title'",
		"j.input_payload->'metadata'->>'sourceFilename'",
		"j.input_payload->'metadata'->>'sourcePath'",
		`case when coalesce(j.input_payload->'metadata'->>'sourceFilename', j.input_payload->'metadata'->>'sourcePath', '') = '' then (
                select concat_ws(' ', f.filename, f.metadata->>'sourcePath', max(v.source_path))
                from stored_files f
                left join repository_source_file_versions v on v.stored_file_id = f.id
                where f.organization_id = j.organization_id and f.id = j.input_payload->>'sourceFileId'
                group by f.id) end`,
		"j.id",
	}
	// Left out for a vendor: redactJobForVendor hides them, and a search would give them away.
	if !actor.isVendor() {
		fields = append(fields,
			"left(j.input_payload->>'sourceText', 200)", "j.input_payload->>'scope'",
			"r.criteria", "s.direction", "s.connector_kind", "a.operation", "a.asset_type")
	}
	return "concat_ws(' ', " + strings.Join(fields, ", ") + ")"
}

// jobListConditions is what the query asks for, with its parameters added to args. The first of args
// is the workspace's id.
func jobListConditions(actor projectActor, query jobListQuery, args []any, now time.Time) ([]string, []any) {
	var conditions []string
	add := func(format string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(format, len(args)))
	}
	if query.kind != "" {
		add("j.kind = $%d::job_kind", query.kind)
	}
	if query.jobType != "" {
		add("t.type = $%d::translation_job_type", query.jobType)
	}
	switch {
	case query.triage:
		add("j.updated_at >= $%d", now.Add(-jobTriageLookback))
		recent := fmt.Sprintf("f.organization_id = $1 and f.updated_at >= $%d", len(args))
		conditions = append(conditions, "(j.status in ('waiting_for_review', 'queued', 'running') or "+jobFailureUnsettledSQL(recent)+")")
	case query.open:
		conditions = append(conditions, "j.status in ('queued', 'running', 'waiting_for_review')")
	case query.status != "":
		add("j.status = $%d::job_status", query.status)
	}
	if len(query.namePatterns) > 0 {
		add(jobNameSearchSQL(actor)+" ilike all($%d::text[])", query.namePatterns)
	}
	// Left out for a vendor, who never sees the values.
	if !actor.isVendor() {
		for _, filter := range query.fields {
			args = append(args, filter.fieldID, filter.values)
			conditions = append(conditions, filter.sql(len(args)-1, len(args)))
		}
	}
	if query.after != nil {
		args = append(args, *query.after)
		conditions = append(conditions, fmt.Sprintf("%s > $%d", jobStepOrderSQL, len(args)))
	}
	planned, args := query.plan.conditions(actor, args, now)
	return append(conditions, planned...), args
}

// jobStepOrderSQL orders jobs that are read in steps. An ID never changes, so a job that is saved
// meanwhile is neither skipped nor read twice. It is not the bare column, because PostgreSQL would
// then walk the primary key through every workspace's jobs.
const jobStepOrderSQL = "(j.id || '')"

// jobListOrder is the order the query asks for, with any parameter it needs added to args.
func jobListOrder(actor projectActor, query jobListQuery, args []any) (string, []any) {
	if query.after != nil {
		return jobStepOrderSQL, args
	}
	// Left out for a vendor, whose lists are not sorted: the order would tell what they may not read.
	if query.sort == nil || actor.isVendor() {
		return jobListOrderSQL(query.triage), args
	}
	if query.sort.column != "" {
		return query.sort.columnOrderSQL(), args
	}
	args = append(args, query.sort.fieldID)
	return query.sort.fieldOrderSQL(len(args)), args
}

func jobListOrderSQL(triage bool) string {
	if triage {
		return "case j.status when 'waiting_for_review' then 0 when 'failed' then 1 else 2 end, j.updated_at desc, j.id desc"
	}
	return "j.updated_at desc, j.id desc"
}

func (api *projectAPI) jobAssignedCondition(ctx context.Context, actor projectActor, args []any) (string, []any, error) {
	candidates, err := api.providerAssigneeCandidates(ctx, actor)
	if err != nil {
		return "", nil, err
	}
	args = append(args, actor.userID)
	owner := fmt.Sprintf("j.owner_user_id = $%d", len(args))
	if len(candidates) == 0 {
		return "(" + owner + " or false)", args, nil
	}
	args = append(args, candidates)
	return fmt.Sprintf(`(%s or exists (
            select 1 from jsonb_array_elements_text(e.assigned_users) as assigned_user(value)
            where lower(assigned_user.value) = any($%d)
        ))`, owner, len(args)), args, nil
}

func (api *projectAPI) providerAssigneeCandidates(ctx context.Context, actor projectActor) ([]string, error) {
	values := make([]*string, 7)
	err := api.pool.QueryRow(ctx, `
        select u.email, c.username, c.email, c.full_name, ph.username, ph.email, ph.full_name
        from users u
        left join crowdin_user_connections c on c.organization_id = $1 and c.user_id = u.id
        left join phrase_user_connections ph on ph.organization_id = $1 and ph.user_id = u.id
        where u.id = $2`,
		actor.organizationID, actor.userID,
	).Scan(&values[0], &values[1], &values[2], &values[3], &values[4], &values[5], &values[6])
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load provider assignee candidates: %w", err)
	}
	candidates := make([]string, 0, len(values))
	for _, value := range values {
		if value == nil {
			continue
		}
		candidate := strings.ToLower(trimDictionaryInput(*value))
		if candidate != "" && !slices.Contains(candidates, candidate) {
			candidates = append(candidates, candidate)
		}
	}
	return candidates, nil
}

func scanJobRecord(row pgx.Row) (jobWithProjectRecord, error) {
	var job jobWithProjectRecord
	var dueDate, completedAt, dueAt, acceptedAt *time.Time
	var createdAt, updatedAt time.Time
	err := row.Scan(
		&job.ID, &job.OrganizationID, &job.ProjectID, &job.CreatedByUserID, &job.OwnerUserID,
		&job.AssigneeType, &job.Kind, &job.Type, &job.Status, &job.InputPayload, &job.OutcomeKind,
		&job.OutcomePayload, &job.LastError, &job.WorkflowRunID, &job.InteractionID, &job.ContextSnapshot,
		&job.ReviewCriteria, &job.ReviewTargetLocale, &job.ReviewConfig, &job.SyncConnectorKind, &job.SyncDirection, &job.SyncExternalIdentifiers,
		&job.AssetType, &job.AssetOperation, &job.AssetConfig, &job.ExternalProviderKind, &job.ExternalJobID, &job.ExternalTaskID,
		&job.ExternalStatus, &job.ExternalTitle, &dueDate, &job.ExternalTargetLocales, &job.ExternalAssignedUsers, &job.ExternalURL,
		&job.ExternalSyncState, &job.ExternalProviderPayload, &job.LinkedJobID, &createdAt, &updatedAt, &completedAt, &dueAt, &job.ProjectName, &job.KeyCount,
		&job.AfterJobID, &job.OwnerTeamID, &job.AssignmentMode, &job.AutoStrategy, &job.ClaimWithinHours, &job.Audience, &job.GenerationModel,
		&acceptedAt, &job.Urgent, &job.UrgentFileCount,
	)
	if err != nil {
		return jobWithProjectRecord{}, err
	}
	job.ExternalDueDate = formatOptionalPublicJobTime(dueDate)
	job.CreatedAt = formatPublicJobTime(createdAt)
	job.UpdatedAt = formatPublicJobTime(updatedAt)
	job.CompletedAt = formatOptionalPublicJobTime(completedAt)
	job.DueAt = formatOptionalPublicJobTime(dueAt)
	job.OwnerAcceptedAt = formatOptionalPublicJobTime(acceptedAt)
	return job, nil
}

func (api *projectAPI) attachJobSourceFiles(ctx context.Context, jobs []jobWithProjectRecord) error {
	inputs := make([]jobSourceFileInput, len(jobs))
	for i := range jobs {
		inputs[i] = jobSourceFileInput{organizationID: jobs[i].OrganizationID, inputPayload: jobs[i].InputPayload}
	}
	displays, err := resolveJobSourceFileDisplays(ctx, api.pool, inputs)
	if err != nil {
		return err
	}
	for i := range jobs {
		jobs[i].jobSourceFileDisplay = displays[i]
	}
	return nil
}

func (api *projectAPI) listJobRecords(ctx context.Context, conditions []string, orderBy string, args []any) ([]jobWithProjectRecord, error) {
	jobs := make([]jobWithProjectRecord, 0)
	if err := queryWithoutJIT(ctx, api.pool, "select "+jobRecordColumnsSQL+"\n        "+jobRecordFromSQL+
		"\n        where "+strings.Join(conditions, "\n            and ")+
		"\n        order by "+orderBy+
		"\n        limit $"+strconv.Itoa(len(args)), args, func(rows pgx.Rows) error {
		job, err := scanJobRecord(rows)
		if err != nil {
			return fmt.Errorf("scan job: %w", err)
		}
		jobs = append(jobs, job)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("list jobs: %w", err)
	}
	if err := api.attachJobSourceFiles(ctx, jobs); err != nil {
		return nil, err
	}
	if err := api.attachJobFailuresSettled(ctx, jobs); err != nil {
		return nil, err
	}
	if len(jobs) == 0 {
		return jobs, nil
	}
	// Every list is of one workspace.
	return jobs, api.attachJobCustomFields(ctx, jobs[0].OrganizationID, jobs)
}

func (api *projectAPI) projectJobsListHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveProjectJobs(r, actor, id)
	}
	projectID, ok := jobProjectIDParam(r.PathValue("projectId"))
	if !ok {
		return nil, 0, projectNotFound()
	}
	query, err := parseJobListQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	args := []any{actor.organizationID, projectID}
	conditions := []string{"j.organization_id = $1", "j.project_id = $2", overviewSyncedJobVisibleSQL()}
	filters, args := jobListConditions(actor, query, args, time.Now())
	conditions = append(conditions, filters...)
	switch query.relationship {
	case "assigned":
		var assigned string
		assigned, args, err = api.jobAssignedCondition(r.Context(), actor, args)
		if err != nil {
			return nil, 0, err
		}
		conditions = append(conditions, assigned)
	case "created":
		args = append(args, actor.userID)
		conditions = append(conditions, fmt.Sprintf("j.created_by_user_id = $%d", len(args)))
	case "available":
		args = append(args, actor.userID)
		conditions = append(conditions, availableTaskSQL(1, len(args)))
	}
	if len(query.plan.progress) > 0 {
		args = append(args, query.plan.progress)
		conditions = []string{jobProgressCondition(conditions, len(args))}
	}
	order, args := jobListOrder(actor, query, args)
	args = append(args, query.limit)
	jobs, err := api.listJobRecords(r.Context(), conditions, order, args)
	if err != nil {
		return nil, 0, err
	}
	if err := api.attachJobOwnerNames(r.Context(), actor, jobs); err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobs": jobs}, http.StatusOK, nil
}

func (api *projectAPI) projectJobDetailHandler(r *http.Request, actor projectActor) (any, int, error) {
	if project, jobID, live := api.liveProjectJobID(r); live {
		if jobID == "" {
			return nil, 0, projectJobNotFound()
		}
		return api.liveJobDetail(r, actor, project, jobID)
	}
	projectID, jobID, err := api.projectJobParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	job, err := scanJobRecord(api.pool.QueryRow(r.Context(), "select "+jobRecordColumnsSQL+"\n        "+jobRecordFromSQL+`
        where j.organization_id = $1 and j.project_id = $2 and j.id = $3
        limit 1`,
		actor.organizationID, projectID, jobID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get project job: %w", err)
	}
	jobs := []jobWithProjectRecord{job}
	if err := api.attachJobSourceFiles(r.Context(), jobs); err != nil {
		return nil, 0, err
	}
	if err := api.attachJobFailuresSettled(r.Context(), jobs); err != nil {
		return nil, 0, err
	}
	if err := api.attachJobCustomFields(r.Context(), actor.organizationID, jobs); err != nil {
		return nil, 0, err
	}
	return map[string]jobRecord{"job": jobs[0].jobRecord}, http.StatusOK, nil
}

func (api *projectAPI) projectJobStatusHandler(r *http.Request, actor projectActor) (any, int, error) {
	if project, jobID, live := api.liveProjectJobID(r); live {
		if jobID == "" {
			return nil, 0, projectJobNotFound()
		}
		return api.liveJobStatus(r, actor, project, jobID)
	}
	projectID, jobID, err := api.projectJobParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var job publicJobStatusEnvelope
	var createdAt, updatedAt time.Time
	var completedAt *time.Time
	err = api.pool.QueryRow(r.Context(), `
        select j.id, j.project_id, j.kind::text, t.type::text, j.status::text,
            j.created_at, j.updated_at, j.completed_at, j.last_error
        from jobs j
        left join translation_job_details t on t.job_id = j.id
        where j.organization_id = $1 and j.project_id = $2 and j.id = $3
        limit 1`,
		actor.organizationID, projectID, jobID,
	).Scan(&job.ID, &job.ProjectID, &job.Kind, &job.Type, &job.Status, &createdAt, &updatedAt, &completedAt, &job.LastError)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get project job status: %w", err)
	}
	job.CreatedAt = formatPublicJobTime(createdAt)
	job.UpdatedAt = formatPublicJobTime(updatedAt)
	job.CompletedAt = formatOptionalPublicJobTime(completedAt)
	return map[string]publicJobStatusEnvelope{"job": job}, http.StatusOK, nil
}

func (api *projectAPI) orgJobsListHandler(r *http.Request, actor projectActor) (any, int, error) {
	query, err := parseJobListQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	var args []any
	var conditions []string
	switch {
	case query.relationship == "available":
		// Unclaimed tasks the person may claim, a vendor included (task-audience.go).
		args = []any{actor.organizationID, actor.userID}
		conditions = []string{availableTaskSQL(1, 2)}
	case actor.isVendor() && query.relationship != "assigned":
		// A vendor has only the Assigned and Available lists.
		return map[string]any{"jobs": []jobWithProjectRecord{}}, http.StatusOK, nil
	case actor.isVendor():
		// Their open and waiting tasks, and those of a vendor team they manage: never a job
		// matched by a provider account's name.
		args = []any{actor.organizationID, actor.userID}
		conditions = []string{vendorJobSQL(1, 2)}
	case query.relationship == "assigned":
		args = []any{actor.organizationID}
		var assigned string
		assigned, args, err = api.jobAssignedCondition(r.Context(), actor, args)
		if err != nil {
			return nil, 0, err
		}
		conditions = []string{"j.organization_id = $1", assigned}
	case query.relationship == "created":
		args = []any{actor.organizationID, actor.canReadAllTeams(), actor.userID}
		conditions = []string{overviewJobsVisibleSQL(), "j.created_by_user_id = $3"}
	default:
		args = []any{actor.organizationID, actor.canReadAllTeams(), actor.userID}
		conditions = []string{overviewJobsVisibleSQL()}
	}
	conditions = append(conditions, overviewSyncedJobVisibleSQL())
	filters, args := jobListConditions(actor, query, args, time.Now())
	conditions = append(conditions, filters...)
	if len(query.plan.progress) > 0 {
		args = append(args, query.plan.progress)
		conditions = []string{jobProgressCondition(conditions, len(args))}
	}
	order, args := jobListOrder(actor, query, args)
	args = append(args, query.limit)
	jobs, err := api.listJobRecords(r.Context(), conditions, order, args)
	if err != nil {
		return nil, 0, err
	}
	if err := api.attachJobOwnerNames(r.Context(), actor, jobs); err != nil {
		return nil, 0, err
	}
	if actor.isVendor() {
		for i := range jobs {
			redactJobForVendor(&jobs[i])
		}
	}
	return map[string]any{"jobs": jobs}, http.StatusOK, nil
}

func (api *projectAPI) orgJobDetailHandler(r *http.Request, actor projectActor) (any, int, error) {
	// Encoded provider ids on GET /jobs/{id} stay native (404 for postgres
	// mirrors) unless a mint client is configured to read live Crowdin.
	if api.tms != nil && !actor.isVendor() {
		if job, ok := parseLiveJobID(r.PathValue("jobId")); ok {
			return api.liveJobDetail(r, actor, job.liveProjectID, job.externalJobID)
		}
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	scope := jobPageScope(actor, jobID)
	job, err := api.loadJobDetail(r.Context(), actor, jobID, scope.where, scope.args...)
	if err != nil {
		return nil, 0, err
	}
	return map[string]jobWithProjectRecord{"job": job}, http.StatusOK, nil
}

// loadJobDetail reads a native job for its page. where limits which job the actor may see, with
// args as its parameters.
func (api *projectAPI) loadJobDetail(ctx context.Context, actor projectActor, jobID, where string, args ...any) (jobWithProjectRecord, error) {
	job, err := scanJobRecord(api.pool.QueryRow(ctx, "select "+jobRecordColumnsSQL+"\n        "+jobRecordFromSQL+`
        where `+where+`
            and e.job_id is null
        limit 1`, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return jobWithProjectRecord{}, projectJobNotFound()
	}
	if err != nil {
		return jobWithProjectRecord{}, fmt.Errorf("get organization job: %w", err)
	}
	jobs := []jobWithProjectRecord{job}
	if err := api.attachJobSourceFiles(ctx, jobs); err != nil {
		return jobWithProjectRecord{}, err
	}
	if err := api.attachJobFailuresSettled(ctx, jobs); err != nil {
		return jobWithProjectRecord{}, err
	}
	if err := api.attachJobCustomFields(ctx, actor.organizationID, jobs); err != nil {
		return jobWithProjectRecord{}, err
	}
	if jobs[0].TaskFile, err = loadJobTaskFile(ctx, api.pool, actor.organizationID, jobID); err != nil {
		return jobWithProjectRecord{}, err
	}
	if jobs[0].AssignmentMode == "claim" {
		var claimable bool
		if err := api.pool.QueryRow(ctx, `select exists (select 1 from jobs j where j.id = $3 and `+
			availableTaskSQL(1, 2)+`)`, actor.organizationID, actor.userID, jobID).Scan(&claimable); err != nil {
			return jobWithProjectRecord{}, fmt.Errorf("check claimable job: %w", err)
		}
		jobs[0].ClaimableByMe = &claimable
	}
	var later int
	if err := api.pool.QueryRow(ctx, `select count(*) from jobs j
        where j.organization_id = $1 and j.after_job_id = $2
            and j.status in ('queued', 'running', 'waiting_for_review')`,
		actor.organizationID, jobID).Scan(&later); err != nil {
		return jobWithProjectRecord{}, fmt.Errorf("count later jobs: %w", err)
	}
	jobs[0].LaterOpenJobCount = &later
	if later > 0 {
		if jobs[0].NextJobs, err = api.loadNextJobs(ctx, actor, jobID); err != nil {
			return jobWithProjectRecord{}, err
		}
	}
	if jobs[0].DoneChecks, err = loadJobDoneChecks(ctx, api.pool, actor.organizationID, jobs[0].jobRecord); err != nil {
		return jobWithProjectRecord{}, err
	}
	if jobs[0].DeclinedBy, err = loadTaskDeclines(ctx, api.pool, actor, jobID); err != nil {
		return jobWithProjectRecord{}, err
	}
	if err := api.attachJobOwnerNames(ctx, actor, jobs); err != nil {
		return jobWithProjectRecord{}, err
	}
	if jobs[0].Files, err = loadJobFiles(ctx, api.pool, actor.organizationID, jobID); err != nil {
		return jobWithProjectRecord{}, err
	}
	if actor.isVendor() {
		redactJobForVendor(&jobs[0])
	}
	return jobs[0], nil
}

// loadJobOwnerNames names who has each job, by job ID, for someone who reaches the jobs through their
// projects. A job they see only because it was given or offered to them is left out, as with
// loadTaskDeclines.
func (api *projectAPI) loadJobOwnerNames(ctx context.Context, actor projectActor, jobIDs []string) (map[string]string, error) {
	names := map[string]string{}
	if actor.isVendor() || len(jobIDs) == 0 {
		return names, nil
	}
	rows, err := api.pool.Query(ctx, `
        select j.id, coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email, ot.name)
        from jobs j
        left join users u on u.id = j.owner_user_id
        left join teams ot on ot.id = j.owner_team_id
        where j.id = any($4) and (u.id is not null or ot.id is not null) and `+overviewJobsVisibleSQL(),
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("load job owner names: %w", err)
	}
	var id, name string
	if _, err := pgx.ForEachRow(rows, []any{&id, &name}, func() error {
		names[id] = name
		return nil
	}); err != nil {
		return nil, fmt.Errorf("load job owner names: %w", err)
	}
	return names, nil
}

// attachJobOwnerNames sets the name of the person or vendor team that has each job.
func (api *projectAPI) attachJobOwnerNames(ctx context.Context, actor projectActor, jobs []jobWithProjectRecord) error {
	ids := make([]string, len(jobs))
	for i := range jobs {
		ids[i] = jobs[i].ID
	}
	names, err := api.loadJobOwnerNames(ctx, actor, ids)
	if err != nil {
		return err
	}
	for i := range jobs {
		if name, ok := names[jobs[i].ID]; ok {
			jobs[i].OwnerName = &name
		}
	}
	return nil
}

// orgJobAssignableOwnersHandler lists who a job can be given to. An open or waiting post-edit or
// proofread task on a file can go to a vendor, and to any active member whose role works on
// jobs, whatever team the project is in: its owner reaches it through the task itself
// (vendor-access.go). Anyone who can open the project can be given any job, as before, and no
// other job is ever given to a vendor. Keep in step with job-owner.ts in the web app, which
// checks the choice when it is saved.
// audienceTaskAssignableOwners lists who a task with an audience can be given to: the people
// in its audience who may own it (task-audience.go). It goes to no vendor team: a team is part of
// the audience instead.
func (api *projectAPI) audienceTaskAssignableOwners(r *http.Request, actor projectActor, jobID string) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `
        select u.id, u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url
        from jobs j
        join organization_memberships m on m.organization_id = j.organization_id
        join users u on u.id = m.user_id
        where j.id = $2 and j.organization_id = $1
          and `+eligibleTaskOwnerSQLFor("m.user_id")+`
        order by u.email asc`, actor.organizationID, jobID)
	if err != nil {
		return nil, 0, fmt.Errorf("list task audience owners: %w", err)
	}
	members, err := api.scanAssignableOwners(r.Context(), rows, actor)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"members": members, "teams": []map[string]any{}}, http.StatusOK, nil
}

func (api *projectAPI) orgJobAssignableOwnersHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	if actor.isVendor() {
		return api.teamTaskAssignableOwners(r, actor, jobID)
	}
	var projectID *string
	var fileTask bool
	var assignmentMode string
	err := api.pool.QueryRow(r.Context(), `
        select j.project_id, j.assignment_mode::text,
            (`+taskaudience.FileTaskStepSQL(true)+` and e.job_id is null
                and coalesce(j.input_payload->>'sourceFileId', '') <> '')
        from jobs j
        left join external_job_details e on e.job_id = j.id
        where `+overviewJobsVisibleSQL()+` and j.id = $4
        limit 1`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID,
	).Scan(&projectID, &assignmentMode, &fileTask)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && projectID == nil) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get job for assignable owners: %w", err)
	}
	if assignmentMode != "direct" {
		return api.audienceTaskAssignableOwners(r, actor, jobID)
	}
	rows, err := api.pool.Query(r.Context(), `
        select u.id, u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url
        from organization_memberships m
        join users u on u.id = m.user_id
        join projects p on p.id = $2 and p.organization_id = $1
        join jobs j on j.id = $4
        where m.organization_id = $1
          and `+activeOrgMembershipSQL+`
          -- Whoever has it stays listed, so the page can name them.
          and (j.owner_user_id = m.user_id or not `+taskaudience.ExcludedOwnerSQLFor("m.user_id")+`)
          and (
            ($3 and m.role::text in `+jobWorkerRolesSQL+`)
            or (not `+publicauth.VendorTeamMemberSQLFor("m.user_id", "$1")+` and (
                m.role::text in ('admin', 'localization_manager')
                or exists (
                    select 1
                    from team_memberships tm
                    join teams t on t.id = tm.team_id
                    where tm.user_id = m.user_id
                      and t.organization_id = $1
                      and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
                )
                or `+projectGrantAccessSQL("p.id", "m.user_id", "$1")+`
            ))
          )
        order by u.email asc`, actor.organizationID, *projectID, fileTask, jobID)
	if err != nil {
		return nil, 0, fmt.Errorf("list assignable owners: %w", err)
	}
	members, err := api.scanAssignableOwners(r.Context(), rows, actor)
	if err != nil {
		return nil, 0, err
	}
	// Such a task can also be given to a vendor team, whose managers hand it on.
	teams := []map[string]any{}
	if fileTask {
		teamRows, err := api.pool.Query(r.Context(), `
            select t.id::text, t.name, (select count(*)::int from team_memberships tm where tm.team_id = t.id)
            from teams t
            where t.organization_id = $1 and `+assignableVendorTeamSQL+`
            order by lower(t.name), t.id`, actor.organizationID)
		if err != nil {
			return nil, 0, fmt.Errorf("list assignable vendor teams: %w", err)
		}
		defer teamRows.Close()
		teamIDs := []string{}
		for teamRows.Next() {
			var id, name string
			var memberCount int
			if err := teamRows.Scan(&id, &name, &memberCount); err != nil {
				return nil, 0, fmt.Errorf("scan assignable vendor team: %w", err)
			}
			teamIDs = append(teamIDs, id)
			teams = append(teams, map[string]any{"id": id, "name": name, "memberCount": memberCount})
		}
		if err := teamRows.Err(); err != nil {
			return nil, 0, fmt.Errorf("iterate assignable vendor teams: %w", err)
		}
		teamRows.Close()
		languages, err := loadTeamLanguages(r.Context(), api.pool, actor.organizationID, teamIDs)
		if err != nil {
			return nil, 0, err
		}
		for i, teamID := range teamIDs {
			teams[i]["languages"] = languagesOf(languages, teamID)
		}
	}
	return map[string]any{"members": members, "teams": teams}, http.StatusOK, nil
}

// jobWorkerRolesSQL lists the roles that work on jobs; the Member role only reads.
const jobWorkerRolesSQL = `('admin', 'localization_manager', 'developer', 'reviewer', 'translator')`

// assignableVendorTeamSQL matches a vendor team (aliased t, its workspace $1) that a task can be
// given to: one with a manager who is an active member whose role works on jobs. A team with none
// would hold the task where no one sees it. Keep in step with isAssignableVendorTeam in
// team-task.ts.
const assignableVendorTeamSQL = `t.is_vendor and exists (
                select 1 from team_memberships atm
                join organization_memberships m on m.user_id = atm.user_id and m.organization_id = $1
                where atm.team_id = t.id and atm.role = 'manager'
                  and ` + activeOrgMembershipSQL + `
                  and m.role::text in ` + jobWorkerRolesSQL + `)`

// teamTaskAssignableOwners lists who a vendor team's manager can hand a task of the team to: the
// team's people whose role works on jobs. Any other vendor, and a manager asking about a task not
// given to their team, gets a not-found.
func (api *projectAPI) teamTaskAssignableOwners(r *http.Request, actor projectActor, jobID string) (any, int, error) {
	var teamID string
	err := api.pool.QueryRow(r.Context(), `
        select mte.team_id::text from jobs j
        join job_audience_entries mte on `+taskaudience.ManagedTeamEntrySQL(1, 2)+`
        where `+managedTeamTaskSQL(1, 2)+` and j.id = $3
        order by mte.position limit 1`,
		actor.organizationID, actor.userID, jobID).Scan(&teamID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get team task for assignable owners: %w", err)
	}
	rows, err := api.pool.Query(r.Context(), `
        select u.id, u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url
        from team_memberships tm
        join organization_memberships m on m.user_id = tm.user_id and m.organization_id = $1
        join users u on u.id = m.user_id
        where tm.team_id = $2
          and `+activeOrgMembershipSQL+`
          and m.role::text in `+jobWorkerRolesSQL+`
        order by u.email asc`, actor.organizationID, teamID)
	if err != nil {
		return nil, 0, fmt.Errorf("list team task owners: %w", err)
	}
	members, err := api.scanAssignableOwners(r.Context(), rows, actor)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"members": members}, http.StatusOK, nil
}

// scanAssignableOwners reads the people and adds what helps to choose between them
// (people-workload.go).
func (api *projectAPI) scanAssignableOwners(ctx context.Context, rows pgx.Rows, actor projectActor) ([]map[string]any, error) {
	defer rows.Close()
	members := []map[string]any{}
	userIDs := []string{}
	for rows.Next() {
		var userID, workosUserID, email string
		var firstName, lastName, avatarURL *string
		if err := rows.Scan(&userID, &workosUserID, &email, &firstName, &lastName, &avatarURL); err != nil {
			return nil, fmt.Errorf("scan assignable owner: %w", err)
		}
		display := strings.TrimSpace(stringFromPtr(firstName) + " " + stringFromPtr(lastName))
		if display == "" {
			display = email
		}
		userIDs = append(userIDs, userID)
		members = append(members, map[string]any{
			"userId":        userID,
			"workosUserId":  workosUserID,
			"email":         email,
			"firstName":     firstName,
			"lastName":      lastName,
			"displayName":   display,
			"avatarUrl":     avatarURL,
			"isCurrentUser": userID == actor.userID,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate assignable owners: %w", err)
	}
	rows.Close()
	if err := addPeopleDetails(ctx, api.pool, actor.organizationID, actor.role, userIDs, members); err != nil {
		return nil, err
	}
	return members, nil
}
