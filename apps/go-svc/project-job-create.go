package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"
)

// Making the jobs of the New job dialog, for Iris. The jobs of one request are written in one
// transaction, so a refused one leaves none behind. The web app then starts the workflows of the
// AI jobs. The web app keeps its own job creation for its assistant tools, templates and visual
// workflows (enqueue-file-translation-job.ts, create-key-job.ts and create-workflow-task-job.ts),
// and the public API its own in apps/public-api/jobs-create-store.go. Keep the rules in step.

const (
	// jobStartTimeout bounds starting the workflows of new jobs. The jobs are already committed,
	// so it does not end with the request.
	jobStartTimeout     = 20 * time.Second
	jobStartConcurrency = 5

	// maxJobSourceVersions is the most file versions one job takes its changed strings from
	// (maxKeyJobFiles in job.schema.ts).
	maxJobSourceVersions = 100

	sourceFileNotFoundMessage = "Source file not found"
)

// Which strings of the picked files a new job takes. "all" makes one job for each file; the
// others make one job holding the strings that still need that work.
var jobScopeNeeding = map[string]string{"untranslated": "translation", "unapproved": "approval"}

type jobCreateBody struct {
	Kind          string   `json:"kind"`
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	FileIDs       []string `json:"fileIds"`
	TargetLocales []string `json:"targetLocales"`
	Scope         string   `json:"scope"`
	// SourceVersionIDs keeps an "untranslated" job for the agent to the strings that these file
	// versions added or changed, as sourceChanges names them.
	SourceVersionIDs        []string             `json:"sourceVersionIds"`
	ReviewStep              bool                 `json:"reviewStep"`
	ReviewerUserID          string               `json:"reviewerUserId"`
	AssigneeUserIDs         []string             `json:"assigneeUserIds"`
	Assignees               []jobCreateAssignee  `json:"assignees"`
	Assignment              *jobCreateAssignment `json:"assignment"`
	DueAt                   string               `json:"dueAt"`
	Branch                  string               `json:"branch"`
	IgnoreTranslationMemory bool                 `json:"ignoreTranslationMemory"`
	Pretranslation          json.RawMessage      `json:"pretranslation"`
	// AssignToAgent gives a translation to the agent, which translates with AI. Without it a
	// translation is a translate task for the people in assigneeUserIds, or for nobody yet. A
	// proofread task is always for people.
	AssignToAgent bool `json:"assignToAgent"`
	// SplitByWords gives each person in assigneeUserIds a part of the files' strings with about as
	// many words, instead of whole files.
	SplitByWords bool `json:"splitByWords"`
	// CustomFields are values of the workspace's own fields, by field id or key, for every job made.
	CustomFields map[string]json.RawMessage `json:"customFields"`
	jobModelBody
}

type jobCreateAssignee struct {
	UserID string   `json:"userId"`
	TeamID string   `json:"teamId"`
	Roles  []string `json:"roles"`
}

type jobCreateAssignment struct {
	Mode             string  `json:"mode"`
	Strategy         string  `json:"strategy"`
	ClaimWithinHours float64 `json:"claimWithinHours"`
}

// jobAudience is the people and teams a task is for, and how it is given to one of them.
type jobAudience struct {
	entries          []taskAudienceEntry
	mode             string
	strategy         *string
	claimWithinHours *int
}

// jobCreateRequest is a checked body.
type jobCreateRequest struct {
	title     string
	metadata  map[string]string
	proofread bool
	// translateTask is a translation done by people, not the agent: a task for people.
	translateTask bool
	needing       string
	// sourceVersionIDs limits the strings to the ones these file versions added or changed.
	sourceVersionIDs []string
	locales          []string
	ownerID          *string
	reviewStep       bool
	reviewerID       *string
	audience         *jobAudience
	dueAt            *time.Time
	branch           string
	ignoreMemory     bool
	pretranslation   map[string]any
	jobModel
	// splitOwners are the people the strings are split between by words, or empty.
	splitOwners []string
	// customFields are values of the workspace's own fields for every job.
	customFields map[string]json.RawMessage
}

// newJob is one job to write.
type newJob struct {
	id, title, kind string
	// person marks a task for people: it calls no model, and waits for review from the start, or
	// as queued while the job it comes after is open.
	person bool
	// step is a task for people's step: translate or proofread.
	step     string
	status   string
	ownerID  *string
	after    *string
	audience *jobAudience
	payload  map[string]any
	// file is the source file of a file job. A key job has the files its strings come from.
	file    *nativejob.SourceStoredFile
	fileIDs []string
	needing string
	// stringIDs are the strings of a key job when they are already chosen: a part of a split.
	stringIDs []string
	// excludeOwnerBefore keeps the owner of the job this one comes after from ever owning it.
	excludeOwnerBefore bool
	// skippedStrings is how many strings were left out because an open task already has them.
	skippedStrings int
	// repositorySourceFileID is the project file of a file job, once it is written.
	repositorySourceFileID *string
}

func invalidJobBody(message string) error {
	return projectFailure(http.StatusBadRequest, "invalid_request_body", message)
}

func invalidJobAssignees(message string) error {
	return projectFailure(http.StatusBadRequest, "invalid_job_assignees", message)
}

// nativeJobCreate makes the jobs of the New job dialog: a translation, by the agent or by people,
// or a proofread task for each file, or for the files' strings still missing a translation or
// approval. A review step adds a proofread task after each translation.
func (api *projectAPI) nativeJobCreate(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body jobCreateBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	request, err := body.check(actor)
	if err != nil {
		return nil, 0, err
	}
	if err := refuseArchivedProject(ctx, api.pool, projectID); err != nil {
		return nil, 0, err
	}
	if err := api.assertProjectBranchWritable(r, actor, projectID, request.branch); err != nil {
		return nil, 0, err
	}

	project, err := api.jobProjectLanguages(ctx, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if project.SourceLocale == nil || strings.TrimSpace(*project.SourceLocale) == "" {
		return nil, 0, invalidJobBody("Project has no source language")
	}
	if err := nativejob.ValidateLocales(project, *project.SourceLocale, request.locales); err != nil {
		return nil, 0, mapJobCreateError(err)
	}
	files, err := api.loadJobFiles(ctx, actor, projectID, body.FileIDs, request.branch)
	if err != nil {
		return nil, 0, err
	}
	if !request.proofread {
		if !request.translateTask {
			if request.jobModel, err = api.pinJobModel(ctx, actor, projectID, body.jobModelBody, request.locales); err != nil {
				return nil, 0, err
			}
			if err := api.ensureJobAIAllowed(ctx, actor.organizationID, projectID, request.modelSource, request.locales); err != nil {
				return nil, 0, err
			}
			if err := api.refuseJobWaitingForSourceReview(ctx, projectID, request.branch, files, request.needing != ""); err != nil {
				return nil, 0, err
			}
		}
		if request.needing == "" {
			if err := api.checkExcelTargetColumns(ctx, actor, projectID, request.branch, *project.SourceLocale, request.locales, files); err != nil {
				return nil, 0, err
			}
		}
	}

	if len(request.splitOwners) > 0 {
		return api.createSplitJobs(ctx, actor, projectID, *project.SourceLocale, request, files)
	}
	jobs := request.plan(*project.SourceLocale, files, time.Now())
	// Several jobs share one estimate, so none of them keeps it.
	agentJobs := 0
	for _, job := range jobs {
		if !job.person {
			agentJobs++
		}
	}
	if agentJobs != 1 {
		request.estimatedCost = nil
	}
	if err := api.insertNewJobs(ctx, actor, projectID, request, jobs); err != nil {
		return nil, 0, err
	}
	if err := api.startNewJobs(ctx, actor, projectID, *project.SourceLocale, request.locales, jobs); err != nil {
		return nil, 0, err
	}
	created := make([]map[string]string, 0, len(jobs))
	for _, job := range jobs {
		created = append(created, map[string]string{"id": job.id, "title": job.title})
	}
	// A review follows the strings of the job before it, so only first steps count.
	skipped := 0
	for _, job := range jobs {
		if job.after == nil {
			skipped += job.skippedStrings
		}
	}
	return map[string]any{"jobs": created, "skippedStringCount": skipped}, http.StatusCreated, nil
}

// check reads the body into a request, refusing one that asks for something a job cannot be.
func (b jobCreateBody) check(actor projectActor) (jobCreateRequest, error) {
	request := jobCreateRequest{
		title:        strings.TrimSpace(b.Title),
		metadata:     map[string]string{},
		proofread:    b.Kind == "proofread",
		locales:      b.TargetLocales,
		branch:       strings.TrimSpace(b.Branch),
		ignoreMemory: b.IgnoreTranslationMemory,
		customFields: b.CustomFields,
	}
	if len(b.FileIDs) == 0 {
		return request, invalidJobBody("At least one file is required")
	}
	if len(b.TargetLocales) == 0 {
		return request, invalidJobBody("At least one target locale is required")
	}
	if b.Scope != "" && b.Scope != "all" {
		needing, ok := jobScopeNeeding[b.Scope]
		if !ok {
			return request, invalidJobBody("Unknown string scope")
		}
		request.needing = needing
	}
	if len(b.SourceVersionIDs) > 0 {
		if request.needing != "translation" || !b.AssignToAgent || b.ReviewStep || b.SplitByWords {
			return request, invalidJobBody("Changed strings can only be an untranslated job for the agent")
		}
		if len(b.SourceVersionIDs) > maxJobSourceVersions {
			return request, invalidJobBody("Too many source versions")
		}
		for _, id := range b.SourceVersionIDs {
			if uuid.Validate(id) != nil {
				return request, invalidJobBody("Invalid source version")
			}
		}
		request.sourceVersionIDs = b.SourceVersionIDs
	}
	if strings.TrimSpace(b.DueAt) != "" {
		due, ok := parseJobDueAt(b.DueAt)
		if !ok {
			return request, invalidJobBody("Invalid due date")
		}
		request.dueAt = &due
	}
	if b.hasModel() && (!b.AssignToAgent || request.proofread) {
		return request, projectFailure(http.StatusBadRequest, "invalid_job_model", "Only agent translations can select a model.")
	}
	if b.AssignToAgent {
		if request.proofread {
			return request, invalidJobAssignees("A proofread task is for people, not the agent")
		}
		if len(b.AssigneeUserIDs) > 0 {
			return request, invalidJobAssignees("Give the translation to the agent or to people, not both")
		}
	} else {
		request.translateTask = !request.proofread
	}
	request.reviewStep = b.ReviewStep && !request.proofread
	if request.title != "" {
		request.metadata["title"] = request.title
	}
	if b.Description != "" {
		request.metadata["description"] = b.Description
	}

	pretranslation, err := b.checkPretranslation(actor, request.proofread || request.translateTask)
	if err != nil {
		return request, err
	}
	request.pretranslation = pretranslation

	if request.audience, err = b.audience(); err != nil {
		return request, err
	}
	if len(b.AssigneeUserIDs) > 0 {
		request.ownerID = nonBlank(strings.TrimSpace(b.AssigneeUserIDs[0]))
	}
	if request.reviewStep {
		request.reviewerID = nonBlank(strings.TrimSpace(b.ReviewerUserID))
	}
	if b.SplitByWords {
		if request.splitOwners, err = b.splitOwners(request.reviewerID); err != nil {
			return request, err
		}
	}
	if request.audience != nil {
		// The assignees are for the task for people: a proofread task, or the review after AI work.
		if request.needing != "" || (!request.proofread && !request.reviewStep) {
			return request, invalidJobAssignees("Only a proofread task on a file, or its review step, can be given to several people")
		}
		if len(b.AssigneeUserIDs) > 0 || strings.TrimSpace(b.ReviewerUserID) != "" {
			return request, invalidJobAssignees("Give the task an owner or assignees, not both")
		}
	}
	return request, nil
}

// checkPretranslation returns the job's changes to the project's pre-translation settings, with
// only the fields that were sent.
func (b jobCreateBody) checkPretranslation(actor projectActor, forPeople bool) (map[string]any, error) {
	if len(b.Pretranslation) == 0 || string(b.Pretranslation) == "null" {
		return nil, nil
	}
	var patch nativeproject.PretranslationPatch
	decoder := json.NewDecoder(bytes.NewReader(b.Pretranslation))
	decoder.DisallowUnknownFields()
	err := decoder.Decode(&patch)
	if err != nil || patch.MemoryThreshold != nil &&
		(*patch.MemoryThreshold < nativeproject.MinPretranslationMemoryThreshold || *patch.MemoryThreshold > nativeproject.MaxPretranslationMemoryThreshold) {
		return nil, projectFailure(http.StatusBadRequest, "invalid_pretranslation",
			"pretranslation takes memoryThreshold (50 to 100), confirmExactMatches, lockExactMatches, aiFill, strictTerminology and memoryExamples")
	}
	if forPeople {
		return nil, projectFailure(http.StatusBadRequest, "invalid_pretranslation", "A task for people has no pre-translation")
	}
	approves := patch.ConfirmExactMatches != nil && *patch.ConfirmExactMatches || patch.LockExactMatches != nil && *patch.LockExactMatches
	if approves && actor.role != "admin" && actor.role != "localization_manager" {
		return nil, projectFailure(http.StatusForbidden, "pretranslation_approval_forbidden",
			"Only admins and localization managers can confirm or lock exact memory matches")
	}
	var fields map[string]any
	if err := json.Unmarshal(b.Pretranslation, &fields); err != nil {
		return nil, fmt.Errorf("read pre-translation settings: %w", err)
	}
	maps.DeleteFunc(fields, func(_ string, value any) bool { return value == nil })
	return fields, nil
}

// audience reads the people and teams a task is for, or nil when there are none. A person or team
// named twice keeps its first place and its last roles.
func (b jobCreateBody) audience() (*jobAudience, error) {
	if len(b.Assignees) == 0 {
		if b.Assignment != nil {
			return nil, invalidJobAssignees("Name the assignees to give the task to")
		}
		return nil, nil
	}
	if len(b.Assignees) > maxTaskAudienceEntries {
		return nil, invalidJobAssignees("A task can be given to at most 50 people and teams")
	}
	audience := &jobAudience{mode: "claim"}
	places := map[string]int{}
	for _, assignee := range b.Assignees {
		userID, teamID := strings.TrimSpace(assignee.UserID), strings.TrimSpace(assignee.TeamID)
		if (userID == "") == (teamID == "") {
			return nil, invalidJobAssignees("Each assignee is a userId or a teamId")
		}
		entry := taskAudienceEntry{Kind: "user", ID: userID}
		if teamID != "" {
			entry = taskAudienceEntry{Kind: "team", ID: teamID}
		}
		if !isUUID36(entry.ID) {
			return nil, invalidJobAssignees("Each assignee is a userId or a teamId")
		}
		for _, role := range queries.UniqueIDs(assignee.Roles) {
			if taskAudienceRoles[role] {
				entry.Roles = append(entry.Roles, role)
			}
		}
		if place, seen := places[entry.key()]; seen {
			audience.entries[place] = entry
			continue
		}
		places[entry.key()] = len(audience.entries)
		audience.entries = append(audience.entries, entry)
	}
	if b.Assignment == nil {
		return audience, nil
	}
	if b.Assignment.Mode == "auto" {
		strategy := "least_busy"
		if taskAutoStrategies[b.Assignment.Strategy] {
			strategy = b.Assignment.Strategy
		}
		audience.mode, audience.strategy = "auto", &strategy
	}
	if hours := int(b.Assignment.ClaimWithinHours); float64(hours) == b.Assignment.ClaimWithinHours && hours >= 1 && hours <= maxClaimWithinHours {
		audience.claimWithinHours = &hours
	}
	return audience, nil
}

// plan works out the jobs to write, each translation followed by its review.
func (q jobCreateRequest) plan(sourceLocale string, files []nativejob.SourceStoredFile, now time.Time) []*newJob {
	if q.needing != "" {
		fileIDs := make([]string, 0, len(files))
		for _, file := range files {
			fileIDs = append(fileIDs, file.ID)
		}
		if q.proofread {
			return []*newJob{q.keyJob(sourceLocale, fileIDs, "proofread", q.needing, q.ownerID)}
		}
		jobs := []*newJob{q.keyJob(sourceLocale, fileIDs, "translation", q.needing, q.ownerID)}
		if q.reviewStep {
			// Nothing the translation takes is approved yet, so this picks the same strings.
			// SkipStringsInOpenTasks leaves out what another open task is still translating.
			review := q.keyJob(sourceLocale, fileIDs, "proofread", "approval", q.reviewerID)
			review.waitFor(jobs[0])
			jobs = append(jobs, review)
		}
		return jobs
	}
	jobs := []*newJob{}
	for i := range files {
		file := &files[i]
		if q.proofread {
			jobs = append(jobs, q.fileTask(sourceLocale, file, q.ownerID, now))
			continue
		}
		translation := q.fileTranslation(sourceLocale, file, now)
		jobs = append(jobs, translation)
		if q.reviewStep {
			review := q.fileTask(sourceLocale, file, q.reviewerID, now)
			review.waitFor(translation)
			jobs = append(jobs, review)
		}
	}
	return jobs
}

// waitFor makes a task wait until an unfinished job is done.
func (j *newJob) waitFor(earlier *newJob) {
	j.after, j.status = &earlier.id, "queued"
}

func (q jobCreateRequest) payload(sourceLocale string, metadata map[string]string) map[string]any {
	return map[string]any{"sourceLocale": sourceLocale, "targetLocales": q.locales, "metadata": metadata}
}

func (q jobCreateRequest) keyJob(sourceLocale string, fileIDs []string, kind, needing string, ownerID *string) *newJob {
	job := &newJob{
		id: "job_" + uuid.NewString(), title: q.title, kind: kind, status: "queued", ownerID: ownerID,
		payload: q.payload(sourceLocale, q.metadata), fileIDs: fileIDs, needing: needing,
	}
	if branch := nativejob.NormalizeBranchName(q.branch); branch != "" && branch != "main" {
		job.payload["branch"] = branch
	}
	if kind == "proofread" {
		job.person, job.step, job.status = true, "proofread", "waiting_for_review"
		return job
	}
	if q.translateTask {
		job.person, job.step, job.status = true, "translate", "waiting_for_review"
		metadata := maps.Clone(q.metadata)
		metadata["workflowTaskStep"] = "translate"
		job.payload["metadata"] = metadata
		return job
	}
	if needing == "translation" && len(q.sourceVersionIDs) == 0 {
		// The job takes rejected strings as untranslated, so AI translation must replace their text.
		// A job for changed strings leaves them for a person, as sourceChanges counts them.
		job.payload["replaceRejected"] = true
	}
	if needing == "approval" {
		// AI translation leaves text that is not approved yet alone unless asked to replace it.
		job.payload["overwriteUnapproved"] = true
	}
	if len(q.pretranslation) > 0 {
		job.payload["pretranslation"] = q.pretranslation
	}
	return job
}

func (q jobCreateRequest) filePayload(sourceLocale string, file *nativejob.SourceStoredFile, metadata map[string]string) map[string]any {
	payload := q.payload(sourceLocale, metadata)
	payload["sourceFileId"] = file.ID
	// loadJobFiles refuses a file with no known format.
	payload["fileFormat"], _ = nativejob.FileFormatOf(file.Filename)
	if q.branch != "" {
		payload["branch"] = q.branch
	}
	return payload
}

func (q jobCreateRequest) fileTranslation(sourceLocale string, file *nativejob.SourceStoredFile, now time.Time) *newJob {
	metadata := fileJobMetadata(file, q.metadata, now)
	job := &newJob{
		id: "job_" + uuid.NewString(), title: metadata["title"], kind: "translation", status: "queued", ownerID: q.ownerID,
		payload: q.filePayload(sourceLocale, file, metadata), file: file,
	}
	if q.translateTask {
		// A translate task for people, as the web app makes one (create-workflow-task-job.ts).
		metadata["workflowTaskStep"] = "translate"
		if q.title == "" {
			metadata["title"] = "Translate: " + metadata["title"]
		}
		job.title, job.person, job.step, job.status = metadata["title"], true, "translate", "waiting_for_review"
		return job
	}
	if q.ignoreMemory {
		job.payload["ignoreTranslationMemory"] = true
	}
	if len(q.pretranslation) > 0 {
		job.payload["pretranslation"] = q.pretranslation
	}
	return job
}

func (q jobCreateRequest) fileTask(sourceLocale string, file *nativejob.SourceStoredFile, ownerID *string, now time.Time) *newJob {
	metadata := fileJobMetadata(file, q.metadata, now)
	metadata["workflowTaskStep"] = "proofread"
	if q.title == "" {
		metadata["title"] = "Proofread: " + metadata["title"]
	}
	return &newJob{
		id: "job_" + uuid.NewString(), title: metadata["title"], kind: "proofread", person: true, step: "proofread", status: "waiting_for_review",
		ownerID: ownerID, audience: q.audience, payload: q.filePayload(sourceLocale, file, metadata), file: file,
	}
}

// loadJobFiles finds the picked files, each named by its stored file ID or by its path in the
// project: files of the project, or files in no project that the actor or nobody uploaded. A file
// from a conversation the actor cannot read is not found: a job would show them its content.
func (api *projectAPI) loadJobFiles(ctx context.Context, actor projectActor, projectID string, names []string, branch string) ([]nativejob.SourceStoredFile, error) {
	notFound := projectFailure(http.StatusNotFound, "source_file_not_found", sourceFileNotFoundMessage)
	if branch == "" {
		branch = "main"
	}
	text := func(key string) string {
		return `nullif(case when jsonb_typeof(f.metadata->'` + key + `') = 'string' then trim(f.metadata->>'` + key + `') end, '')`
	}
	files := make([]nativejob.SourceStoredFile, 0, len(names))
	for _, name := range names {
		fileID := name
		if strings.ContainsAny(name, "/.") {
			err := api.pool.QueryRow(ctx, `
                select v.stored_file_id from repository_source_file_versions v
                join repository_source_files sf on sf.id = v.repository_source_file_id
                where sf.organization_id = $1 and sf.project_id = $2 and sf.source_path = $3 and sf.branch_name = $4
                order by v.created_at desc, v.id desc limit 1`,
				actor.organizationID, projectID, nativejob.NormalizeSourcePath(name), branch).Scan(&fileID)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, notFound
			}
			if err != nil {
				return nil, fmt.Errorf("find source file version: %w", err)
			}
		}
		var file nativejob.SourceStoredFile
		err := api.pool.QueryRow(ctx, `
            select f.id, f.project_id, f.created_by_user_id::text, f.filename, f.source_kind, f.sha256,
                `+text("sourcePath")+`, `+text("sourceHash")+`, `+text("commitSha")+`, `+text("workflowRunId")+`, `+text("uploadSurface")+`
            from stored_files f
            where f.id = $4 and f.organization_id = $1 and (f.project_id = $5
                or (f.project_id is null and (f.created_by_user_id is null or f.created_by_user_id = $3::uuid)))
                and not exists (
                    select 1 from interactions i
                    where i.id = f.source_interaction_id and `+storedFileConversationHiddenSQL+`
                )`,
			actor.organizationID, actor.canReadAllTeams(), actor.userID, fileID, projectID).Scan(&file.ID, &file.ProjectID, &file.CreatedBy, &file.Filename,
			&file.SourceKind, &file.SHA256, &file.SourcePath, &file.SourceHash, &file.CommitSHA, &file.WorkflowRun, &file.Surface)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, notFound
		}
		if err != nil {
			return nil, fmt.Errorf("load job source file: %w", err)
		}
		if _, ok := nativejob.FileFormatOf(file.Filename); !ok {
			return nil, projectFailure(http.StatusBadRequest, "unsupported_source_file_format", "Unsupported source file format.")
		}
		files = append(files, file)
	}
	return files, nil
}

// checkExcelTargetColumns refuses a file translation of a workbook whose Import filters leave a
// target language with nowhere to go: no header row and no mapped target column. Writing that
// workbook would fail once the translation ran.
func (api *projectAPI) checkExcelTargetColumns(ctx context.Context, actor projectActor, projectID, branch, sourceLocale string, locales []string, files []nativejob.SourceStoredFile) error {
	if branch == "" {
		branch = "main"
	}
	for _, file := range files {
		ext := strings.ToLower(path.Ext(file.Filename))
		if ext != ".xlsx" && ext != ".xls" {
			continue
		}
		sourcePath := file.Filename
		if file.SourcePath != nil {
			sourcePath = *file.SourcePath
		}
		var raw []byte
		err := api.pool.QueryRow(ctx, `
            select sf.import_settings from repository_source_files sf
            where sf.organization_id = $1 and sf.project_id = $2 and sf.branch_name = $3
                and sf.source_path = coalesce((
                    select v.source_path from repository_source_file_versions v
                    where v.stored_file_id = $4 and v.organization_id = $1
                    order by v.created_at desc, v.id desc limit 1), $5)`,
			actor.organizationID, projectID, branch, file.ID, nativejob.NormalizeSourcePath(sourcePath)).Scan(&raw)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return fmt.Errorf("load job file import settings: %w", err)
		}
		options, err := translationfileparser.ParseImportOptionsJSON(raw)
		if err != nil {
			// Settings stored in an older shape read as none.
			continue
		}
		missing := options.Excel.LocalesWithoutTargetColumn(sourceLocale, locales)
		if len(missing) == 0 {
			continue
		}
		return projectFailureDetails(http.StatusBadRequest, "excel_target_column_missing",
			fmt.Sprintf("Set a target column for %s in the Import filters of %s.",
				strings.Join(missing, ", "), path.Base(sourcePath)),
			map[string]any{"fileId": file.ID, "locales": missing})
	}
	return nil
}

// checkJobOwner refuses an owner who cannot hold the job. They must be a member of the workspace.
// A vendor only takes tasks on a file, and a task on chosen strings names no file, so its owner
// works on it through the project.
func checkJobOwner(ctx context.Context, tx pgx.Tx, organizationID, projectID string, job *newJob) error {
	if job.ownerID == nil {
		return nil
	}
	notFound := projectFailure(http.StatusBadRequest, "owner_not_found", "Assigned owner must be an organization member")
	if !isUUID36(*job.ownerID) {
		return notFound
	}
	var vendor, worksInProject bool
	err := tx.QueryRow(ctx, `
        select `+publicauth.VendorTeamMemberSQLFor("om.user_id", "om.organization_id")+`,
            om.role in ('admin', 'localization_manager')
            or exists (
                select 1 from projects p join team_memberships tm on tm.team_id = p.team_id
                where p.id = $3 and tm.user_id = om.user_id
            )
            or exists (
                select 1 from project_access_grants g
                where g.project_id = $3 and g.role <> 'viewer' and (g.user_id = om.user_id or exists (
                    select 1 from team_memberships gm where gm.team_id = g.team_id and gm.user_id = om.user_id
                ))
            )
        from organization_memberships om
        where om.organization_id = $1 and om.user_id = $2::uuid
        limit 1`, organizationID, *job.ownerID, projectID).Scan(&vendor, &worksInProject)
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound
	}
	if err != nil {
		return fmt.Errorf("check job owner: %w", err)
	}
	if vendor && (!job.person || job.file == nil) {
		return projectFailure(http.StatusBadRequest, "vendor_owner_not_allowed",
			"A vendor can only be given a translate, post-edit or proofread task on a file.")
	}
	if job.person && job.file == nil && !worksInProject {
		return projectFailure(http.StatusBadRequest, "owner_cannot_work_in_project",
			"The owner of a task on chosen strings must be able to work in the project.")
	}
	return nil
}

func (api *projectAPI) insertNewJobs(ctx context.Context, actor projectActor, projectID string, request jobCreateRequest, jobs []*newJob) error {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if request.audience != nil {
		if err := validateTaskAudienceMembers(ctx, tx, actor.organizationID, request.audience.entries); err != nil {
			var failure *projectError
			if errors.As(err, &failure) {
				return invalidJobAssignees(failure.message)
			}
			return err
		}
	}
	if err := refuseArchivedProject(ctx, tx, projectID); err != nil {
		return err
	}
	for _, job := range jobs {
		if err := insertNewJob(ctx, tx, actor, projectID, request, job); err != nil {
			return mapJobCreateError(err)
		}
	}
	if err := setNewJobFields(ctx, tx, actor, request, jobs); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit new jobs: %w", err)
	}
	return nil
}

// setNewJobFields sets the request's own field values on every job it made.
func setNewJobFields(ctx context.Context, tx pgx.Tx, actor projectActor, request jobCreateRequest, jobs []*newJob) error {
	if len(request.customFields) == 0 {
		return nil
	}
	ids := make([]string, len(jobs))
	for i, job := range jobs {
		ids[i] = job.id
	}
	return projectCustomFieldError(customfield.SetValues(ctx, tx, customfield.Jobs, actor.organizationID, actor.userID,
		ids, request.customFields))
}

func insertNewJob(ctx context.Context, tx pgx.Tx, actor projectActor, projectID string, request jobCreateRequest, job *newJob) error {
	if err := nativejob.CheckBudget(ctx, tx, actor.organizationID, job.person); err != nil {
		return err
	}
	if err := checkJobOwner(ctx, tx, actor.organizationID, projectID, job); err != nil {
		return err
	}
	detailsType := "keys"
	var versionID *string
	if job.file != nil {
		detailsType = "file"
		version, err := nativejob.EnsureSourceFileVersion(ctx, tx, actor.organizationID, projectID, *job.file, nonBlank(request.branch))
		if err != nil {
			return err
		}
		if version != nil {
			versionID, job.repositorySourceFileID = &version.ID, &version.RepositorySourceFileID
		}
	}

	var createdBy, assigneeType, strategy *string
	mode := "direct"
	var claimWithinHours *int
	if !job.person || job.file == nil {
		createdBy = &actor.userID
	}
	// A job is the agent's when it runs on the agent: a translation given to the agent.
	if job.ownerID != nil {
		assigneeType = nonBlank("user")
	} else if !job.person {
		assigneeType = nonBlank("agent")
	}
	if job.audience != nil {
		mode, strategy, claimWithinHours = job.audience.mode, job.audience.strategy, job.audience.claimWithinHours
	}
	// A review given to several people, or of a part of a split, never goes to whoever did the work before it.
	excludeAfterOwner := (job.audience != nil || job.excludeOwnerBefore) && job.after != nil
	// Only the agent's own jobs run on a model.
	var estimatedCost *string
	if !job.person {
		if metadata, ok := job.payload["metadata"].(map[string]string); ok && len(request.modelMetadata) > 0 {
			withModel := maps.Clone(metadata)
			maps.Copy(withModel, request.modelMetadata)
			job.payload["metadata"] = withModel
		}
		estimatedCost = request.estimatedCost
	}
	payload, err := json.Marshal(job.payload)
	if err != nil {
		return fmt.Errorf("encode job input: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into jobs
            (id, organization_id, project_id, created_by_user_id, owner_user_id, assignee_type, kind, status, input_payload,
             due_at, after_job_id, assignment_mode, auto_strategy, claim_within_hours, exclude_after_job_owner, estimated_ai_cost_usd)
        values ($1, $2, $3, $4::uuid, $5::uuid, $6::job_assignee_type, $7::job_kind, $8::job_status, $9::jsonb,
            $10, $11, $12::job_assignment_mode, $13::job_auto_assign_strategy, $14, $15, $16)`,
		job.id, actor.organizationID, projectID, createdBy, job.ownerID, assigneeType, job.kind, job.status, string(payload),
		request.dueAt, job.after, mode, strategy, claimWithinHours, excludeAfterOwner, estimatedCost); err != nil {
		return fmt.Errorf("insert job: %w", err)
	}
	// The job change outbox, as the web app's insertJobs records it.
	if _, err := tx.Exec(ctx, `
        insert into job_change_events
            (organization_id, job_id, project_id, kind, type, from_status, to_status, assignee_type)
        values ($1, $2, $3, $4::job_kind, 'job.created', null, $5::job_status, $6::job_assignee_type)`,
		actor.organizationID, job.id, projectID, job.kind, job.status, assigneeType); err != nil {
		return fmt.Errorf("record job change event: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into translation_job_details (job_id, type, source_file_version_id) values ($1, $2, $3)`,
		job.id, detailsType, versionID); err != nil {
		return fmt.Errorf("insert job details: %w", err)
	}
	if job.stringIDs != nil {
		if err := linkJobStrings(ctx, tx, job.id, job.stringIDs); err != nil {
			return err
		}
	} else if job.file == nil {
		if err := insertNewJobStrings(ctx, tx, actor.organizationID, projectID, request, job); err != nil {
			return err
		}
	}
	if job.person {
		if job.file == nil && job.needing != "" {
			skipped, err := nativejob.SkipStringsInOpenTasks(ctx, tx, actor.organizationID, projectID, job.id, request.locales, stringLeftToDoSQL(job.needing))
			if err != nil {
				return err
			}
			job.skippedStrings = skipped
		}
		if err := nativejob.RefuseTaskSharingStrings(ctx, tx, actor.organizationID, projectID, job.id); err != nil {
			return err
		}
		if job.audience != nil {
			return replaceTaskAudience(ctx, tx, actor.organizationID, job.id, job.audience.entries)
		}
		return nil
	}
	if _, err := tx.Exec(ctx, `
        insert into usage_events (organization_id, feature_id, operation_key, source, job_id, quantity)
        values ($1, 'translation_jobs', $2, 'translation_job_create', $3, 1)
        on conflict (operation_key) do nothing`,
		actor.organizationID, "job:"+job.id+":translation_jobs", job.id); err != nil {
		return fmt.Errorf("reserve job usage: %w", err)
	}
	return nil
}

// stringLeftToDoSQL is whether the string k is left to do in the language wanted.locale, by the rules
// file progress counts with (stringLeftToDoSql in key-job.ts): a rejected translation is no
// translation, and a plural form the language does not use is no work.
func stringLeftToDoSQL(needing string) string {
	done := `t.status <> 'rejected' and btrim(t.text) <> ''`
	if needing == "approval" {
		done = `t.status = 'approved'`
	}
	return `(` + pluralFormAppliesSQL("k", "wanted.locale") + ` and not exists (
        select 1 from project_translations t
        where t.translation_key_id = k.id and t.target_locale = wanted.locale and ` + done + `))`
}

// insertNewJobStrings gives a key job the visible strings of its files that still need work in at
// least one of its languages (insertKeyJobKeys in key-job.ts). Each version branch has its own copy
// of a file's strings, so only those on the asked branch count.
func insertNewJobStrings(ctx context.Context, tx pgx.Tx, organizationID, projectID string, request jobCreateRequest, job *newJob) error {
	branch := nativejob.NormalizeBranchName(request.branch)
	if branch == "" {
		branch = "main"
	}
	rows, err := tx.Query(ctx, `
        select k.id::text from project_translation_keys k
        where k.organization_id = $1 and k.project_id = $2 and not k.is_hidden and k.branch_name = $3
            and k.repository_source_file_id in (
                select v.repository_source_file_id from repository_source_file_versions v
                join repository_source_files sf on sf.id = v.repository_source_file_id
                where v.organization_id = $1 and v.project_id = $2 and sf.branch_name = $3 and v.stored_file_id = any($4::text[])
            )
            and `+editorCatExcludeCalloutFenceSQL("k")+`
            and exists (select 1 from unnest($5::text[]) as wanted(locale) where `+stringLeftToDoSQL(job.needing)+`)
            and (cardinality($7::uuid[]) = 0 or k.source_changed_version_id = any($7::uuid[]))
        limit $6`, organizationID, projectID, branch, job.fileIDs, request.locales, maxKeyJobStrings+1, append([]string{}, request.sourceVersionIDs...))
	if err != nil {
		return fmt.Errorf("select key job strings: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("select key job strings: %w", err)
	}
	if len(ids) == 0 {
		return projectFailure(http.StatusBadRequest, "no_strings_matched", "No visible strings in the project's files match the selection")
	}
	if len(ids) > maxKeyJobStrings {
		return projectFailure(http.StatusBadRequest, "too_many_strings", "A key job holds at most 5,000 strings")
	}
	return linkJobStrings(ctx, tx, job.id, ids)
}

func linkJobStrings(ctx context.Context, tx pgx.Tx, jobID string, stringIDs []string) error {
	if _, err := tx.Exec(ctx, `
        insert into translation_job_keys (job_id, translation_key_id) select $1, unnest($2::uuid[])`, jobID, stringIDs); err != nil {
		return fmt.Errorf("insert key job strings: %w", err)
	}
	return nil
}

// mapJobCreateError turns a refusal from the shared job rules into an answer.
func mapJobCreateError(err error) error {
	var locale nativejob.LocaleError
	var budget nativejob.BudgetError
	var clash nativejob.StringsInActiveTaskError
	switch {
	case errors.As(err, &locale):
		return projectFailure(http.StatusBadRequest, locale.Code, locale.Message)
	case errors.As(err, &budget):
		return projectFailure(http.StatusBadRequest, nativejob.BudgetExceededCode, budget.Message)
	case errors.As(err, &clash):
		return projectFailureDetails(http.StatusConflict, nativejob.StringsInActiveTaskCode, nativejob.StringsInActiveTaskMessage,
			map[string]any{"jobIds": clash.JobIDs})
	}
	return err
}

// startNewJobs records the committed jobs in the activity log and starts their work. A job whose
// workflow did not start is marked failed and reported once the others are started.
func (api *projectAPI) startNewJobs(ctx context.Context, actor projectActor, projectID, sourceLocale string, locales []string, jobs []*newJob) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobStartTimeout)
	defer cancel()
	// Wait returns the first failure; the others run to the end, since they do not share a context.
	var group errgroup.Group
	group.SetLimit(jobStartConcurrency)
	for _, job := range jobs {
		api.publishNewJob(ctx, actor, projectID, job)
		group.Go(func() error {
			if !job.person {
				code := "queue_unavailable"
				if job.file != nil {
					code = "translation_job_enqueue_failed"
				}
				return api.startTranslationJob(ctx, actor, job.id, projectID, code, true, nil)
			}
			// An open auto task is given out now; a waiting one when it opens.
			if job.audience != nil && job.audience.mode == "auto" && job.status == "waiting_for_review" {
				api.autoAssignTask(ctx, actor, job.id, false)
			}
			if job.file == nil || job.repositorySourceFileID != nil {
				api.startTaskAnalysis(ctx, actor, projectID, job.id, taskAnalysisStep(job.kind), job.repositorySourceFileID, sourceLocale, locales)
			}
			return nil
		})
	}
	return group.Wait()
}

func (api *projectAPI) publishNewJob(ctx context.Context, actor projectActor, projectID string, job *newJob) {
	extra := map[string]any{"status": job.status}
	if job.person {
		extra["taskStep"] = job.step
	}
	if job.audience != nil {
		extra["assignment"] = taskAssignmentSummary(job.audience.mode, job.audience.entries)
	}
	api.publishJobActivity(ctx, actor, "job_created", job.id, job.kind, &projectID, extra)
}

// startTaskAnalysis has the web app record the strings a task was given for Reports, since no
// agent run does. A task is made whether or not Reports can analyse it.
func (api *projectAPI) startTaskAnalysis(ctx context.Context, actor projectActor, projectID, jobID, step string, sourceFileID *string, sourceLocale string, locales []string) {
	if _, _, err := callJobWorkflow(ctx, actor, "task_analysis_start", map[string]any{
		"projectId": projectID, "jobId": jobID, "step": step, "sourceLocale": sourceLocale, "targetLocales": locales,
		"repositorySourceFileId": sourceFileID,
	}); err != nil {
		slog.WarnContext(ctx, "task_analysis_start_failed", "organization_id", actor.organizationID, "job_id", jobID, "error", err)
	}
}

// taskAnalysisStep is the Reports step of a task for people: a translate task is translation
// work, a proofread task review work.
func taskAnalysisStep(kind string) string {
	if kind == "translation" {
		return "translation"
	}
	return "review"
}

// fileJobMetadata is a file job's metadata: the file's name and path as people know them, and a
// title made of its name and the time unless metadata has one.
func fileJobMetadata(file *nativejob.SourceStoredFile, metadata map[string]string, at time.Time) map[string]string {
	display := nativeFileJobSourceDisplayFields(file.Filename, stringFromPtr(file.SourcePath))
	out := map[string]string{"title": *display.SourceFilename + " · " + at.UTC().Format("2006-01-02 15:04")}
	maps.Copy(out, metadata)
	out["sourceFilename"], out["sourcePath"] = *display.SourceFilename, *display.SourcePath
	return out
}
